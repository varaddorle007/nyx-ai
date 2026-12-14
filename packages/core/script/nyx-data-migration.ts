#!/usr/bin/env bun

/**
 * Import a NYX 1.x database into a new, isolated OpenCode 2 database.
 * The source is opened read-only. The output directory must not exist.
 */

import { Database } from "@opencode/core/database/database"
import { SessionMessage } from "@opencode/schema/session-message"
import { Global } from "@opencode/util/global"
import { Effect, Option, Schema } from "effect"
import { createHash } from "node:crypto"
import { chmod, mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises"
import { existsSync } from "node:fs"
import path from "node:path"
import { parseArgs } from "node:util"

const REQUIRED = {
  project: ["id", "worktree", "time_created", "time_updated", "sandboxes"],
  session: ["id", "project_id", "slug", "directory", "title", "version", "workspace_id", "time_created", "time_updated"],
  session_message: ["id", "session_id", "type", "seq", "time_created", "time_updated", "data"],
} as const

// These contain the old conversations and their placement, but exclude dedicated
// account, provider credential, MCP auth, and session-share records. Chat text
// itself can still contain secrets pasted by users.
const ARCHIVE_TABLES = [
  "project",
  "session",
  "session_message",
  "message",
  "part",
  "workspace",
  "project_directory",
  "todo",
  "session_input",
] as const

type Sqlite = InstanceType<(typeof import("bun:sqlite"))["Database"]>
type Row = Record<string, string | number | bigint | Uint8Array | null>
type JsonObject = Record<string, unknown>
type Count = { value: number }
type Issue = { code: string; count: number }

type Report = {
  format: "nyx-1-to-opencode-2"
  source: string
  counts: Record<string, number>
  issues: Issue[]
  projection: Record<string, number>
  excluded: string[]
  credentialTransfer: {
    status: "not-attempted"
    source: "nyx-website-media (NYX auth.json or NYX_SITE_API_KEY)"
    target: "nyx-site (OpenCode 2 integration or NYX_SITE_API_KEY)"
    reason: string
  }
  output?: string
}

const decoder = Schema.decodeUnknownOption(SessionMessage.Info)

const { values } = parseArgs({
  args: Bun.argv.slice(2),
  options: {
    source: { type: "string" },
    "output-dir": { type: "string" },
    apply: { type: "boolean", default: false },
    help: { type: "boolean", default: false },
  },
  strict: true,
})

if (values.help || !values.source) {
  process.stdout.write(
    "Usage: bun packages/core/script/nyx-data-migration.ts --source /path/to/nyx-backup.db [--output-dir /new/private/directory --apply]\n" +
      "Without --apply, only a read-only preflight report is printed. --apply creates a new directory and never edits the source.\n",
  )
  process.exit(values.help ? 0 : 2)
}

if (values.apply && !values["output-dir"]) throw new Error("--apply requires --output-dir")
if (!values.apply && values["output-dir"]) throw new Error("--output-dir requires --apply")

const sourcePath = await realpath(values.source)
const sqlite = await import("bun:sqlite")
const source = new sqlite.Database(sourcePath, { readonly: true, strict: true })
source.run("BEGIN")

let outputDir: string | undefined
let completed = false
try {
  const report = preflight(source, sourcePath)
  if (!values.apply) {
    process.stdout.write(JSON.stringify(report, null, 2) + "\n")
    completed = true
    process.exitCode = report.issues.some((issue) => issue.code.startsWith("blocking-")) ? 1 : 0
  } else {
    if (report.issues.some((issue) => issue.code.startsWith("blocking-"))) {
      process.stdout.write(JSON.stringify(report, null, 2) + "\n")
      throw new Error("Preflight found data that cannot be imported without loss; no output was created")
    }
    const destination = path.resolve(values["output-dir"]!)
    if (existsSync(destination)) throw new Error(`Output directory already exists: ${destination}`)
    if (destination === sourcePath || sourcePath.startsWith(`${destination}${path.sep}`))
      throw new Error("Output directory must be separate from the source database")
    await mkdir(destination, { mode: 0o700 })
    outputDir = destination
    const stage = await mkdtemp(path.join(outputDir, ".stage-"))
    const stageDB = path.join(stage, "opencode.db")
    const finalDB = path.join(outputDir, "opencode.db")
    try {
      await Effect.runPromise(
        Effect.gen(function* () {
          yield* Database.Service
        }).pipe(
          Effect.provide(Database.layer({ path: stageDB })),
          Effect.provide(
            Global.layerWith({
              data: stage,
              config: path.join(stage, "config"),
              state: path.join(stage, "state"),
              cache: path.join(stage, "cache"),
              tmp: path.join(stage, "tmp"),
              bin: path.join(stage, "bin"),
              log: path.join(stage, "log"),
              repos: path.join(stage, "repos"),
            }),
          ),
        ),
      )
      const target = new sqlite.Database(stageDB, { strict: true })
      try {
        target.run("PRAGMA foreign_keys = ON")
        target.run("BEGIN IMMEDIATE")
        try {
          importRows(source, target, report)
          target.run("COMMIT")
        } catch (error) {
          target.run("ROLLBACK")
          throw error
        }
        verify(target, report)
        target.query("PRAGMA wal_checkpoint(TRUNCATE)").all()
        target.query("VACUUM INTO ?").run(finalDB)
      } finally {
        target.close()
      }
      await chmod(finalDB, 0o600)
      const published = new sqlite.Database(finalDB, { readonly: true, strict: true })
      try {
        verify(published, report)
      } finally {
        published.close()
      }
      report.output = finalDB
      await writeFile(path.join(outputDir, "migration-report.json"), JSON.stringify(report, null, 2) + "\n", {
        mode: 0o600,
        flag: "wx",
      })
      completed = true
      process.stdout.write(JSON.stringify(report, null, 2) + "\n")
    } finally {
      await rm(stage, { recursive: true, force: true })
    }
  }
} finally {
  if (source.inTransaction) source.run("ROLLBACK")
  source.close()
  if (!completed && outputDir) await rm(outputDir, { recursive: true, force: true })
}

function preflight(db: Sqlite, filename: string): Report {
  const tables = new Set(
    db.query<{ name: string }, []>("SELECT name FROM sqlite_master WHERE type = 'table'")
      .all()
      .map((item) => item.name),
  )
  const missing = Object.entries(REQUIRED).flatMap(([table, required]) => {
    if (!tables.has(table)) return [`${table}:table`]
    const columns = new Set(
      db.query<{ name: string }, [string]>("SELECT name FROM pragma_table_info(?)")
        .all(table)
        .map((item) => item.name),
    )
    return required.filter((column) => !columns.has(column)).map((column) => `${table}:${column}`)
  })
  if (missing.length) throw new Error(`Not a supported NYX 1.x database; missing ${missing.join(", ")}`)

  const counts = Object.fromEntries(
    ARCHIVE_TABLES.filter((table) => tables.has(table)).map((table) => [
      table,
      db.query<Count, []>(`SELECT COUNT(*) AS value FROM "${table}"`).get()?.value ?? 0,
    ]),
  )
  const issues: Issue[] = []
  const integrity = db.query<{ integrity_check: string }, []>("PRAGMA integrity_check").get()?.integrity_check
  if (integrity !== "ok") issues.push({ code: "blocking-source-integrity", count: 1 })
  const orphanSessions = db
    .query<Count, []>(
      "SELECT COUNT(*) AS value FROM session s LEFT JOIN project p ON p.id = s.project_id WHERE p.id IS NULL",
    )
    .get()?.value ?? 0
  if (orphanSessions) issues.push({ code: "blocking-session-without-project", count: orphanSessions })
  const orphanMessages = db
    .query<Count, []>(
      "SELECT COUNT(*) AS value FROM session_message m LEFT JOIN session s ON s.id = m.session_id WHERE s.id IS NULL",
    )
    .get()?.value ?? 0
  if (orphanMessages) issues.push({ code: "blocking-message-without-session", count: orphanMessages })
  if (tables.has("message")) {
    const legacyOnly = db
      .query<Count, []>(
        "SELECT COUNT(*) AS value FROM session s WHERE EXISTS (SELECT 1 FROM message m WHERE m.session_id = s.id) AND NOT EXISTS (SELECT 1 FROM session_message n WHERE n.session_id = s.id)",
      )
      .get()?.value ?? 0
    if (legacyOnly) issues.push({ code: "blocking-session-with-only-v1-history", count: legacyOnly })
  }
  const workspaceSessions = db
    .query<Count, []>("SELECT COUNT(*) AS value FROM session WHERE workspace_id IS NOT NULL")
    .get()?.value ?? 0
  if (workspaceSessions) issues.push({ code: "workspace-binding-archived-not-active", count: workspaceSessions })
  const projection: Record<string, number> = {}
  for (const row of db
    .query<{ id: string; type: string; time_created: number; time_updated: number; data: string }, []>(
      "SELECT id, type, time_created, time_updated, data FROM session_message ORDER BY session_id, seq",
    )
    .iterate()) {
    const mapped = projectMessage(row)
    projection[mapped.kind] = (projection[mapped.kind] ?? 0) + 1
    if (Option.isNone(decoder(mapped.message)))
      issues.push({ code: "blocking-unreadable-projected-message", count: 1 })
  }
  if (projection["tool-placeholder"]) issues.push({ code: "tool-details-archive-only", count: projection["tool-placeholder"] })
  if (projection["unknown-placeholder"])
    issues.push({ code: "unknown-message-details-archive-only", count: projection["unknown-placeholder"] })
  if (counts.session_input) issues.push({ code: "pending-input-archive-only", count: counts.session_input })
  return {
    format: "nyx-1-to-opencode-2",
    source: filename,
    counts,
    issues: mergeIssues(issues),
    projection,
    excluded: ["account", "account_state", "control_account", "credential", "session_share", "event", "auth.json"],
    credentialTransfer: {
      status: "not-attempted",
      source: "nyx-website-media (NYX auth.json or NYX_SITE_API_KEY)",
      target: "nyx-site (OpenCode 2 integration or NYX_SITE_API_KEY)",
      reason:
        "The legacy website credential is stored outside the NYX SQLite database; importing it would require reading a secret and explicitly reconnecting a different V2 integration. This utility never reads the secret or copies environment variables.",
    },
  }
}

function importRows(source: Sqlite, target: Sqlite, report: Report) {
  target.run("CREATE TABLE _nyx_archive (source_table text NOT NULL, ordinal integer NOT NULL, data text NOT NULL, PRIMARY KEY (source_table, ordinal))")
  const archive = target.query("INSERT INTO _nyx_archive (source_table, ordinal, data) VALUES (?, ?, ?)")
  const tables = new Set(
    source.query<{ name: string }, []>("SELECT name FROM sqlite_master WHERE type = 'table'")
      .all()
      .map((item) => item.name),
  )
  for (const table of ARCHIVE_TABLES.filter((name) => tables.has(name))) {
    let ordinal = 0
    for (const row of source.query<Row, []>(`SELECT * FROM "${table}"`).iterate()) {
      archive.run(table, ordinal, JSON.stringify(row, (_key, value: unknown) => typeof value === "bigint" ? value.toString() : value))
      ordinal++
    }
  }

  const insertProject = target.query(
    "INSERT INTO project (id, worktree, vcs, name, icon_url, icon_url_override, icon_color, time_created, time_updated, time_active, time_initialized, sandboxes, commands) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
  )
  for (const project of source.query<Row, []>("SELECT * FROM project ORDER BY id").iterate())
    insertProject.run(
      project.id,
      project.worktree,
      project.vcs ?? null,
      project.name ?? null,
      project.icon_url ?? null,
      project.icon_url_override ?? project.icon_url ?? null,
      project.icon_color ?? null,
      project.time_created,
      project.time_updated,
      project.time_updated,
      project.time_initialized ?? null,
      project.sandboxes,
      project.commands ?? null,
    )

  const insertSession = target.query(
    "INSERT INTO session_v2 (id, project_id, parent_id, slug, directory, path, title, version, share_url, summary_additions, summary_deletions, summary_files, summary_diffs, metadata, cost, tokens_input, tokens_output, tokens_reasoning, tokens_cache_read, tokens_cache_write, agent, model, time_created, time_updated, time_compacting, time_archived) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
  )
  const insertSequence = target.query("INSERT INTO event_sequence (aggregate_id, seq) VALUES (?, ?)")
  const maxSeq = source.query<{ seq: number | null }, [string]>(
    "SELECT MAX(seq) AS seq FROM session_message WHERE session_id = ?",
  )
  for (const session of source.query<Row, []>("SELECT * FROM session ORDER BY id").iterate()) {
    insertSession.run(
      session.id,
      session.project_id,
      session.parent_id ?? null,
      session.slug,
      session.directory,
      session.path ?? null,
      session.title ?? null,
      session.version,
      session.share_url ?? null,
      session.summary_additions ?? null,
      session.summary_deletions ?? null,
      session.summary_files ?? null,
      session.summary_diffs ?? null,
      session.metadata ?? null,
      session.cost ?? 0,
      session.tokens_input ?? 0,
      session.tokens_output ?? 0,
      session.tokens_reasoning ?? 0,
      session.tokens_cache_read ?? 0,
      session.tokens_cache_write ?? 0,
      session.agent ?? null,
      session.model ?? null,
      session.time_created,
      session.time_updated,
      session.time_compacting ?? null,
      session.time_archived ?? null,
    )
    insertSequence.run(session.id, maxSeq.get(String(session.id))?.seq ?? -1)
  }

  const insertMessage = target.query(
    "INSERT INTO session_message (id, session_id, type, seq, time_created, time_updated, data) VALUES (?, ?, ?, ?, ?, ?, ?)",
  )
  for (const row of source.query<Row, []>("SELECT * FROM session_message ORDER BY session_id, seq").iterate()) {
    const mapped = projectMessage(row)
    const message = mapped.message
    if (Option.isNone(decoder(message))) throw new Error(`Cannot decode projected message ${String(row.id)}`)
    const { id, type, ...data } = message
    insertMessage.run(String(id), row.session_id, String(type), row.seq, row.time_created, row.time_updated, JSON.stringify(data))
  }
  target.query("INSERT INTO kv (key, value, time_created, time_updated) VALUES (?, ?, ?, ?)").run(
    "nyx.migration",
    JSON.stringify({ source: "nyx-1", projection: report.projection }),
    Date.now(),
    Date.now(),
  )
}

function projectMessage(row: Row): { kind: string; message: JsonObject } {
  const type = String(row.type)
  const raw = parseObject(row.data)
  const id = String(row.id).startsWith("msg_") ? String(row.id) : `msg_${createHash("sha256").update(String(row.id)).digest("hex").slice(0, 24)}`
  const base = { id, time: { created: timestamp(raw.time, row.time_created) } }
  if (type === "user") {
    const files = Array.isArray(raw.files) ? raw.files.length : 0
    const text = typeof raw.text === "string" ? raw.text : ""
    return { kind: files ? "user-with-archived-files" : "user", message: { ...base, type: "user", text: files ? `${text}\n\n[${files} attachment(s) retained in NYX archive]` : text } }
  }
  if (type === "assistant") {
    const content = Array.isArray(raw.content) ? raw.content : []
    const projected = content.flatMap((part) => {
      if (!part || typeof part !== "object") return []
      const item = part as Row
      if (item.type === "text" && typeof item.text === "string") return [{ type: "text", text: item.text }]
      if (item.type === "reasoning" && typeof item.text === "string") return [{ type: "reasoning", text: item.text }]
      if (item.type === "tool") return [{ type: "text", text: `[Historical tool call: ${String(item.name ?? "tool")}. Details retained in NYX archive.]` }]
      return []
    })
    const tools = content.filter((item) => item && typeof item === "object" && (item as Row).type === "tool").length
    const model = parseObject(raw.model)
    const completed = timestampOptional(raw.time, "completed")
    return {
      kind: tools ? "tool-placeholder" : "assistant",
      message: {
        ...base,
        type: "assistant",
        agent: typeof raw.agent === "string" ? raw.agent : "build",
        model: {
          id: typeof model.id === "string" ? model.id : "historical",
          providerID: typeof model.providerID === "string" ? model.providerID : "nyx",
        },
        content: projected,
        time: { ...base.time, ...(completed === undefined ? {} : { completed }) },
      },
    }
  }
  if (type === "system" || type === "synthetic")
    return { kind: type, message: { ...base, type, text: typeof raw.text === "string" ? raw.text : "" } }
  if (type === "agent-switched" && typeof raw.agent === "string")
    return { kind: type, message: { ...base, type, agent: raw.agent } }
  if (type === "model-switched") {
    const model = parseObject(raw.model)
    if (typeof model.id === "string" && typeof model.providerID === "string")
      return { kind: type, message: { ...base, type, model: { id: model.id, providerID: model.providerID } } }
  }
  if (type === "compaction")
    return {
      kind: type,
      message: {
        ...base,
        type,
        status: "completed",
        reason: raw.reason === "manual" ? "manual" : "auto",
        summary: typeof raw.summary === "string" ? raw.summary : "",
        recent: typeof raw.recent === "string" ? raw.recent : "",
      },
    }
  return {
    kind: "unknown-placeholder",
    message: { ...base, type: "system", text: `[Historical ${type} event retained in NYX archive.]` },
  }
}

function parseObject(input: unknown): JsonObject {
  const value = typeof input === "string" ? (() => { try { return JSON.parse(input) } catch { return undefined } })() : input
  return value && typeof value === "object" && !Array.isArray(value) ? (value as JsonObject) : {}
}

function timestamp(input: unknown, fallback: unknown): number {
  const time = parseObject(input)
  return typeof time.created === "number" && Number.isFinite(time.created)
    ? time.created
    : typeof fallback === "number" && Number.isFinite(fallback)
      ? fallback
      : 0
}

function timestampOptional(input: unknown, field: string): number | undefined {
  const value = parseObject(input)[field]
  return typeof value === "number" && Number.isFinite(value) ? value : undefined
}

function mergeIssues(input: Issue[]) {
  return Object.entries(
    input.reduce<Record<string, number>>((result, item) => {
      result[item.code] = (result[item.code] ?? 0) + item.count
      return result
    }, {}),
  ).map(([code, count]) => ({ code, count }))
}

function verify(db: Sqlite, report: Report) {
  const integrity = db.query<{ integrity_check: string }, []>("PRAGMA integrity_check").get()?.integrity_check
  if (integrity !== "ok") throw new Error("Destination SQLite integrity check failed")
  if (db.query<Row, []>("PRAGMA foreign_key_check").get()) throw new Error("Destination foreign key check failed")
  const sessions = db.query<Count, []>("SELECT COUNT(*) AS value FROM session_v2").get()?.value ?? -1
  const messages = db.query<Count, []>("SELECT COUNT(*) AS value FROM session_message").get()?.value ?? -1
  if (sessions !== report.counts.session || messages !== report.counts.session_message)
    throw new Error(`Destination count mismatch: sessions ${sessions}, messages ${messages}`)
  for (const row of db.query<{ id: string; type: string; data: string }, []>("SELECT id, type, data FROM session_message").iterate())
    if (Option.isNone(decoder({ ...parseObject(row.data), id: row.id, type: row.type })))
      throw new Error(`Destination contains unreadable message ${row.id}`)
}
