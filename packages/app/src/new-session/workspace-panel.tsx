import { getFilename } from "@opencode/util/path"
import { ResizeHandle } from "@opencode/ui/resize-handle"
import { Icon } from "@opencode/ui/icon"
import { FileIcon } from "@opencode/ui/file-icon"
import { DiffChanges } from "@opencode/ui/diff-changes"
import { useFileComponent } from "@opencode/ui/context/file"
import { SessionReviewFilePreviewV2 } from "@opencode/session-ui/v2/session-review-file-preview-v2"
import { For, Show, createEffect, createMemo, createResource, onCleanup, onMount, type Accessor } from "solid-js"
import { createStore } from "solid-js/store"
import { Dynamic } from "solid-js/web"
import { useLanguage } from "@/runtime/i18n/language"
import { useServerSDK } from "@/runtime/server/client"
import { useData } from "@/runtime/server/current"
import type { FileNode } from "@/runtime/server/types"
import { useWorkspaceLocation } from "@/workspaces/location"
import { useFile } from "@/workspaces/files/model"
import { fileContentFromBytes } from "@/workspaces/files/artifact"

export type NewSessionPanelTab = "review" | "files"

const MIN_WIDTH = 288
const MAX_WIDTH = 640

export function NewSessionWorkspacePanel(props: {
  active: Accessor<NewSessionPanelTab | undefined>
  width: Accessor<number>
  resize: (width: number) => void
  select: (panel: NewSessionPanelTab) => void
  close: () => void
}) {
  const language = useLanguage()
  const sdk = useServerSDK()
  const data = useData()
  const location = useWorkspaceLocation()
  const file = useFile()
  const fileComponent = useFileComponent()
  const [state, setState] = createStore({
    resizing: false,
    change: undefined as string | undefined,
    selectedFile: undefined as string | undefined,
    revision: 0,
    viewportWidth: typeof window === "undefined" ? MAX_WIDTH * 2 : window.innerWidth,
  })

  const open = () => props.active() !== undefined
  const maxWidth = () => Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, Math.floor(state.viewportWidth * 0.58)))
  const panelWidth = createMemo(() => Math.min(props.width(), maxWidth()))
  const isGit = () => {
    const id = location().current?.project.id

    return id ? data.project.get(id)?.vcs === "git" : false
  }

  createEffect(() => {
    const stop = location().event.on("filesystem.changed", () => setState("revision", (value) => value + 1))
    onCleanup(stop)
  })
  onMount(() => {
    const resize = () => setState("viewportWidth", window.innerWidth)
    window.addEventListener("resize", resize)
    onCleanup(() => window.removeEventListener("resize", resize))
  })

  const [diffs] = createResource(
    () =>
      props.active() === "review" && isGit()
        ? { directory: location().directory, revision: state.revision }
        : undefined,
    (source) =>
      sdk.api.vcs.diff({ location: { directory: source.directory }, mode: "working" }).then((value) => value.data),
  )
  const selectedDiff = createMemo(() => diffs()?.find((diff) => diff.file === state.change))

  createEffect(() => {
    if (props.active() !== "files") return
    void file.tree.list("")
  })
  createEffect(() => {
    if (props.active() !== "files" || !state.selectedFile) return
    void file.load(state.selectedFile)
  })

  let finishResize: (() => void) | undefined
  const startResize = () => {
    finishResize?.()
    setState("resizing", true)
    const finish = () => {
      setState("resizing", false)
      window.removeEventListener("mouseup", finish)
      finishResize = undefined
    }
    window.addEventListener("mouseup", finish, { once: true })
    finishResize = () => window.removeEventListener("mouseup", finish)
  }
  onCleanup(() => finishResize?.())

  return (
    <aside
      aria-label={language.t("session.panel.reviewAndFiles")}
      aria-hidden={!open()}
      inert={!open() ? true : undefined}
      class="relative z-10 flex min-w-0 shrink-0 overflow-hidden bg-v2-background-bg-base max-md:absolute max-md:inset-y-0 max-md:end-0 max-md:z-20 motion-reduce:transition-none"
      classList={{
        "pointer-events-none": !open(),
        "border-s border-v2-border-border-muted": open(),
        "transition-[width,border-color] duration-[260ms] ease-[cubic-bezier(0.22,1,0.36,1)] will-change-[width]":
          !state.resizing,
      }}
      style={{ width: open() ? `min(${panelWidth()}px, 100vw)` : "0px" }}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return
        event.stopPropagation()
        props.close()
      }}
    >
      <Show when={open()}>
        <div onMouseDown={startResize}>
          <ResizeHandle
            direction="horizontal"
            edge="start"
            size={panelWidth()}
            min={MIN_WIDTH}
            max={maxWidth()}
            onResize={props.resize}
            role="separator"
            tabIndex={0}
            aria-orientation="vertical"
            aria-valuemin={MIN_WIDTH}
            aria-valuemax={maxWidth()}
            aria-valuenow={panelWidth()}
            aria-label={language.t("session.draft.resizePanel")}
            title={language.t("session.draft.resizePanel")}
            class="outline-none [&::after]:bg-v2-border-border-focus [&:focus-visible::after]:opacity-100"
            onKeyDown={(event) => {
              const step = event.shiftKey ? 48 : 16
              const next =
                event.key === "ArrowLeft"
                  ? panelWidth() + step
                  : event.key === "ArrowRight"
                    ? panelWidth() - step
                    : event.key === "Home"
                      ? MIN_WIDTH
                      : event.key === "End"
                        ? maxWidth()
                        : undefined
              if (next === undefined) return
              event.preventDefault()
              event.stopPropagation()
              props.resize(Math.min(maxWidth(), Math.max(MIN_WIDTH, next)))
            }}
          />
        </div>
      </Show>
      <div
        class="flex h-full w-full min-w-[18rem] flex-col transition-[opacity,transform] duration-200 ease-out max-md:min-w-0 motion-reduce:transition-none"
        classList={{ "translate-x-0 opacity-100": open(), "translate-x-3 opacity-0": !open() }}
      >
        <header class="flex h-11 shrink-0 items-center border-b border-v2-border-border-muted pe-2">
          <div class="flex h-full min-w-0 flex-1 items-center gap-1 ps-2">
            <PanelTab
              icon="review"
              title={language.t("session.draft.changes")}
              active={props.active() === "review"}
              onClick={() => props.select("review")}
            />
            <PanelTab
              icon="file-tree"
              title={language.t("palette.group.files")}
              active={props.active() === "files"}
              onClick={() => props.select("files")}
            />
          </div>
          <button
            type="button"
            aria-label={language.t("common.close")}
            class="ms-1 flex size-7 shrink-0 items-center justify-center rounded-[6px] text-v2-icon-icon-muted outline-none hover:bg-v2-overlay-simple-overlay-hover hover:text-v2-icon-icon-base focus-visible:ring-2 focus-visible:ring-v2-border-border-focus"
            onClick={props.close}
          >
            <Icon name="xmark-small" size="small" />
          </button>
        </header>
        <Show when={props.active() === "review"}>
          <Show
            when={selectedDiff()}
            fallback={
              <div class="flex min-h-0 flex-1 flex-col">
                <Show when={location().current} fallback={<PanelStatus text={language.t("common.loading")} />}>
                  <Show when={isGit()} fallback={<PanelStatus text={language.t("session.draft.noGit")} />}>
                    <Show
                      when={!diffs.loading}
                      fallback={<PanelStatus text={language.t("session.draft.loadingChanges")} />}
                    >
                      <Show when={!diffs.error} fallback={<PanelStatus text={language.t("common.requestFailed")} />}>
                        <Show
                          when={(diffs() ?? []).length > 0}
                          fallback={<PanelStatus text={language.t("session.draft.noChanges")} />}
                        >
                          <div class="flex h-9 shrink-0 items-center justify-between border-b border-v2-border-border-muted px-3 text-[11px] font-medium text-v2-text-text-muted">
                            <span>{language.t("session.draft.changes")}</span>
                            <DiffChanges changes={diffs() ?? []} />
                          </div>
                          <div class="min-h-0 flex-1 overflow-y-auto">
                            <For each={diffs() ?? []}>
                              {(diff) => (
                                <button
                                  type="button"
                                  title={diff.file}
                                  class="group flex min-h-11 w-full items-center gap-2.5 border-b border-v2-border-border-muted px-3 text-start outline-none transition-colors hover:bg-v2-background-bg-layer-03 focus-visible:bg-v2-background-bg-layer-03 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-v2-border-border-focus"
                                  onClick={() => setState("change", diff.file)}
                                >
                                  <FileIcon node={{ path: diff.file, type: "file" }} class="size-4 shrink-0" />
                                  <span class="min-w-0 flex-1 truncate text-[12px] text-v2-text-text-base">
                                    {diff.file}
                                  </span>
                                  <DiffChanges changes={diff} class="shrink-0 text-[11px]" />
                                  <Icon
                                    name="chevron-right"
                                    size="small"
                                    class="shrink-0 text-v2-icon-icon-muted opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100"
                                  />
                                </button>
                              )}
                            </For>
                          </div>
                        </Show>
                      </Show>
                    </Show>
                  </Show>
                </Show>
              </div>
            }
          >
            {(diff) => (
              <div class="flex min-h-0 flex-1 flex-col">
                <BackButton
                  text={language.t("session.draft.backToChanges")}
                  onClick={() => setState("change", undefined)}
                />
                <SessionReviewFilePreviewV2
                  file={diff().file}
                  diff={diff()}
                  diffStyle="unified"
                  readFile={(path) =>
                    sdk.api.file
                      .read({ path, location: { directory: location().directory } })
                      .then((bytes) => fileContentFromBytes(path, bytes))
                  }
                />
              </div>
            )}
          </Show>
        </Show>
        <Show when={props.active() === "files"}>
          <Show
            when={state.selectedFile}
            fallback={
              <div class="min-h-0 flex-1 overflow-y-auto py-2">
                <Show
                  when={file.tree.state("")?.loaded}
                  fallback={<PanelStatus text={file.tree.state("")?.error ?? language.t("common.loading")} />}
                >
                  <Show
                    when={file.tree.children("").length > 0}
                    fallback={<PanelStatus text={language.t("session.draft.noFiles")} />}
                  >
                    <For each={file.tree.children("")}>
                      {(node) => (
                        <FileTreeRow node={node} depth={0} onFile={(path) => setState("selectedFile", path)} />
                      )}
                    </For>
                  </Show>
                </Show>
              </div>
            }
          >
            {(path) => {
              const current = () => file.get(path())

              return (
                <div class="flex min-h-0 flex-1 flex-col">
                  <BackButton
                    text={language.t("session.draft.allFiles")}
                    onClick={() => setState("selectedFile", undefined)}
                  />
                  <div class="flex h-10 shrink-0 items-center gap-2 border-b border-v2-border-border-muted px-3">
                    <FileIcon node={{ path: path(), type: "file" }} class="size-4 shrink-0" />
                    <span class="min-w-0 truncate text-[12px] font-medium text-v2-text-text-base" title={path()}>
                      {getFilename(path())}
                    </span>
                  </div>
                  <Show
                    when={!current()?.loading && current()?.loaded}
                    fallback={<PanelStatus text={current()?.error ?? language.t("common.loading")} />}
                  >
                    <div class="min-h-0 flex-1 overflow-auto text-[12px]">
                      <Dynamic
                        component={fileComponent}
                        mode="text"
                        file={{
                          name: path(),
                          contents: current()?.content?.type === "text" ? (current()?.content?.content ?? "") : "",
                        }}
                        media={{ mode: "auto", path: path(), current: current()?.content }}
                        overflow="wrap"
                        class="select-text"
                      />
                    </div>
                  </Show>
                </div>
              )
            }}
          </Show>
        </Show>
      </div>
    </aside>
  )
}

function PanelTab(props: { icon: "review" | "file-tree"; title: string; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={props.active}
      class="flex h-9 min-w-0 items-center gap-1.5 rounded-[6px] px-2 text-[12px] outline-none transition-colors hover:bg-v2-overlay-simple-overlay-hover focus-visible:ring-2 focus-visible:ring-v2-border-border-focus"
      classList={{
        "bg-v2-overlay-simple-overlay-hover text-v2-text-text-base": props.active,
        "text-v2-text-text-muted": !props.active,
      }}
      onClick={props.onClick}
    >
      <Icon name={props.icon} size="small" />
      <span class="truncate">{props.title}</span>
    </button>
  )
}

function PanelStatus(props: { text: string }) {
  return (
    <div role="status" class="px-4 py-5 text-[12px] text-v2-text-text-faint">
      {props.text}
    </div>
  )
}

function BackButton(props: { text: string; onClick: () => void }) {
  return (
    <button
      type="button"
      class="flex h-9 shrink-0 items-center gap-1.5 border-b border-v2-border-border-muted px-3 text-[12px] text-v2-text-text-muted outline-none hover:text-v2-text-text-base focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-v2-border-border-focus"
      onClick={props.onClick}
    >
      <Icon name="chevron-left" size="small" />
      {props.text}
    </button>
  )
}

function FileTreeRow(props: { node: FileNode; depth: number; onFile: (path: string) => void }) {
  const file = useFile()
  const state = () => file.tree.state(props.node.path)
  const expanded = () => !!state()?.expanded
  const directory = () => props.node.type === "directory"

  return (
    <>
      <button
        type="button"
        title={props.node.path}
        aria-expanded={directory() ? expanded() : undefined}
        class="group flex h-8 w-full items-center gap-2 pe-3 text-start text-[12px] text-v2-text-text-muted outline-none transition-colors hover:bg-v2-background-bg-layer-03 hover:text-v2-text-text-base focus-visible:bg-v2-background-bg-layer-03 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-v2-border-border-focus"
        style={{ "padding-inline-start": `${12 + props.depth * 16}px` }}
        onClick={() => {
          if (!directory()) return props.onFile(props.node.path)
          if (expanded()) return file.tree.collapse(props.node.path)
          file.tree.expand(props.node.path)
        }}
      >
        <Show when={directory()} fallback={<span class="size-3 shrink-0" />}>
          <Icon
            name="chevron-right"
            size="small"
            class="size-3 shrink-0 transition-transform duration-150"
            classList={{ "rotate-90": expanded() }}
          />
        </Show>
        <FileIcon node={props.node} expanded={expanded()} class="size-4 shrink-0" />
        <span class="min-w-0 flex-1 truncate">{props.node.name}</span>
      </button>
      <Show when={directory()}>
        <div
          inert={!expanded() ? true : undefined}
          class="grid transition-[grid-template-rows] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
          classList={{ "grid-rows-[1fr]": expanded(), "grid-rows-[0fr]": !expanded() }}
        >
          <div class="min-h-0 overflow-hidden">
            <For each={file.tree.children(props.node.path)}>
              {(child) => <FileTreeRow node={child} depth={props.depth + 1} onFile={props.onFile} />}
            </For>
          </div>
        </div>
      </Show>
    </>
  )
}
