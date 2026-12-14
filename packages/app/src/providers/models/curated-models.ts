import { isLocalProvider, modelMakerGroup, type ModelIdentity } from "./model-maker"

// Model IDs are listed in display order. Only entries actually offered by a
// connected provider are shown; this list does not provision model access.
const featured: Record<string, string[]> = {
  NYX: ["xenon-54"],
  OpenAI: ["gpt-6.1-terra-pro", "gpt-6.1-terra", "gpt-6.1-sol-pro", "gpt-6.1-sol", "gpt-6-astra", "gpt-6-luna-pro", "gpt-6-luna"],
  Anthropic: ["claude-fable-5.2", "claude-fable-5.1", "claude-opus-5.5", "claude-sonnet-5.5", "claude-haiku-5.5", "claude-opus-5"],
  Google: ["gemini-4-carbon", "gemini-4-hydrogen", "gemini-4-argon", "gemini-3.8-flash", "gemma-4-31b-it", "gemma-4-26b-a4b-it"],
  Meta: ["llama-4-maverick", "llama-4-scout", "llama-3.3-70b-instruct", "llama-3.1-70b-instruct"],
  Qwen: ["qwen3.8-max-prime", "qwen3.8-omni-flash", "qwen3.8-max-0902", "qwen3.8-flash", "qwen3.8-27b", "qwen3.8-2.4t-a95b"],
  DeepSeek: ["deepseek-v4-pro-0813", "deepseek-v4-pro", "deepseek-v4.1-flash-1017", "deepseek-v4.1-flash", "deepseek-v4-flash", "deepseek-v4-flash-vision-exp"],
  "Z.ai": ["glm-5.3-prime", "glm-5.3", "glm-5.3-flashx", "glm-5.3-flash", "glm-5.2", "glm-5.1"],
  "Moonshot AI": ["kimi-k3.1-pro", "kimi-k3", "kimi-k2.7-code", "kimi-k2.6", "kimi-k2.5", "kimi-k2-thinking"],
}

const order = Object.keys(featured)
const normalize = (value: string) => value.toLowerCase().replace(/:free$/, "").replace(/[^a-z0-9]/g, "")

/** Split a connected catalogue into concise featured groups and optional extras. */
export function curatedModelGroups<T extends ModelIdentity & { release_date?: string }>(models: T[], includeOther: boolean, searching: boolean) {
  const groups = new Map<string, T[]>()
  const other: T[] = []
  for (const model of models) {
    const maker = modelMakerGroup(model)
    if (!searching && !isLocalProvider(model.provider.id) && maker !== "NYX" && !featured[maker]) {
      other.push(model)
      continue
    }
    const list = groups.get(maker) ?? []
    list.push(model)
    groups.set(maker, list)
  }
  const result = [...groups].map(([category, items]) => ({
    category,
    items: items.sort((a, b) => {
      const entries = featured[category] ?? []
      const rank = (model: T) => {
        const found = entries.findIndex((entry) => normalize(entry) === normalize(model.id.split("/").pop() ?? model.id))
        return found < 0 ? entries.length : found
      }
      return rank(a) - rank(b) || (b.release_date ?? "").localeCompare(a.release_date ?? "") || a.name.localeCompare(b.name)
    }),
  }))
  result.sort((a, b) => {
    const rank = (category: string) => {
      const index = order.indexOf(category)
      return index < 0 ? order.length : index
    }
    return rank(a.category) - rank(b.category) || a.category.localeCompare(b.category)
  })
  if (!searching) {
    for (const group of result) {
      if (group.category === "NYX" || group.items.length <= 6 || isLocalProvider(group.items[0].provider.id)) continue
      const overflow = group.items.splice(6)
      if (includeOther) other.push(...overflow)
    }
  }
  if (other.length && (includeOther || !result.length)) result.push({ category: "", items: other.sort((a, b) => a.name.localeCompare(b.name)) })
  return result
}
