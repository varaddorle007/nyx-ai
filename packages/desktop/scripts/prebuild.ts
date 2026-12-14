#!/usr/bin/env bun
import { $ } from "bun"

import { existsSync } from "node:fs"
import { copyBuiltCliToResources, getCurrentCli, resolveChannel, windowsify } from "./utils"

const channel = resolveChannel()

if (process.platform === "darwin" && getCurrentCli().os === "darwin") {
  const arch = getCurrentCli().cpu === "arm64" ? "arm64" : "x86_64"
  await $`swiftc -O -target ${`${arch}-apple-macos12`} ./native/voice.swift -o ./resources/nyx-voice`
}

await $`bun ./scripts/copy-icons.ts ${channel}`

await $`bun ./scripts/copy-metainfo.ts ${channel}`

if (Bun.env.OPENCODE_CLI_DIST) {
  await copyBuiltCliToResources(Bun.env.OPENCODE_CLI_DIST)
} else if (!existsSync(windowsify("resources/opencode-cli"))) {
  throw new Error("OPENCODE_CLI_DIST or existing resources/opencode-cli is required for NYX desktop builds")
}
