import { describe, expect, test } from "bun:test"
import { modelMakerColor, modelMakerGroup, modelMakerIcon } from "./model-maker"

describe("model maker icons", () => {
  test.each([
    ["anthropic/claude-sonnet-5.5", "Claude Sonnet 5.5", "anthropic"],
    ["cohere/command-a-plus", "Command A+", "cohere"],
    ["nvidia/llama-nemotron", "Llama Nemotron", "nvidia"],
    ["unknown/new-model", "New model", undefined],
  ] as const)("uses the maker of %s instead of its OpenRouter host", (id, name, expected) => {
    expect(modelMakerIcon({ id, name, provider: { id: "openrouter", name: "OpenRouter" } })).toBe(expected)
  })

  test("uses Claude's terracotta color even when a different provider serves it", () => {
    expect(modelMakerColor({ id: "anthropic/claude-fable-5.2", name: "Claude Fable 5.2", provider: { id: "openrouter", name: "OpenRouter" } })).toBe("#d97757")
  })
})


describe("model maker grouping", () => {
  test.each([
    ["nyx/xenon-54", "NYX Xenon.54", "NYX"],
    ["openai/gpt-5", "GPT-5", "OpenAI"],
    ["anthropic/claude-sonnet-4", "Claude Sonnet 4", "Anthropic"],
    ["google/gemini-2.5-pro", "Gemini 2.5 Pro", "Google"],
    ["qwen/qwen3", "Qwen3", "Qwen"],
    ["hf/hermes-3-70b", "Hermes 3 70B", "Nous Research"],
    ["unknown/model", "Unknown model", ""],
  ] as const)("classifies %s by its maker", (id, name, expected) => {
    expect(modelMakerGroup({ id, name, provider: { id: "openrouter", name: "OpenRouter" } })).toBe(expected)
  })
})
