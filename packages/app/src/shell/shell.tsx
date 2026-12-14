import { Show, Suspense, type ParentProps } from "solid-js"
import { createStore } from "solid-js/store"
import { createMediaQuery } from "@solid-primitives/media"
import { ResizeHandle } from "@opencode/ui/resize-handle"
import { Titlebar } from "@/shell/titlebar/titlebar"
import { usePlatform } from "@/runtime/platform/platform"
import { ToastRegion } from "@/shell/notifications/toast"
import { UploadToastHost } from "@/composer/attachments/uploads"
import { TitlebarRightProvider } from "@/shell/titlebar/right-slot"
import { useSettingsSurface } from "@/settings/surface"
import { useSettings } from "@/settings/model"
import { ExtensionServerCover } from "@/runtime/extension/server-shell"
import { ExtensionSlot } from "@/runtime/extension/render"
import { WorkspaceSidebar } from "@/shell/sidebar/workspace-sidebar"
import { StyleBackdrop } from "@/shell/style-backdrop"

const sidebarKey = "nyx.workspace-sidebar"

function sidebarPreference(): { open: boolean; width: number } {
  if (typeof window === "undefined") return { open: true, width: 280 }
  try {
    const saved = JSON.parse(localStorage.getItem(sidebarKey) ?? "{}")
    return {
      open: typeof saved.open === "boolean" ? saved.open : true,
      width: typeof saved.width === "number" ? Math.min(360, Math.max(220, saved.width)) : 280,
    }
  } catch {
    return { open: true, width: 280 }
  }
}

export default function Layout(props: ParentProps) {
  const platform = usePlatform()
  const settings = useSettingsSurface()
  const preferences = useSettings()
  const mobile = createMediaQuery("(max-width: 767px)")

  const [state, setState] = createStore<{ tabsWidth: number; tabsMount: HTMLElement | undefined }>({
    tabsWidth: 260,
    tabsMount: undefined,
  })
  const [sidebar, setSidebar] = createStore(sidebarPreference())
  const updateSidebar = (next: Partial<typeof sidebar>) => {
    setSidebar(next)
    try {
      localStorage.setItem(sidebarKey, JSON.stringify(sidebar))
    } catch {
      /* The layout still works in memory. */
    }
  }

  const verticalTabs = () => preferences.appearance.tabLayout() === "vertical" && !mobile()
  const bottomTitlebar = () => mobile() && preferences.general.mobileTitlebarPosition() === "bottom"

  return (
    <TitlebarRightProvider>
      <StyleBackdrop />
      <div
        class="relative bg-v2-background-bg-deep flex-1 min-h-0 min-w-0 flex flex-col select-none [&_input]:select-text [&_textarea]:select-text [&_[contenteditable]]:select-text"
        style={{
          // Mobile panels only need clearance for their outer border.
          "--shell-inline-inset": mobile() ? "1px" : "8px",
          // A bottom mobile titlebar leaves main's top edge to the safe area. Native Windows chrome supplies the gap;
          // retain outer-outline clearance.
          "--shell-top-inset": bottomTitlebar()
            ? "0px"
            : platform.platform === "desktop" && platform.os === "windows"
              ? "1px"
              : "8px",
          "--shell-bottom-inset": bottomTitlebar()
            ? "8px"
            : "max(0px, calc(8px - var(--safe-area-inset-bottom, env(safe-area-inset-bottom, 0px))))",
        }}
      >
        <Titlebar
          verticalTabs={verticalTabs() ? { mount: state.tabsMount } : undefined}
          sidebar={
            !verticalTabs() && !mobile()
              ? { open: () => sidebar.open, toggle: () => updateSidebar({ open: !sidebar.open }) }
              : undefined
          }
        />
        <div class="flex flex-1 min-h-0 min-w-0 flex-row">
          <Show when={!mobile() && !verticalTabs() && !settings.active()}>
            <div class="relative shrink-0">
              <WorkspaceSidebar open={sidebar.open} width={sidebar.width} />
              <Show when={sidebar.open}>
                <ResizeHandle
                  class="-end-2 z-20"
                  direction="horizontal"
                  size={sidebar.width}
                  min={220}
                  max={360}
                  onResize={(width) => updateSidebar({ width })}
                />
              </Show>
            </div>
          </Show>
          <Show when={verticalTabs()}>
            <aside
              ref={(element) => setState("tabsMount", element)}
              data-slot="vertical-tabs-sidebar"
              class="relative flex h-full min-h-0 shrink-0 flex-col bg-v2-background-bg-deep pe-0.5 ps-2.5 pb-[var(--shell-bottom-inset,8px)] pt-[var(--shell-top-inset,8px)]"
              style={{
                width: `${state.tabsWidth}px`,
                "padding-bottom": "max(10px, var(--safe-area-inset-bottom, env(safe-area-inset-bottom, 0px)))",
              }}
            >
              <ResizeHandle
                class="-end-2"
                direction="horizontal"
                size={state.tabsWidth}
                min={140}
                max={520}
                onResize={(width) => setState("tabsWidth", width)}
              />
            </aside>
          </Show>
          {/* Size containment collapses percentage-height descendants in WebKit. */}
          <main
            class="flex-1 min-h-0 min-w-0 overflow-x-hidden flex flex-col items-start contain-content"
            style={{
              "padding-top": bottomTitlebar() ? "env(safe-area-inset-top, 0px)" : "0px",
              "padding-bottom":
                bottomTitlebar() || settings.active()
                  ? "0px"
                  : "var(--safe-area-inset-bottom, env(safe-area-inset-bottom, 0px))",
              "--settings-bottom-inset": bottomTitlebar()
                ? "40px"
                : "var(--safe-area-inset-bottom, env(safe-area-inset-bottom, 0px))",
            }}
          >
            <ExtensionServerCover>
              <Suspense>{props.children}</Suspense>
            </ExtensionServerCover>
          </main>
        </div>
        <ExtensionSlot at="window.bottom" input={{}} />
        <ToastRegion />
        <UploadToastHost />
      </div>
    </TitlebarRightProvider>
  )
}
