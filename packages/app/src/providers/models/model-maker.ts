import type { IconName } from "@opencode/ui/icons/provider"

export type ModelIdentity = { id: string; name: string; provider: { id: string; canonical?: string; name: string } }

// The model icon represents its creator even when a different service hosts it.
// Monochrome marks that are normally displayed in brand colors use those colors;
// marks without a stable single brand color inherit the current theme.
export function modelMakerColor(model: ModelIdentity): string | undefined {
  const colors: Partial<Record<IconName, string>> = {
    anthropic: "#d97757",
    deepseek: "#4d6bfe",
    nvidia: "#76b900",
    llama: "#0866ff",
    xiaomi: "#ff6900",
    stepfun: "#5268ff",
  }
  const icon = modelMakerIcon(model)
  return icon ? colors[icon] : undefined
}

/** Resolve the model maker separately from the service hosting it. */
export function modelMakerIcon(model: ModelIdentity): IconName | undefined {
  const id = model.id.toLowerCase()
  const name = model.name.toLowerCase()

  if (id.includes("nousresearch/")) return

  if (id.includes("anthropic/") || /\bclaude\b/.test(name)) return "anthropic"

  if (id.includes("cohere/") || /\bcommand\s+[ar]/.test(name)) return "cohere"

  if (id.includes("deepseek") || name.includes("deepseek")) return "deepseek"

  if (id.includes("zai-org/") || id.includes("zhipuai/") || id.includes("z-ai/") || /^glm[-\s\d]/.test(name)) return "zai"

  if (id.includes("moonshotai/") || /\bkimi\b/.test(name)) return "moonshotai"

  if (id.includes("xiaomimimo/") || /\bmimo\b/.test(name)) return "xiaomi"

  if (id.includes("google/") || /\b(gemma|gemini|nano banana)\b/.test(name)) return "google"

  if (id.includes("nvidia/") || /\b(nemotron|llama-nemotron)\b/.test(name)) return "nvidia"

  if (id.includes("meta-llama/") || id.includes("meta/llama") || (model.provider.id === "meta" && /\bllama\b/.test(name))) return "llama"

  if (id.includes("stepfun-ai/") || /\bstep[-\s\d]/.test(name)) return "stepfun"

  if (id.includes("minimaxai/") || /\bminimax\b/.test(name)) return "minimax"

  if (id.includes("mistralai/") || /\bmistral\b/.test(name)) return "mistral"

  if (id.includes("inception/") || /\bmercury\b/.test(name)) return "inception"

  if (id.includes("x-ai/") || /\bgrok\b/.test(name)) return "xai"

  if (id.includes("upstage/") || /^solar[-\s\d]/.test(name)) return "upstage"

  if (id.includes("openai/") || /\b(gpt|chatgpt|o[1-4])(?:[-\s\d]|$)/.test(name)) return "openai"
}

/** Group models by their creator, independently of the service hosting them. */
export const isLocalProvider = (id: string) => ["ollama", "lmstudio", "vllm", "nyx-local"].includes(id)

export function modelMakerGroup(model: ModelIdentity): string {
  if (isLocalProvider(model.provider.id)) return model.provider.name
  const id = model.id.toLowerCase()
  const name = model.name.toLowerCase()
  if (id.startsWith("nyx/")) return "NYX"
  if (id.includes("nousresearch/") || id.startsWith("hf/hermes-") || name.includes("hermes")) return "Nous Research"
  if (id.includes("qwen/") || /\bqwen(?=[\d\s.-]|$)/.test(name)) return "Qwen"
  if (id.includes("bytedance-seed/") || /^seed[\s.-]/.test(name)) return "ByteDance Seed"
  if (id.includes("sakana/")) return "Sakana AI"
  if (id.includes("tencent/")) return "Tencent"
  if (id.includes("thinkingmachines/")) return "Thinking Machines"
  if (id.includes("ibm-granite/")) return "IBM"
  if (id.includes("xingchen-agi/")) return "XingChen"
  if (id.includes("inclusionai/")) return "InclusionAI"
  if (id.includes("liquid/")) return "Liquid AI"
  if (id.includes("meituan/longcat")) return "Meituan"
  if (id.includes("reflection/")) return "Reflection AI"
  if (id.includes("recursive/")) return "Recursive"
  if (id.includes("anthracite-org/") || name.includes("magnum")) return "Anthracite"
  if (id.includes("sao10k/") || name.includes("euryale")) return "Sao10K"
  if (id.includes("loki") || name.includes("loki")) return "Loki"
  const makers: Partial<Record<IconName, string>> = {
    anthropic: "Anthropic", cohere: "Cohere", deepseek: "DeepSeek", zai: "Z.ai", moonshotai: "Moonshot AI",
    xiaomi: "Xiaomi", google: "Google", nvidia: "NVIDIA", llama: "Meta", stepfun: "StepFun", minimax: "MiniMax",
    mistral: "Mistral AI", inception: "Inception", xai: "xAI", upstage: "Upstage", openai: "OpenAI",
  }
  const icon = modelMakerIcon(model)
  if (icon && makers[icon]) return makers[icon]!
  if (["openrouter", "huggingface", "nyx-site"].includes(model.provider.id)) return ""
  return model.provider.name
}
