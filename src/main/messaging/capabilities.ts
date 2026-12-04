import { createHash } from 'node:crypto'
import type { createClientCapabilityRegistry } from '../../../packages/dsh-research-task-runtime/client-capabilities.js'
import { permitsMessagingDraftReplace, requestsMessagingDraft } from '../../../packages/dsh-research-task-runtime/client-mode-profile.js'
import {
  MESSAGING_TEXT_LIMIT,
  type MessagingConversation, type MessagingDraft, type MessagingMessage
} from '../../shared/messaging'

type Cursor = { createdAt: number; id: string }
type Handlers = Parameters<typeof createClientCapabilityRegistry>[0]

export type MessagingCapabilityScope = {
  accountId: string
  conversationId: string
  isCurrent(): boolean
  conversation(): Pick<MessagingConversation, 'title' | 'kind'>
  messages(before?: Cursor): MessagingMessage[]
  message(id: string): MessagingMessage | undefined
  draft(): MessagingDraft
  save(draft: MessagingDraft): void
}

function draftRevision(draft: MessagingDraft) {
  return createHash('sha256').update(JSON.stringify([
    draft.conversationId, draft.text, draft.replyTo, draft.mentions, draft.attachments.map(file => file.id)
  ])).digest('hex')
}

function attachmentMetadata({ name, mime, size }: MessagingDraft['attachments'][number]) {
  return { name, mime, size }
}

function messageProjection(message: MessagingMessage, accountId: string, preview: boolean) {
  return {
    id: message.id,
    from: message.senderName,
    own: message.senderId === accountId,
    time: message.createdAt,
    status: message.status,
    replyTo: message.replyTo,
    text: preview ? message.text.slice(0, 320) : message.text,
    ...(preview && message.text.length > 320 ? { truncated: true } : {}),
    attachments: message.attachments.map(attachmentMetadata)
  }
}

/** Model arguments can select entries only within the pre-bound visible thread. */
export function messagingCapabilityHandlers(scope: MessagingCapabilityScope, visible: () => boolean, instruction: string): Handlers {
  const assertCurrent = (signal?: AbortSignal) => {
    signal?.throwIfAborted()
    if (!visible() || !scope.isCurrent()) throw Error('易沟通会话已变化，请返回原会话后重新请求。')
  }
  return {
    listMessagingMessages: async ({ limit = 20, before }, _context, signal) => {
      assertCurrent(signal)
      const list = scope.messages(before)
      const messages = list.slice(-limit)
      const oldest = messages[0]
      return { status: 'succeeded', data: {
        conversation: scope.conversation(),
        messages: messages.map(message => messageProjection(message, scope.accountId, true)),
        ...(oldest && list.length > messages.length ? { before: { createdAt: oldest.createdAt, id: oldest.id } } : {})
      } }
    },
    readMessagingMessages: async ({ ids }, _context, signal) => {
      assertCurrent(signal)
      const messages = [...new Set(ids)].map(id => scope.message(id))
      if (messages.some(message => !message)) throw Error('所选消息不在当前会话中。')
      return { status: 'succeeded', data: {
        messages: messages.map(message => messageProjection(message!, scope.accountId, false))
      } }
    },
    inspectMessagingDraft: async (_args, _context, signal) => {
      assertCurrent(signal)
      const draft = scope.draft()
      return { status: 'succeeded', data: {
        revision: draftRevision(draft), text: draft.text, replyTo: draft.replyTo,
        attachments: draft.attachments.map(attachmentMetadata)
      } }
    },
    saveMessagingDraft: async ({ revision, text, operation = 'append' }, _context, signal) => {
      assertCurrent(signal)
      if (!requestsMessagingDraft(instruction)) throw Error('当前用户输入未要求撰写或编辑草稿。')
      const draft = scope.draft()
      if (revision !== draftRevision(draft)) throw Error('草稿已有新的修改，请重新读取后再编辑。')
      if (operation === 'replace' && draft.text.trim() && !permitsMessagingDraftReplace(instruction))
        throw Error('草稿已有内容，请追加文字，或由用户明确要求改写现有草稿。')
      const next = operation === 'append' && draft.text.trim() ? draft.text + '\n' + text : text
      if (!next.trim() || next.length > MESSAGING_TEXT_LIMIT) throw Error('草稿内容为空或超过 8000 个字符。')
      assertCurrent(signal)
      const result = { ...draft, text: next }
      scope.save(result)
      return {
        status: 'succeeded',
        message: '草稿已写入当前易沟通会话。请在易沟通中查看并通过发送按钮确认。',
        data: { revision: draftRevision(result), savedDraft: true, requiresUserSend: true }
      }
    }
  }
}
