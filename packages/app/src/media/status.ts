export type MediaConnection = {
  connected: boolean
  pending: boolean
  enabled?: boolean
  credits?: number
  costs?: { image: number; video: number }
  error?: string
}

/** Decode the local desktop bridge without treating missing status as an enabled service. */
export function readMediaConnection(value: unknown): MediaConnection | undefined {
  if (typeof value !== "object" || !value || !("connected" in value) || typeof value.connected !== "boolean") return
  const account = "account" in value && typeof value.account === "object" && value.account !== null ? value.account : undefined
  const costs = "mediaCosts" in value && typeof value.mediaCosts === "object" && value.mediaCosts !== null ? value.mediaCosts : undefined
  const valid = (number: unknown): number is number => typeof number === "number" && Number.isFinite(number) && number >= 0
  return {
    connected: value.connected,
    pending: "pending" in value && value.pending === true,
    enabled: "mediaEnabled" in value && typeof value.mediaEnabled === "boolean" ? value.mediaEnabled : undefined,
    credits: account && "credits" in account && valid(account.credits) ? account.credits : undefined,
    costs: costs && "image" in costs && valid(costs.image) && "video" in costs && valid(costs.video) ? { image: costs.image, video: costs.video } : undefined,
    error: "error" in value && typeof value.error === "string" ? value.error : undefined,
  }
}

export function canGenerateMedia(input: { prompt: string; connected: boolean; enabled?: boolean; busy: boolean; credits?: number; cost?: number }) {
  const length = input.prompt.trim().length
  return length >= 3 && length <= 1_000 && input.connected && input.enabled === true && !input.busy &&
    (input.credits === undefined || input.cost === undefined || input.credits >= input.cost)
}
