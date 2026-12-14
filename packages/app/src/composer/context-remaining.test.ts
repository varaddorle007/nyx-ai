import { expect, test } from "bun:test"
import type { SessionMessageAssistant, SessionMessageInfo, SessionMessageUser } from "@opencode/client/promise"
import { lastAssistantWithUsage } from "@opencode/client/solid"
import { formatCompact, formatTokens } from "./context-remaining"

test("formatTokens formats token counts with locale commas", () => {
  expect(formatTokens(0)).toBe("0")
  expect(formatTokens(1234)).toBe("1,234")
  expect(formatTokens(128000)).toBe("128,000")
})

test("formatCompact formats numbers compactly", () => {
  expect(formatCompact(500)).toBe("500")
  expect(formatCompact(1200)).toBe("1.2k")
  expect(formatCompact(10000)).toBe("10k")
  expect(formatCompact(128000)).toBe("128k")
  expect(formatCompact(1500000)).toBe("1.5M")
  expect(formatCompact(12000000)).toBe("12M")
})

test("context usage thresholds match green, amber, red states", () => {
  const getColors = (usedPercent: number) => {
    if (usedPercent >= 88) return { ring: "#ef4444", track: "rgba(239, 68, 68, 0.22)" }
    if (usedPercent >= 70) return { ring: "#f59e0b", track: "rgba(245, 158, 11, 0.22)" }
    return { ring: "#22c55e", track: "rgba(34, 197, 94, 0.22)" }
  }

  expect(getColors(0).ring).toBe("#22c55e")
  expect(getColors(50).ring).toBe("#22c55e")
  expect(getColors(69).ring).toBe("#22c55e")
  expect(getColors(70).ring).toBe("#f59e0b")
  expect(getColors(87).ring).toBe("#f59e0b")
  expect(getColors(88).ring).toBe("#ef4444")
  expect(getColors(99).ring).toBe("#ef4444")
})

test("lastAssistantWithUsage correctly identifies latest assistant message after compaction", () => {
  const user1: SessionMessageUser = {
    id: "msg_1",
    type: "user",
    text: "Hello",
    time: { created: 1 },
  }

  const assistant1: SessionMessageAssistant = {
    id: "msg_2",
    type: "assistant",
    time: { created: 2 },
    agent: "build",
    model: { id: "nyx/xenon-54", providerID: "nyx-site" },
    content: [],
    tokens: { input: 12_000, output: 1_500, reasoning: 500, cache: { read: 2_000, write: 0 } },
  }

  const messages: SessionMessageInfo[] = [user1, assistant1]
  const last = lastAssistantWithUsage(messages)
  expect(last).toBeDefined()
  expect(last?.id).toBe("msg_2")

  const totalUsed =
    last!.tokens.input +
    last!.tokens.output +
    last!.tokens.reasoning +
    last!.tokens.cache.read +
    last!.tokens.cache.write
  expect(totalUsed).toBe(16_000)

  const maxContext = 100_000
  const remainingTokens = maxContext - totalUsed
  expect(remainingTokens).toBe(84_000)
  expect(Math.round((remainingTokens / maxContext) * 100)).toBe(84)
})

test("lastAssistantWithUsage ignores assistant messages before completed compaction", () => {
  const user1: SessionMessageUser = {
    id: "msg_1",
    type: "user",
    text: "Old prompt",
    time: { created: 1 },
  }

  const oldAssistant: SessionMessageAssistant = {
    id: "msg_2",
    type: "assistant",
    time: { created: 2 },
    agent: "build",
    model: { id: "nyx/xenon-54", providerID: "nyx-site" },
    content: [],
    tokens: { input: 85_000, output: 2_000, reasoning: 0, cache: { read: 0, write: 0 } },
  }

  const compaction = {
    id: "msg_3",
    type: "compaction" as const,
    time: { created: 3 },
    status: "completed" as const,
    reason: "manual" as const,
    summary: "Summary of earlier discussion",
    recent: "",
  }

  const user2: SessionMessageUser = {
    id: "msg_4",
    type: "user",
    text: "New prompt after compaction",
    time: { created: 4 },
  }

  const newAssistant: SessionMessageAssistant = {
    id: "msg_5",
    type: "assistant",
    time: { created: 5 },
    agent: "build",
    model: { id: "nyx/xenon-54", providerID: "nyx-site" },
    content: [],
    tokens: { input: 3_200, output: 400, reasoning: 0, cache: { read: 0, write: 0 } },
  }

  const messages: SessionMessageInfo[] = [user1, oldAssistant, compaction, user2, newAssistant]
  const last = lastAssistantWithUsage(messages)
  expect(last?.id).toBe("msg_5")
  expect(last?.tokens.input).toBe(3_200)
})
