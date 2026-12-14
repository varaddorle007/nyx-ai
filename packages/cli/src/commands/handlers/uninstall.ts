import { Effect } from "effect"
import { Commands } from "../commands"
import { Runtime } from "../../framework/runtime"
import { handlePromptErrors } from "../../ui/prompt"

export default Runtime.handler(
  Commands.commands.uninstall,
  Effect.fn("cli.uninstall")(
    function* () {
      return yield* Effect.fail(new Error("NYX uninstall is unavailable until a NYX package is installed."))
    },
    handlePromptErrors,
  ),
)
