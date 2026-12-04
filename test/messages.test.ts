import { describe, expect, test } from "bun:test"
import type { MessageListInput, SessionMessageInfo, SessionMessagesResponse } from "@opencode/client"
import { loadMessageHistory, mergeMessages, MESSAGE_PAGE_SIZE, type MessagePageLoader } from "../src/messages.ts"
import { computeTiming } from "../src/timing.ts"

const message = (id: string, created: number): SessionMessageInfo =>
  ({ id, type: "user", time: { created }, text: id }) as SessionMessageInfo

const assistant = (id: string, created: number): SessionMessageInfo =>
  ({
    id,
    type: "assistant",
    agent: "build",
    model: { providerID: "test", modelID: "test" },
    time: { created, completed: created + 1000 },
    content: [],
  }) as unknown as SessionMessageInfo

const response = (data: SessionMessageInfo[], next?: string): SessionMessagesResponse => ({
  data,
  cursor: { next },
})

describe("loadMessageHistory", () => {
  test("fetches every page from newest to oldest and returns chronological messages", async () => {
    const requests: MessageListInput[] = []
    const pages: Record<string, SessionMessagesResponse> = {
      first: response([message("m4", 4), message("m3", 3)], "older"),
      older: response([message("m2", 2), message("m1", 1)]),
    }
    const loadPage: MessagePageLoader = async (input) => {
      requests.push(input)
      return input.cursor ? pages[input.cursor] : pages.first
    }

    const result = await loadMessageHistory("session", loadPage, new AbortController().signal)

    expect(requests).toEqual([
      { sessionID: "session", limit: MESSAGE_PAGE_SIZE, order: "desc" },
      { sessionID: "session", limit: MESSAGE_PAGE_SIZE, cursor: "older" },
    ])
    expect(result?.map(({ id }) => id)).toEqual(["m1", "m2", "m3", "m4"])
  })

  test("includes every message when history spans more than one full page", async () => {
    const all = Array.from({ length: MESSAGE_PAGE_SIZE + 1 }, (_, index) =>
      assistant(`m${String(index).padStart(3, "0")}`, index * 2000),
    )
    let pageNumber = 0
    const loadPage: MessagePageLoader = async (input) => {
      pageNumber++
      if (!input.cursor) return response(all.slice(1).toReversed(), "older")
      return response(all.slice(0, 1))
    }

    const result = await loadMessageHistory("session", loadPage, new AbortController().signal)

    expect(pageNumber).toBe(2)
    expect(result).toHaveLength(MESSAGE_PAGE_SIZE + 1)
    expect(result?.[0].id).toBe("m000")
    expect(result?.at(-1)?.id).toBe(`m${String(MESSAGE_PAGE_SIZE).padStart(3, "0")}`)
    expect(computeTiming(result ?? []).turns).toBe(MESSAGE_PAGE_SIZE + 1)
  })

  test("returns no history when cancelled during a request", async () => {
    const controller = new AbortController()
    const loadPage: MessagePageLoader = async () => {
      controller.abort()
      return response([message("m1", 1)], "older")
    }

    expect(await loadMessageHistory("session", loadPage, controller.signal)).toBeUndefined()
  })

  test("fails closed if the server repeats a pagination cursor", async () => {
    const loadPage: MessagePageLoader = async (input) => response([message(input.cursor ?? "m", 1)], "same")

    await expect(loadMessageHistory("session", loadPage, new AbortController().signal)).rejects.toThrow(
      "Message history pagination cursor repeated",
    )
  })
})

describe("mergeMessages", () => {
  test("uses cached live values for duplicate messages and sorts chronologically", () => {
    const historical = message("m1", 1)
    const oldVersion = { ...message("m2", 2), text: "old" }
    const currentVersion = { ...message("m2", 2), text: "updated" }
    const newest = message("m3", 3)

    const result = mergeMessages([newest, oldVersion, historical], [currentVersion])

    expect(result.map(({ id }) => id)).toEqual(["m1", "m2", "m3"])
    expect(result[1]).toEqual(currentVersion)
  })

  test("preserves source order when messages share a timestamp", () => {
    const second = message("second", 1)
    const first = message("first", 1)

    expect(mergeMessages([second, first], []).map(({ id }) => id)).toEqual(["second", "first"])
  })
})
