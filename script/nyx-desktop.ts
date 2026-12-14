import { $ } from "bun"
import path from "node:path"

const root = path.resolve(import.meta.dirname, "..")
const cli = path.join(root, "packages/cli")
const desktop = path.join(root, "packages/desktop")
const os = process.platform === "win32" ? "windows" : process.platform
const arch = process.arch
if (!["windows", "darwin", "linux"].includes(os) || !["arm64", "x64"].includes(arch))
  throw new Error("Unsupported platform " + os + "/" + arch)
const target = "opencode-" + os + "-" + arch + (arch === "x64" ? "-baseline" : "")
const flags = os === "windows" ? ["--win", "nsis"] : os === "darwin" ? ["--mac", "zip"] : ["--linux", "AppImage"]
const env = { ...process.env, OPENCODE_CHANNEL: "prod", OPENCODE_CLI_DIST: path.join(cli, "dist-ci"), CSC_IDENTITY_AUTO_DISCOVERY: "false" }
await $`bun run script/build.ts --target=${target} --skip-install --skip-web-ui --outdir=dist-ci`
  .cwd(cli).env({ ...process.env, OPENCODE_CHANNEL: "local" })
await $`bun run build`.cwd(desktop).env(env)
const binary = path.join(desktop, "resources", os === "windows" ? "opencode-cli.exe" : "opencode-cli")
await $`${binary} --version`.cwd(desktop)
await $`bun run package ${flags} ${"--" + arch} --publish never`.cwd(desktop).env(env)
