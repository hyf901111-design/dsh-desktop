import {
  isMessagingAssistant, messagingConversationId, messagingDirectContacts, recalledMessagingMessage,
  type MessagingDirectory, type MessagingMessage
} from '../../shared/messaging'
import type { MessagingCloud, MessagingHistoryEntry } from './cloud'
import type { MessagingStore } from './store'

type HistoryContext = {
  owner: string
  store: MessagingStore
  cloud: MessagingCloud
  signal: AbortSignal
  current(): void
  changed(): void
}

function restore(store: MessagingStore, owner: string, directory: MessagingDirectory, entry: MessagingHistoryEntry) {
  if ('before' in entry) return store.restoreHistoryConversationDeletion(entry.conversationId, entry.before)
  if ('deleted' in entry) return store.restoreHistoryDeletion(entry.id)
  const wire = entry.message
  const peer = wire.senderId === owner ? wire.recipientId : wire.recipientId === owner ? wire.senderId : undefined
  const room = wire.roomId && directory.rooms.find(room => room.id === wire.roomId && room.memberIds.includes(owner))
  const assistant = isMessagingAssistant(wire.conversationId) ? wire.conversationId : undefined
  if (assistant && wire.senderId !== owner && wire.senderId !== assistant) throw Error('历史消息不属于当前智能体会话。')
  // Directory changes can race a page. An existing active-room scope on the
  // Worker admits history before the directory cache learns of the new room.
  if (wire.roomId && !room) return false
  const id = assistant ?? (room ? messagingConversationId('group', room.id) : peer && messagingConversationId('direct', peer))
  if (!id || (wire.conversationId !== undefined && wire.conversationId !== id))
    throw Error('历史消息不属于当前账号。')
  const contact = peer === owner ? directory.self : messagingDirectContacts(directory).find(person => person.id === peer)
  const conversation = store.conversation(id) ?? {
    id, kind: room ? 'group' as const : 'direct' as const,
    title: room ? room.name : contact?.name ?? entry.title ?? (wire.senderId === owner ? peer : wire.senderName) ?? id,
    memberIds: room ? room.memberIds : [...new Set([owner, assistant ?? peer!])],
    ownerId: room ? room.ownerId : undefined
  }
  const message: MessagingMessage = { ...wire, conversationId: id, status: 'sent' }
  return store.restoreHistoryMessage(wire.recalled ? recalledMessagingMessage(message) : message, conversation)
}

export async function syncMessagingHistory(
  { owner, store, cloud, signal, current, changed }: HistoryContext,
  initialDirectory: MessagingDirectory,
  refreshDirectory: () => Promise<MessagingDirectory>
) {
  for (const deletion of store.pendingConversationDeletions()) {
    await cloud.deleteHistoryConversation(deletion.id, deletion.before, signal)
    current()
    store.acknowledgeConversationDeletion(deletion.id, deletion.before)
  }
  let directory = initialDirectory
  let moreHistory = false
  for (let page = 0; page < 3; page++) {
    const items = await cloud.history(store.historyCursor(), signal)
    current()
    moreHistory = items.length === 50
    if (!items.length) break
    if (items.some(entry => 'message' in entry && entry.message.roomId &&
      !directory.rooms.some(room => room.id === entry.message.roomId))) {
      directory = await refreshDirectory()
      current()
    }
    let updated = false
    for (const entry of items) updated = restore(store, owner, directory, entry) || updated
    store.advanceHistoryCursor(items.at(-1)!.seq)
    if (updated) changed()
    if (!moreHistory) break
  }

  const pending = store.pendingHistory(16)
  const deletions = pending.filter(entry => entry.deleted)
  if (deletions.length) {
    await cloud.deleteHistory(deletions.map(entry => entry.id), signal)
    current()
    for (const entry of deletions) store.acknowledgeHistory(entry.seq)
  }
  for (const entry of pending) {
    if (entry.deleted) continue
    if (entry.message?.groupPrivateResult) {
      store.acknowledgeHistory(entry.seq)
      continue
    }
    if (entry.message?.roomId && !directory.rooms.some(room => room.id === entry.message?.roomId)) {
      // Previously cached group history stays on this device after leaving the group.
      store.acknowledgeHistory(entry.seq)
      continue
    }
    if (entry.message) {
      const { id } = entry.message
      const missing = await cloud.importHistory(entry.message, entry.title || entry.message.senderName || '聊天', signal)
      current()
      for (const attachment of missing) {
        if (!store.message(id) || store.removed(id)) break
        const file = store.attachment(attachment)
        if (!file) continue
        await cloud.uploadHistoryAttachment(id, file, signal)
        current()
      }
    }
    store.acknowledgeHistory(entry.seq)
  }
  return moreHistory
}
