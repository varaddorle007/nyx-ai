import type { SessionInfo } from "@opencode/client/promise"
import { useNavigate } from "@solidjs/router"
import { skipToken, useQuery, useQueryClient } from "@tanstack/solid-query"
import { Icon } from "@opencode/ui/icon"
import { IconButton } from "@opencode/ui/icon-button"
import { Tooltip } from "@opencode/ui/tooltip"
import { displayName } from "@opencode/ui/project-avatar"
import { createEffect, createMemo, For, onCleanup, onMount, Show } from "solid-js"
import { createStore } from "solid-js/store"
import { useCommand } from "@/shell/commands/command"
import { useLayout, type LocalProject } from "@/shell/state/layout"
import { tabKey, useTabs } from "@/shell/tabs/tabs"
import { notifySessionTabsRemoved } from "@/shell/titlebar/session-events"
import { getRelativeTime } from "@/shell/time"
import { compareSessionTime, homeProjectDirectories, projectForSession } from "@/shell/layout/helpers"
import { useLanguage } from "@/runtime/i18n/language"
import { useGlobal } from "@/runtime/server/runtime"
import { ServerConnection, useServers } from "@/runtime/server/registry"
import { useDirectoryPicker } from "@/workspaces/selection/picker"
import { pathKey } from "@/workspaces/path-key"
import { loadHomeSessionIndex, mergeHomeSessionIndex, retainHomeSessions } from "@/home/sessions/index"
import { addProjects } from "@/home/projects/add"
import { showToast } from "@/shell/notifications/toast"
import nyxAppIcon from "../../../../desktop/icons/nyx-app-icon.png"
import { AccountControls } from "./account-controls"

const PINNED_KEY = "nyx.sidebar.pinned-sessions"

const row =
  "group flex h-9 w-full min-w-0 items-center gap-2.5 rounded-[8px] px-2.5 text-left text-[13px] font-medium text-v2-text-text-muted outline-none transition-colors hover:bg-v2-overlay-simple-overlay-hover hover:text-v2-text-text-base focus-visible:ring-2 focus-visible:ring-v2-border-border-focus"

export function WorkspaceSidebar(props: { open: boolean; width: number }) {
  const navigate = useNavigate()
  const layout = useLayout()
  const tabs = useTabs()
  const servers = useServers()
  const global = useGlobal()
  const command = useCommand()
  const language = useLanguage()
  const pickDirectory = useDirectoryPicker()
  const queryClient = useQueryClient()
  const [prefs, setPrefs] = createStore({ pinned: [] as string[], now: Date.now() })
  const [ui, setUi] = createStore({
    selectedDir: "",
    expanded: {} as Record<string, boolean>,
    filterOpen: false,
    filter: "",
  })

  onMount(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(PINNED_KEY) ?? "[]")
      if (Array.isArray(saved))
        setPrefs(
          "pinned",
          saved.filter((item): item is string => typeof item === "string"),
        )
    } catch {
      // A stale preference must not prevent the workspace from opening.
    }
    const timer = window.setInterval(() => setPrefs("now", Date.now()), 60_000)
    onCleanup(() => window.clearInterval(timer))
  })

  const connection = createMemo(() => {
    const route = layout.route()
    const key = route.type === "session" ? route.server : layout.home.selection().server
    return servers.visible.find((item) => ServerConnection.key(item) === key) ?? servers.visible[0]
  })
  const serverKey = () => {
    const conn = connection()
    return conn ? ServerConnection.key(conn) : undefined
  }
  const context = createMemo(() => {
    const conn = connection()
    return conn ? global.serverCtx(ServerConnection.key(conn)) : undefined
  })
  const projects = createMemo(() => context()?.projects.list() ?? [])
  const activeSession = createMemo(() => {
    const route = layout.route()
    return route.type === "session" ? context()?.data.session.get(route.sessionId) : undefined
  })
  const routeDirectory = createMemo(() => {
    const route = layout.route()
    if (route.type === "session") return activeSession()?.location.directory
    if (route.type === "draft") {
      const tab = tabs.store.find((item) => item.type === "draft" && item.draftID === route.draftID)
      return tab?.type === "draft" ? tab.directory : undefined
    }
    return undefined
  })
  const activeProject = createMemo(() => {
    const session = activeSession()
    if (session) return projectForSession(session, projects())
    const directory = routeDirectory() ?? layout.home.selection().directory
    return projects().find((project) => pathKey(project.worktree) === pathKey(directory ?? ""))
  })
  createEffect(() => {
    const project = activeProject()
    if (!project) return
    setUi("selectedDir", project.worktree)
    setUi("expanded", project.worktree, true)
  })
  const sessionsQuery = useQuery(() => {
    const conn = connection()
    const ctx = context()
    return {
      queryKey: ["home-sessions", conn] as const,
      enabled: !!ctx && ctx.sdk.connection.status() === "connected",
      queryFn: ctx
        ? ({ signal }) => loadHomeSessionIndex((input, options) => ctx.sdk.api.session.list(input, options), signal)
        : skipToken,
      retry: false,
      staleTime: 30_000,
      refetchOnReconnect: true,
      select: (sessions: SessionInfo[]) => () => sessions,
    }
  })
  const allSessions = createMemo(() => {
    const ctx = context()
    if (!ctx) return []
    return retainHomeSessions(
      ctx.data.session.apply(mergeHomeSessionIndex(sessionsQuery.data?.() ?? [], ctx.data.session.list())),
      64,
      prefs.now,
    )
  })
  const projectSessions = (project: LocalProject) => {
    const paths = new Set([project.worktree, ...(project.sandboxes ?? [])].map(pathKey))
    return allSessions()
      .filter((session) => paths.has(pathKey(session.location.directory)))
      .toSorted((a, b) => {
        const first = prefs.pinned.includes(a.id)
        const second = prefs.pinned.includes(b.id)
        return first === second ? compareSessionTime(a, b) : first ? -1 : 1
      })
  }
  const visibleProjects = createMemo(() => {
    const filter = ui.filter.trim().toLocaleLowerCase(language.intl())
    return filter
      ? projects().filter((project) => displayName(project).toLocaleLowerCase(language.intl()).includes(filter))
      : projects()
  })
  const openDrafts = createMemo(() => tabs.store.filter((tab) => tab.type === "draft"))
  const expanded = (project: LocalProject) =>
    ui.expanded[project.worktree] ?? activeProject()?.worktree === project.worktree
  const selected = (project: LocalProject) => (ui.selectedDir || activeProject()?.worktree) === project.worktree
  const activeSessionID = () => {
    const route = layout.route()
    return route.type === "session" ? route.sessionId : undefined
  }
  const activeDraftID = () => {
    const route = layout.route()
    return route.type === "draft" ? route.draftID : undefined
  }
  const mediaSelected = (kind: "images" | "videos") => {
    const route = layout.route()
    return route.type === "media" && route.kind === kind
  }

  const openProject = () => {
    const conn = connection()
    if (!conn) return
    pickDirectory({
      server: conn,
      title: language.t("command.project.open"),
      multiple: true,
      onSelect: (result) => {
        const directories = homeProjectDirectories(result)
        const first = addProjects(global.ensureServerCtx(conn), directories)
        if (!first) return
        layout.home.setSelection({ server: ServerConnection.key(conn), directory: first })
        setUi("selectedDir", first)
        setUi("expanded", first, true)
        void tabs.newDraft({ server: ServerConnection.key(conn), directory: first })
      },
    })
  }
  const newSession = (project?: LocalProject) => {
    const key = serverKey()
    const target =
      project ?? projects().find((item) => item.worktree === ui.selectedDir) ?? activeProject() ?? projects()[0]
    if (!key || !target) return openProject()
    layout.home.setSelection({ server: key, directory: target.worktree })
    setUi("selectedDir", target.worktree)
    setUi("expanded", target.worktree, true)
    void tabs.newDraft({ server: key, directory: target.worktree })
  }
  const openSession = (session: SessionInfo) => {
    const key = serverKey()
    const ctx = context()
    if (!key || !ctx) return
    const project = projectForSession(session, projects())
    if (project) {
      layout.home.setSelection({ server: key, directory: project.worktree })
      setUi("selectedDir", project.worktree)
      setUi("expanded", project.worktree, true)
      ctx.projects.touch(project.worktree)
    }
    ctx.data.session.remember(session)
    const tab = tabs.addSessionTab({ server: key, sessionId: session.id })
    tabs.select(tab)
  }
  const togglePin = (session: SessionInfo) => {
    const next = prefs.pinned.includes(session.id)
      ? prefs.pinned.filter((id) => id !== session.id)
      : [session.id, ...prefs.pinned]
    setPrefs("pinned", next)
    try {
      localStorage.setItem(PINNED_KEY, JSON.stringify(next))
    } catch {
      /* In-memory pin still works. */
    }
  }
  const deleteSession = async (session: SessionInfo) => {
    const ctx = context()
    const key = serverKey()
    const conn = connection()
    if (!ctx || !key || !conn) return
    if (
      !window.confirm(
        language.t("session.delete.confirm", { name: session.title ?? language.t("command.session.new") }),
      )
    )
      return
    try {
      await ctx.data.session.remove(session.id)
      notifySessionTabsRemoved({ server: key, directory: session.location.directory, sessionIDs: [session.id] })
      void queryClient.invalidateQueries({ queryKey: ["home-sessions", conn], exact: true })
      setPrefs(
        "pinned",
        prefs.pinned.filter((id) => id !== session.id),
      )
    } catch {
      showToast({ title: language.t("session.delete.failed.title"), description: language.t("common.requestFailed") })
    }
  }
  const age = (session: SessionInfo) => {
    prefs.now
    return getRelativeTime(new Date(session.time.updated ?? session.time.created).toISOString(), language.t)
  }

  return (
    <aside
      data-component="nyx-workspace-sidebar"
      class="relative flex h-full min-h-0 shrink-0 flex-col overflow-hidden border-r border-v2-border-border-muted bg-v2-background-bg-base transition-[width] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
      style={{ width: props.open ? `${props.width}px` : "56px" }}
      aria-label={language.t("home.projects")}
    >
      <Show
        when={props.open}
        fallback={
          <div class="flex h-full w-14 flex-col items-center gap-2 py-3">
            <Tooltip placement="right" value={language.t("nyx.sidebar.name")}>
              <button
                type="button"
                onClick={() => navigate("/")}
                class="rounded-[8px] p-0.5"
                aria-label={language.t("nyx.sidebar.name")}
              >
                <img src={nyxAppIcon} alt="" class="size-8 rounded-[8px] object-cover" />
              </button>
            </Tooltip>
            <Tooltip placement="right" value={language.t("command.session.new")}>
              <IconButton
                variant="ghost-muted"
                size="large"
                icon={<Icon name="edit" />}
                onClick={() => newSession()}
                aria-label={language.t("command.session.new")}
              />
            </Tooltip>
            <Tooltip placement="right" value={language.t("command.palette")}>
              <IconButton
                variant="ghost-muted"
                size="large"
                icon={<Icon name="magnifying-glass" />}
                onClick={() => command.show()}
                aria-label={language.t("command.palette")}
              />
            </Tooltip>
            <Tooltip placement="right" value={language.t("media.images.title")}>
              <IconButton
                variant="ghost-muted"
                size="large"
                icon={<Icon name="image" />}
                onClick={() => navigate("/media/images")}
                aria-label={language.t("media.images.title")}
              />
            </Tooltip>
            <Tooltip placement="right" value={language.t("media.videos.title")}>
              <IconButton
                variant="ghost-muted"
                size="large"
                icon={<Icon name="video" />}
                onClick={() => navigate("/media/videos")}
                aria-label={language.t("media.videos.title")}
              />
            </Tooltip>
            <div class="mt-auto"><AccountControls compact /></div>
          </div>
        }
      >
        <div class="flex h-full min-h-0 w-full flex-col px-3 pb-3 pt-2 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-left-1 motion-safe:duration-200">
          <button
            type="button"
            onClick={() => navigate("/")}
            class="mb-2 ml-1 flex size-8 shrink-0 items-center justify-center rounded-[9px] outline-none focus-visible:ring-2 focus-visible:ring-v2-border-border-focus"
            aria-label={language.t("nyx.sidebar.name")}
          >
            <img src={nyxAppIcon} alt="" class="size-8 rounded-[8px] object-cover" />
          </button>
          <nav class="flex flex-col gap-0.5" aria-label={language.t("nyx.sidebar.name")}>
            <button
              type="button"
              class={`${row} bg-v2-background-bg-layer-03 text-v2-text-text-base`}
              onClick={() => newSession()}
            >
              <Icon name="edit" size="small" />
              <span>{language.t("command.session.new")}</span>
            </button>
            <button type="button" class={row} onClick={() => command.show()}>
              <Icon name="magnifying-glass" size="small" />
              <span>{language.t("command.palette")}</span>
            </button>
            <button
              type="button"
              class={row}
              classList={{ "bg-v2-background-bg-layer-03 text-v2-text-text-base": mediaSelected("images") }}
              onClick={() => navigate("/media/images")}
            >
              <Icon name="image" size="small" />
              <span>{language.t("media.images.title")}</span>
            </button>
            <button
              type="button"
              class={row}
              classList={{ "bg-v2-background-bg-layer-03 text-v2-text-text-base": mediaSelected("videos") }}
              onClick={() => navigate("/media/videos")}
            >
              <Icon name="video" size="small" />
              <span>{language.t("media.videos.title")}</span>
            </button>
          </nav>
          <div class="mt-7 flex min-h-0 flex-1 flex-col">
            <div class="flex h-8 shrink-0 items-center justify-between px-2.5 text-[12px] font-medium text-v2-text-text-faint">
              <span>{language.t("home.projects")}</span>
              <div class="flex items-center gap-0.5">
                <Tooltip placement="bottom" value={language.t("session.new.project.search")}>
                  <IconButton
                    variant="ghost-muted"
                    size="small"
                    icon={<Icon name="outline-sliders" />}
                    onClick={() => {
                      setUi("filterOpen", !ui.filterOpen)
                      setUi("filter", "")
                    }}
                    aria-label={language.t("session.new.project.search")}
                  />
                </Tooltip>
                <Tooltip placement="bottom" value={language.t("home.project.add")}>
                  <IconButton
                    variant="ghost-muted"
                    size="small"
                    icon={<Icon name="folder-add-left" />}
                    onClick={openProject}
                    aria-label={language.t("home.project.add")}
                  />
                </Tooltip>
              </div>
            </div>
            <Show when={ui.filterOpen}>
              <input
                type="search"
                value={ui.filter}
                onInput={(event) => setUi("filter", event.currentTarget.value)}
                onKeyDown={(event) => {
                  if (event.key === "Escape") setUi("filterOpen", false)
                }}
                placeholder={language.t("session.new.project.search")}
                class="mx-1 mb-2 h-8 rounded-[7px] border border-v2-border-border-muted bg-v2-background-bg-layer-02 px-2 text-[12px] text-v2-text-text-base outline-none"
              />
            </Show>
            <div class="min-h-0 flex-1 overflow-y-auto overflow-x-hidden pr-0.5">
              <For
                each={visibleProjects()}
                fallback={
                  <button type="button" class={row} onClick={openProject}>
                    <Icon name="folder-add-left" size="small" />
                    <span>{language.t("command.project.open")}</span>
                  </button>
                }
              >
                {(project) => (
                  <div class="min-w-0 pb-1.5">
                    <Tooltip
                      placement="right"
                      value={
                        <div class="max-w-60 p-1">
                          <div class="font-medium">{displayName(project)}</div>
                          <div class="text-v2-text-text-muted">
                            {language.plural("nyx.sidebar.projectChats", projectSessions(project).length)}
                          </div>
                          <div class="mt-1 truncate border-t border-v2-border-border-muted pt-1 text-[11px] text-v2-text-text-faint">
                            {project.worktree}
                          </div>
                        </div>
                      }
                    >
                      <div
                        class={`${row} px-0`}
                        classList={{ "bg-v2-background-bg-layer-03 text-v2-text-text-base": selected(project) }}
                      >
                        <button
                          type="button"
                          class="flex h-full min-w-0 flex-1 items-center gap-2.5 rounded-[8px] px-2.5 text-left"
                          aria-expanded={expanded(project)}
                          onClick={() => {
                            setUi("expanded", project.worktree, !expanded(project))
                            setUi("selectedDir", project.worktree)
                            const key = serverKey()
                            if (key) layout.home.setSelection({ server: key, directory: project.worktree })
                          }}
                        >
                          <Icon name="folder" size="small" class="shrink-0" />
                          <span class="min-w-0 flex-1 truncate">{displayName(project)}</span>
                          <Icon
                            name="chevron-down"
                            size="small"
                            class="shrink-0 text-v2-icon-icon-muted transition-transform duration-200"
                            classList={{ "-rotate-90": !expanded(project) }}
                          />
                        </button>
                        <Tooltip
                          placement="top"
                          value={language.t("nyx.sidebar.newSessionInProject", { project: displayName(project) })}
                        >
                          <IconButton
                            variant="ghost-muted"
                            size="small"
                            class="mr-1 shrink-0 opacity-60 transition-opacity hover:opacity-100 focus-visible:opacity-100"
                            icon={<Icon name="plus" />}
                            onClick={() => newSession(project)}
                            aria-label={language.t("nyx.sidebar.newSessionInProject", {
                              project: displayName(project),
                            })}
                          />
                        </Tooltip>
                      </div>
                    </Tooltip>
                    <div
                      class="grid transition-[grid-template-rows,opacity,margin-top] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
                      classList={{
                        "mt-1.5 grid-rows-[1fr] opacity-100": expanded(project),
                        "pointer-events-none mt-0 grid-rows-[0fr] opacity-0": !expanded(project),
                      }}
                    >
                      <div class="flex min-h-0 flex-col gap-1 overflow-hidden pl-4">
                        <For each={projectSessions(project)}>
                          {(session) => (
                            <div
                              class={`${row} relative pr-1`}
                              classList={{
                                "bg-v2-background-bg-layer-03 text-v2-text-text-base": activeSessionID() === session.id,
                              }}
                            >
                              <button
                                type="button"
                                class="flex h-full min-w-0 flex-1 items-center gap-2 text-left"
                                onClick={() => openSession(session)}
                                title={session.title ?? language.t("command.session.new")}
                              >
                                <span class="size-1.5 shrink-0 rounded-full bg-v2-icon-icon-muted opacity-50" />
                                <span class="min-w-0 flex-1 truncate">
                                  {session.title ?? language.t("command.session.new")}
                                </span>
                                <Show when={prefs.pinned.includes(session.id)}>
                                  <Icon name="pin" size="small" class="shrink-0" />
                                </Show>
                                <span class="shrink-0 text-[11px] text-v2-text-text-faint group-hover:hidden">
                                  {age(session)}
                                </span>
                              </button>
                              <div class="hidden shrink-0 items-center gap-0.5 group-hover:flex group-focus-within:flex">
                                <IconButton
                                  variant="ghost-muted"
                                  size="small"
                                  icon={<Icon name="pin" />}
                                  onClick={() => togglePin(session)}
                                  aria-label={
                                    prefs.pinned.includes(session.id)
                                      ? language.t("nyx.sidebar.unpin")
                                      : language.t("nyx.sidebar.pin")
                                  }
                                />
                                <IconButton
                                  variant="ghost-muted"
                                  size="small"
                                  icon={<Icon name="trash" />}
                                  onClick={() => void deleteSession(session)}
                                  aria-label={language.t("session.delete.button")}
                                />
                              </div>
                            </div>
                          )}
                        </For>
                      </div>
                    </div>
                  </div>
                )}
              </For>
              <Show when={openDrafts().length > 0}>
                <div class="mt-4 px-2.5 pb-1 text-[11px] font-medium text-v2-text-text-faint">
                  {language.t("nyx.sidebar.openDrafts")}
                </div>
                <For each={openDrafts()}>
                  {(tab) => (
                    <div
                      class={`${row} pr-1`}
                      classList={{
                        "bg-v2-background-bg-layer-03 text-v2-text-text-base": activeDraftID() === tab.draftID,
                      }}
                    >
                      <button
                        type="button"
                        class="flex h-full min-w-0 flex-1 items-center gap-2 text-left"
                        onClick={() => tabs.select(tab)}
                      >
                        <Icon name="edit" size="small" class="shrink-0" />
                        <span class="min-w-0 flex-1 truncate">
                          {tabs.info[tabKey(tab)]?.title ?? language.t("command.session.new")}
                        </span>
                      </button>
                      <IconButton
                        variant="ghost-muted"
                        size="small"
                        icon={<Icon name="close" />}
                        onClick={() => tabs.closeTab(tabs.store.findIndex((item) => tabKey(item) === tabKey(tab)))}
                        aria-label={language.t("command.tab.close")}
                      />
                    </div>
                  )}
                </For>
              </Show>
            </div>
          </div>
          <div class="mt-auto shrink-0 border-t border-v2-border-border-muted pt-2">
            <AccountControls />
          </div>
        </div>
      </Show>
    </aside>
  )
}
