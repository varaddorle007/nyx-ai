import { Button } from "@opencode/ui/button"
import { createSignal, onCleanup, onMount, Show } from "solid-js"
import { useLanguage } from "@/runtime/i18n/language"
import { usePlatform } from "@/runtime/platform/platform"
import { useServerSDK } from "@/runtime/server/client"
import { ServerConnection } from "@/runtime/server/registry"
import { isLocalProvider } from "./model-maker"

export function LocalModels(props: { models: { provider: { id: string } }[] }) {
  const sdk = useServerSDK()
  const platform = usePlatform()
  const language = useLanguage()
  const [engine, setEngine] = createSignal<"ollama" | "lmstudio">("ollama")
  const [model, setModel] = createSignal("")
  const [endpoint, setEndpoint] = createSignal("")
  const [saved, setSaved] = createSignal("")
  const [saving, setSaving] = createSignal(false)
  const [message, setMessage] = createSignal("")
  const [job, setJob] = createSignal({ active: false, message: "", percent: -1 })
  const count = () => props.models.filter((item) => isLocalProvider(item.provider.id)).length
  const local = () => ServerConnection.local(sdk.server)
  let timer: ReturnType<typeof setTimeout> | undefined
  let disposed = false
  let revision = 0

  async function download(action: "start" | "poll" | "stop") {
    if (!platform.localModel || !local()) return
    clearTimeout(timer)
    const id = ++revision
    if (action === "start") setJob({ active: true, message: "Starting…", percent: -1 })
    const next = await platform.localModel(action, engine(), model().trim()).catch(() => ({
      active: false,
      message: language.t("common.requestFailed"),
      percent: -1,
    }))
    if (id !== revision || disposed) return
    setJob(next)
    if (next.active) timer = setTimeout(() => void download("poll"), 750)
  }

  onMount(async () => {
    void download("poll")
    const entries = await sdk.api.config.get().catch(() => [])
    for (const entry of entries) {
      if (entry.type === "directory") break
      if (entry.type === "document" && entry.info.localModelURL) setSaved(entry.info.localModelURL)
    }
    if (!endpoint()) setEndpoint(saved())
  })
  onCleanup(() => {
    disposed = true
    clearTimeout(timer)
  })

  async function save(remove = false) {
    const value = endpoint().trim().replace(/\/+$/, "")
    const url = value.endsWith("/v1") ? value : value + "/v1"
    if (
      !remove &&
      (!URL.canParse(url) || !/^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::[1-9]\d{0,4})?\/v1$/.test(url))
    ) {
      setMessage(language.t("localModels.invalid"))
      return
    }
    setSaving(true)
    try {
      await sdk.api.config.update({ localModelURL: remove ? null : url })
      setSaved(remove ? "" : url)
      setEndpoint(saved())
      setMessage(language.t(remove ? "localModels.removed" : "localModels.saved"))
    } catch {
      setMessage(language.t("common.requestFailed"))
    } finally {
      setSaving(false)
    }
  }

  return (
    <details class="nyx-local-models">
      <summary>
        {language.t("localModels.title")} · {count()}
      </summary>
      <div class="flex flex-col gap-3 pt-3">
        <p>{language.t("localModels.hint")}</p>
        <div class="flex flex-wrap gap-2">
          <Button variant="neutral" onClick={() => platform.openExternal("https://ollama.com/download")}>
            Ollama ↗
          </Button>
          <Button variant="neutral" onClick={() => platform.openExternal("https://lmstudio.ai/download")}>
            LM Studio ↗
          </Button>
        </div>
        <Show when={local() && platform.localModel}>
          <div class="flex flex-wrap gap-2">
            <select
              aria-label="Model service"
              disabled={job().active}
              value={engine()}
              onChange={(e) => setEngine(e.currentTarget.value === "ollama" ? "ollama" : "lmstudio")}
            >
              <option value="ollama">Ollama</option>
              <option value="lmstudio">LM Studio</option>
            </select>
            <input
              aria-label="Model name"
              disabled={job().active}
              value={model()}
              onInput={(e) => setModel(e.currentTarget.value)}
              placeholder={engine() === "ollama" ? "qwen3:0.6b" : "ibm/granite-4-micro"}
            />
            <Show
              when={job().active}
              fallback={
                <Button variant="neutral" disabled={!model().trim()} onClick={() => void download("start")}>
                  {language.t("localModels.download")}
                </Button>
              }
            >
              <Button variant="neutral" onClick={() => void download("stop")}>
                {engine() === "ollama" ? "Stop" : "Stop tracking"}
              </Button>
            </Show>
          </div>
          <Show when={job().message}>
            <p role="status">
              {job().message} {job().active && job().percent >= 0 ? job().percent + "%" : ""}
            </p>
          </Show>
          <Show when={job().active && job().percent >= 0}>
            <progress class="w-full" value={job().percent} max="100" />
          </Show>
          <p>{language.t("localModels.disk")}</p>
        </Show>
        <div class="flex flex-wrap gap-2">
          <input
            aria-label="Local OpenAI-compatible API URL"
            value={endpoint()}
            onInput={(e) => setEndpoint(e.currentTarget.value)}
            placeholder="http://127.0.0.1:8080/v1"
          />
          <Button variant="neutral" disabled={saving() || !endpoint().trim()} onClick={() => void save()}>
            {language.t("common.save")}
          </Button>
          <Show when={saved()}>
            <Button variant="neutral" disabled={saving()} onClick={() => void save(true)}>
              {language.t("localModels.remove")}
            </Button>
          </Show>
        </div>
        <p role="status">{message() || language.t("localModels.endpoint")}</p>
      </div>
    </details>
  )
}
