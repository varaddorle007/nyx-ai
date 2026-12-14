import { describe, expect, test } from "bun:test"
import { curatedModelGroups } from "./curated-models"

const model = (id: string, name: string) => ({ id, name, provider: { id: "openrouter", name: "OpenRouter" } })

describe("curated model selection", () => {
  test("shows current Gemini and Claude models first when their provider offers them", () => {
    const models = [
      model("google/gemini-4-argon", "Gemini 4 Argon"),
      model("google/gemini-4-hydrogen", "Gemini 4 Hydrogen"),
      model("google/gemini-4-carbon", "Gemini 4 Carbon"),
      model("anthropic/claude-fable-5.1", "Claude Fable 5.1"),
      model("anthropic/claude-fable-5.2", "Claude Fable 5.2"),
    ]
    const groups = curatedModelGroups(models, false, false)
    expect(groups.find((group) => group.category === "Google")?.items.map((item) => item.id)).toEqual([
      "google/gemini-4-carbon", "google/gemini-4-hydrogen", "google/gemini-4-argon",
    ])
    expect(groups.find((group) => group.category === "Anthropic")?.items[0].id).toBe("anthropic/claude-fable-5.2")
  })

  test("keeps the top models concise while preserving older and less familiar models", () => {
    const models = [
      model("nyx/xenon-54", "NYX Xenon.54"),
      model("nyx/auto", "NYX Auto"),
      ...["gpt-6.1-terra-pro", "gpt-6.1-terra", "gpt-6.1-sol-pro", "gpt-6.1-sol", "gpt-6-astra", "gpt-6-luna", "gpt-4"].map((id) => model(`openai/${id}`, id)),
      model("xiaomimimo/mimo-v2", "MiMo V2"),
      model("google/gemma-4-31b-it", "Gemma 4"),
    ]
    const featured = curatedModelGroups(models, false, false)
    expect(featured[0].category).toBe("NYX")
    expect(featured[0].items[0].id).toBe("nyx/xenon-54")
    expect(featured.find((group) => group.category === "OpenAI")?.items.map((item) => item.id)).toEqual([
      "openai/gpt-6.1-terra-pro", "openai/gpt-6.1-terra", "openai/gpt-6.1-sol-pro", "openai/gpt-6.1-sol", "openai/gpt-6-astra", "openai/gpt-6-luna",
    ])
    expect(featured.find((group) => group.category === "Google")?.items[0].name).toBe("Gemma 4")
    expect(featured.flatMap((group) => group.items).some((item) => item.name === "MiMo V2")).toBe(false)
    const all = curatedModelGroups(models, true, false)
    expect(all.find((group) => group.category === "")?.items.map((item) => item.id)).toEqual(["openai/gpt-4", "xiaomimimo/mimo-v2"])
    expect(curatedModelGroups([models[models.length - 2]], false, true)[0].category).toBe("Xiaomi")
  })
})

test("shows local models by server, including overflow, and keeps small catalogs usable", () => {
  const models = Array.from({ length: 8 }, (_, i) => ({
    id: "qwen" + i, name: "Qwen " + i, provider: { id: "ollama", name: "Ollama" },
  }))
  const groups = curatedModelGroups([...models, model("nyx/xenon-54", "NYX")], false, false)
  expect(groups.find((group) => group.category === "Ollama")?.items).toHaveLength(8)
  expect(curatedModelGroups([model("test/a", "Unknown")], false, false)[0].items[0].id).toBe("test/a")
})
