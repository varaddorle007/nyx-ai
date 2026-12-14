import { createResource, onCleanup, Show } from "solid-js"
import { Portal } from "solid-js/web"
import { useTheme } from "@opencode/ui/theme/context"
import { usePlatform } from "@/runtime/platform/platform"
import "@opencode/ui/theme/style.css"

/** The window background under a style theme: the style's art, or the user's own image. */
export function StyleBackdrop() {
  const theme = useTheme()
  const platform = usePlatform()
  const [image] = createResource<string | undefined, number | false>(
    () => theme.backdrop().image || false,
    async (_, previous) => {
      const blob = await platform.background?.read().catch(() => null)

      if (previous.value) URL.revokeObjectURL(previous.value)

      return blob ? URL.createObjectURL(blob) : undefined
    },
  )

  onCleanup(() => {
    const url = image.latest

    if (url) URL.revokeObjectURL(url)
  })

  return (
    <Show when={theme.style()}>
      <Portal>
        <div
          data-component="nyx-backdrop"
          data-custom={image.latest && theme.backdrop().image ? "" : undefined}
          aria-hidden="true"
          style={{
            "--nyx-backdrop-dim": String(theme.backdrop().dim),
            "--nyx-backdrop-blur": `${theme.backdrop().blur}px`,
            "--nyx-backdrop-art":
              image.latest && theme.backdrop().image ? `url("${image.latest}") center / cover no-repeat` : undefined,
          }}
        >
          <div data-slot="nyx-backdrop-art" />
          <div data-slot="nyx-backdrop-fx" />
          <div data-slot="nyx-backdrop-dim" />
        </div>
      </Portal>
    </Show>
  )
}
