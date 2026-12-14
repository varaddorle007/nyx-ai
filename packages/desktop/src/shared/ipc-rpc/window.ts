import { Schema } from "effect"
import { Rpc, RpcGroup } from "effect/rpc"

export const WindowThemeReady = Rpc.make("WindowThemeReady")

export const WindowGetFocused = Rpc.make("WindowGetFocused", { success: Schema.Boolean })

export const WindowGetFullscreen = Rpc.make("WindowGetFullscreen", { success: Schema.Boolean })

export const WindowSetFocus = Rpc.make("WindowSetFocus")

export const WindowShow = Rpc.make("WindowShow")

export const WindowLocalModel = Rpc.make("WindowLocalModel", {
  payload: {
    action: Schema.Literals(["start", "poll", "stop"]),
    engine: Schema.Literals(["ollama", "lmstudio"]),
    model: Schema.String,
  },
  success: Schema.Struct({ active: Schema.Boolean, message: Schema.String, percent: Schema.Number }),
})

export const WindowVoiceStart = Rpc.make("WindowVoiceStart", { payload: { language: Schema.String }, success: Schema.Boolean })
export const WindowVoicePoll = Rpc.make("WindowVoicePoll", { success: Schema.Struct({ status: Schema.Literals(["starting", "listening", "ended", "error"]), text: Schema.String, error: Schema.String, level: Schema.Number }) })
export const WindowVoiceStop = Rpc.make("WindowVoiceStop")

export const WindowGetZoomFactor = Rpc.make("WindowGetZoomFactor", { success: Schema.Number })

export const WindowSetZoomFactor = Rpc.make("WindowSetZoomFactor", {
  payload: { factor: Schema.Number },
})

export const WindowGetPinchZoomEnabled = Rpc.make("WindowGetPinchZoomEnabled", {
  success: Schema.Boolean,
})

export const WindowSetPinchZoomEnabled = Rpc.make("WindowSetPinchZoomEnabled", {
  payload: { enabled: Schema.Boolean },
})

export const WindowSetTitlebar = Rpc.make("WindowSetTitlebar", {
  payload: {
    theme: Schema.Struct({
      mode: Schema.Literals(["light", "dark"]),
      scheme: Schema.optionalKey(Schema.Literals(["system", "light", "dark"])),
    }),
  },
})

export const WindowRpcs = RpcGroup.make(
  WindowThemeReady,
  WindowGetFocused,
  WindowGetFullscreen,
  WindowSetFocus,
  WindowShow,
  WindowLocalModel,
  WindowVoiceStart,
  WindowVoicePoll,
  WindowVoiceStop,
  WindowGetZoomFactor,
  WindowSetZoomFactor,
  WindowGetPinchZoomEnabled,
  WindowSetPinchZoomEnabled,
  WindowSetTitlebar,
)
