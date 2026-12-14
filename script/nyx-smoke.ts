import assert from "node:assert/strict"
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"

/** Exercise the built backend with an isolated profile, without spending credits or touching real sessions. */
export async function checkBackend(binary: string) {
  const home = await mkdtemp(path.join(tmpdir(), "nyx-smoke-"))
  const config = path.join(home, "config")
  const shell = process.platform === "win32" ? "powershell.exe" : "/bin/sh"
  const password = crypto.randomUUID()
  const local = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(request) {
      if (new URL(request.url).pathname !== "/v1/models" || request.headers.has("authorization"))
        return new Response(null, { status: 404 })
      return Response.json({ data: [{ id: "local-smoke", supports_tools: true }] })
    },
  })
  const probe = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response() })
  const port = probe.port
  await probe.stop(true)
  let child: ReturnType<typeof Bun.spawn> | undefined
  try {
    const folder = path.join(config, "nyx-v2")
    await mkdir(folder, { recursive: true })
    await writeFile(path.join(folder, "opencode.jsonc"), JSON.stringify({ shell }))
    child = Bun.spawn([binary, "serve", "--hostname", "127.0.0.1", "--port", String(port)], {
      cwd: home,
      env: {
        ...process.env,
        HOME: home,
        USERPROFILE: home,
        XDG_CONFIG_HOME: config,
        XDG_STATE_HOME: path.join(home, "state"),
        XDG_DATA_HOME: path.join(home, "data"),
        XDG_CACHE_HOME: path.join(home, "cache"),
        OPENCODE_PASSWORD: password,
        NYX_SITE_API_BASE_URL: local.url.origin,
      },
      stdout: "ignore",
      stderr: "inherit",
    })
    const api = async (route: string, patch?: object) => {
      const response = await fetch("http://127.0.0.1:" + port + "/api/" + route, {
        method: patch ? "PATCH" : "GET",
        headers: {
          Authorization: "Basic " + btoa("opencode:" + password),
          "Content-Type": "application/json",
        },
        body: patch ? JSON.stringify(patch) : undefined,
        redirect: "error",
        signal: AbortSignal.timeout(5000),
      })
      if (!response.ok) throw new Error(route + " failed with " + response.status)
      if (response.status !== 204) return response.json()
    }
    const wait = async (name: string, ready: () => Promise<boolean>) => {
      const deadline = Date.now() + 30000
      while (Date.now() < deadline) {
        if (child?.exitCode != null) throw new Error("NYX backend exited early")
        if (await ready()) return
        await Bun.sleep(200)
      }
      throw new Error("Timed out waiting for " + name)
    }
    await wait("server startup", () => api("config").then(Array.isArray, () => false))
    assert.equal((await api("media/connection")).connected, false)
    for (const connected of [true, false]) {
      await api("experimental/config", { localModelURL: connected ? local.url.origin + "/v1" : null })
      await wait("model catalog update", async () => {
        const models = await api("model")
        return (
          models.data.some(
            (item: { providerID: string; id: string }) => item.providerID === "nyx-local" && item.id === "local-smoke",
          ) === connected
        )
      })
      const entries = await api("config")
      assert(entries.some((entry: { info?: { shell?: string } }) => entry.info?.shell === shell))
    }
    console.log(
      "NYX backend passed startup, signed-out account, model discovery, disconnect and shell persistence checks",
    )
  } finally {
    child?.kill()
    if (child) await child.exited
    await local.stop(true)
    await rm(home, { recursive: true, force: true, maxRetries: 5 })
  }
}

if (import.meta.main) await checkBackend(path.resolve(process.argv[2]))
