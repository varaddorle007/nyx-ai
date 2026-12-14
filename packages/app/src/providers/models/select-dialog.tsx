import { Popover } from "@kobalte/core/popover"
import { Component, ComponentProps, createEffect, createMemo, For, JSX, Show, Suspense, lazy, on } from "solid-js"
import { createStore } from "solid-js/store"
import { createMediaQuery } from "@solid-primitives/media"
import { useLocal, type ModelSelection } from "@/providers/models/selection"
import { useDialog } from "@opencode/ui/context/dialog"
import { Button } from "@opencode/ui/button"
import { Badge } from "@opencode/ui/badge"
import { Dialog, DialogBody, DialogHeader, DialogTitleGroup } from "@opencode/ui/dialog"
import { Icon } from "@opencode/ui/icon"
import { ScrollView } from "@opencode/ui/scroll-view"
import { Tooltip } from "@opencode/ui/tooltip"
import { Menu } from "@opencode/ui/menu"
import { TextInput } from "@opencode/ui/text-input"
import { ModelTooltip } from "./tooltip"
import { useLanguage } from "@/runtime/i18n/language"
import { ExternalLink } from "@/runtime/platform/external-link"
import { useData } from "@/runtime/server/current"
import { useWorkspaceLocation } from "@/workspaces/location"
import { decode64 } from "@/runtime/persistence/base64"
import { handleDocumentSearchKeydown } from "@/shell/commands/search-keydown"
import { createMenuDismissController } from "@/shell/commands/menu-dismiss"
import { createEventListener } from "@solid-primitives/event-listener"
import { matchesModelSearch } from "./search"
import { modelMakerGroup } from "./model-maker"
import { curatedModelGroups } from "./curated-models"
import { SettingsList } from "@/settings/list"
import {
  ModelMakerIcon,
  ProviderModelIcon,
} from "@/providers/models/provider-group"
import "@/settings/settings.css"
import "./select-dialog.css"

const MobilePanelDrawer = lazy(async () => {
  const { MobilePanelDrawer } = await import("@/shell/mobile-panel-drawer")

  return { default: MobilePanelDrawer }
})

const isFree = (provider: string, cost: { input: number } | undefined) =>
  provider === "opencode" && (!cost || cost.input === 0)

type ModelState = ModelSelection

type ModelItem = ReturnType<ModelState["list"]>[number]

const modelKey = (model: ModelItem) => `${model.provider.id}:${model.id}`

const manageKey = "action:manage"
const otherKey = "action:other-models"
const xenonKey = "action:connect-xenon"
const isXenon = (item: ModelItem) => item.provider.id === "nyx-site" && item.id === "nyx/xenon-54"

function modelRouteLabel(item: ModelItem, items: ModelItem[], catalogName: string) {
  const duplicates = items.filter((other) => other.name.toLowerCase() === item.name.toLowerCase())
  if (duplicates.length < 2) return
  const providerName = item.provider.id === "huggingface" ? catalogName : item.provider.name
  const sameName = duplicates.filter((other) => (other.provider.id === "huggingface" ? catalogName : other.provider.name) === providerName)
  if (sameName.length < 2) return providerName
  if (sameName.some((other) => other.provider.id !== item.provider.id)) return `${providerName} · ${item.provider.id}`
  return `${providerName} · ${item.id}`
}

const ModelList: Component<{
  mobile?: boolean
  open?: boolean
  provider?: string
  onSelect: () => void
  onConnectXenon?: () => void
  model?: ModelState
}> = (props) => {
  const language = useLanguage()

  const controller = createModelSelectorController({
    model: props.model,
    provider: () => props.provider,
    onSelect: props.onSelect,
  })

  const [store, setStore] = createStore<{ search: string; active: string; showOther: boolean; collapsed: Record<string, boolean> }>({
    search: "",
    active: props.mobile ? (controller.current() ?? "") : "",
    showOther: false,
    collapsed: {},
  })

  createEffect(
    on(
      () => props.open,
      (open) => {
        if (!props.mobile || !open) return
        setStore({ search: "", active: controller.current() ?? "" })
      },
    ),
  )
  const models = createMemo(() => controller.models(store.search))
  const modelGroups = createMemo(() => controller.groups(models(), store.showOther, !!store.search.trim()))
  const hasOther = createMemo(() => controller.groups(controller.models(""), true, false).some((group) => !group.category))
  const showXenonSetup = () => !!props.onConnectXenon && !controller.all().some(isXenon) &&
    matchesModelSearch(store.search.trim(), ["NYX Xenon.54 (Uncensored)", "nyx/xenon-54", "NYX"])
  const expanded = (provider: string) => store.search.length > 0 || !store.collapsed[provider]

  const visibleModels = () => modelGroups().filter((group) => expanded(group.category)).flatMap((group) => group.items)

  let scrollRef: HTMLDivElement | undefined

  const setSearch = (value: string) => {
    const first = controller.groups(controller.models(value), store.showOther, !!value.trim()).flatMap((group) => group.items).find((item) => value.length > 0 || !store.collapsed[modelMakerGroup(item)])
    const connectXenon = !!props.onConnectXenon && !controller.all().some(isXenon) && matchesModelSearch(value, ["NYX Xenon.54 (Uncensored)", "nyx/xenon-54", "NYX"])
    setStore({ search: value, active: connectXenon ? xenonKey : first ? modelKey(first) : "" })
  }

  const moveActive = (delta: number) => {
    const keys = [...(showXenonSetup() ? [xenonKey] : []), ...visibleModels().map(modelKey)]

    if (keys.length === 0) return
    const index = keys.indexOf(store.active)
    const start = index === -1 ? (delta > 0 ? -1 : 0) : index
    setStore("active", keys[(start + delta + keys.length) % keys.length])
    queueMicrotask(() => {
      scrollRef
        ?.querySelector<HTMLElement>(`[data-option-key="${CSS.escape(store.active)}"]`)
        ?.scrollIntoView({ block: "nearest" })
    })
  }

  const selectActive = () => {
    if (store.active === xenonKey) return props.onConnectXenon?.()
    const item = visibleModels().find((item) => modelKey(item) === store.active)

    if (item) controller.select(item)
  }

  function ModelRows(props: { items: ModelItem[]; mobile?: boolean }) {
    return (
      <SettingsList variant="catalog">
        <For each={props.items}>
          {(item) => (
            <button
              type="button"
              data-component="settings-row"
              data-option-key={modelKey(item)}
              aria-pressed={controller.current() === modelKey(item)}
              class="-mx-4 w-[calc(100%+32px)] px-4 text-start first:rounded-t-lg last:rounded-b-lg hover:bg-v2-overlay-simple-overlay-hover focus-visible:bg-v2-overlay-simple-overlay-hover focus-visible:outline-none"
              classList={{ "bg-v2-overlay-simple-overlay-hover": store.active === modelKey(item) }}
              onMouseEnter={() => setStore("active", modelKey(item))}
              onMouseLeave={() => setStore("active", "")}
              onClick={() => controller.select(item)}
            >
              <div data-slot="settings-row-copy">
                <div data-slot="settings-row-title" class="flex items-center gap-2">
                  <ModelMakerIcon model={item} class="shrink-0 text-v2-icon-icon-base" />
                  <Tooltip
                    inactive={props.mobile}
                    placement="right-start"
                    gutter={12}
                    openDelay={0}
                    value={
                      <ModelTooltip model={item} latest={item.latest} free={isFree(item.provider.id, item.cost)} v2 />
                    }
                  >
                    <span class="min-w-0 truncate">{isXenon(item) ? language.t("dialog.model.xenon") : item.name}</span>
                  </Tooltip>
                  <Show when={modelRouteLabel(item, props.items, language.t("model.catalog.name"))}>
                    {(route) => <Badge class="min-w-0 max-w-32 truncate">{route()}</Badge>}
                  </Show>
                  <Show when={isFree(item.provider.id, item.cost)}>
                    <Badge class="shrink-0">{language.t("model.tag.free")}</Badge>
                  </Show>
                  <Show when={item.latest}>
                    <Badge class="shrink-0">{language.t("model.tag.latest")}</Badge>
                  </Show>
                </div>
              </div>
              <div data-slot="settings-row-control" class="size-4">
                <Show when={controller.current() === modelKey(item)}>
                  <Icon name="check" size="small" class="shrink-0 text-v2-icon-icon-base" />
                </Show>
              </div>
            </button>
          )}
        </For>
      </SettingsList>
    )
  }

  return (
    <div class="flex min-h-0 flex-1 flex-col">
      <div data-slot="model-selector-search" class="shrink-0 pt-px pb-3" classList={{ "px-4": !props.mobile }}>
        <TextInput
          type="search"
          appearance="base"
          class="!w-full self-stretch"
          placeholder={language.t("dialog.model.search.placeholder")}
          value={store.search}
          autofocus={!props.mobile}
          spellcheck={false}
          autocorrect="off"
          autocomplete="off"
          autocapitalize="off"
          onInput={(event) => setSearch(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.altKey || event.metaKey) return

            if (event.key === "ArrowDown") {
              event.preventDefault()
              moveActive(1)

              return
            }

            if (event.key === "ArrowUp") {
              event.preventDefault()
              moveActive(-1)

              return
            }

            if (event.key === "Enter" && !event.isComposing) {
              event.preventDefault()
              selectActive()
            }
          }}
          aria-label={language.t("dialog.model.search.placeholder")}
          showClearButton={!!store.search}
          clearIcon="circle-xmark"
          clearLabel={language.t("common.clear")}
          onClearClick={() => setSearch("")}
        />
      </div>
      <div class="relative min-h-0" classList={{ "flex-1": !props.mobile }}>
        <div
          ref={(element) => (scrollRef = element)}
          class="settings-panel settings-models pt-1 pb-4"
          classList={{ "h-full px-4": !props.mobile, "max-h-[min(360px,40dvh)]": props.mobile }}
        >
          <Show
            when={models().length > 0 || showXenonSetup()}
            fallback={<div class="settings-models-status">{language.t("dialog.model.empty")}</div>}
          >
            <Show when={showXenonSetup()}>
              <section class="settings-section">
                <h3 class="settings-models-group-header">NYX</h3>
                <button type="button" data-option-key={xenonKey} class="flex w-full items-center gap-2 rounded-md px-3 py-2 text-start hover:bg-v2-overlay-simple-overlay-hover" onMouseEnter={() => setStore("active", xenonKey)} onClick={() => props.onConnectXenon?.()}>
                  <ProviderModelIcon provider={{ id: "nyx-site", name: "NYX" }} />
                  <span class="min-w-0 flex-1 truncate">{language.t("dialog.model.xenon")}</span>
                  <Badge>{language.t("dialog.model.xenon.connect")}</Badge>
                </button>
              </section>
            </Show>
            <For each={modelGroups()}>
              {(group) => (
                <section class="settings-section" data-component="settings-models-provider">
                  <h3 class="settings-models-group-header">
                    <button
                      type="button"
                      class="settings-models-group-trigger"
                      aria-expanded={expanded(group.category)}
                      disabled={store.search.length > 0}
                      onClick={() => setStore("collapsed", group.category, expanded(group.category))}
                    >
                      <span class="settings-models-group-chevron">
                        <Icon name="chevron-down" size="small" classList={{ collapsed: !expanded(group.category) }} />
                      </span>
                      <span class="settings-models-group-label">
                        <Show when={group.category}><ModelMakerIcon model={group.items[0]} class="shrink-0" /></Show>
                        <bdi class="settings-models-group-title">{group.category || language.t("dialog.model.group.other")}</bdi>
                      </span>
                    </button>
                  </h3>
                  <Show when={expanded(group.category)}><ModelRows items={group.items} mobile={props.mobile} /></Show>
                </section>
              )}
            </For>
          </Show>
          <Show when={hasOther() && !store.search.trim()}>
            <Button variant="ghost" class="w-full !justify-start" onClick={() => setStore("showOther", !store.showOther)}>
              {language.t(store.showOther ? "dialog.model.hideOther" : "dialog.model.showOther")}
            </Button>
          </Show>
        </div>
      </div>
    </div>
  )
}

type ModelSelectorTriggerProps = Omit<ComponentProps<typeof Popover.Trigger>, "as" | "ref">

type ModelSelectorTrigger = (props: ModelSelectorTriggerProps) => JSX.Element

export function ModelSelectorPopover(props: {
  provider?: string
  model?: ModelState
  unpaid?: boolean
  trigger: ModelSelectorTrigger
  onClose?: () => void
}) {
  const dialog = useDialog()
  const mobile = createMediaQuery("(max-width: 767px)")
  const data = useData()
  const location = useWorkspaceLocation()

  const controller = createModelSelectorController({
    model: props.model,
    provider: () => props.provider,
    onSelect: () => props.onClose?.(),
  })

  const chatgptPlan = () => {
    if (!controller.current()?.startsWith("openai:")) return false

    const connection = data.location.integration
      .list(location().ref)
      ?.find((integration) => integration.id === "openai")?.connections[0]

    return connection?.type === "credential" && connection.method === "oauth"
  }

  const manage = async () => {
    const { DialogManageModels } = await import("./manage")
    void dialog.show(() => <DialogManageModels />)
  }

  const connect = async () => {
    const { DialogConnectProvider } = await import("@/providers/connect/dialog")
    void dialog.show(() => <DialogConnectProvider directory={location().directory} />)
  }

  const connectXenon = async () => {
    const { DialogConnectProvider, useProviderConnectController } = await import("@/providers/connect/dialog")
    void dialog.show(() => {
      const controller = useProviderConnectController()
      controller.select("nyx-site")
      return <DialogConnectProvider controller={controller} directory={location().directory} />
    })
  }

  return (
    <Show
      when={mobile()}
      fallback={
        <ModelSelectorPopoverView
          trigger={props.trigger}
          all={controller.all}
          models={controller.models}
          groups={controller.groups}
          current={controller.current()}
          chatgptPlan={chatgptPlan()}
          select={controller.select}
          onManage={manage}
          onConnectXenon={!props.provider || props.provider === "nyx-site" ? connectXenon : undefined}
          onClose={() => props.onClose?.()}
        />
      }
    >
      <ModelSelectorDrawer
        trigger={props.trigger}
        model={props.model}
        provider={props.provider}
        onConnect={props.unpaid ?? controller.all().every((item) => !item.cost?.input) ? connect : undefined}
        chatgptPlan={chatgptPlan()}
        onClose={() => props.onClose?.()}
        onManage={manage}
        onConnectXenon={!props.provider || props.provider === "nyx-site" ? connectXenon : undefined}
      />
    </Show>
  )
}

function ModelSelectorDrawer(props: {
  trigger: ModelSelectorTrigger
  model?: ModelState
  provider?: string
  chatgptPlan?: boolean
  onClose: () => void
  onManage: () => void
  onConnect?: () => void
  onConnectXenon?: () => void
}) {
  const language = useLanguage()

  const [store, setStore] = createStore<{
    open: boolean
    loaded: boolean
    restoreTrigger: boolean
    action?: "select" | "manage" | "connect" | "xenon"
  }>({
    open: false,
    loaded: false,
    restoreTrigger: true,
  })

  let trigger: HTMLDivElement | undefined
  let content: HTMLDivElement | undefined

  return (
    <>
      <div ref={trigger} class="min-w-0">
        {props.trigger({
          "aria-haspopup": "dialog",
          get "aria-expanded"() {
            return store.open
          },
          onClick: () => setStore({ open: true, loaded: true, restoreTrigger: true }),
        })}
      </div>
      <Show when={store.loaded}>
        <Suspense>
          <MobilePanelDrawer
            hideHeader
            title={language.t("dialog.model.select.title")}
            open={store.open}
            onOpenChange={(open) => setStore("open", open)}
            initialFocus={() => content}
            returnFocus={() => trigger?.querySelector("button") ?? undefined}
            onFinalFocus={(event) => {
              if (!store.restoreTrigger) event.preventDefault()
            }}
            onContentPresentChange={(present) => {
              if (present) return
              const action = store.action
              setStore("action", undefined)

              if (action === "manage") {
                props.onManage()

                return
              }

              if (action === "connect") {
                props.onConnect?.()

                return
              }

              if (action === "xenon") {
                props.onConnectXenon?.()
                return
              }

              if (action === "select") queueMicrotask(props.onClose)
            }}
          >
            <div
              ref={content}
              tabIndex={-1}
              data-slot="model-selector-drawer"
              class="flex min-h-0 flex-col gap-2 outline-none"
            >
              <div class="flex min-h-0 flex-col">
                <ModelList
                  mobile
                  open={store.open}
                  model={props.model}
                  provider={props.provider}
                  onSelect={() => setStore({ open: false, action: "select", restoreTrigger: false })}
                  onConnectXenon={props.onConnectXenon ? () => setStore({ open: false, action: "xenon", restoreTrigger: false }) : undefined}
                />
              </div>
              <div data-slot="model-selector-actions" class="flex flex-col gap-2">
                <Button
                  variant="ghost"
                  class="w-full !h-10 !justify-start"
                  icon="outline-sliders"
                  onClick={() => setStore({ open: false, action: "manage", restoreTrigger: false })}
                >
                  {language.t("dialog.model.manage")}
                </Button>
                <Show when={props.onConnect}>
                  <Button
                    variant="ghost"
                    class="w-full !h-10 !justify-start"
                    icon="plus"
                    onClick={() => setStore({ open: false, action: "connect", restoreTrigger: false })}
                  >
                    {language.t("command.provider.connect")}
                  </Button>
                </Show>
                <Show when={props.chatgptPlan}>
                  <div class="flex min-h-10 items-center gap-2 border-t border-v2-border-border-muted px-3 py-2 text-[13px] leading-5 text-v2-text-text-base">
                    <ProviderModelIcon provider={{ id: "openai", name: "OpenAI" }} class="shrink-0" />
                    <span class="min-w-0 flex-1 truncate">{language.t("dialog.model.chatgptPlan")}</span>
                    <ExternalLink
                      href="https://chatgpt.com/settings/usage"
                      class="flex shrink-0 items-center gap-1 rounded-sm text-v2-text-text-muted no-underline hover:text-v2-text-text-base focus-visible:outline focus-visible:outline-2"
                    >
                      {language.t("dialog.model.chatgptManageUsage")}
                      <Icon name="arrow-up-right" size="small" />
                    </ExternalLink>
                  </div>
                </Show>
              </div>
            </div>
          </MobilePanelDrawer>
        </Suspense>
      </Show>
    </>
  )
}

function createModelSelectorController(input: {
  provider: () => string | undefined
  model?: ModelState
  onSelect: () => void
}) {
  const model = input.model ?? useLocal().model

  const allModels = createMemo(() =>
    model
      .list()
      .filter((item) => model.visible({ modelID: item.id, providerID: item.provider.id }))
      .filter((item) => (input.provider() ? item.provider.id === input.provider() : true)),
  )

  return {
    all: () => model.list().filter((item) => (input.provider() ? item.provider.id === input.provider() : true)),
    models: (search: string) => {
      const query = search.trim()

      const filtered = query
        ? allModels().filter((item) => matchesModelSearch(query, [item.name, item.id, item.provider.name, modelMakerGroup(item)]))
        : allModels()

      return [...filtered].sort((a, b) => a.name.localeCompare(b.name))
    },
    groups: (models: ModelItem[], includeOther: boolean, searching: boolean) => curatedModelGroups(models, includeOther, searching),
    current: () => {
      const value = model.current()

      return value ? modelKey(value) : undefined
    },
    select: (item: ModelItem) => {
      model.set({ modelID: item.id, providerID: item.provider.id }, { recent: true })
      input.onSelect()
    },
  }
}

export function ModelSelectorPopoverView(props: {
  trigger: ModelSelectorTrigger
  all: () => ModelItem[]
  models: (search: string) => ModelItem[]
  groups: (models: ModelItem[], includeOther: boolean, searching: boolean) => { category: string; items: ModelItem[] }[]
  current: string | undefined
  chatgptPlan?: boolean
  select: (item: ModelItem) => void
  onManage: () => void
  onClose: () => void
  onConnectXenon?: () => void
}) {
  const language = useLanguage()
  const [store, setStore] = createStore({ open: false, search: "", active: "", showOther: false })
  let searchRef: HTMLInputElement | undefined
  let contentRef: HTMLDivElement | undefined
  const dismiss = createMenuDismissController(() => contentRef)

  const models = createMemo(() => props.models(store.search))
  const groups = createMemo(() => props.groups(models(), store.showOther, !!store.search.trim()))
  const hasOther = createMemo(() => props.groups(props.models(""), true, false).some((group) => !group.category))
  const showXenonSetup = () => !!props.onConnectXenon && !props.all().some(isXenon) &&
    matchesModelSearch(store.search, ["NYX Xenon.54 (Uncensored)", "nyx/xenon-54", "NYX"])
  const keys = () => [...(showXenonSetup() ? [xenonKey] : []), ...groups().flatMap((group) => group.items.map(modelKey)), ...(hasOther() && !store.search.trim() ? [otherKey] : []), manageKey]

  const initialActive = () => {
    const selected = props.current
    const options = keys()

    if (showXenonSetup() || groups().some((group) => group.items.some(isXenon))) return options[0] ?? ""
    if (selected && options.includes(selected)) return selected

    return options[0] ?? ""
  }

  const activeItem = () =>
    store.active ? contentRef?.querySelector<HTMLElement>(`[data-option-key="${CSS.escape(store.active)}"]`) : undefined

  const setOpen = (open: boolean) => {
    if (open) {
      dismiss.allowTriggerRestore()
      setStore({ open: true, active: initialActive() })
      setTimeout(() =>
        requestAnimationFrame(() => {
          searchRef?.focus()
          activeItem()?.scrollIntoView({ block: "nearest" })
        }),
      )

      return
    }

    setStore({ open: false, search: "", active: "" })
  }

  const selectModel = (item: ModelItem) => {
    dismiss.preventTriggerRestore()
    setOpen(false)
    dismiss.afterClose(() => props.select(item))
  }

  const manage = () => {
    dismiss.preventTriggerRestore()
    setOpen(false)
    dismiss.afterClose(props.onManage)
  }

  const connectXenon = () => {
    dismiss.preventTriggerRestore()
    setOpen(false)
    dismiss.afterClose(() => props.onConnectXenon?.())
  }

  const selectActive = () => {
    const item = models().find((item) => modelKey(item) === store.active)

    if (item) {
      selectModel(item)

      return
    }

    if (store.active === xenonKey) return connectXenon()
    if (store.active === otherKey) { setStore("showOther", !store.showOther); return }
    if (store.active === manageKey) manage()
  }

  const moveActive = (delta: number) => {
    const options = keys()

    if (options.length === 0) return
    const index = options.indexOf(store.active)
    const start = index === -1 ? 0 : index
    setStore("active", options[(start + delta + options.length) % options.length])
    queueMicrotask(() => activeItem()?.scrollIntoView({ block: "nearest" }))
  }

  const setSearch = (value: string) => {
    const first = props.groups(props.models(value), store.showOther, !!value.trim())[0]?.items[0]
    const connectXenon = !!props.onConnectXenon && !props.all().some(isXenon) && matchesModelSearch(value, ["NYX Xenon.54 (Uncensored)", "nyx/xenon-54", "NYX"])
    setStore({ search: value, active: connectXenon ? xenonKey : first ? modelKey(first) : manageKey })
  }

  createEffect(() => {
    if (!store.open) return
    createEventListener(
      document,
      "keydown",
      (event: KeyboardEvent) => handleDocumentSearchKeydown(searchRef, event, store.search, setSearch),
      true,
    )
  })

  return (
    <Menu open={store.open} modal={false} placement="top-start" gutter={6} onOpenChange={setOpen}>
      <Menu.Trigger as={props.trigger} />
      <Menu.Portal>
        <Menu.Content
          ref={(element: HTMLDivElement) => (contentRef = element)}
          class="w-[284px] max-w-[calc(100vw-16px)] overflow-hidden rounded-md border-0 bg-v2-background-bg-layer-01 !p-0 shadow-[var(--v2-elevation-floating)] focus:outline-none"
          classList={{ "!w-[320px]": props.chatgptPlan }}
          onPointerDownOutside={dismiss.preventTriggerRestore}
          onFocusOutside={dismiss.preventTriggerRestore}
          onCloseAutoFocus={dismiss.onCloseAutoFocus}
        >
          <div class="flex flex-col p-0.5">
            <div class="flex h-7 items-center gap-2 rounded-sm pl-3 pr-1 text-v2-icon-icon-muted">
              <Icon name="magnifying-glass" size="small" class="shrink-0" />
              <input
                ref={(el) => (searchRef = el)}
                value={store.search}
                placeholder={language.t("dialog.model.search.placeholder")}
                class="h-7 min-w-0 flex-1 border-0 bg-transparent text-[13px] font-[440] leading-5 tracking-[-0.04px] text-v2-text-text-base outline-none placeholder:text-v2-text-text-faint"
                spellcheck={false}
                autocorrect="off"
                autocomplete="off"
                autocapitalize="off"
                onInput={(event) => setSearch(event.currentTarget.value)}
                onKeyDown={(event) => {
                  if (event.key === "Tab") return
                  event.stopPropagation()

                  if (event.key === "Escape") {
                    event.preventDefault()
                    dismiss.preventTriggerRestore()
                    setOpen(false)
                    dismiss.afterClose(props.onClose)

                    return
                  }

                  if (event.altKey || event.metaKey) return

                  if (event.key === "ArrowDown") {
                    event.preventDefault()
                    moveActive(1)

                    return
                  }

                  if (event.key === "ArrowUp") {
                    event.preventDefault()
                    moveActive(-1)

                    return
                  }

                  if (event.key === "Enter" && !event.isComposing) {
                    event.preventDefault()
                    selectActive()
                  }
                }}
              />
              <Show when={store.search.trim()}>
                <button
                  type="button"
                  class="flex size-5 items-center justify-center rounded-sm bg-transparent text-v2-icon-icon-faint transition-colors hover:text-v2-icon-icon-base focus-visible:text-v2-icon-icon-base active:text-v2-icon-icon-base"
                  onPointerDown={(event) => event.preventDefault()}
                  onClick={() => setSearch("")}
                  aria-label={language.t("common.clear")}
                >
                  <Icon name="circle-xmark" />
                </button>
              </Show>
            </div>
          </div>
          <div class="h-px bg-v2-border-border-muted" />
          <ScrollView data-slot="model-selector-scroll" class="max-h-[220px] min-h-0">
            <div class="flex flex-col p-0.5 pt-0">
              <Show
                when={models().length > 0 || showXenonSetup()}
                fallback={
                  <div class="flex h-12 items-center px-3 text-[13px] font-[440] leading-5 tracking-[-0.04px] text-v2-text-text-faint">
                    {language.t("dialog.model.empty")}
                  </div>
                }
              >
                <Show when={showXenonSetup()}>
                  <Menu.Group>
                    <Menu.GroupLabel class="gap-1.5 pe-3" style={{ "padding-inline-start": "12px" }}>
                      <ProviderModelIcon provider={{ id: "nyx-site", name: "NYX" }} class="shrink-0" />
                      <span>NYX</span>
                    </Menu.GroupLabel>
                    <Menu.Item data-option-key={xenonKey} classList={{ "!bg-v2-overlay-simple-overlay-hover": store.active === xenonKey }} onMouseEnter={() => setStore("active", xenonKey)} onSelect={connectXenon}>
                      <ProviderModelIcon provider={{ id: "nyx-site", name: "NYX" }} class="shrink-0" />
                      <span class="min-w-0 flex-1 truncate leading-5">{language.t("dialog.model.xenon")}</span>
                      <Badge class="shrink-0">{language.t("dialog.model.xenon.connect")}</Badge>
                    </Menu.Item>
                  </Menu.Group>
                </Show>
                <For each={groups()}>
                  {(group) => (
                    <Menu.Group>
                      <Menu.GroupLabel class="gap-1.5 pe-3" style={{ "padding-inline-start": "12px" }}>
                        <Show when={group.category}><ModelMakerIcon model={group.items[0]} class="shrink-0" /></Show>
                        <span class="min-w-0 truncate">{group.category || language.t("dialog.model.group.other")}</span>
                      </Menu.GroupLabel>
                      <Menu.RadioGroup value={props.current}>
                        <For each={group.items}>
                          {(item) => (
                            <Tooltip
                              class="w-full"
                              placement="right-start"
                              gutter={6}
                              openDelay={0}
                              value={
                                <ModelTooltip
                                  model={item}
                                  latest={item.latest}
                                  free={isFree(item.provider.id, item.cost)}
                                  v2
                                />
                              }
                            >
                              <Menu.RadioItem
                                value={modelKey(item)}
                                data-option-key={modelKey(item)}
                                data-selected-model={props.current === modelKey(item) ? true : undefined}
                                class="scroll-my-6 w-full"
                                classList={{ "!bg-v2-overlay-simple-overlay-hover": store.active === modelKey(item) }}
                                onMouseEnter={() => {
                                  setStore("active", modelKey(item))
                                  setTimeout(() => searchRef?.focus())
                                }}
                                onSelect={() => selectModel(item)}
                              >
                                <ModelMakerIcon model={item} class="shrink-0 text-v2-icon-icon-base" />
                                <span class="min-w-0 truncate leading-5">{isXenon(item) ? language.t("dialog.model.xenon") : item.name}</span>
                                <Show when={modelRouteLabel(item, group.items, language.t("model.catalog.name"))}>
                                  {(route) => <Badge class="min-w-0 max-w-24 truncate">{route()}</Badge>}
                                </Show>
                                <Show when={isFree(item.provider.id, item.cost)}>
                                  <Badge class="shrink-0">{language.t("model.tag.free")}</Badge>
                                </Show>
                                <Show when={item.latest}>
                                  <Badge class="shrink-0">{language.t("model.tag.latest")}</Badge>
                                </Show>
                              </Menu.RadioItem>
                            </Tooltip>
                          )}
                        </For>
                      </Menu.RadioGroup>
                    </Menu.Group>
                  )}
                </For>
              </Show>
              <Show when={hasOther() && !store.search.trim()}>
                <button
                  type="button"
                  data-option-key={otherKey}
                  aria-expanded={store.showOther}
                  class="flex h-8 w-full items-center rounded-sm px-3 text-start text-[13px] text-v2-text-text-muted hover:bg-v2-overlay-simple-overlay-hover focus-visible:bg-v2-overlay-simple-overlay-hover"
                  classList={{ "!bg-v2-overlay-simple-overlay-hover": store.active === otherKey }}
                  onMouseEnter={() => setStore("active", otherKey)}
                  onClick={() => setStore("showOther", !store.showOther)}
                >
                  {language.t(store.showOther ? "dialog.model.hideOther" : "dialog.model.showOther")}
                </button>
              </Show>
            </div>
          </ScrollView>
          <div class="h-px bg-v2-border-border-muted" />
          <div class="flex flex-col p-0.5">
            <Menu.Item
              data-option-key={manageKey}
              classList={{ "!bg-v2-overlay-simple-overlay-hover": store.active === manageKey }}
              onMouseEnter={() => {
                setStore("active", manageKey)
                setTimeout(() => searchRef?.focus())
              }}
              onSelect={manage}
            >
              <Icon name="outline-sliders" size="small" />
              <span class="min-w-0 flex-1 truncate leading-5">{language.t("dialog.model.manage")}</span>
            </Menu.Item>
          </div>
          <Show when={props.chatgptPlan}>
            <div class="h-px bg-v2-border-border-muted" />
            <div class="flex min-h-10 items-center gap-2 px-3 py-2 text-[13px] leading-5 text-v2-text-text-base">
              <ProviderModelIcon provider={{ id: "openai", name: "OpenAI" }} class="shrink-0" />
              <span class="min-w-0 flex-1 truncate">{language.t("dialog.model.chatgptPlan")}</span>
              <ExternalLink
                href="https://chatgpt.com/settings/usage"
                class="flex shrink-0 items-center gap-1 rounded-sm text-v2-text-text-muted no-underline hover:text-v2-text-text-base focus-visible:outline focus-visible:outline-2"
              >
                {language.t("dialog.model.chatgptManageUsage")}
                <Icon name="arrow-up-right" size="small" />
              </ExternalLink>
            </div>
          </Show>
        </Menu.Content>
      </Menu.Portal>
    </Menu>
  )
}

export const DialogSelectModel: Component<{ provider?: string; model?: ModelState }> = (props) => {
  const dialog = useDialog()
  const language = useLanguage()
  const local = useLocal()
  const directory = () => decode64(local.slug())

  const provider = () => {
    void import("@/providers/connect/dialog").then((x) => {
      void dialog.show(() => <x.DialogConnectProvider directory={directory()} />)
    })
  }

  const manage = () => {
    void import("./manage").then((x) => {
      dialog.show(() => <x.DialogManageModels />)
    })
  }

  const connectXenon = () => {
    void import("@/providers/connect/dialog").then((x) => {
      void dialog.show(() => {
        const controller = x.useProviderConnectController()
        controller.select("nyx-site")
        return <x.DialogConnectProvider controller={controller} directory={directory()} />
      })
    })
  }

  return (
    <Dialog size="large" variant="settings">
      <DialogHeader hideClose closeLabel={language.t("common.close")}>
        <DialogTitleGroup title={language.t("dialog.model.select.title")} />
        <Button icon="plus" onClick={provider}>
          {language.t("command.provider.connect")}
        </Button>
      </DialogHeader>
      <DialogBody class="flex min-h-0 flex-1 flex-col">
        <ModelList provider={props.provider} model={props.model} onSelect={() => dialog.close()} onConnectXenon={!props.provider || props.provider === "nyx-site" ? connectXenon : undefined} />
        <div class="shrink-0 border-t border-v2-border-border-muted px-4 py-3">
          <button
            type="button"
            class="flex h-9 w-full items-center gap-2 rounded-md px-3 text-left text-[13px] font-[530] leading-text-compact tracking-[-0.04px] text-v2-text-text-base hover:bg-v2-overlay-simple-overlay-hover focus-visible:bg-v2-overlay-simple-overlay-hover focus-visible:outline-none"
            onClick={manage}
          >
            <Icon name="outline-sliders" size="small" />
            <span class="min-w-0 flex-1 truncate">{language.t("dialog.model.manage")}</span>
          </button>
        </div>
      </DialogBody>
    </Dialog>
  )
}
