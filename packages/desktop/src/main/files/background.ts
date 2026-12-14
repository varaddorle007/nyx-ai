import { app, net } from "electron"
import { Effect, FileSystem, Path } from "effect"
import { backgroundImageType, MAX_BACKGROUND_BYTES } from "./background-image"

/** The user's own window background, kept as one file in the app's data folder. */
export function makeBackground(fs: FileSystem.FileSystem, path: Path.Path) {
  const dir = path.join(app.getPath("userData"), "backgrounds")

  const clear = fs.remove(dir, { recursive: true, force: true }).pipe(Effect.catch(() => Effect.void))

  const save = Effect.fn("DesktopFiles.backgroundSave")(function* (bytes: Uint8Array) {
    const kind = backgroundImageType(bytes)

    if (!kind) return false
    yield* clear
    yield* fs.makeDirectory(dir, { recursive: true })
    yield* fs.writeFile(path.join(dir, `custom.${kind.ext}`), bytes)

    return true
  })

  const read = Effect.fn("DesktopFiles.backgroundRead")(function* () {
    const name = (yield* fs.readDirectory(dir)).find((entry) => entry.startsWith("custom."))

    if (!name) return null
    const bytes = yield* fs.readFile(path.join(dir, name))
    const kind = backgroundImageType(bytes)

    // A copy over a plain ArrayBuffer, as the IPC schema wants.
    return kind ? { bytes: new Uint8Array(bytes), type: kind.type } : null
  })

  const download = Effect.fn("DesktopFiles.backgroundSaveUrl")(function* (url: string) {
    if (!/^https?:\/\//i.test(url)) return false
    const response = yield* Effect.tryPromise(() => net.fetch(url, { redirect: "follow" }))
    const length = Number(response.headers.get("content-length") ?? 0)

    if (!response.ok || length > MAX_BACKGROUND_BYTES) return false

    return yield* save(new Uint8Array(yield* Effect.tryPromise(() => response.arrayBuffer())))
  })

  return {
    read: () => read().pipe(Effect.catch(() => Effect.succeed(null))),
    save: (bytes: Uint8Array) => save(bytes).pipe(Effect.catch(() => Effect.succeed(false))),
    saveUrl: (url: string) => download(url).pipe(Effect.catch(() => Effect.succeed(false))),
    clear,
  }
}
