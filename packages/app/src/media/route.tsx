import { Icon } from "@opencode/ui/icon"
import { A } from "@solidjs/router"
import { createEffect, onCleanup, Show } from "solid-js"
import { createStore } from "solid-js/store"
import { useLanguage } from "@/runtime/i18n/language"
import { usePlatform } from "@/runtime/platform/platform"
import { ServerConnection, useServers } from "@/runtime/server/registry"
import { authTokenFromCredentials } from "@/runtime/server/api"
import { canGenerateMedia, readMediaConnection } from "./status"

type MediaKind = "images" | "videos"

export function MediaPage(props: { kind: MediaKind }) {
  const language = useLanguage()
  const platform = usePlatform()
  const servers = useServers()
  const [state, setState] = createStore({ prompt: "", busy: false, error: "", url: "", mime: "", connected: false, connecting: false, checked: false, pending: false, mediaEnabled: undefined as boolean | undefined, credits: undefined as number | undefined, costs: undefined as { image: number; video: number } | undefined })
  let controller: AbortController | undefined
  let objectURL: string | undefined
  let refreshTimer: number | undefined
  let disposed = false

  onCleanup(() => {
    disposed = true
    controller?.abort()
    if (refreshTimer !== undefined) window.clearTimeout(refreshTimer)
    if (objectURL) URL.revokeObjectURL(objectURL)
  })

  const image = () => props.kind === "images"
  const title = () => language.t(image() ? "media.images.title" : "media.videos.title")
  const cost = () => image() ? state.costs?.image : state.costs?.video
  const insufficient = () => state.credits !== undefined && cost() !== undefined && state.credits < cost()!
  const canGenerate = () => canGenerateMedia({ prompt: state.prompt, connected: state.connected, enabled: state.mediaEnabled, busy: state.busy, credits: state.credits, cost: cost() })
  const acceptedTypes = () => (image() ? ["image/png", "image/jpeg", "image/webp"] : ["video/mp4", "video/webm"])
  const request = (path: string, method: string, body?: object, signal?: AbortSignal) => {
    const local = servers.list.find(ServerConnection.builtin)
    if (platform.platform !== "desktop" || !local) return undefined
    return (platform.fetch ?? fetch)(new URL(path, local.http.url), {
      method,
      headers: {
        ...(body ? { "Content-Type": "application/json" } : {}),
        ...(local.http.password
          ? { Authorization: `Basic ${authTokenFromCredentials({ password: local.http.password })}` }
          : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      cache: "no-store",
      credentials: "omit",
      redirect: "error",
      referrerPolicy: "no-referrer",
      signal,
    })
  }
  const refresh = async () => {
    if (refreshTimer !== undefined) window.clearTimeout(refreshTimer)
    try {
      const response = await request("/api/media/connection", "GET")
      if (!response?.ok) throw new Error("Connection unavailable")
      const body: unknown = await response.json()
      if (disposed) return
      const status = readMediaConnection(body)
      if (!status) throw new Error("Invalid connection status")
      setState({ connected: status.connected, pending: status.pending, checked: true, mediaEnabled: status.enabled, credits: status.credits, costs: status.costs })
      if (status.error) setState("error", status.error)
      if (status.pending) refreshTimer = window.setTimeout(() => void refresh(), 3_000)
    } catch {
      if (disposed) return
      setState({ checked: true, mediaEnabled: undefined })
    }
  }
  createEffect(() => {
    if (state.checked || platform.platform !== "desktop" || !servers.list.find(ServerConnection.builtin)) return
    setState("checked", true)
    void refresh()
  })
  const connect = async () => {
    if (state.connecting) return
    setState({ connecting: true, error: "" })
    try {
      const response = await request("/api/media/connection", "PUT", { action: "sign-in" })
      if (!response) throw new Error("No local server")
      const body: unknown = await response.json()
      if (!response.ok || typeof body !== "object" || !body || !("url" in body) || typeof body.url !== "string") throw new Error("Sign-in unavailable")
      platform.openExternal(body.url)
      await refresh()
    } catch {
      setState("error", language.t("media.connection.error"))
    } finally {
      setState("connecting", false)
    }
  }
  const generate = async (event: SubmitEvent) => {
    event.preventDefault()
    const prompt = state.prompt.trim()
    if (!canGenerate()) return
    const local = servers.list.find(ServerConnection.builtin)
    if (platform.platform !== "desktop" || !local) {
      setState("error", language.t("media.desktopOnly"))
      return
    }

    const next = new AbortController()
    controller = next
    setState({ busy: true, error: "" })
    try {
      const response = await (platform.fetch ?? fetch)(new URL(`/api/media/${props.kind}`, local.http.url), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: acceptedTypes().join(","),
          ...(local.http.password
            ? {
                Authorization: `Basic ${authTokenFromCredentials({ password: local.http.password })}`,
              }
            : {}),
        },
        body: JSON.stringify({ prompt }),
        cache: "no-store",
        credentials: "omit",
        redirect: "error",
        referrerPolicy: "no-referrer",
        signal: next.signal,
      })
      if (!response.ok) {
        const body: unknown = await response.json().catch(() => undefined)
        const message =
          typeof body === "object" && body !== null && "error" in body && typeof body.error === "string"
            ? body.error.slice(0, 180)
            : language.t("media.error.request")
        setState("error", message)
        if (response.status === 402 || response.status === 429) void refresh()
        return
      }

      const blob = await response.blob()
      if (!acceptedTypes().includes(blob.type) || !blob.size) {
        setState("error", language.t("media.error.invalidFile"))
        return
      }
      const nextURL = URL.createObjectURL(blob)
      if (objectURL) URL.revokeObjectURL(objectURL)
      objectURL = nextURL
      setState("url", nextURL)
      setState("mime", blob.type)
      void refresh()
    } catch (cause) {
      if (cause instanceof Error && cause.name === "AbortError") return
      setState("error", language.t("media.error.request"))
    } finally {
      if (controller === next) controller = undefined
      setState("busy", false)
    }
  }
  const cancel = () => controller?.abort()

  return (
    <div data-nyx-surface="panel" class="mx-[var(--shell-inline-inset,8px)] mb-[var(--shell-bottom-inset,8px)] mt-[var(--shell-top-inset,8px)] flex min-h-0 flex-1 self-stretch flex-col overflow-y-auto rounded-[10px] bg-v2-background-bg-base p-5 shadow-[var(--v2-elevation-raised)] md:p-8">
      <div class="mx-auto flex w-full max-w-5xl flex-col gap-7">
        <header class="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 class="text-2xl font-semibold text-v2-text-text-base">{title()}</h1>
            <p class="mt-1 text-sm text-v2-text-text-muted">
              {language.t(image() ? "media.images.description" : "media.videos.description")}
            </p>
          </div>
          <nav aria-label={title()} class="flex gap-1 rounded-[9px] border border-v2-border-border-muted bg-v2-background-bg-layer-02 p-1">
            <A href="/media/images" aria-current={image() ? "page" : undefined} class="rounded-[7px] px-3 py-1.5 text-sm text-v2-text-text-muted transition-colors hover:text-v2-text-text-base" activeClass="bg-v2-background-bg-layer-03 text-v2-text-text-base">
              {language.t("media.images.title")}
            </A>
            <A href="/media/videos" aria-current={!image() ? "page" : undefined} class="rounded-[7px] px-3 py-1.5 text-sm text-v2-text-text-muted transition-colors hover:text-v2-text-text-base" activeClass="bg-v2-background-bg-layer-03 text-v2-text-text-base">
              {language.t("media.videos.title")}
            </A>
          </nav>
        </header>

        <div class="grid gap-6 lg:grid-cols-[minmax(260px,340px)_minmax(0,1fr)]">
          <div class="flex h-fit flex-col gap-4">
          <Show when={platform.platform === "desktop"}>
            <div class="flex flex-col gap-3 rounded-[12px] border border-v2-border-border-muted bg-v2-background-bg-layer-02 p-4">
              <div class="flex items-center justify-between gap-3">
                <span class="text-sm font-medium text-v2-text-text-base">{language.t("media.connection.title")}</span>
                <Show when={state.connected}>
                  <span role="status" class="text-xs text-green-400">{language.t("media.connection.connected")}</span>
                </Show>
              </div>
              <Show when={state.connected} fallback={<>
                <p class="text-xs text-v2-text-text-muted">{language.t(state.pending ? "media.connection.pending" : "media.connection.signInHelp")}</p>
                <button type="button" disabled={state.connecting} onClick={() => void connect()} class="self-end rounded-[8px] bg-v2-background-bg-layer-03 px-4 py-2 text-sm font-medium text-v2-text-text-base disabled:opacity-45">{language.t("media.connection.signIn")}</button>
              </>}>
                <p class="text-xs text-v2-text-text-muted">{language.t("media.connection.accountManaged")}</p>
              </Show>
              <Show when={state.connected && state.mediaEnabled !== true}>
                <p role="status" class="text-xs text-v2-text-text-muted">{language.t(state.mediaEnabled === false ? "media.service.disabled" : "media.service.unavailable")}</p>
                <button type="button" onClick={() => void refresh()} class="self-start rounded-[8px] px-2 py-1 text-xs text-v2-text-text-base hover:bg-v2-overlay-simple-overlay-hover">{language.t("media.service.retry")}</button>
              </Show>
            </div>
          </Show>
          <form onSubmit={generate} class="flex h-fit flex-col gap-4 rounded-[12px] border border-v2-border-border-muted bg-v2-background-bg-layer-02 p-4">
            <label for="nyx-media-prompt" class="text-sm font-medium text-v2-text-text-base">{language.t("media.prompt.label")}</label>
            <Show when={cost() !== undefined}>
              <p class="text-xs text-v2-text-text-muted">{language.t("media.cost", { cost: cost()!.toLocaleString() })} <Show when={state.credits !== undefined}>{language.t("media.balance", { credits: state.credits!.toLocaleString() })}</Show></p>
            </Show>
            <Show when={insufficient()}><p role="status" class="text-xs text-v2-text-text-muted">{language.t("media.insufficient")}</p></Show>
            <textarea
              id="nyx-media-prompt"
              value={state.prompt}
              onInput={(event) => setState("prompt", event.currentTarget.value)}
              placeholder={language.t("media.prompt.placeholder")}
              maxLength={1_000}
              rows={7}
              class="min-h-40 resize-y rounded-[8px] border border-v2-border-border-muted bg-v2-background-bg-base p-3 text-sm text-v2-text-text-base outline-none placeholder:text-v2-text-text-faint focus-visible:ring-2 focus-visible:ring-v2-border-border-focus"
            />
            <div class="flex items-center justify-between gap-3">
              <span class="text-xs text-v2-text-text-faint">{state.prompt.length}/1,000</span>
              <div class="flex items-center gap-2">
                <Show when={state.busy}>
                  <button type="button" onClick={cancel} class="rounded-[8px] px-3 py-2 text-sm font-medium text-v2-text-text-muted transition-colors hover:bg-v2-overlay-simple-overlay-hover hover:text-v2-text-text-base focus-visible:ring-2 focus-visible:ring-v2-border-border-focus">
                    {language.t("media.cancel")}
                  </button>
                </Show>
                <button type="submit" disabled={!canGenerate()} class="rounded-[8px] bg-v2-background-bg-layer-03 px-4 py-2 text-sm font-medium text-v2-text-text-base transition-opacity hover:opacity-80 focus-visible:ring-2 focus-visible:ring-v2-border-border-focus disabled:cursor-not-allowed disabled:opacity-45">
                  {language.t(state.busy ? "media.generating" : "media.generate")}
                </button>
              </div>
            </div>
            <Show when={state.busy}>
              <p role="status" aria-live="polite" class="flex items-center gap-2 text-xs text-v2-text-text-muted">
                <span aria-hidden="true" class="size-3.5 animate-spin rounded-full border-2 border-v2-border-border-muted border-t-v2-text-text-base motion-reduce:animate-none" />
                {language.t(image() ? "media.images.progress" : "media.videos.progress")}
              </p>
            </Show>
            <Show when={state.error}>
              <p role="alert" class="text-sm text-red-400">{state.error}</p>
            </Show>
            <Show when={platform.platform !== "desktop"}>
              <p class="text-xs text-v2-text-text-muted">{language.t("media.desktopOnly")}</p>
            </Show>
          </form>
          </div>

          <section aria-label={title()} aria-busy={state.busy} class="flex min-h-[360px] flex-col overflow-hidden rounded-[12px] border border-v2-border-border-muted bg-v2-background-bg-layer-02">
            <Show
              when={state.url}
              fallback={
                <div class="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center text-v2-text-text-faint">
                  <Icon name="photo" size="large" />
                  <span class="text-sm">{language.t("media.preview.empty")}</span>
                </div>
              }
            >
              <div class="flex min-h-0 flex-1 items-center justify-center bg-v2-background-bg-base p-3">
                <Show when={image()} fallback={<video src={state.url} controls playsinline class="max-h-[64vh] max-w-full rounded-[8px]" />}>
                  <img src={state.url} alt={state.prompt} class="max-h-[64vh] max-w-full rounded-[8px] object-contain" />
                </Show>
              </div>
              <div class="flex justify-end border-t border-v2-border-border-muted p-3">
                <a href={state.url} download={`nyx-${image() ? "image" : "video"}.${state.mime === "image/jpeg" ? "jpg" : state.mime === "image/webp" ? "webp" : state.mime === "video/webm" ? "webm" : image() ? "png" : "mp4"}`} class="rounded-[8px] bg-v2-background-bg-layer-03 px-4 py-2 text-sm font-medium text-v2-text-text-base hover:opacity-80">
                  {language.t("media.download")}
                </a>
              </div>
            </Show>
          </section>
        </div>
      </div>
    </div>
  )
}
