import { Popover } from "@kobalte/core/popover"
import { useQuery } from "@tanstack/solid-query"
import { Icon } from "@opencode/ui/icon"
import { createMemo, createSignal, Show } from "solid-js"
import { usePlatform } from "@/runtime/platform/platform"
import { authTokenFromCredentials } from "@/runtime/server/api"
import { ServerConnection, useServers } from "@/runtime/server/registry"
import { useSettingsSurface } from "@/settings/surface"
import { useLanguage } from "@/runtime/i18n/language"

type Account = { name: string; email: string | null; plan: string; credits: number }
type Status = { connected: boolean; pending?: boolean; error?: string; account?: Account; billingURL?: string }

export function AccountControls(props: { compact?: boolean }) {
  const platform = usePlatform()
  const servers = useServers()
  const settings = useSettingsSurface()
  const language = useLanguage()
  const [error, setError] = createSignal("")
  const [connecting, setConnecting] = createSignal(false)
  const local = () => servers.list.find(ServerConnection.builtin)
  const request = (method: string, body?: object) => {
    const server = local()
    if (!server) throw new Error("Local server unavailable")
    return (platform.fetch ?? fetch)(new URL("/api/media/connection", server.http.url), {
      method,
      headers: { ...(server.http.password ? { Authorization: `Basic ${authTokenFromCredentials({ password: server.http.password })}` } : {}), ...(body ? { "Content-Type": "application/json" } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}), cache: "no-store", credentials: "omit", redirect: "error", referrerPolicy: "no-referrer",
    })
  }
  const query = useQuery(() => ({
    queryKey: ["nyx-account", local()?.http.url],
    enabled: platform.platform === "desktop" && !!local(),
    refetchInterval: (query) => query.state.data?.pending ? 3_000 : 60_000,
    refetchOnWindowFocus: true,
    queryFn: async (): Promise<Status> => {
      const response = await request("GET")
      if (!response.ok) throw new Error("Account unavailable")
      return response.json()
    },
  }))
  const signIn = async () => {
    setConnecting(true)
    setError("")
    try {
      const response = await request("PUT", { action: "sign-in" })
      const result: unknown = await response.json()
      if (!response.ok || typeof result !== "object" || !result || !("url" in result) || typeof result.url !== "string") throw new Error("Could not start sign-in.")
      platform.openExternal(result.url)
      await query.refetch()
    } catch {
      setError("Could not open NYX sign-in. Please try again.")
    } finally {
      setConnecting(false)
    }
  }
  const signOut = async () => {
    setConnecting(true)
    setError("")
    try {
      const response = await request("DELETE")
      if (!response.ok) throw new Error("Could not disconnect")
      await query.refetch()
    } catch {
      setError("Could not disconnect. Please try again.")
    } finally {
      setConnecting(false)
    }
  }
  const account = () => query.data?.account
  const name = () => account()?.name || (query.data?.connected ? "NYX account" : "Connect NYX account")
  const initials = createMemo(() => account()?.name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("") || "N")
  const balance = () => account() ? `${account()!.credits.toLocaleString()} credits` : query.isFetching ? "Loading credits…" : "Credits unavailable"
  const menu = "z-50 w-64 rounded-xl border border-v2-border-border-muted bg-v2-background-bg-base p-2 text-v2-text-text-base shadow-[var(--v2-elevation-floating)] outline-none"
  const item = "flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-v2-overlay-simple-overlay-hover focus-visible:outline-2 focus-visible:outline-v2-border-border-focus"
  return (
    <div class="flex flex-col gap-1">
      <Popover placement={props.compact ? "right-end" : "top-start"} gutter={8} onOpenChange={(open) => { if (open) void query.refetch() }}>
        <Popover.Trigger aria-label="Credits and usage" class="flex h-9 w-full items-center gap-2 rounded-lg px-2 text-left text-sm text-v2-text-text-muted hover:bg-v2-overlay-simple-overlay-hover focus-visible:outline-2 focus-visible:outline-v2-border-border-focus">
          <span aria-hidden="true" class="flex size-6 shrink-0 items-center justify-center rounded-full border-2 border-current text-xs">◈</span>
          <Show when={!props.compact}><span class="min-w-0 truncate">{balance()}</span></Show>
        </Popover.Trigger>
        <Popover.Portal><Popover.Content class={menu}>
          <div class="border-b border-v2-border-border-muted px-3 pb-3 pt-2 text-sm text-v2-text-text-muted">Usage source: {account() ? `NYX ${account()!.plan} plan` : "NYX account"}</div>
          <div class="flex items-center justify-between gap-4 px-3 py-4 text-sm"><span>Credits</span><span>{balance()}</span></div>
          <Show when={!account()}><p class="px-3 pb-3 text-xs text-v2-text-text-muted">{query.data?.pending ? "Finish sign-in in your browser." : query.data?.connected ? "Could not load your balance. Try again later." : "Sign in to your NYX website account to see your balance."}</p></Show>
          <Show when={query.data?.billingURL} fallback={<button type="button" disabled={connecting()} class={`${item} border-t border-v2-border-border-muted`} onClick={() => void signIn()}>Sign in to NYX</button>}>
            {(url) => <button type="button" class={`${item} border-t border-v2-border-border-muted`} onClick={() => platform.openExternal(url())}>Manage usage</button>}
          </Show>
        </Popover.Content></Popover.Portal>
      </Popover>
      <Popover placement={props.compact ? "right-end" : "top-start"} gutter={8} onOpenChange={(open) => { if (open) void query.refetch() }}>
        <Popover.Trigger aria-label="Account menu" class="flex h-10 w-full items-center gap-2 rounded-lg px-2 text-left text-sm text-v2-text-text-muted hover:bg-v2-overlay-simple-overlay-hover focus-visible:outline-2 focus-visible:outline-v2-border-border-focus">
          <span class="flex size-7 shrink-0 items-center justify-center rounded-full bg-[#ef9385] text-xs font-medium text-white">{initials()}</span>
          <Show when={!props.compact}><span class="min-w-0 flex-1 truncate">{name()}</span><Icon name="chevron-down" size="small" /></Show>
        </Popover.Trigger>
        <Popover.Portal><Popover.Content class={menu}>
          <div class="flex items-center gap-3 border-b border-v2-border-border-muted px-3 py-3"><span class="flex size-9 shrink-0 items-center justify-center rounded-full bg-[#ef9385] text-sm text-white">{initials()}</span><div class="min-w-0"><div class="truncate text-sm">{name()}</div><div class="truncate text-xs text-v2-text-text-muted">{account()?.email || (account() ? `${account()!.plan} plan` : "NYX website connection")}</div></div></div>
          <Show when={query.data?.pending}><p class="px-3 py-2 text-xs text-v2-text-text-muted">Finish sign-in in your browser.</p></Show>
          <Show when={error() || query.data?.error}><p role="alert" class="px-3 py-2 text-xs text-v2-text-text-muted">{error() || query.data?.error}</p></Show>
          <button type="button" class={item} onClick={() => settings.open("appearance")}><Icon name="appearance" size="small" />{language.t("nyx.account.personalization")}</button>
          <button type="button" class={item} onClick={() => settings.open("models")}><Icon name="models" size="small" />{language.t("nyx.account.models")}</button>
          <button type="button" class={item} onClick={() => settings.open("providers")}><Icon name="providers" size="small" />{language.t("nyx.account.providers")}</button>
          <button type="button" class={item} onClick={() => settings.open("shortcuts")}><Icon name="keyboard" size="small" />{language.t("settings.tab.shortcuts")}</button>
          <button type="button" class={item} onClick={() => settings.open()}><Icon name="settings-gear" size="small" />{language.t("sidebar.settings")}</button>
          <Show when={query.data?.connected} fallback={<button type="button" class={item} disabled={connecting()} onClick={() => void signIn()}>Sign in to NYX</button>}>
            <button type="button" class={item} disabled={connecting()} onClick={() => void signOut()}>Sign out of NYX Desktop</button>
          </Show>
        </Popover.Content></Popover.Portal>
      </Popover>
    </div>
  )
}
