import { Schema } from "effect"
import { HttpApiEndpoint, HttpApiGroup, HttpApiSchema, OpenApi } from "effect/http-api"
import { LocationNotFoundError } from "../errors.js"

export const MediaGenerateInput = Schema.Struct({ prompt: Schema.String })
export const MediaConnectionInput = Schema.Union([
  Schema.Struct({ apiKey: Schema.String }),
  Schema.Struct({ action: Schema.Literal("sign-in") }),
])
export const MediaConnectionStatus = Schema.Struct({
  connected: Schema.Boolean,
  pending: Schema.optionalKey(Schema.Boolean),
  error: Schema.optionalKey(Schema.String),
  mediaEnabled: Schema.optionalKey(Schema.Boolean),
  mediaCosts: Schema.optionalKey(Schema.Struct({ image: Schema.Number, video: Schema.Number })),
  account: Schema.optionalKey(Schema.Struct({ name: Schema.String, email: Schema.NullOr(Schema.String), plan: Schema.String, credits: Schema.Number })),
  billingURL: Schema.optionalKey(Schema.String),
})
export const MediaConnectResult = Schema.Union([MediaConnectionStatus, Schema.Struct({ url: Schema.String })])

export const MediaGroup = HttpApiGroup.make("server.media")
  .add(
    HttpApiEndpoint.get("media.connection", "/api/media/connection", {
      success: MediaConnectionStatus,
      error: LocationNotFoundError,
    }).annotateMerge(OpenApi.annotations({ identifier: "media.connection", summary: "Check NYX media connection" })),
    HttpApiEndpoint.put("media.connect", "/api/media/connection", {
      payload: MediaConnectionInput,
      success: MediaConnectResult,
      error: LocationNotFoundError,
    }).annotateMerge(OpenApi.annotations({ identifier: "media.connect", summary: "Connect NYX media" })),
    HttpApiEndpoint.delete("media.disconnect", "/api/media/connection", {
      success: MediaConnectionStatus,
      error: LocationNotFoundError,
    }).annotateMerge(OpenApi.annotations({ identifier: "media.disconnect", summary: "Disconnect NYX media" })),
  )
  .add(
    HttpApiEndpoint.post("media.image", "/api/media/images", {
      payload: MediaGenerateInput,
      success: Schema.Uint8Array.pipe(HttpApiSchema.asUint8Array({ contentType: "image/png" })),
      error: LocationNotFoundError,
    }).annotateMerge(OpenApi.annotations({ identifier: "media.image", summary: "Generate an image" })),
    HttpApiEndpoint.post("media.video", "/api/media/videos", {
      payload: MediaGenerateInput,
      success: Schema.Uint8Array.pipe(HttpApiSchema.asUint8Array({ contentType: "video/mp4" })),
      error: LocationNotFoundError,
    }).annotateMerge(OpenApi.annotations({ identifier: "media.video", summary: "Generate a video" })),
  )
  .annotateMerge(OpenApi.annotations({ title: "media", description: "NYX desktop cloud media bridge." }))
