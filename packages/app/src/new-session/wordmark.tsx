import { Logo } from "@opencode/ui/logo"

export function NewSessionWordmark() {
  return (
    <div
      data-component="new-session-wordmark"
      aria-hidden="true"
      class="pointer-events-none mx-auto flex justify-center text-v2-background-bg-inverse"
    >
      <Logo class="block w-32 opacity-90" />
    </div>
  )
}
