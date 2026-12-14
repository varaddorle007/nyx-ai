import { createMemo, createSignal, createUniqueId, For, Show } from "solid-js"
import { createQuery } from "@tanstack/solid-query"
import { Icon } from "@opencode/ui/icon"
import { useExtension, type MountedSession, type SessionScreen } from "../sdk"
import { current, useShared } from "./context"

export default function NewTab(props: { session: MountedSession; screen: SessionScreen }) {
  const ctx = useExtension()
  const shared = useShared()
  const [value, setValue] = createSignal("")
  const searchID = `nyx-new-tab-search-${createUniqueId()}`
  const query = createMemo(() => value().trim())
  const browser = () => current(shared.browser())
  const address = createMemo(() => {
    const text = query()
    if (!/^https?:\/\//i.test(text)) return undefined
    const url = URL.parse(text)
    return url && (url.protocol === "https:" || url.protocol === "http:") ? url.href : undefined
  })
  const search = createQuery(() => ({
    queryKey: [ctx.id, props.session.server.id, "new-tab-search", props.screen.file.root, query()],
    enabled: props.session.server.connected && !!query() && !address(),
    queryFn: ({ signal }) => props.screen.file.search(query(), { limit: 30, signal }),
  }))
  const openUrl = () => {
    const url = address()
    const pane = browser()
    if (url && pane?.canOpen(props.session, url)) pane.open(props.session, url)
  }
  const tile = "flex min-h-28 flex-col items-start justify-between gap-4 rounded-2xl bg-v2-background-bg-layer-03 p-4 text-left text-sm text-v2-text-text-base hover:bg-v2-overlay-simple-overlay-hover focus-visible:outline-2 focus-visible:outline-v2-border-border-focus"
  return (
    <div class="flex h-full min-h-0 flex-col overflow-auto px-6 py-10">
      <div class="mx-auto flex w-full max-w-md flex-col gap-8 pt-8">
        <div>
          <label class="sr-only" for={searchID}>{ctx.t("launcher.search")}</label>
          <div class="flex items-center gap-3 rounded-full bg-v2-background-bg-layer-03 px-4 py-3">
            <Icon name="magnifying-glass" size="small" />
            <input id={searchID} class="min-w-0 flex-1 bg-transparent text-sm text-v2-text-text-base outline-none" placeholder={ctx.t("launcher.search")} value={value()} onInput={(event) => setValue(event.currentTarget.value)} onKeyDown={(event) => {
              if (event.key !== "Enter") return
              if (address()) return openUrl()
              const first = search.data?.[0]
              if (first) shared.open(props.session, first)
            }} />
          </div>
          <Show when={address()}>
            <button type="button" disabled={!browser()?.canOpen(props.session, address())} class="mt-2 w-full truncate rounded-lg px-3 py-2 text-left text-sm hover:bg-v2-overlay-simple-overlay-hover disabled:opacity-50" onClick={openUrl}>{address()}</button>
          </Show>
          <Show when={query() && !address()}>
            <div class="mt-2 max-h-52 overflow-auto" aria-label={ctx.t("launcher.search")}>
              <For each={search.data}>{(path) => <button type="button" class="block w-full truncate rounded-lg px-3 py-2 text-left text-sm hover:bg-v2-overlay-simple-overlay-hover" onClick={() => shared.open(props.session, path)}>{path}</button>}</For>
              <Show when={!search.isFetching && search.data?.length === 0}><p class="px-3 py-2 text-sm text-v2-text-text-muted">{ctx.t("launcher.empty")}</p></Show>
            </div>
          </Show>
        </div>
        <div><p class="mb-4 text-sm text-v2-text-text-muted">{ctx.t("launcher.open")}</p>
          <div class="grid grid-cols-2 gap-3">
            <button type="button" class={tile} onClick={() => ctx.layout.open("file:open", props.session)}><Icon name="folder" /><span>{ctx.t("launcher.files")}</span></button>
            <button type="button" class={tile} onClick={() => ctx.layout.open("terminal:main", props.session)}><Icon name="terminal" /><span>{ctx.t("launcher.terminal")}</span></button>
            <Show when={browser()?.canOpen(props.session, "about:blank")}><button type="button" class={tile} onClick={() => browser()?.open(props.session, "about:blank")}><Icon name="globe" /><span>{ctx.t("launcher.browser")}</span></button></Show>
          </div>
        </div>
      </div>
    </div>
  )
}
