# NYX 1.x data import into the OpenCode 2 candidate

This is an **offline, one-way copy into a new database**. It does not switch the running NYX desktop app or the website to OpenCode 2. It never opens a source database for writing and refuses to use an existing output directory.

## Why a file rename is unsafe

NYX stores its SQLite database under the XDG `nyx` data directory, normally as `nyx.db` (development channels may use `nyx-<channel>.db`). The NYX V2 candidate uses a separate XDG `nyx-v2` directory and normally `opencode.db` inside it. Its built-in previous-V2 importer looks for `opencode-next.db` and copies `session_message` payloads unchanged. NYX 1.x tool, shell, compaction, and assistant payloads differ from OpenCode 2, so copying the DB or renaming it would leave some sessions unreadable.

## Make a consistent source copy

Use SQLite's online backup mechanism to make a snapshot of NYX's `nyx.db` and its active WAL. Keep that backup outside the app data directory. For example, substitute the actual NYX database path:

```sh
sqlite3 '/absolute/path/to/nyx.db' ".backup '/private/path/to/nyx-backup.db'"
```

Keep the original and the backup. The importer accepts a **copied** database, not a live app database, during validation.

## Inspect, then import

From `nyx-app-v2`:

```sh
bun packages/core/script/nyx-data-migration.ts --source '/private/path/to/nyx-backup.db'
bun packages/core/script/nyx-data-migration.ts --source '/private/path/to/nyx-backup.db' --output-dir '/private/path/to/new-v2-import' --apply
```

The first command prints a read-only preflight report. Blocking issues include a damaged source DB, orphan sessions/messages, sessions with only V1 history, or a projected message OpenCode 2 cannot decode. The second command creates a new private directory containing `opencode.db` and `migration-report.json`. It refuses an existing directory and removes its own incomplete directory if import fails.

The new database remains separate from the running application. Inspect it and the report before deciding how to place it in the V2 candidate's `nyx-v2` data directory. The candidate desktop app also has separate `ai.nyx.v2.desktop.*` application data. Do not overwrite the existing `nyx.db` or an existing OpenCode database.

## What is mapped

Project names, paths, icons, session titles, parent links, timestamps, usage totals, selected agent/model identifiers, and ordered chat messages are copied into OpenCode 2 tables. User and assistant text, reasoning text, system messages, and compaction summaries become readable transcript entries. Original rows from `project`, `session`, `session_message`, `message`, `part`, `workspace`, `project_directory`, `todo`, and `session_input` are also preserved in the new DB's `_nyx_archive` table for recovery. The archive may contain sensitive chat content; the output directory is mode `0700`, the DB and report are mode `0600`, and no data is uploaded by this utility.

## Limitations to review before activation

- Structured tool calls, tool results, old shell records, and unrecognized event types become explanatory placeholders in the visible transcript. Their complete original rows remain in `_nyx_archive`.
- Uploaded file attachment metadata remains in the archive; attachments are not restored as active OpenCode 2 file objects. External or snapshot files under NYX's data directory are not copied.
- Pending prompts, todo lists, project directory records, and workspace records remain in the archive. Imported sessions use local placement instead of the old workspace binding.
- NYX account records, provider credentials, OAuth tokens, session share secrets, and `auth.json` are deliberately excluded. The legacy website media key uses the `nyx-website-media` entry in the XDG `nyx/auth.json` file (or the `NYX_SITE_API_KEY` environment variable), outside the SQLite database. The OpenCode 2 candidate expects the `nyx-site` integration or its own server-side `NYX_SITE_API_KEY`. The preflight report marks this credential transfer **not attempted**; it does not inspect whether a key exists, read its value, or copy it. Reconnect the website integration separately through the V2 app's secure setup after reviewing the import. Never place the key in the database, report, command line, or client code.
- Provider or agent identifiers can refer to models or custom agents absent from the OpenCode 2 candidate. The transcript can still be inspected, but continuing those sessions needs model and agent configuration.
- This utility does not migrate desktop window state, UI preferences, plugin settings, or the website's separate database.
- Local file permissions are not encryption. Protect the backup and output files as private user data.

Rollback is simply to keep using the original NYX database and remove the newly created output directory after you no longer need it. The importer does not alter the source.
