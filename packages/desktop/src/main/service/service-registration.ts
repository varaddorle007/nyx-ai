import { homedir } from "node:os"
import { join } from "node:path"

// The V2 CLI stores its registration under Global.Path.state (nyx-v2), with a
// channel-specific filename. Desktop must discover that same file rather than
// the client package's upstream OpenCode default.
export function registrationFile(channel: string) {
  const name =
    channel === "latest" || channel === "dev" || channel === "beta" || channel === "next"
      ? "service.json"
      : `service-${channel.replace(/[^a-zA-Z0-9._-]/g, "-")}.json`
  return join(process.env.XDG_STATE_HOME || join(homedir(), ".local", "state"), "nyx-v2", name)
}
