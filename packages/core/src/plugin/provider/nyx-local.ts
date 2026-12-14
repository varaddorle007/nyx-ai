import { Effect, Schema } from "effect"
import { createLocalProviderPlugin } from "./local.js"

const Response = Schema.Struct({
  data: Schema.Array(
    Schema.Struct({
      id: Schema.NonEmptyString,
      context_length: Schema.optional(Schema.Int),
      supports_tools: Schema.optional(Schema.Boolean),
    }),
  ),
})

export const make = createLocalProviderPlugin({
  id: "nyx.provider.local",
  providerID: "nyx-local",
  name: "Local API",
  discover: (client) => client.getJson("/v1/models", Response).pipe(Effect.map((result) => result.data)),
  model: (item) => ({ id: item.id, context: item.context_length, tools: item.supports_tools }),
})

export const NyxLocalPlugin = make()
