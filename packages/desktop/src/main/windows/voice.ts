import { app, type WebContents } from "electron"
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process"
import path from "node:path"

type VoiceState = { process: ChildProcessWithoutNullStreams; status: "starting" | "listening" | "ended" | "error"; text: string; error: string; level: number; buffer: string }
const sessions = new Map<number, VoiceState>()

export function startVoice(contents: WebContents, language: string) {
  if (process.platform !== "darwin" || !/^[a-zA-Z0-9-]{2,35}$/.test(language)) return false
  stopVoice(contents.id)
  const executable = app.isPackaged ? path.join(process.resourcesPath, "nyx-voice") : path.join(app.getAppPath(), "resources", "nyx-voice")
  const child = spawn(executable, [language], { stdio: "pipe" })
  const state: VoiceState = { process: child, status: "starting", text: "", error: "", level: 0, buffer: "" }
  sessions.set(contents.id, state)
  child.stderr.resume()
  contents.once("destroyed", () => stopVoice(contents.id))
  child.stdout.setEncoding("utf8")
  child.stdout.on("data", (chunk: string) => {
    state.buffer += chunk
    const lines = state.buffer.split("\n")
    state.buffer = lines.pop() ?? ""
    for (const line of lines) {
      try {
        const event: unknown = JSON.parse(line)
        if (typeof event !== "object" || event === null || !("type" in event) || !("value" in event) || typeof event.value !== "string") continue
        if (event.type === "ready") state.status = "listening"
        if (event.type === "result") state.text = event.value
        if (event.type === "level") {
          const level = Number(event.value)
          if (Number.isFinite(level)) state.level = Math.max(0, Math.min(1, level))
        }
        if (event.type === "error") { state.status = "error"; state.error = event.value }
        if (event.type === "end" && state.status !== "error") state.status = "ended"
      } catch { /* Ignore malformed helper output. */ }
    }
  })
  child.on("error", () => { state.status = "error"; state.error = "Could not start macOS speech recognition." })
  child.on("close", () => { if (state.status !== "error") state.status = "ended" })
  return true
}

export function pollVoice(id: number) {
  const state = sessions.get(id)
  return state ? { status: state.status, text: state.text, error: state.error, level: state.level } : { status: "ended" as const, text: "", error: "", level: 0 }
}

export function stopVoice(id: number) {
  const state = sessions.get(id)
  if (!state) return
  sessions.delete(id)
  if (!state.process.killed) state.process.kill()
}
