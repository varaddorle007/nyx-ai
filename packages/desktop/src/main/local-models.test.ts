import { expect, test } from "bun:test"
import { downloadModel } from "./local-models"

test("Ollama downloads only from the local service and handles split progress messages", async () => {
  const progress: number[] = []
  await downloadModel(
    "ollama",
    "qwen3:0.6b",
    new AbortController().signal,
    (p) => progress.push(p.percent),
    async (url, init) => {
      expect(url).toBe("http://127.0.0.1:11434/api/pull")
      expect(init.redirect).toBe("error")
      expect(JSON.parse(String(init.body))).toEqual({ model: "qwen3:0.6b", stream: true })
      return new Response(
        new ReadableStream({
          start(controller) {
            for (const part of ['{"status":"pulling","tot', 'al":100,"completed":30}\n{"sta', 'tus":"success"}'])
              controller.enqueue(new TextEncoder().encode(part))
            controller.close()
          },
        }),
      )
    },
  )
  expect(progress).toEqual([30])
})

test("LM Studio handles existing models and fresh jobs", async () => {
  const signal = new AbortController().signal
  const model = "ibm/granite-4-micro"
  await downloadModel(
    "lmstudio",
    model,
    signal,
    () => {},
    async () => Response.json({ status: "already_downloaded" }),
  )
  const calls: string[] = []
  await downloadModel(
    "lmstudio",
    model,
    signal,
    () => {},
    async (url, init) => {
      calls.push(url)
      if (init.method === "POST") {
        expect(JSON.parse(String(init.body))).toEqual({ model })
        return Response.json({ status: "downloading", job_id: "job_1" })
      }
      return Response.json({ status: "completed" })
    },
  )
  expect(calls).toEqual([
    "http://127.0.0.1:1234/api/v1/models/download",
    "http://127.0.0.1:1234/api/v1/models/download/status/job_1",
  ])
})

test("rejects remote registries, traversal, server errors and incomplete pulls", async () => {
  const pull = (id: string, body: string) =>
    downloadModel(
      "ollama",
      id,
      new AbortController().signal,
      () => {},
      async () => new Response(body),
    )
  for (const id of ["../model", "evil.test/model", "http://evil.test/repo", ""])
    await expect(pull(id, '{"status":"success"}')).rejects.toThrow("model name")
  await expect(pull("m", '{"error":"no disk space"}')).rejects.toThrow("no disk space")
  await expect(pull("m", '{"status":"loading"}')).rejects.toThrow("stopped")
})
