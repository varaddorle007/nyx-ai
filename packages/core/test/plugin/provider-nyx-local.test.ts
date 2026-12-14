import { Bus } from "@opencode/core/bus"
import { ConfigNormalize } from "@opencode/core/config/normalize"
import { Config } from "@opencode/core/config"
import { Model } from "@opencode/core/model"
import { Plugin } from "@opencode/core/plugin"
import { PluginHost } from "@opencode/core/plugin/host"
import { make } from "@opencode/core/plugin/provider/nyx-local"
import { Provider } from "@opencode/core/provider"
import { Document, Event, Info, Patch } from "@opencode/schema/config"
import { expect, test } from "bun:test"
import { Effect, Layer, Schema } from "effect"
import { testEffect } from "../lib/effect"
import { PluginTestLayer } from "./fixture"

const it = testEffect(Layer.merge(PluginTestLayer, Config.testLayer()))
test("only loopback API addresses can be saved and a shell change stays independent", () => {
  const decode = Schema.decodeUnknownSync(Patch)
  const file = { shell: "/bin/zsh", localModelURL: "http://127.0.0.1:8080/v1" }
  expect(ConfigNormalize.normalize(file)).toMatchObject({ type: "normalized", encoded: file })
  expect(decode({ shell: "bash" })).toEqual({ shell: "bash" })
  expect(decode({ localModelURL: null })).toEqual({ localModelURL: null })
  for (const address of ["http://localhost:8080/v1", "http://127.0.0.1:65535/v1", "https://[::1]/v1"])
    expect(decode({ localModelURL: address })).toEqual({ localModelURL: address })
  for (const address of [
    "http://example.com/v1",
    "http://localhost:65536/v1",
    "http://localhost@other/v1",
    "file:///v1",
    "http://127.0.0.1/v1?key=1",
  ])
    expect(() => decode({ localModelURL: address })).toThrow()
})

it.live("discovers, configures and disconnects a custom local API without a NYX credential", () =>
  Effect.acquireUseRelease(
    Effect.sync(() =>
      Bun.serve({
        port: 0,
        hostname: "127.0.0.1",
        fetch(request) {
          if (new URL(request.url).pathname !== "/v1/models" || request.headers.has("authorization"))
            return new Response(null, { status: 403 })
          return Response.json({ data: [{ id: "test/model", supports_tools: true, context_length: 8192 }] })
        },
      }),
    ),
    (server) =>
      Effect.gen(function* () {
        const config = yield* Config.Test
        const bus = yield* Bus.Service
        const providers = yield* Provider.Service
        const models = yield* Model.Service
        const id = Provider.ID.make("nyx-local")
        const baseURL = server.url.origin + "/v1"
        const plugin = yield* Plugin.Service
        const host = yield* PluginHost.make(plugin)
        yield* make().effect(host)
        expect(yield* providers.get(id)).toBeUndefined()
        yield* config.setEntries([new Document({ type: "document", info: new Info({ localModelURL: baseURL }) })])
        yield* bus.publish(Event.Updated, {})
        const wait = Effect.fn(function* (connected: boolean) {
          for (let i = 0; i < 300; i++) {
            if (!!(yield* providers.get(id)) === connected) return
            yield* Effect.promise(() => Bun.sleep(10))
          }
          return yield* Effect.fail(new Error("Local configuration did not refresh"))
        })
        yield* wait(true)
        expect((yield* providers.get(id))?.settings).toMatchObject({ baseURL, apiKey: "" })
        expect(yield* models.get(id, Model.ID.make("test/model"))).toMatchObject({
          capabilities: { tools: true },
          limit: { context: 8192 },
        })
        yield* config.setEntries([])
        yield* bus.publish(Event.Updated, {})
        yield* wait(false)
      }),
    (server) => Effect.promise(() => server.stop(true)),
  ),
)
