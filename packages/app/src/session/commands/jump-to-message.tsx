import { createMemo, Show } from "solid-js"
import { Dialog, DialogBody, DialogHeader, DialogTitle } from "@opencode/ui/dialog"
import { List } from "@opencode/ui/list"
import { Button } from "@opencode/ui/button"
import { useLanguage } from "@/runtime/i18n/language"

export type JumpPrompt = { id: string; text: string; created: number }

export function JumpToMessage(props: {
  prompts: JumpPrompt[]
  status?: string
  opening: boolean
  onRetry?: () => void
  onJump: (prompt: JumpPrompt) => void
}) {
  const language = useLanguage()
  const rows = createMemo(() => props.prompts.toSorted((a, b) => b.created - a.created))
  const date = createMemo(() => new Intl.DateTimeFormat(language.intl(), { dateStyle: "medium", timeStyle: "short" }))
  return (
    <Dialog>
      <DialogHeader><DialogTitle>{language.t("dialog.jump.title")}</DialogTitle></DialogHeader>
      <DialogBody>
        <Show when={props.status}>
          <div class="flex items-center gap-2 px-3" role="status">
            <span>{props.status}</span>
            <Show when={props.onRetry}><Button onClick={() => props.onRetry?.()}>{language.t("common.retry")}</Button></Show>
          </div>
        </Show>
        <List
          class="min-h-0 flex-1 px-3"
          search={{ placeholder: language.t("common.search.placeholder"), autofocus: true }}
          items={rows}
          key={(item) => item.id}
          filterKeys={["text"]}
          emptyMessage={language.t(rows().length ? "dialog.jump.noMatches" : "dialog.jump.empty")}
          onSelect={(item) => { if (item && !props.opening) props.onJump(item) }}
        >
          {(item) => (
            <div class="flex w-full items-center gap-2">
              <span class="min-w-0 flex-1 truncate" dir="auto">{item.text}</span>
              <time class="shrink-0 text-text-weak" dateTime={new Date(item.created).toISOString()}>{date().format(item.created)}</time>
            </div>
          )}
        </List>
      </DialogBody>
    </Dialog>
  )
}
