import type { MessageListInput, SessionMessageInfo, SessionMessagesResponse } from "@opencode/client"

export const MESSAGE_PAGE_SIZE = 200

export type MessagePageLoader = (
  input: MessageListInput,
  options: { signal?: AbortSignal },
) => Promise<SessionMessagesResponse>

/** Load the full transcript in chronological order, or return undefined if cancelled. */
export async function loadMessageHistory(
  sessionID: string,
  loadPage: MessagePageLoader,
  signal: AbortSignal,
): Promise<SessionMessageInfo[] | undefined> {
  const messages: SessionMessageInfo[] = []
  const requestedCursors = new Set<string>()
  let cursor: string | undefined

  do {
    if (signal.aborted) return undefined
    if (cursor && requestedCursors.has(cursor)) throw new Error("Message history pagination cursor repeated")
    if (cursor) requestedCursors.add(cursor)

    const page = await loadPage(
      { sessionID, limit: MESSAGE_PAGE_SIZE, ...(cursor ? { cursor } : { order: "desc" as const }) },
      { signal },
    )
    if (signal.aborted) return undefined
    messages.push(...page.data)
    cursor = page.cursor.next ?? undefined
  } while (cursor)

  return messages.reverse()
}

/** Prefer cached entries so live updates replace their historical versions. */
export function mergeMessages(
  history: SessionMessageInfo[],
  cached: SessionMessageInfo[],
): SessionMessageInfo[] {
  const messages = new Map<string, SessionMessageInfo>()
  for (const message of history) messages.set(message.id, message)
  for (const message of cached) messages.set(message.id, message)
  return [...messages.values()].sort((left, right) => {
    return left.time.created - right.time.created
  })
}
