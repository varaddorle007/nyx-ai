import { Credential } from "@opencode/core/credential"
import { Integration } from "@opencode/core/integration"
import { Location } from "@opencode/core/location"
import { LocationServiceMap } from "@opencode/core/location-services"
import { Plugin } from "@opencode/core/plugin"
import { siteBaseURL } from "@opencode/core/plugin/provider/nyx-site"
import { AbsolutePath } from "@opencode/core/schema"
import { MediaConnectionInput, MediaGenerateInput } from "@opencode/protocol/groups/media"
import { Global } from "@opencode/util/global"
import { Effect, Option, Schema, Stream } from "effect"
import { HttpServerRequest, HttpServerResponse } from "effect/http"
import { HttpApiBuilder } from "effect/http-api"
import { Api } from "../api"
import { ServerAuth } from "../auth"
import { locationErrors } from "../location"
import { authorizedRequest } from "../middleware/authorization"
import { createHash, randomBytes } from "node:crypto"

const JSON_HEADERS = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" }
const MAX_IMAGE_BYTES = 16 * 1024 * 1024
const MAX_VIDEO_BYTES = 64 * 1024 * 1024
const siteID = Integration.ID.make("nyx-site")
let pendingLogin: { id: string; secret: string; expires: number } | undefined
let loginError: string | undefined

export const MediaHandler = HttpApiBuilder.group(Api, "server.media", (handlers) =>
  Effect.gen(function* () {
    const global = yield* Global.Service
    const locations = yield* LocationServiceMap.Service
    const auth = yield* ServerAuth.Config
    const services = locations.get(Location.Ref.make({ directory: AbsolutePath.make(global.config) }))
    return handlers
      .handleRaw("media.connection", (ctx) => connectionStatus(ctx.request, auth).pipe(Effect.provide(services), locationErrors))
      .handleRaw("media.connect", (ctx) => connect(ctx.request, auth).pipe(Effect.provide(services), locationErrors))
      .handleRaw("media.disconnect", (ctx) => disconnect(ctx.request, auth).pipe(Effect.provide(services), locationErrors))
      .handleRaw("media.image", (ctx) => decodeAndGenerate(ctx.request, auth, "image").pipe(Effect.provide(services), locationErrors))
      .handleRaw("media.video", (ctx) => decodeAndGenerate(ctx.request, auth, "video").pipe(Effect.provide(services), locationErrors))
  }),
)

function localRequest(request: HttpServerRequest.HttpServerRequest) {
  const address = Option.getOrUndefined(request.remoteAddress)
  const origin = request.headers.origin
  const host = request.headers.host
  const parsed = host && URL.parse(`http://${host}`)
  return !!address && ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(address) &&
    !!parsed && !parsed.username && !parsed.password && parsed.pathname === "/" && !parsed.search && !parsed.hash &&
    ["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname) &&
    (!origin || ["nyx://renderer", "http://localhost:4444", "http://127.0.0.1:4444"].includes(origin))
}

function authorizedLocalRequest(request: HttpServerRequest.HttpServerRequest, auth: ServerAuth.Info) {
  if (!ServerAuth.required(auth) || !localRequest(request)) return Effect.succeed(false)
  return authorizedRequest(request, auth)
}

function websiteUrl(path: string) {
  const base = siteBaseURL(process.env.NYX_SITE_API_BASE_URL ?? "http://localhost:3000")
  return base ? new URL(`${base}/media/${path}`) : undefined
}

function readJsonBody(request: HttpServerRequest.HttpServerRequest, maxBytes: number) {
  return Effect.gen(function* () {
    let size = 0
    const chunks: Uint8Array[] = []
    const read = yield* Stream.runForEachWhile(request.stream, (chunk) => Effect.sync(() => {
      size += chunk.byteLength
      if (size > maxBytes) return false
      chunks.push(chunk)
      return true
    })).pipe(Effect.map(() => true), Effect.catch(() => Effect.succeed(false)))
    if (size > maxBytes) return { type: "too-large" } as const
    if (!read) return { type: "invalid" } as const
    const bytes = new Uint8Array(size)
    let offset = 0
    for (const chunk of chunks) {
      bytes.set(chunk, offset)
      offset += chunk.byteLength
    }
    const decoded = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Unknown))(new TextDecoder().decode(bytes))
    if (Option.isNone(decoded)) return { type: "invalid" } as const
    return { type: "body", value: decoded.value } as const
  })
}

function siteConnection() {
  return Effect.gen(function* () {
    yield* Plugin.awaitActivation
    const integration = yield* Integration.Service
    const connection = yield* integration.connection.active(siteID)
    const value = connection ? yield* integration.connection.resolve(connection).pipe(Effect.orDie) : undefined
    return { integration, key: value?.type === "key" ? value.key : undefined }
  })
}

function connectionStatus(request: HttpServerRequest.HttpServerRequest, auth: ServerAuth.Info) {
  return Effect.gen(function* () {
    if (!(yield* authorizedLocalRequest(request, auth))) return HttpServerResponse.jsonUnsafe({ error: "Desktop media settings are available only on this device." }, { status: 403, headers: JSON_HEADERS })
    let connection = yield* siteConnection()
    if (pendingLogin && pendingLogin.expires <= Date.now()) {
      pendingLogin = undefined
      loginError = "Sign-in expired. Please try again."
    }
    const pending = pendingLogin
    if (!connection.key && pending) {
      const url = websiteUrl("../desktop/exchange")
      const result = url ? yield* Effect.promise(() => fetch(url, {
        method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ id: pending.id, secret: pending.secret }), cache: "no-store", redirect: "error", signal: AbortSignal.timeout(5_000),
      }).then(async (response) => {
        if (response.status === 409) return { error: "NYX account has reached its API key limit. Revoke a key on the website and try again." }
        if (response.status === 403) return { error: "Sign-in expired. Please try again." }
        if (response.status !== 200) return undefined
        const result: unknown = await response.json()
        return typeof result === "object" && result !== null && "key" in result && typeof result.key === "string" && /^nyx_live_[A-Za-z0-9_-]{32}$/.test(result.key) ? { key: result.key } : undefined
      }).catch(() => undefined)) : undefined
      if (result?.error && pendingLogin === pending) {
        loginError = result.error
        pendingLogin = undefined
      }
      if (result?.key) {
        yield* connection.integration.connection.key({ integrationID: siteID, key: result.key }).pipe(Effect.orDie)
        if (pendingLogin === pending) pendingLogin = undefined
        connection = yield* siteConnection()
      }
    }
    if (!connection.key) return HttpServerResponse.jsonUnsafe({ connected: false, pending: !!pendingLogin, error: loginError }, { headers: JSON_HEADERS })
    const url = websiteUrl("connection")
    const details = url ? yield* Effect.promise(() => fetch(url, {
      headers: { Authorization: `Bearer ${connection.key}`, Accept: "application/json" },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
    }).then(async (response) => {
      if (!response.ok) return undefined
      const body: unknown = await response.json()
      const schema = Schema.Struct({ enabled: Schema.Boolean, credits: Schema.optionalKey(Schema.Struct({ image: Schema.Number, video: Schema.Number })), account: Schema.optionalKey(Schema.Struct({ name: Schema.String, email: Schema.NullOr(Schema.String), plan: Schema.String, credits: Schema.Number })) })
      const decoded = Schema.decodeUnknownOption(schema)(body)
      return Option.isSome(decoded) ? decoded.value : undefined
    }).catch(() => undefined)) : undefined
    return HttpServerResponse.jsonUnsafe({ connected: true, account: details?.account, mediaEnabled: details?.enabled, mediaCosts: details?.credits, billingURL: url ? new URL("/billing", url).href : undefined }, { headers: JSON_HEADERS })
  })
}

function connect(request: HttpServerRequest.HttpServerRequest, auth: ServerAuth.Info) {
  return Effect.gen(function* () {
    if (!(yield* authorizedLocalRequest(request, auth))) return HttpServerResponse.jsonUnsafe({ error: "Desktop media settings are available only on this device." }, { status: 403, headers: JSON_HEADERS })
    if (request.headers["content-type"]?.split(";")[0] !== "application/json")
      return HttpServerResponse.jsonUnsafe({ error: "Send a JSON API key." }, { status: 415, headers: JSON_HEADERS })
    if (Number(request.headers["content-length"]) > 4_096)
      return HttpServerResponse.jsonUnsafe({ error: "The request is too large." }, { status: 413, headers: JSON_HEADERS })
    const body = yield* readJsonBody(request, 4_096)
    if (body.type === "too-large")
      return HttpServerResponse.jsonUnsafe({ error: "The request is too large." }, { status: 413, headers: JSON_HEADERS })
    if (body.type === "body" && typeof body.value === "object" && body.value !== null && "action" in body.value && body.value.action === "sign-in") {
      const base = siteBaseURL(process.env.NYX_SITE_API_BASE_URL ?? "http://localhost:3000")
      if (!base) return HttpServerResponse.jsonUnsafe({ error: "NYX website API URL is invalid." }, { status: 503, headers: JSON_HEADERS })
      const id = randomBytes(24).toString("base64url")
      const secret = randomBytes(32).toString("base64url")
      loginError = undefined
      pendingLogin = { id, secret, expires: Date.now() + 5 * 60_000 }
      const url = new URL("/desktop/connect", base)
      url.searchParams.set("id", id)
      url.searchParams.set("challenge", createHash("sha256").update(secret).digest("base64url"))
      return HttpServerResponse.jsonUnsafe({ url: url.href }, { headers: JSON_HEADERS })
    }
    const decoded = Schema.decodeUnknownOption(MediaConnectionInput)(body.type === "body" ? body.value : undefined)
    if (Option.isNone(decoded) || !("apiKey" in decoded.value) || !/^nyx_live_[A-Za-z0-9_-]{32}$/.test(decoded.value.apiKey))
      return HttpServerResponse.jsonUnsafe({ error: "Enter a valid NYX website API key." }, { status: 400, headers: JSON_HEADERS })
    const url = websiteUrl("connection")
    if (!url) return HttpServerResponse.jsonUnsafe({ error: "NYX website API URL is invalid." }, { status: 503, headers: JSON_HEADERS })
    const key = decoded.value.apiKey
    const verified = yield* Effect.promise(() => fetch(url, {
      method: "GET",
      headers: { Authorization: `Bearer ${key}`, Accept: "application/json" },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
    }).then((response) => response.ok ? response.json().then((value: unknown) =>
      typeof value === "object" && value !== null && "connected" in value && value.connected === true) : false,
    ).catch(() => false))
    if (!verified) return HttpServerResponse.jsonUnsafe({ error: "The NYX website could not verify this API key." }, { status: 401, headers: JSON_HEADERS })
    const credentials = yield* Credential.Service
    const saved = yield* credentials.list(siteID)
    yield* Effect.forEach(saved, (credential) => credentials.remove(credential.id), { discard: true })
    const connection = yield* siteConnection()
    yield* connection.integration.connection.key({ integrationID: siteID, key }).pipe(Effect.orDie)
    return HttpServerResponse.jsonUnsafe({ connected: true }, { headers: JSON_HEADERS })
  })
}

function disconnect(request: HttpServerRequest.HttpServerRequest, auth: ServerAuth.Info) {
  return Effect.gen(function* () {
    if (!(yield* authorizedLocalRequest(request, auth))) return HttpServerResponse.jsonUnsafe({ error: "Desktop media settings are available only on this device." }, { status: 403, headers: JSON_HEADERS })
    pendingLogin = undefined
    loginError = undefined
    const connection = yield* siteConnection()
    const revokeURL = websiteUrl("../desktop/revoke")
    if (connection.key && revokeURL) yield* Effect.promise(() => fetch(revokeURL, {
      method: "POST", headers: { Authorization: `Bearer ${connection.key}` }, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(5_000),
    }).catch(() => undefined))
    const credentials = yield* Credential.Service
    const saved = yield* credentials.list(siteID)
    yield* Effect.forEach(saved, (credential) => credentials.remove(credential.id), { discard: true })
    return HttpServerResponse.jsonUnsafe({ connected: false }, { headers: JSON_HEADERS })
  })
}

function decodeAndGenerate(request: HttpServerRequest.HttpServerRequest, auth: ServerAuth.Info, kind: "image" | "video") {
  return Effect.gen(function* () {
    if (!(yield* authorizedLocalRequest(request, auth)))
      return HttpServerResponse.jsonUnsafe({ error: "Desktop media generation is available only on this device." }, { status: 403, headers: JSON_HEADERS })
    if (request.headers["content-type"]?.split(";")[0] !== "application/json")
      return HttpServerResponse.jsonUnsafe({ error: "Send a JSON prompt." }, { status: 415, headers: JSON_HEADERS })
    if (Number(request.headers["content-length"]) > 8_192)
      return HttpServerResponse.jsonUnsafe({ error: "The prompt is too large." }, { status: 413, headers: JSON_HEADERS })
    const body = yield* readJsonBody(request, 8_192)
    if (body.type === "too-large")
      return HttpServerResponse.jsonUnsafe({ error: "The prompt is too large." }, { status: 413, headers: JSON_HEADERS })
    const decoded = Schema.decodeUnknownOption(MediaGenerateInput)(body.type === "body" ? body.value : undefined)
    if (Option.isNone(decoded))
      return HttpServerResponse.jsonUnsafe({ error: "Enter a valid prompt." }, { status: 400, headers: JSON_HEADERS })
    const connection = yield* siteConnection()
    return yield* Effect.promise(() => generate(decoded.value.prompt, kind, connection.key))
  })
}

async function generate(promptInput: string, kind: "image" | "video", key?: string) {
  const prompt = promptInput.trim()
  if (!prompt || prompt.length > 1_000)
    return HttpServerResponse.jsonUnsafe({ error: "Enter a prompt of at most 1,000 characters." }, { status: 400, headers: JSON_HEADERS })
  if (!key)
    return HttpServerResponse.jsonUnsafe({ error: "Connect your NYX website API key to generate media." }, { status: 503, headers: JSON_HEADERS })
  const url = websiteUrl(kind === "image" ? "images" : "videos")
  if (!url)
    return HttpServerResponse.jsonUnsafe({ error: "NYX website API URL is invalid." }, { status: 503, headers: JSON_HEADERS })

  const maxBytes = kind === "image" ? MAX_IMAGE_BYTES : MAX_VIDEO_BYTES
  return fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", Accept: kind === "image" ? "image/png,image/jpeg,image/webp" : "video/mp4,video/webm" },
    body: JSON.stringify({ prompt }),
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(kind === "image" ? 150_000 : 270_000),
  })
    .then(async (response) => {
      if (!response.ok) {
        const status = [400, 401, 402, 403, 429, 503].includes(response.status) ? response.status : 502
        const body: unknown = await response.json().catch(() => undefined)
        const code = typeof body === "object" && body !== null && "error" in body && typeof body.error === "object" && body.error !== null && "code" in body.error && typeof body.error.code === "string" ? body.error.code : ""
        const message = status === 402 ? `Your NYX account needs more credits to generate ${kind === "image" ? "an image" : "a video"}.`
          : code === "quota_reached" ? "The media budget or your monthly generation limit has been reached."
          : code === "provider_credits_exhausted" ? "The media provider has run out of credits."
          : status === 429 ? "Cloud generation is busy. Try again shortly."
          : status === 503 ? "Image and video generation is not available on the NYX website."
          : status === 401 || status === 403 ? "Your NYX website API key cannot use this media model."
          : "Cloud generation failed. Please try again."
        return HttpServerResponse.jsonUnsafe({ error: message }, { status, headers: JSON_HEADERS })
      }

      const mime = response.headers.get("content-type")?.split(";")[0]
      if (!(kind === "image" ? ["image/png", "image/jpeg", "image/webp"] : ["video/mp4", "video/webm"]).includes(mime ?? ""))
        return HttpServerResponse.jsonUnsafe({ error: "The cloud model returned an unexpected file type." }, { status: 502, headers: JSON_HEADERS })
      const length = Number(response.headers.get("content-length"))
      if (length > maxBytes || !response.body)
        return HttpServerResponse.jsonUnsafe({ error: "The generated file is too large to display." }, { status: 502, headers: JSON_HEADERS })

      const reader = response.body.getReader()
      const parts: Uint8Array[] = []
      let size = 0
      while (true) {
        const next = await reader.read()
        if (next.done) break
        size += next.value.byteLength
        if (size > maxBytes) {
          await reader.cancel()
          return HttpServerResponse.jsonUnsafe({ error: "The generated file is too large to display." }, { status: 502, headers: JSON_HEADERS })
        }
        parts.push(next.value)
      }
      const bytes = new Uint8Array(size)
      let offset = 0
      for (const part of parts) {
        bytes.set(part, offset)
        offset += part.byteLength
      }
      return HttpServerResponse.uint8Array(bytes, { contentType: mime, headers: JSON_HEADERS })
    })
    .catch((cause: unknown) =>
      HttpServerResponse.jsonUnsafe(
        { error: cause instanceof Error && cause.name === "TimeoutError" ? "Cloud generation timed out." : "Cloud generation could not be reached." },
        { status: cause instanceof Error && cause.name === "TimeoutError" ? 504 : 502, headers: JSON_HEADERS },
      ),
    )
}
