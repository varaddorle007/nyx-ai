import { For, Show, onCleanup, onMount } from "solid-js"
import { createStore } from "solid-js/store"
import { Icon } from "@opencode/ui/icon"
import { IconButton } from "@opencode/ui/icon-button"
import { Tooltip } from "@opencode/ui/tooltip"
import { useLanguage } from "@/runtime/i18n/language"
import { showToast } from "@/shell/notifications/toast"
import { usePlatform } from "@/runtime/platform/platform"
import { isAttachment } from "./prompt-parts"
import type { ComposerModel } from "./model"

type SpeechResult = { isFinal: boolean; 0?: { transcript: string } }
type SpeechRecognition = {
  continuous: boolean
  interimResults: boolean
  lang: string
  onresult: ((event: { results: ArrayLike<SpeechResult> }) => void) | null
  onerror: (() => void) | null
  onstart: (() => void) | null
  onend: (() => void) | null
  start(): void
  stop(): void
  abort(): void
}

type SpeechWindow = Window & {
  SpeechRecognition?: new () => SpeechRecognition
  webkitSpeechRecognition?: new () => SpeechRecognition
}

export function ComposerVoiceControl(props: { controller: ComposerModel }) {
  const language = useLanguage()
  const platform = usePlatform()
  const [state, setState] = createStore({ available: false, listening: false, ready: false, level: 0 })
  let recognition: SpeechRecognition | undefined
  let nativeSession = 0
  let pollTimer: number | undefined

  const constructor = () => {
    const browser = window as SpeechWindow
    return browser.SpeechRecognition ?? browser.webkitSpeechRecognition
  }

  const stop = () => {
    nativeSession++
    if (pollTimer !== undefined) window.clearTimeout(pollTimer)
    if (platform.voice) void platform.voice.stop()
    recognition?.stop()
    setState({ listening: false, ready: false, level: 0 })
  }

  const start = () => {
    const initial = props.controller.parts().map((part) => ({ ...part }))
    const visible = initial.filter((part) => !isAttachment(part))
    const attachments = initial.filter(isAttachment)
    const base = visible.map((part) => part.content).join("")
    const separator = base && !/\s$/.test(base) ? " " : ""
    let lastSpoken = ""

    const update = (spoken: string) => {
      if (!spoken.trim() || spoken === lastSpoken) return
      lastSpoken = spoken
      const addition = `${separator}${spoken.trim()}`
      const cursor = base.length + addition.length
      props.controller.onInput(`${base}${addition}`, [...visible, { type: "text", content: addition, start: base.length, end: cursor }, ...attachments], cursor)
      props.controller.restoreFocus(cursor)
    }

    if (platform.voice) {
      const voice = platform.voice
      const session = ++nativeSession
      setState({ listening: true, ready: false, level: 0 })
      void voice.start(language.intl()).then(async (started) => {
        if (session !== nativeSession) return
        if (!started) throw new Error("On-device voice input is unavailable.")
        const poll = async () => {
          try {
            const result = await voice.poll()
            if (session !== nativeSession) return
            if (result.status === "listening") setState("ready", true)
            setState("level", result.level)
            update(result.text)
            if (result.status === "error") {
              setState("listening", false)
              showToast({ title: language.t("prompt.voice.failed"), description: result.error })
              return
            }
            if (result.status === "ended") { setState("listening", false); return }
            pollTimer = window.setTimeout(() => void poll(), 100)
          } catch {
            if (session !== nativeSession) return
            setState("listening", false)
            showToast({ title: language.t("prompt.voice.failed") })
          }
        }
        await poll()
      }).catch((cause: unknown) => {
        if (session !== nativeSession) return
        setState("listening", false)
        showToast({ title: language.t("prompt.voice.failed"), description: cause instanceof Error ? cause.message : undefined })
      })
      return
    }

    const Recognition = constructor()
    if (!Recognition) return
    recognition?.abort()
    const next = new Recognition()
    recognition = next

    next.continuous = true
    next.interimResults = true
    next.lang = language.intl()
    next.onstart = () => { if (recognition === next) setState("ready", true) }
    next.onresult = (event) => {
      if (recognition !== next) return
      const spoken = Array.from(event.results)
        .map((result) => result[0]?.transcript ?? "")
        .join("")
        .trim()
      update(spoken)
    }
    next.onerror = () => {
      if (recognition !== next) return
      setState("listening", false)
      showToast({ title: language.t("prompt.voice.failed") })
    }
    next.onend = () => {
      if (recognition === next) setState("listening", false)
    }

    try {
      next.start()
      setState({ listening: true, ready: false })
    } catch (cause) {
      setState("listening", false)
      showToast({
        title: language.t("prompt.voice.failed"),
        description: cause instanceof Error ? cause.message : undefined,
      })
    }
  }

  onMount(() => setState("available", !!platform.voice || (platform.platform === "web" && !!constructor())))
  onCleanup(() => { if (state.listening) stop(); recognition?.abort() })

  return (
    <div class="flex min-w-0 items-center gap-2">
      <Show when={state.listening}>
        <div role="status" aria-live="polite" class="flex min-w-0 items-center gap-2 text-v2-text-text-muted">
          <span class="whitespace-nowrap text-xs">{state.ready ? language.t("prompt.voice.listening") : language.t("prompt.voice.starting")}</span>
          <span aria-hidden="true" class="hidden items-center gap-0 sm:flex">
            <For each={[0.7, 1.25, 0.9, 1.5, 1.1, 0.75]}>{(weight) => <Icon name="dot-grid" size="small" class="transition-transform duration-100 motion-reduce:transition-none" style={{ transform: `scaleY(${1 + state.level * weight * 5})`, opacity: 0.45 + state.level * 0.55 }} />}</For>
          </span>
        </div>
      </Show>
    <Tooltip
      placement="top"
      value={
        !state.available
          ? language.t("prompt.voice.unavailable")
          : state.listening
            ? language.t("prompt.voice.stop")
            : language.t("prompt.voice.start")
      }
    >
      <IconButton
        data-action="composer-voice"
        type="button"
        size="large"
        variant={state.listening ? "neutral" : "ghost-muted"}
        class="size-8! rounded-full! transition-[transform,background-color] duration-150 hover:scale-[1.04] active:scale-[0.94]"
        disabled={!state.available}
        aria-label={state.listening ? language.t("prompt.voice.stop") : language.t("prompt.voice.start")}
        aria-pressed={state.listening}
        icon={
          state.listening ? <Icon name="stop" size="small" /> : <svg width="17" height="17" viewBox="0 0 17 17" fill="none" aria-hidden="true">
            <rect x="6" y="2" width="5" height="8" rx="2.5" stroke="currentColor" stroke-width="1.4" />
            <path
              d="M3.75 8.5C3.75 11.1234 5.87665 13.25 8.5 13.25C11.1234 13.25 13.25 11.1234 13.25 8.5M8.5 13.25V15.25M6.25 15.25H10.75"
              stroke="currentColor"
              stroke-width="1.4"
              stroke-linecap="round"
            />
          </svg>
        }
        onClick={() => (state.listening ? stop() : start())}
      />
    </Tooltip>
    </div>
  )
}
