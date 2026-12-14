/** The largest background image kept: a full-screen photo fits, a video doesn't. */
export const MAX_BACKGROUND_BYTES = 15 * 1024 * 1024

const ascii = (bytes: Uint8Array, at: number, text: string) =>
  [...text].every((char, index) => bytes[at + index] === char.charCodeAt(0))

const IMAGE_TYPES = [
  { type: "image/png", ext: "png", matches: (bytes: Uint8Array) => bytes[0] === 0x89 && ascii(bytes, 1, "PNG") },
  {
    type: "image/jpeg",
    ext: "jpg",
    matches: (bytes: Uint8Array) => bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff,
  },
  { type: "image/gif", ext: "gif", matches: (bytes: Uint8Array) => ascii(bytes, 0, "GIF8") },
  {
    type: "image/webp",
    ext: "webp",
    matches: (bytes: Uint8Array) => ascii(bytes, 0, "RIFF") && ascii(bytes, 8, "WEBP"),
  },
  { type: "image/avif", ext: "avif", matches: (bytes: Uint8Array) => ascii(bytes, 4, "ftypavi") },
]

/** What kind of image these bytes are, judged by their contents rather than a name or a header.
 *  Undefined for anything else, and for empty or oversized files. */
export function backgroundImageType(bytes: Uint8Array) {
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_BACKGROUND_BYTES) return undefined

  return IMAGE_TYPES.find((kind) => kind.matches(bytes))
}
