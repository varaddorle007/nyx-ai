import { LLM } from "@opencode/ai"
import { LLMClient, RequestExecutor } from "@opencode/ai/route"
import { Integration } from "@opencode/core/integration"
import { Model } from "@opencode/core/model"
import { ModelResolver } from "@opencode/core/model-resolver"
import { Plugin } from "@opencode/core/plugin"
import { PluginHost } from "@opencode/core/plugin/host"
import { ProviderPlugins } from "@opencode/core/plugin/provider"
import { NyxSitePlugin, siteBaseURL } from "@opencode/core/plugin/provider/nyx-site"
import { Provider } from "@opencode/core/provider"
import { describe, expect, test } from "bun:test"
import { Effect, Layer } from "effect"
import { withEnv } from "../fixture/env"
import { testEffect } from "../lib/effect"
import { PluginTestLayer } from "./fixture"

const it = testEffect(PluginTestLayer)

const until = <A>(read: Effect.Effect<A>, matches: (value: A) => boolean): Effect.Effect<A, Error> =>
  Effect.gen(function* () {
    const deadline = Date.now() + 3_000
    while (Date.now() < deadline) {
      const value = yield* read
      if (matches(value)) return value
      yield* Effect.promise(() => Bun.sleep(10))
    }
    return yield* Effect.fail(new Error("NYX website model discovery timed out"))
  })

describe("NyxSitePlugin", () => {
  test("accepts HTTPS and loopback endpoints only", () => {
    expect(siteBaseURL("https://nyx.example.com")).toBe("https://nyx.example.com/api/v1")
    expect(siteBaseURL("http://localhost:3000/api/v1")).toBe("http://localhost:3000/api/v1")
    expect(siteBaseURL("http://127.0.0.1:3000")).toBe("http://127.0.0.1:3000/api/v1")
    expect(siteBaseURL("http://nyx.example.com")).toBeUndefined()
    expect(siteBaseURL("https://key:secret@nyx.example.com")).toBeUndefined()
  })

  it.live("exposes only website-advertised models and sends the stored key only with inference", () =>
    Effect.acquireUseRelease(
      Effect.sync(() => {
        const requests: Array<{ path: string; authorization: string | null }> = []
        return {
          requests,
          server: Bun.serve({
            hostname: "127.0.0.1",
            port: 0,
            async fetch(request) {
              const path = new URL(request.url).pathname
              requests.push({ path, authorization: request.headers.get("authorization") })
              if (path === "/api/v1/models")
                return Response.json({
                  object: "list",
                  data: [
                    { id: "hf/deepseek-v4-pro", name: "DeepSeek V4 Pro", context_length: 65_536 },
                    { id: "openai/gpt-6.1-sol", name: "GPT 6.1 Sol", context_length: 128_000, max_output_tokens: 16_384, supports_tools: true },
                    { id: "invalid model id", name: "Invalid" },
                  ],
                })
              if (path === "/api/v1/chat/completions") {
                const body = (await request.json()) as { model: string }
                expect(body.model).toBe("hf/deepseek-v4-pro")
                const chunk = (delta: Record<string, string>, finish_reason: string | null = null) =>
                  `data: ${JSON.stringify({
                    id: "chatcmpl-test",
                    object: "chat.completion.chunk",
                    created: 1,
                    model: body.model,
                    choices: [{ index: 0, delta, finish_reason }],
                  })}\n\n`
                return new Response(
                  `${chunk({ role: "assistant" })}${chunk({ content: "NYX V2 connected" })}${chunk({}, "stop")}data: [DONE]\n\n`,
                  { headers: { "content-type": "text/event-stream" } },
                )
              }
              return new Response(null, { status: 404 })
            },
          }),
        }
      }),
      ({ requests, server }) =>
        withEnv(
          {
            NYX_SITE_API_BASE_URL: server.url.origin,
          },
          () =>
            Effect.gen(function* () {
              expect(ProviderPlugins.map((item) => item.id)).toContain(NyxSitePlugin.id)
              const plugins = yield* Plugin.Service
              const host = yield* PluginHost.make(plugins)
              yield* NyxSitePlugin.effect(host)
              const providers = yield* Provider.Service
              const models = yield* Model.Service
              const integrations = yield* Integration.Service
              const id = Provider.ID.make("nyx-site")
              yield* integrations.connection.key({ integrationID: Integration.ID.make("nyx-site"), key: "nyx_live_test_secret" })
              const model = yield* until(models.get(id, Model.ID.make("hf/deepseek-v4-pro")), Boolean)
              const provider = yield* providers.get(id)
              expect(provider?.settings).toEqual({ baseURL: `${server.url.origin}/api/v1`, provider: id })
              expect(JSON.stringify(provider)).not.toContain("nyx_live_test_secret")
              expect((yield* providers.available()).some((item) => item.id === id)).toBe(true)
              expect(model?.limit.context).toBe(65_536)
              const gatewayModel = yield* models.get(id, Model.ID.make("openai/gpt-6.1-sol"))
              expect(gatewayModel?.limit).toEqual({ context: 128_000, output: 16_384 })
              expect(gatewayModel?.capabilities.tools).toBe(true)
              expect(yield* models.get(id, Model.ID.make("invalid model id"))).toBeUndefined()
              expect(yield* models.get(id, Model.ID.make("hf/glm-5.3"))).toBeUndefined()

              const connection = yield* integrations.connection.active(Integration.ID.make("nyx-site"))
              const credential = connection ? yield* integrations.connection.resolve(connection) : undefined
              expect(credential?.type).toBe("key")
              if (!provider || !model) return yield* Effect.fail(new Error("NYX provider was not discovered"))
              const runtime = yield* ModelResolver.fromCatalogModel(
                { ...model, settings: Provider.mergeOverlay(provider.settings, model.settings) },
                credential,
              )
              const result = yield* LLM.generate(LLM.request({ model: runtime, prompt: "ping" })).pipe(
                Effect.provide(LLMClient.layer.pipe(Layer.provide(RequestExecutor.layer))),
              )
              expect(result.text).toBe("NYX V2 connected")
              expect(requests).toContainEqual({ path: "/api/v1/models", authorization: null })
              expect(requests).toContainEqual({
                path: "/api/v1/chat/completions",
                authorization: "Bearer nyx_live_test_secret",
              })

              if (connection?.type === "credential") yield* integrations.connection.remove(connection.id)
              expect((yield* providers.available()).some((item) => item.id === id)).toBe(false)
              yield* integrations.connection.key({ integrationID: Integration.ID.make("nyx-site"), key: "nyx_live_saved_key" })
              expect((yield* providers.available()).some((item) => item.id === id)).toBe(true)
              expect((yield* integrations.connection.active(Integration.ID.make("nyx-site")))?.type).toBe("credential")
            }),
        ),
      ({ server }) => Effect.sync(() => server.stop(true)),
    ),
  )
})
