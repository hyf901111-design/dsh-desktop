import {
  MESSAGING_ATTACHMENT_COUNT, MESSAGING_FORWARD_LIMIT, MESSAGING_TEXT_LIMIT,
  type MessagingForwardedChild, type MessagingForwardedEntry, type MessagingForwardedRecord
} from './messaging'

const maxForwardDepth = 8
const object = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value)
const name = (value: unknown): value is string =>
  typeof value === 'string' && value.length <= 180 && !!value.trim() && !/\p{Cc}/u.test(value)
const time = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0

export function readForwardedRecord(forwarded: unknown, children: unknown, attachmentIds: string[]): MessagingForwardedRecord | undefined {
  let remainingMessages = MESSAGING_FORWARD_LIMIT
  function readBundle(value: unknown, nested: unknown, ids: string[], depth: number): MessagingForwardedRecord | undefined {
    if (depth > maxForwardDepth || !object(value) || !name(value.title) || !Array.isArray(value.messages) ||
        value.messages.length < 2 || value.messages.length > MESSAGING_FORWARD_LIMIT ||
        ids.length > MESSAGING_ATTACHMENT_COUNT) return
    const unused = new Set(ids)
    if (unused.size !== ids.length) return
    const messages: MessagingForwardedEntry[] = []
    for (const entry of value.messages as unknown[]) {
      if (!object(entry) || !name(entry.senderName) || typeof entry.text !== 'string' ||
          entry.text.length > MESSAGING_TEXT_LIMIT || !time(entry.createdAt) || !Array.isArray(entry.attachmentIds) ||
          entry.attachmentIds.length > MESSAGING_ATTACHMENT_COUNT || (!entry.text.trim() && !entry.attachmentIds.length) ||
          !entry.attachmentIds.every(id => typeof id === 'string' && unused.delete(id))) return
      messages.push({ senderName: entry.senderName, text: entry.text, createdAt: entry.createdAt, attachmentIds: entry.attachmentIds })
    }
    if (unused.size || (nested !== undefined && (!Array.isArray(nested) || nested.length < 1 || nested.length > messages.length))) return

    const forwardedChildren: MessagingForwardedChild[] = []
    const usedIndices = new Set<number>()
    for (const child of (nested ?? []) as unknown[]) {
      if (!object(child) || !time(child.index) || child.index >= messages.length || usedIndices.has(child.index)) return
      const record = readBundle(child.forwarded, child.forwardedChildren, messages[child.index]!.attachmentIds, depth + 1)
      if (!record) return
      usedIndices.add(child.index)
      forwardedChildren.push({ index: child.index, ...record })
    }
    remainingMessages -= messages.length - usedIndices.size
    if (remainingMessages < 0) return
    return { forwarded: { title: value.title, messages }, ...(forwardedChildren.length ? { forwardedChildren } : {}) }
  }
  return readBundle(forwarded, children, attachmentIds, 1)
}
