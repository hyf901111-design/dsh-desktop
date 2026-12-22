import { afterEach, expect, it, vi } from 'vitest'
import { recallText, restoreText } from '../src/preload/messaging/recall-drafts'
import { MESSAGING_TEXT_LIMIT, type MessagingDraft, type MessagingMessage } from '../src/shared/messaging'

const sent: MessagingMessage = {
  id: 'm1', conversationId: 'room', senderId: 'mine', senderName: '本人', status: 'sent', createdAt: 1,
  text: '@林 @周 @方\n第一行\n第二行  ', mentions: ['a', 'b', 'c'], attachments: [], replyTo: 'prev',
}
const people = [{ id: 'a', name: '林' }, { id: 'b', name: '周', groupMentionEnabled: false as const }]
const empty: MessagingDraft = { conversationId: 'room', attachments: [], text: '', mentions: [] }
afterEach(() => vi.useRealTimers())

it('restores my original wording with only current mentions and a live reply, without attachment paths', () => {
  const original = recallText({ ...sent, attachments: [{ name: 'file' } as any] }, 'mine')!
  expect(original).not.toHaveProperty('attachments')
  const previous = { ...sent, id: 'prev' }
  expect(restoreText(original, empty, people, [previous])).toEqual({ text: sent.text, mentions: ['a'], replyTo: 'prev' })
  expect(restoreText(original, empty, people, [{ ...previous, recalled: true }]).replyTo).toBeUndefined()
  expect(restoreText(original, empty, people, [{ ...previous, conversationId: 'other' }]).replyTo).toBeUndefined()
})
it('keeps existing drafts and reply targets intact and never truncates', () => {
  const original = recallText(sent, 'mine')!
  const existing = { ...empty, text: '已有的文字\n', mentions: ['d', 'a'], replyTo: 'my-reply' }
  expect(restoreText(original, existing, people, [])).toEqual({
    text: existing.text + sent.text, mentions: ['d', 'a'], replyTo: 'my-reply',
  })
  expect(() => restoreText(original, { ...empty, text: 'x'.repeat(MESSAGING_TEXT_LIMIT) }, people, [])).toThrow('上限')
})
it('excludes someone else’s content, empty messages, recalls, forwards and unsent drafts', () => {
  expect(recallText(sent, null)).toBeUndefined()
  expect(recallText(sent, 'other')).toBeUndefined()
  for (const patch of [{ text: '  ' }, { recalled: true }, { status: 'failed' as const }, { forwardedChildren: [] }])
    expect(recallText({ ...sent, ...patch }, 'mine')).toBeUndefined()
})
it('rejects a changed room and expired entries even if the UI timer was suspended', () => {
  vi.useFakeTimers()
  const original = recallText(sent, 'mine')!
  expect(() => restoreText(original, { ...empty, conversationId: 'other' }, people, [])).toThrow('切换')
  vi.advanceTimersByTime(300_000)
  expect(() => restoreText(original, empty, people, [])).toThrow('过期')
})
