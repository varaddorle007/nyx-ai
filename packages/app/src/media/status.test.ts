import { expect, test } from "bun:test"
import { canGenerateMedia, readMediaConnection } from "./status"

test("media status distinguishes disabled, unavailable and connected accounts", () => {
  expect(readMediaConnection({ connected: true, mediaEnabled: false, account: { credits: 150 }, mediaCosts: { image: 40, video: 400 } })).toEqual({ connected: true, pending: false, enabled: false, credits: 150, costs: { image: 40, video: 400 }, error: undefined })
  expect(readMediaConnection({ connected: true })?.enabled).toBeUndefined()
  expect(readMediaConnection({ connected: "yes" })).toBeUndefined()
  expect(readMediaConnection({ connected: true, account: { credits: -1 }, mediaCosts: { image: NaN, video: 400 } })?.costs).toBeUndefined()
})

test("generation requires an enabled service, a valid prompt and enough known credits", () => {
  const ready = { prompt: "A small fox", connected: true, enabled: true, busy: false, credits: 150, cost: 40 }
  expect(canGenerateMedia(ready)).toBe(true)
  expect(canGenerateMedia({ ...ready, cost: 400 })).toBe(false)
  expect(canGenerateMedia({ ...ready, enabled: undefined })).toBe(false)
  expect(canGenerateMedia({ ...ready, connected: false })).toBe(false)
  expect(canGenerateMedia({ ...ready, prompt: "hi" })).toBe(false)
  expect(canGenerateMedia({ ...ready, busy: true })).toBe(false)
})
