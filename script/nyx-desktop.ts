import { $ } from "bun"
import path from "node:path"
import { readdir } from "node:fs/promises"
import { checkBackend } from "./nyx-smoke"

const root = path.resolve(import.meta.dirname, "..")
const cli = path.join(root, "packages/cli")
const desktop = path.join(root, "packages/desktop")
const os = process.platform === "win32" ? "windows" : process.platform
const arch = process.arch
if (!["windows", "darwin", "linux"].includes(os) || !["arm64", "x64"].includes(arch))
  throw new Error("Unsupported platform " + os + "/" + arch)
const target = "opencode-" + os + "-" + arch + (arch === "x64" ? "-baseline" : "")
const flags = os === "windows" ? ["--win", "nsis"] : os === "darwin" ? ["--mac", "--dir"] : ["--linux", "AppImage"]
const env = {
  ...process.env,
  OPENCODE_CHANNEL: "prod",
  OPENCODE_CLI_DIST: path.join(cli, "dist-ci"),
  CSC_IDENTITY_AUTO_DISCOVERY: "false",
}
await $`bun run script/build.ts --target=${target} --skip-install --skip-web-ui --outdir=dist-ci`
  .cwd(cli)
  .env({ ...process.env, OPENCODE_CHANNEL: "local" })
await $`bun run build`.cwd(desktop).env(env)
const binary = path.join(desktop, "resources", os === "windows" ? "opencode-cli.exe" : "opencode-cli")
await $`${binary} --version`.cwd(desktop)
await checkBackend(binary)
await $`bun run package ${flags} ${"--" + arch} --publish never`.cwd(desktop).env(env)

// Local builds have no Apple distribution identity. Give each executable its
// runtime entitlements, then verify the bundle before archiving it.
if (os === "darwin") {
  const app = path.join(desktop, "dist", arch === "arm64" ? "mac-arm64" : "mac", "NYX.app")
  const frameworks = path.join(app, "Contents/Frameworks")
  const resources = path.join(app, "Contents/Resources")
  const entitlements = path.join(desktop, "resources/entitlements.plist")
  const cliEntitlements = path.join(desktop, "resources/entitlements.cli.plist")
  for (const name of await readdir(frameworks)) {
    const file = path.join(frameworks, name)
    if (name.endsWith(".framework")) await $`codesign --force --deep --sign - ${file}`
    if (name.endsWith(".app")) await $`codesign --force --deep --sign - --entitlements ${entitlements} ${file}`
  }
  await $`codesign --force --sign - --entitlements ${cliEntitlements} ${path.join(resources, "opencode-cli")}`
  await $`codesign --force --sign - --entitlements ${entitlements} ${path.join(resources, "nyx-voice")}`
  await $`codesign --force --sign - --entitlements ${entitlements} ${app}`
  await $`codesign --verify --deep --strict ${app}`
  const zip = path.join(desktop, "dist", "nyx-desktop-mac-" + arch + ".zip")
  await $`ditto -c -k --keepParent --norsrc ${app} ${zip}`
}
