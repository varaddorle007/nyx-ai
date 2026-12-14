import { Effect } from "effect"
import { Commands } from "../commands"
import { Runtime } from "../../framework/runtime"
import { handlePromptErrors } from "../../ui/prompt"

export default Runtime.handler(
  Commands.commands.upgrade,
  Effect.fn("cli.upgrade")(
    function* () {
      return yield* Effect.fail(new Error("NYX updates are unavailable until a NYX release feed is configured."))
    },
    handlePromptErrors,
  ),
)
