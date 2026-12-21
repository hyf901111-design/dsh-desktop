import { useEffect, useState } from 'react'
import {
  MESSAGING_TEXT_LIMIT, parseProactiveAgentMessage,
  type MessagingDraft, type MessagingMessage, type MessagingPerson,
} from '../../shared/messaging'

// Only the sending window has this short-lived copy. Never add original
// content to a recall tombstone, history sync, search index or clipboard.
type Recall = Pick<MessagingMessage, 'id' | 'conversationId' | 'senderId' | 'text' | 'mentions' | 'replyTo'> & {
  expires: number
}
const lifetime = 5 * 60_000

export function recallText(message: MessagingMessage, owner: string | null): Recall | undefined {
  if (!owner || message.senderId !== owner || message.status !== 'sent' || message.recalled || message.forwarded ||
      message.forwardedChildren || message.groupPrivateResult || !message.text.trim() ||
      parseProactiveAgentMessage(message.text).agentName) return
  const { id, conversationId, senderId, text, mentions, replyTo } = message
  return { id, conversationId, senderId, text, mentions: [...mentions], replyTo, expires: Date.now() + lifetime }
}

export function restoreText(entry: Recall, draft: MessagingDraft, people: MessagingPerson[], messages: MessagingMessage[]) {
  if (entry.expires <= Date.now() || draft.conversationId !== entry.conversationId) throw Error('原消息已过期或会话已切换')
  const separator = draft.text && !draft.text.endsWith('\n') ? '\n' : ''
  const text = draft.text + separator + entry.text
  if (text.length > MESSAGING_TEXT_LIMIT) throw Error('加上原文将超出字数上限，请先整理输入框中的草稿')
  const valid = entry.mentions.filter(id => people.some(person =>
    person.id === id && person.groupMentionEnabled !== false && entry.text.includes('@' + person.name)))
  const mentions = [...new Set([...draft.mentions, ...valid])]
  if (mentions.length > 30) throw Error('合并后提及人数过多，请先整理草稿')
  const restoreReply = !draft.text && !draft.attachments.length && !draft.replyTo && entry.replyTo &&
    messages.some(row => row.id === entry.replyTo && row.conversationId === entry.conversationId && !row.recalled)
  return { text, mentions, replyTo: restoreReply ? entry.replyTo : draft.replyTo }
}

export function useRecallDrafts(win: Window, accountId: string | null) {
  const [entries, setEntries] = useState<Recall[]>([])
  useEffect(() => {
    if (!entries.length) return
    const next = Math.min(...entries.map(item => item.expires))
    const timer = win.setTimeout(() => setEntries(items => items.filter(item => item.expires > Date.now())), Math.max(0, next - Date.now()))
    return () => win.clearTimeout(timer)
  }, [entries, win])
  useEffect(() => { setEntries(items => items.filter(item => item.senderId === accountId)) }, [accountId])
  return {
    remember(entry: Recall) {
      setEntries(items => [...items.filter(item => item.id !== entry.id && item.expires > Date.now()).slice(-29), entry])
    },
    find(row: MessagingMessage) {
      return row.recalled && row.senderId === accountId ? entries.find(item => item.id === row.id &&
        item.conversationId === row.conversationId && item.senderId === accountId && item.expires > Date.now()) : undefined
    },
    forget(conversationId?: string, ids?: readonly string[]) {
      setEntries(items => items.filter(item => conversationId && (item.conversationId !== conversationId || (ids && !ids.includes(item.id)))))
    },
  }
}
