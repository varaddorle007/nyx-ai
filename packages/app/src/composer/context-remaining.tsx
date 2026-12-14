import { Popover } from "@kobalte/core/popover"
import { createMemo, createSignal, Show } from "solid-js"
import { createMediaQuery } from "@solid-primitives/media"
import { useParams } from "@solidjs/router"
import { Button } from "@opencode/ui/button"
import { Icon } from "@opencode/ui/icon"
import { Spinner } from "@opencode/ui/spinner"
import { Tooltip } from "@opencode/ui/tooltip"
import { lastAssistantWithUsage } from "@opencode/client/solid"
import type { SessionMessageAssistant } from "@opencode/client/promise"
import { useData } from "@/runtime/server/current"
import { useLanguage } from "@/runtime/i18n/language"
import { showToast } from "@/shell/notifications/toast"
import { formatServerError } from "@/runtime/server/errors"
import type { ModelSelection } from "@/providers/models/selection"
import { modelCreatorName } from "@/providers/models/provider-group"

export function formatTokens(n: number): string {
  return new Intl.NumberFormat().format(Math.round(n))
}

export function formatCompact(tokens: number): string {
  if (tokens >= 1_000_000) {
    const val = tokens / 1_000_000
    return val >= 10 ? `${Math.round(val)}M` : `${val.toFixed(1).replace(/\.0$/, "")}M`
  }
  if (tokens >= 10_000) {
    return `${Math.round(tokens / 1_000)}k`
  }
  if (tokens >= 1_000) {
    return `${(tokens / 1_000).toFixed(1).replace(/\.0$/, "")}k`
  }
  return `${Math.round(tokens)}`
}

export function measuredContextUsage(
  model: { id: string; providerID: string; context: number } | undefined,
  assistant: SessionMessageAssistant | undefined,
) {
  if (!model || !assistant?.tokens || !Number.isFinite(model.context) || model.context <= 0) return
  if (assistant.model.id !== model.id || assistant.model.providerID !== model.providerID) return
  const { input, output, reasoning, cache } = assistant.tokens
  const used = input + output + reasoning + cache.read + cache.write
  if (!Number.isFinite(used) || used < 0) return
  return { max: model.context, used, remaining: Math.max(0, model.context - used) }
}

export function ComposerContextRemaining(props: {
  model: ModelSelection
  onClose?: () => void
}) {
  const params = useParams<{ id?: string; serverKey?: string }>()
  const sessionID = createMemo(() => params.id || undefined)
  const data = useData()
  const language = useLanguage()
  const mobile = createMediaQuery("(max-width: 767px)")

  const [open, setOpen] = createSignal(false)
  const [compressing, setCompressing] = createSignal(false)
  const [displayMode, setDisplayMode] = createSignal<"tokens" | "percent">("tokens")

  const selectedModel = createMemo(() => props.model.current())

  const sessionInfo = createMemo(() => {
    const id = sessionID()
    return id ? data.session.get(id) : undefined
  })

  const messages = createMemo(() => {
    const id = sessionID()
    return id ? (data.session.message.list(id) ?? []) : []
  })

  const revertID = createMemo(() => sessionInfo()?.revert?.messageID)

  const lastAssistant = createMemo(() => {
    const msgs = messages()
    if (!msgs || msgs.length === 0) return undefined
    return lastAssistantWithUsage(msgs, revertID())
  })

  const usage = createMemo(() => {
    const model = selectedModel()
    const last = lastAssistant()
    if (!model || !last || model.provider.id === "nyx-site") return
    // A later prompt or unmetered reply makes the prior measurement stale.
    const latest = messages().findLast((message) => message.type === "user" || message.type === "assistant")
    if (latest?.id !== last.id) return
    return measuredContextUsage(
      { id: model.id, providerID: model.provider.id, context: model.limit.context },
      last,
    )
  })
  const maxContext = createMemo(() => usage()?.max ?? 0)
  const usedTokens = createMemo(() => usage()?.used ?? 0)
  const remainingTokens = createMemo(() => usage()?.remaining ?? 0)

  const usedFraction = createMemo(() => {
    const max = maxContext()
    if (max <= 0) return 0
    return Math.max(0, Math.min(1, usedTokens() / max))
  })

  const usedPercent = createMemo(() => Math.round(usedFraction() * 100))

  const remainingPercent = createMemo(() => Math.max(0, Math.min(100, 100 - usedPercent())))

  const isCompacting = createMemo(() => {
    if (compressing()) return true
    const id = sessionID()
    if (!id) return false
    const pending = data.session.pending.list(id) ?? []
    if (pending.some((item) => item.type === "compaction")) return true
    return messages().some((m) => m.type === "compaction" && m.status === "running")
  })

  const canCompress = createMemo(() => {
    const id = sessionID()
    if (!id || isCompacting()) return false
    return messages().some((m) => m.type === "user")
  })

  const ringColor = createMemo(() => {
    if (isCompacting()) return "#38bdf8"
    return "#dc0018"
  })

  const trackColor = createMemo(() => {
    if (isCompacting()) return "rgba(56, 189, 248, 0.2)"
    return "rgba(220, 0, 24, 0.2)"
  })

  const radius = 10.5
  const circumference = 2 * Math.PI * radius // ~65.973
  const strokeWidth = 2.8

  const visualFraction = createMemo(() => {
    if (isCompacting()) return 0.25
    const f = usedFraction()
    if (f > 0 && f < 0.05) return 0.05
    return f
  })

  const dashOffset = createMemo(() => circumference * (1 - Math.max(0.05, visualFraction())))

  const dotAngle = createMemo(() => -Math.PI / 2 + 2 * Math.PI * Math.max(0.05, visualFraction()))
  const dotX = createMemo(() => 14 + radius * Math.cos(dotAngle()))
  const dotY = createMemo(() => 14 + radius * Math.sin(dotAngle()))

  const largeDotAngle = createMemo(() => -Math.PI / 2 + 2 * Math.PI * Math.max(0.05, usedFraction()))
  const largeDotX = createMemo(() => 20 + 16 * Math.cos(largeDotAngle()))
  const largeDotY = createMemo(() => 20 + 16 * Math.sin(largeDotAngle()))

  const handleCompress = async () => {
    const id = sessionID()
    if (!id || isCompacting() || !canCompress()) return
    setCompressing(true)
    try {
      await data.session.compact({ sessionID: id })
      showToast({
        title: "Context compressed",
        description: "Previous messages summarized to free up context window space.",
      })
    } catch (cause: unknown) {
      showToast({
        title: formatServerError(cause, language.t, language.t("common.requestFailed")),
      })
    } finally {
      setCompressing(false)
    }
  }

  const handleOpenChange = (next: boolean) => {
    setOpen(next)
    if (!next) props.onClose?.()
  }

  return (
    <Popover open={open()} onOpenChange={handleOpenChange} placement="top-start" gutter={6}>
      <Tooltip
        inactive={mobile() || open()}
        placement="top"
        gutter={4}
        value={
          <div class="flex flex-col gap-0.5 text-center">
            <Show when={usage()} fallback={<span class="font-medium">{language.t("composer.context.unavailable")}</span>}>
              <span class="font-medium">
                {language.t("composer.context.lastReply")}: {usedPercent()}% ({formatCompact(usedTokens())} / {formatCompact(maxContext())})
              </span>
              <span class="text-[10.5px] text-v2-text-text-muted">
                {language.t("composer.context.estimatedHeadroom", { count: formatTokens(remainingTokens()) })}
              </span>
            </Show>
            <span class="text-[10px] text-v2-text-text-faint">
              {isCompacting() ? "Compressing in progress..." : "Click to view details or compress"}
            </span>
          </div>
        }
      >
        <Popover.Trigger
          as="button"
          type="button"
          aria-label="Context usage"
          class="group relative flex size-7 shrink-0 items-center justify-center rounded-full text-v2-text-text-muted transition-[background-color,color,transform] duration-150 hover:bg-v2-overlay-simple-overlay-hover hover:text-v2-text-text-base active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-v2-border-border-focus"
          classList={{
            "ring-1 ring-red-500/50 animate-pulse": !!usage() && usedPercent() >= 88 && !isCompacting(),
          }}
        >
          <svg class="size-[22px]" viewBox="0 0 28 28">
            <circle
              cx="14"
              cy="14"
              r={radius}
              fill="none"
              stroke={trackColor()}
              stroke-width={strokeWidth}
            />
            <circle
              cx={14}
              cy={14}
              r={radius}
              fill="none"
              stroke={ringColor()}
              stroke-width={strokeWidth}
              stroke-linecap="round"
              stroke-dasharray={circumference.toString()}
              stroke-dashoffset={dashOffset().toString()}
              transform="rotate(-90 14 14)"
              class="transition-[stroke-dashoffset,stroke] duration-500 ease-out"
              classList={{ "animate-spin origin-center duration-1000": isCompacting() }}
            />
            <circle
              cx={dotX()}
              cy={dotY()}
              r="3.2"
              fill={trackColor()}
              class="transition-[cx,cy] duration-500 ease-out"
            />
            <circle
              cx={dotX()}
              cy={dotY()}
              r="2.2"
              fill={ringColor()}
              class="transition-[cx,cy] duration-500 ease-out"
            />
          </svg>
        </Popover.Trigger>
      </Tooltip>

      <Popover.Portal>
        <Popover.Content class="z-50 w-[310px] max-w-[calc(100vw-24px)] overflow-hidden rounded-[12px] border border-v2-border-border-base bg-v2-background-bg-base p-3.5 shadow-[var(--v2-elevation-floating)] outline-none animate-in fade-in slide-in-from-bottom-2 duration-150 ease-out">
          {/* Header */}
          <div class="flex items-center gap-3">
            <div class="relative flex size-10 shrink-0 items-center justify-center">
              <svg class="size-10" viewBox="0 0 40 40">
                <circle cx="20" cy="20" r="16" fill="none" stroke={trackColor()} stroke-width="3.5" />
                <circle
                  cx="20"
                  cy="20"
                  r="16"
                  fill="none"
                  stroke={ringColor()}
                  stroke-width="3.5"
                  stroke-linecap="round"
                  stroke-dasharray={(2 * Math.PI * 16).toString()}
                  stroke-dashoffset={((2 * Math.PI * 16) * (1 - Math.max(0.05, usedFraction()))).toString()}
                  transform="rotate(-90 20 20)"
                  class="transition-all duration-500 ease-out"
                />
                <circle cx={largeDotX()} cy={largeDotY()} r="3.8" fill={trackColor()} class="transition-[cx,cy] duration-500 ease-out" />
                <circle cx={largeDotX()} cy={largeDotY()} r="2.5" fill={ringColor()} class="transition-[cx,cy] duration-500 ease-out" />
              </svg>
              <span class="absolute font-mono text-[11px] font-bold" style={{ color: ringColor() }}>
                {usage() ? `${usedPercent()}%` : "—"}
              </span>
            </div>

            <div class="min-w-0 flex-1">
              <div class="flex items-center justify-between">
                <span class="text-[13px] font-semibold text-v2-text-text-base">Context Window</span>
                <div class="flex items-center gap-1 rounded bg-v2-background-bg-layer-02 p-0.5 text-[10px]">
                  <button
                    type="button"
                    class={`rounded px-1.5 py-0.5 transition-colors ${displayMode() === "tokens" ? "bg-v2-background-bg-base font-medium text-v2-text-text-base shadow-xs" : "text-v2-text-text-muted hover:text-v2-text-text-base"}`}
                    onClick={() => setDisplayMode("tokens")}
                  >
                    Tokens
                  </button>
                  <button
                    type="button"
                    class={`rounded px-1.5 py-0.5 transition-colors ${displayMode() === "percent" ? "bg-v2-background-bg-base font-medium text-v2-text-text-base shadow-xs" : "text-v2-text-text-muted hover:text-v2-text-text-base"}`}
                    onClick={() => setDisplayMode("percent")}
                  >
                    %
                  </button>
                </div>
              </div>
              <div class="truncate text-[12px] text-v2-text-text-muted">{selectedModel()?.name ?? "Model"}</div>
              <div class="text-[10.5px] text-v2-text-text-faint">
                {selectedModel()?.provider.id === "huggingface"
                  ? modelCreatorName(selectedModel()!) ?? language.t("model.catalog.name")
                  : selectedModel()?.provider?.name ?? "Provider"}
              </div>
            </div>
          </div>

          {/* Divider */}
          <div class="my-3 h-px bg-v2-border-border-faint" />

          <Show when={!usage()}>
            <p class="text-[11px] leading-relaxed text-v2-text-text-muted">
              {selectedModel()?.provider.id === "nyx-site"
                ? language.t("composer.context.gatewayLimit")
                : language.t("composer.context.unavailable")}
            </p>
          </Show>

          {/* Linear Progress Bar */}
          <Show when={usage()}>
          <div class="flex flex-col gap-1.5">
            <div class="flex items-center justify-between text-[11px]">
              <span class="font-medium text-v2-text-text-muted">Usage</span>
              <span class="font-mono text-v2-text-text-faint">
                {usedPercent()}% used • {remainingPercent()}% free
              </span>
            </div>
            <div class="h-2 w-full overflow-hidden rounded-full bg-v2-background-bg-layer-03">
              <div
                class="h-full rounded-full transition-all duration-500 ease-out"
                style={{
                  width: `${Math.max(usedPercent(), usedTokens() > 0 ? 2 : 0)}%`,
                  "background-color": ringColor(),
                }}
              />
            </div>
          </div>
          </Show>

          {/* Stats Grid */}
          <Show when={usage()}>
          <div class="mt-3 grid grid-cols-2 gap-2 rounded-lg bg-v2-background-bg-layer-02 p-2.5">
            <div>
              <div class="text-[10px] font-medium uppercase tracking-wider text-v2-text-text-faint">Used</div>
              <div class="font-mono text-[13px] font-semibold text-v2-text-text-base">
                {displayMode() === "tokens" ? formatTokens(usedTokens()) : `${usedPercent()}%`}
              </div>
              <div class="text-[10.5px] text-v2-text-text-muted">tokens in context</div>
            </div>
            <div class="text-end">
              <div class="text-[10px] font-medium uppercase tracking-wider text-v2-text-text-faint">Remaining</div>
              <div class="font-mono text-[13px] font-semibold text-v2-text-text-base">
                {displayMode() === "tokens" ? formatTokens(remainingTokens()) : `${remainingPercent()}%`}
              </div>
              <div class="text-[10.5px] text-v2-text-text-muted">tokens capacity free</div>
            </div>
          </div>
          <p class="mt-2 text-[10.5px] leading-tight text-v2-text-text-faint">{language.t("composer.context.lastReplyNote")}</p>
          </Show>

          {/* Breakdown details */}
          <Show when={usage() && usedTokens() > 0}>
            <div class="mt-2.5 flex flex-wrap items-center justify-between gap-y-1 rounded bg-v2-background-bg-layer-01 px-2 py-1.5 font-mono text-[11px] text-v2-text-text-muted">
              <span>Input: <strong class="text-v2-text-text-base">{formatCompact(lastAssistant()?.tokens?.input ?? 0)}</strong></span>
              <span>Output: <strong class="text-v2-text-text-base">{formatCompact(lastAssistant()?.tokens?.output ?? 0)}</strong></span>
              <Show when={(lastAssistant()?.tokens?.cache?.read ?? 0) > 0}>
                <span>Cache: <strong class="text-v2-text-text-base">{formatCompact(lastAssistant()?.tokens?.cache?.read ?? 0)}</strong></span>
              </Show>
              <Show when={(lastAssistant()?.tokens?.reasoning ?? 0) > 0}>
                <span>Reasoning: <strong class="text-v2-text-text-base">{formatCompact(lastAssistant()?.tokens?.reasoning ?? 0)}</strong></span>
              </Show>
            </div>
          </Show>

          {/* Warning if filling up */}
          <Show when={usage() && usedPercent() >= 75}>
            <div class="mt-3 flex items-start gap-2 rounded-lg border border-amber-500/25 bg-amber-500/10 p-2 text-[11px] leading-snug text-amber-300">
              <span class="text-sm">⚠️</span>
              <div>
                <span class="font-semibold">Context is filling up!</span>
                <span class="block text-amber-300/80">
                  Compress context now so NYX retains key goals and decisions without losing earlier context.
                </span>
              </div>
            </div>
          </Show>

          {/* Compress Button */}
          <div class="mt-3 flex flex-col gap-1.5">
            <Button
              variant={usedPercent() >= 75 ? "warning" : "neutral"}
              size="normal"
              class="w-full justify-center gap-2 font-medium"
              disabled={isCompacting() || !canCompress()}
              onClick={handleCompress}
            >
              <Show when={isCompacting()} fallback={<Icon name="collapse" size="small" />}>
                <Spinner class="size-3.5" />
              </Show>
              <span>{isCompacting() ? "Compressing Context..." : "Compress Context"}</span>
            </Button>

            <span class="text-center text-[10.5px] leading-tight text-v2-text-text-faint">
              {canCompress()
                ? "Summarizes prior messages into a dense overview to reclaim context window without losing memory."
                : sessionID()
                  ? "No conversation history to compress yet."
                  : "Start a conversation to enable context compression."}
            </span>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover>
  )
}
