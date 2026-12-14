import { EOL } from "node:os"
import { Effect } from "effect"
import { Commands } from "../../commands"
import { Runtime } from "../../../framework/runtime"

export default Runtime.handler(
  Commands.commands.auth.commands.export,
  Effect.fn("cli.auth.export")(() =>
    Effect.sync(() => {
      process.stderr.write(
        "Credential export is unavailable: the public credential API omits secret values, so exporting it would create an unusable backup." +
          EOL,
      )
      process.exitCode = 1
    }),
  ),
)
