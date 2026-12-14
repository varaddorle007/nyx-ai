import { describe, expect, test } from "bun:test"
import { backgroundImageType, MAX_BACKGROUND_BYTES } from "./background-image"

const bytes = (...parts: (string | number[])[]) =>
  new Uint8Array(
    parts.flatMap((part) => (typeof part === "string" ? [...part].map((char) => char.charCodeAt(0)) : part)),
  )

describe("background image check", () => {
  test.each([
    ["png", bytes([0x89], "PNG", [0x0d, 0x0a]), "image/png"],
    ["jpeg", bytes([0xff, 0xd8, 0xff, 0xe0]), "image/jpeg"],
    ["gif", bytes("GIF89a"), "image/gif"],
    ["webp", bytes("RIFF", [0, 0, 0, 0], "WEBPVP8 "), "image/webp"],
    ["avif", bytes([0, 0, 0, 0x1c], "ftypavif"), "image/avif"],
    ["svg (scripts) is refused", bytes("<svg xmlns="), undefined],
    ["html named like an image is refused", bytes("<!doctype html>"), undefined],
    ["empty is refused", new Uint8Array(), undefined],
  ])("%s", (_, input, type) => {
    expect(backgroundImageType(input)?.type).toBe(type)
  })

  test("refuses images over the size limit", () => {
    const big = new Uint8Array(MAX_BACKGROUND_BYTES + 1)
    big.set([0x89, 0x50, 0x4e, 0x47])
    expect(backgroundImageType(big)).toBeUndefined()
  })
})
