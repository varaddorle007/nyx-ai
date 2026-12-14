type Engine = "ollama" | "lmstudio"
type Progress = { message: string; percent: number }
type Fetch = (url: string, init: RequestInit) => Promise<Response>

const percent = (done: unknown, total: unknown) =>
  typeof done === "number" && typeof total === "number" && total > 0
    ? Math.min(100, Math.max(0, Math.floor((100 * done) / total)))
    : -1

export async function downloadModel(
  engine: Engine,
  model: string,
  signal: AbortSignal,
  update: (value: Progress) => void,
  request: Fetch = fetch,
) {
  if (model.length > 150 || model.includes("..") || !/^(?:[\w-]+\/)?[\w-][\w.-]*(?::[\w.-]+)?$/.test(model))
    throw new Error("Enter a model name from the selected catalog.")
  const ollama = engine === "ollama"
  const url = ollama ? "http://127.0.0.1:11434/api/pull" : "http://127.0.0.1:1234/api/v1/models/download"
  const get = async (address: string, init: RequestInit = {}) => {
    const res = await request(address, {
      ...init,
      redirect: "error",
      signal: ollama ? signal : AbortSignal.any([signal, AbortSignal.timeout(30000)]),
    }).catch(() => {
      throw new Error(
        ollama ? "Start Ollama on port 11434, then retry." : "Start the LM Studio server on port 1234, then retry.",
      )
    })
    if (!res.ok)
      throw new Error("Model service returned HTTP " + res.status + ". Check the model name and server permissions.")
    return res
  }
  const response = await get(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(ollama ? { model, stream: true } : { model }),
  })
  if (!ollama) {
    const job = await response.json()
    if (job.status === "already_downloaded" || job.status === "completed") return
    if (job.status !== "downloading" || !/^job_[a-zA-Z0-9_-]+$/.test(job.job_id))
      throw new Error("Check the download in LM Studio.")
    while (!signal.aborted) {
      await new Promise((resolve) => setTimeout(resolve, 1500))
      const item = await (await get(url + "/status/" + job.job_id)).json()
      if (item.status === "completed") return
      if (item.status !== "downloading") throw new Error("Check the download in LM Studio.")
      update({ message: "Downloading", percent: percent(item.downloaded_bytes, item.total_size_bytes) })
    }
    return
  }
  if (!response.body) throw new Error("Ollama returned no progress.")
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ""
  try {
    for (;;) {
      const chunk = await reader.read()
      buffer += decoder.decode(chunk.value, { stream: !chunk.done })
      if (buffer.length > 1048576) throw new Error("Invalid Ollama response.")
      const lines = buffer.split("\n")
      buffer = chunk.done ? "" : (lines.pop() ?? "")
      for (const line of lines) {
        if (!line.trim()) continue
        const item = JSON.parse(line)
        if (item.error) throw new Error(String(item.error).slice(0, 180))
        if (item.status === "success") return
        update({
          message: String(item.status ?? "Downloading").slice(0, 80),
          percent: percent(item.completed, item.total),
        })
      }
      if (chunk.done) throw new Error("Ollama stopped before the download finished.")
    }
  } finally {
    await reader.cancel().catch(() => undefined)
  }
}

const jobs = new Map<number, { abort: AbortController; state: Progress & { active: boolean } }>()
export function localDownload(
  window: { id: number; once(event: "destroyed", fn: () => void): unknown },
  action: "start" | "poll" | "stop",
  engine: Engine,
  model: string,
) {
  const id = window.id
  const current = jobs.get(id)
  if (action === "stop") current?.abort.abort()
  if (action !== "start" || current?.state.active) return current?.state ?? { active: false, message: "", percent: -1 }
  if (!current)
    window.once("destroyed", () => {
      jobs.get(id)?.abort.abort()
      jobs.delete(id)
    })
  const job = { abort: new AbortController(), state: { active: true, message: "Starting download…", percent: -1 } }
  jobs.set(id, job)
  const progress = (value: Progress) => {
    job.state = { active: true, ...value }
  }
  void downloadModel(engine, model, job.abort.signal, progress).then(
    () => {
      job.state = { active: false, message: "Downloaded. Models refresh within 30 seconds.", percent: 100 }
    },
    (error: unknown) => {
      job.state = {
        active: false,
        message: job.abort.signal.aborted ? "Stopped" : error instanceof Error ? error.message : "Download failed",
        percent: -1,
      }
    },
  )
  return job.state
}
