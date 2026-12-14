import { Effect, Schedule, Schema } from "effect"
import { HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http"
import { define } from "@opencode/plugin/effect/plugin"
import { Integration } from "../../integration.js"
import { Model } from "../../model.js"
import { Provider } from "../../provider.js"
import type { PluginInternal } from "../internal.js"

const providerID = Provider.ID.make("nyx-site")
const integrationID = Integration.ID.make("nyx-site")
const ModelList = Schema.Struct({
  data: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      name: Schema.optional(Schema.String),
      context_length: Schema.optional(Schema.Int),
      max_output_tokens: Schema.optional(Schema.Int),
      supports_tools: Schema.optional(Schema.Boolean),
    }),
  ),
})

const supported = {
  "nyx/xenon-54": { name: "NYX Xenon.54", tools: false, context: 100_000 },
  "hermes-3-llama-3.1-405b": { name: "Hermes 3 Llama 3.1 405B", tools: false, context: 131_072 },
  "llama-4-70b-abliterated": { name: "Llama 4 70B Uncensored (Abliterated)", tools: false, context: 131_072 },
  "loki-70b-heretic-v2": { name: "Loki 70B Heretic V2.0", tools: false, context: 131_072 },
  "hf/hermes-3-70b": { name: "Hermes 3 70B (Uncensored)", tools: false, context: 131_072 },
  "hf/deepseek-r1": { name: "DeepSeek R1", tools: true, context: 163_840 },
  "hf/deepseek-v4.1-flash": { name: "DeepSeek V4.1 Flash", tools: true, context: 131_072 },
  "hf/deepseek-v4-pro": { name: "DeepSeek V4 Pro", tools: true, context: 1_048_576 },
  "hf/glm-5.3": { name: "GLM 5.3", tools: true, context: 1_048_576 },
  "hf/kimi-k3": { name: "Kimi K3", tools: true, context: 1_048_576 },
  "nousresearch/hermes-4-405b": { name: "Hermes 4 405B", tools: false, context: 131_072 },
  "anthracite-org/magnum-v4-72b": { name: "Magnum v4 72B", tools: false, context: 32_768 },
  "sao10k/l3.1-euryale-70b": { name: "Euryale 70B", tools: false, context: 131_072 },
} as const

/** The website owns model availability, billing, and the Hugging Face credential. */
export const NyxSitePlugin = define({
  id: "nyx.provider.site",
  effect: Effect.fn(function* (ctx) {
    const baseURL = siteBaseURL(process.env.NYX_SITE_API_BASE_URL ?? "http://localhost:3000")
    if (!baseURL) {
      yield* Effect.logWarning("NYX website model provider has an invalid URL; use HTTPS or a loopback HTTP URL")
      return
    }

    const http = HttpClient.filterStatusOk(yield* HttpClient.HttpClient)
    const loaded: { models: (typeof ModelList.Type)["data"] } = { models: [] }

    yield* ctx.integration.transform((editor) => {
      editor.update(integrationID, (integration) => {
        integration.name = "NYX Website"
      })
      editor.method.update({ integrationID, method: { type: "key", label: "NYX personal API key" } })
    })

    yield* ctx.provider.transform((providers) => {
      if (loaded.models.length === 0) return
      providers.update(providerID, (provider) => {
        provider.name = "NYX Website"
        provider.activation = "auto"
        provider.integrationID = integrationID
        provider.package = "@opencode/ai/providers/openai-compatible"
        // Credentials come from the V2 integration store, never from public
        // provider settings, model catalogs, or browser code.
        provider.settings = { baseURL, provider: providerID }
      })
      for (const item of loaded.models) {
        const definition = supported[item.id as keyof typeof supported]
        providers.models.update(providerID, Model.ID.make(item.id), (model) => {
          model.modelID = Model.ID.make(item.id)
          model.name = item.name || definition?.name || item.id
          model.capabilities = { tools: item.supports_tools ?? definition?.tools ?? false, input: ["text"], output: ["text"] }
          const context = item.context_length && item.context_length > 0 ? item.context_length : definition?.context ?? 8_192
          model.limit = {
            context,
            output: Math.min(item.max_output_tokens && item.max_output_tokens > 0 ? item.max_output_tokens : 8_192, context),
          }
        })
      }
    })

    const refresh = Effect.fn("NyxSitePlugin.refresh")(function* () {
      const result = yield* http
        .execute(HttpClientRequest.get(`${baseURL}/models`).pipe(HttpClientRequest.acceptJson))
        .pipe(
          Effect.flatMap(HttpClientResponse.schemaBodyJson(ModelList)),
          Effect.timeout("3 seconds"),
          Effect.option,
        )
      if (result._tag === "None") return
      // The NYX website's model endpoint is authoritative: it only advertises
      // models that its API can route. Never infer new models from other sources.
      const models = result.value.data.filter((model) => /^[\w.\-/:]{3,160}$/.test(model.id))
      if (JSON.stringify(models) === JSON.stringify(loaded.models)) return
      loaded.models = models
      yield* ctx.provider.reload()
    })
    // Seed models immediately, then keep a successful catalog through temporary website outages.
    yield* refresh()
    yield* refresh().pipe(Effect.repeat(Schedule.spaced("30 seconds")), Effect.forkScoped)
  }),
} satisfies PluginInternal.InternalPlugin)

export function siteBaseURL(value: string): string | undefined {
  if (!URL.canParse(value)) return
  const url = new URL(value)
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
  if (url.protocol !== "https:" && !(url.protocol === "http:" && loopback)) return
  if (url.username || url.password || url.search || url.hash) return
  url.pathname = `${url.pathname.replace(/\/+$/, "").replace(/\/api\/v1$/, "")}/api/v1`
  return url.toString().replace(/\/+$/, "")
}
