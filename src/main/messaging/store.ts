import { createHash, randomBytes, randomUUID } from 'node:crypto'
import type { TalkAnnouncement } from '../../shared/theater-talks'
import { chmodSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { primaryName } from '../../../packages/digital-efund/tools/appearance.mjs'
import { DEFAULT_ATHENA_PROFILE, portableAthenaProfile, type AthenaProfile, type PortableAthenaProfile } from '../../shared/athena-profile'
import {
  messagingConversationId, messagingDirectContacts, messagingRoomAssistantPeople, refreshDraftMentions, recalledMessagingMessage, isMessagingAssistant, isMessagingGroupAssistant, MESSAGING_ATHENA, MESSAGING_ATTACHMENT_COUNT, MESSAGING_GROUP_MEMBER_LIMIT,
  type MessagingAttachment, type MessagingConversation, type MessagingDirectory, type MessagingDraft, type MessagingGroupMemberNotice, type MessagingReaction, type MessagingReactionState,
  MESSAGING_STICKER_COUNT, type MessagingMessage, type MessagingPerson, type MessagingRoom, type MessagingSticker,
  type MessagingStickerImage, type MessagingThread, type MessagingWireMessage, type MessagingSearchPage
} from '../../shared/messaging'
import { assignedGroupTask, isGroupSummaryTask } from './group-assistant-turn'
import type { AssistantMemoryUpload, AssistantSyncCheckpoint, AssistantSyncKind } from './assistant-sync'

export type StoredAttachment = { attachment: MessagingAttachment; bytes: Uint8Array; sourcePath?: string }
type StoredConversation = Omit<MessagingConversation, 'unread' | 'lastMessage' | 'readOnly'>
type Cursor = { createdAt: number; id: string }
const threadPage = 100
const athenaIndexSource = `coalesce(json_extract(payload, '$.text'), '') || ' ' || coalesce(
  (SELECT group_concat(json_extract(value, '$.name'), ' ') FROM json_each(json_extract(payload, '$.attachments'))), '')`
// Index only user-visible labels and message content. Attachment paths, identifiers
// and the structured wire representation must never appear in search snippets.
const chatIndexSource = `coalesce(json_extract(payload, '$.senderName'), '') || ' ' || ${athenaIndexSource} || ' ' ||
  coalesce((SELECT group_concat(json_extract(value, '$.senderName') || ' ' || json_extract(value, '$.text'), ' ')
    FROM json_each(payload, '$.forwarded.messages')), '')`
const athenaIndexCondition = `status = 'sent' AND coalesce(json_extract(payload, '$.recalled'), 0) = 0`
const athenaKey = (key: string, id: string) => id === MESSAGING_ATHENA ? key : `${key}:${id}`

export class MessagingStore {
  private readonly db: DatabaseSync
  private displayName?: string

  constructor(root: string, private readonly owner: string, private readonly accountName?: string) {
    const directory = join(root, createHash('sha256').update(owner).digest('hex'))
    mkdirSync(directory, { recursive: true, mode: 0o700 })
    const path = join(directory, 'messages.sqlite')
    this.db = new DatabaseSync(path)
    if (process.platform !== 'win32') chmodSync(path, 0o600)
    this.db.exec(`
      PRAGMA journal_mode=WAL;
      PRAGMA synchronous=FULL;
      PRAGMA foreign_keys=ON;
      CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, payload TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS added_contacts(
        organization TEXT NOT NULL, contact TEXT NOT NULL, PRIMARY KEY(organization, contact)
      );
      CREATE TABLE IF NOT EXISTS conversations(
        id TEXT PRIMARY KEY, payload TEXT NOT NULL, updated_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS drafts(conversation TEXT PRIMARY KEY, payload TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS attachments(id TEXT PRIMARY KEY, payload TEXT NOT NULL, data BLOB NOT NULL);
      CREATE TABLE IF NOT EXISTS stickers(id TEXT PRIMARY KEY, name TEXT NOT NULL, data BLOB NOT NULL);
      CREATE TABLE IF NOT EXISTS group_join_notices(conversation TEXT PRIMARY KEY, payload TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS group_join_events(
        id TEXT PRIMARY KEY, conversation TEXT NOT NULL, created_at INTEGER NOT NULL, payload TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS group_join_events_timeline ON group_join_events(conversation, created_at, id);
      CREATE TABLE IF NOT EXISTS attachment_paths(
        id TEXT PRIMARY KEY REFERENCES attachments(id) ON DELETE CASCADE, path TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS messages(
        id TEXT PRIMARY KEY, conversation TEXT NOT NULL, created_at INTEGER NOT NULL, payload TEXT NOT NULL,
        unread INTEGER NOT NULL, status TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0,
        retry_at INTEGER NOT NULL DEFAULT 0, uploaded INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS message_thread ON messages(conversation, created_at DESC, id DESC);
      CREATE INDEX IF NOT EXISTS message_unread ON messages(conversation) WHERE unread=1;
      CREATE INDEX IF NOT EXISTS message_outbox ON messages(retry_at, created_at, id) WHERE status='queued';
      CREATE TABLE IF NOT EXISTS athena_topic_messages(
        message_id TEXT PRIMARY KEY REFERENCES messages(id) ON DELETE CASCADE, topic_id TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS athena_topic_messages_topic ON athena_topic_messages(topic_id);
      CREATE TABLE IF NOT EXISTS message_reactions(
        message_id TEXT PRIMARY KEY REFERENCES messages(id) ON DELETE CASCADE, payload TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS group_assistant_reply ON messages(conversation, json_extract(payload, '$.replyTo'))
        WHERE json_extract(payload, '$.senderId') GLOB 'assistant-*';
      CREATE TABLE IF NOT EXISTS group_assistant_requests(
        message_id TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
        assistant_id TEXT NOT NULL, reply_id TEXT NOT NULL, PRIMARY KEY(message_id, assistant_id)
      );
      CREATE TABLE IF NOT EXISTS removed_messages(id TEXT PRIMARY KEY);
      CREATE TABLE IF NOT EXISTS removed_conversations(id TEXT PRIMARY KEY);
      CREATE TABLE IF NOT EXISTS history_conversation_deletions(
        id TEXT PRIMARY KEY, before_at INTEGER NOT NULL, pending INTEGER NOT NULL
      );
    `)
    this.installHistorySync()
    this.installMessageSearch('athena_search')
    this.installMessageSearch('athena_child_search')
    this.installMessageSearch('chat_search')
  }

  private installHistorySync() {
    this.transaction(() => {
      if (this.db.prepare("SELECT 1 FROM settings WHERE key = 'history-sync-v1'").get()) return
      this.db.exec(`
        CREATE TABLE history_pending (
          seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE, deleted INTEGER NOT NULL
        );
        INSERT INTO history_pending(id, deleted)
          SELECT id, 1 FROM removed_messages;
        INSERT OR IGNORE INTO history_pending(id, deleted)
          SELECT id, 0 FROM messages WHERE status='sent' ORDER BY created_at, id;
        CREATE TRIGGER history_message_save AFTER INSERT ON messages WHEN new.status='sent' BEGIN
          INSERT OR IGNORE INTO history_pending(id, deleted) VALUES (new.id, 0);
        END;
        CREATE TRIGGER history_message_send AFTER UPDATE OF status ON messages
        WHEN old.status<>'sent' AND new.status='sent' BEGIN
          INSERT OR IGNORE INTO history_pending(id, deleted) VALUES (new.id, 0);
        END;
        INSERT INTO settings VALUES ('history-sync-v1', '0');
      `)
    })
  }

  historyCursor(): number {
    return Number(this.db.prepare("SELECT payload FROM settings WHERE key='history-sync-v1'").get()?.payload ?? 0)
  }

  advanceHistoryCursor(seq: number) {
    this.db.prepare("UPDATE settings SET payload=? WHERE key='history-sync-v1'").run(String(seq))
  }

  pendingHistory(limit: number) {
    return this.db.prepare(`
      SELECT p.seq, p.id, p.deleted, m.payload, json_extract(c.payload, '$.title') AS title
      FROM history_pending p LEFT JOIN messages m ON m.id=p.id
      LEFT JOIN conversations c ON c.id=m.conversation
      ORDER BY p.deleted DESC, p.seq LIMIT ?
    `).all(limit).map(row => ({
      seq: Number(row.seq), id: String(row.id), deleted: row.deleted === 1,
      message: this.unpack<MessagingMessage>(row), title: typeof row.title === 'string' ? row.title : undefined
    }))
  }

  acknowledgeHistory(seq: number) {
    this.db.prepare('DELETE FROM history_pending WHERE seq=?').run(seq)
  }

  restoreHistoryMessage(message: MessagingMessage, conversation: Omit<StoredConversation, 'updatedAt'>) {
    const previous = this.message(message.id)
    if (message.recalled && previous) return this.recallMessage(message.id)
    if (previous || this.removed(message.id) || this.historyConversationDeleted(conversation.id, message.createdAt)) return false
    return this.transaction(() => {
      this.db.prepare('DELETE FROM removed_conversations WHERE id=?').run(conversation.id)
      this.upsertConversation(conversation, message.createdAt)
      this.writeMessage(message, false)
      this.db.prepare('DELETE FROM history_pending WHERE id=?').run(message.id)
      return true
    })
  }

  restoreHistoryDeletion(id: string) {
    const message = this.message(id)
    const deleted = message ? this.removeMessages(message.conversationId, [id]) : false
    this.db.prepare('INSERT OR IGNORE INTO removed_messages VALUES(?)').run(id)
    this.db.prepare('DELETE FROM history_pending WHERE id=?').run(id)
    return deleted
  }

  pendingConversationDeletions() {
    return this.db.prepare(`
      SELECT id, before_at FROM history_conversation_deletions WHERE pending=1 ORDER BY before_at, id LIMIT 16
    `).all().map(row => ({ id: String(row.id), before: Number(row.before_at) }))
  }

  acknowledgeConversationDeletion(id: string, before: number) {
    this.db.prepare('UPDATE history_conversation_deletions SET pending=0 WHERE id=? AND before_at=?').run(id, before)
  }

  historyConversationDeleted(id: string, createdAt: number) {
    return Boolean(this.db.prepare('SELECT 1 FROM history_conversation_deletions WHERE id=? AND before_at>=?').get(id, createdAt))
  }

  private recordConversationDeletion(id: string, before: number, pending: boolean) {
    return this.db.prepare(`
      INSERT INTO history_conversation_deletions VALUES (?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET before_at=excluded.before_at, pending=excluded.pending
      WHERE excluded.before_at>before_at
    `).run(id, before, Number(pending)).changes > 0
  }

  restoreHistoryConversationDeletion(id: string, before: number) {
    return this.transaction(() => {
      if (!this.recordConversationDeletion(id, before, false)) return false
      const deleted = this.deleteHistory(id, undefined, before, false)
      const draft = this.draft(id)
      if (draft.replyTo && this.removed(draft.replyTo)) this.saveDraft({ ...draft, replyTo: undefined })
      this.removeUnreferencedAttachments(deleted.attachmentIds)
      const newest = this.db.prepare('SELECT max(created_at) AS time FROM messages WHERE conversation=?').get(id)?.time
      if (typeof newest === 'number' || isMessagingAssistant(id)) {
        this.db.prepare('UPDATE conversations SET updated_at=? WHERE id=?').run(Number(newest ?? 0), id)
        if (isMessagingAssistant(id) && deleted.count) this.athenaSessionId('resume', id)
        return Boolean(deleted.count)
      }
      this.db.prepare('INSERT OR IGNORE INTO removed_conversations VALUES(?)').run(id)
      return this.db.prepare('DELETE FROM conversations WHERE id=?').run(id).changes > 0 || Boolean(deleted.count)
    })
  }

  historyAttachment(id: string) {
    const row = this.db.prepare(`
      SELECT asset.value AS payload FROM messages m, json_each(m.payload, '$.attachments') asset
      WHERE m.status = 'sent' AND json_extract(asset.value, '$.id') = ? LIMIT 1
    `).get(id)
    return this.unpack<MessagingAttachment>(row)
  }

  restoreHistoryAttachment(file: StoredAttachment) {
    if (!this.historyAttachment(file.attachment.id)) return false
    this.insertAttachment(file)
    return true
  }

  private installMessageSearch(index: 'athena_search' | 'athena_child_search' | 'chat_search') {
    const key = index.replaceAll('_', '-') + '-v1'
    const source = index === 'chat_search' ? chatIndexSource : athenaIndexSource
    const matches = (column: string) => index === 'chat_search' ? '1' : index === 'athena_search' ? `${column} = '${MESSAGING_ATHENA}'`
      : `${column} GLOB 'athena:*' AND ${column} <> '${MESSAGING_ATHENA}'`
    this.transaction(() => {
      const installed = this.db.prepare('SELECT 1 FROM settings WHERE key=?').get(key)
      if (installed) return
      this.db.exec(`
        CREATE VIRTUAL TABLE ${index} USING fts5(body, tokenize='trigram');
        INSERT INTO ${index}(rowid, body) SELECT rowid, ${source} FROM messages WHERE ${matches('conversation')} AND ${athenaIndexCondition};
        CREATE TRIGGER ${index}_insert AFTER INSERT ON messages WHEN ${matches('new.conversation')} BEGIN
          INSERT INTO ${index}(rowid, body) SELECT rowid, ${source} FROM messages WHERE rowid=new.rowid AND ${athenaIndexCondition};
        END;
        CREATE TRIGGER ${index}_update AFTER UPDATE OF payload, status ON messages WHEN ${matches('new.conversation')} BEGIN
          DELETE FROM ${index} WHERE rowid=old.rowid;
          INSERT INTO ${index}(rowid, body) SELECT rowid, ${source} FROM messages WHERE rowid=new.rowid AND ${athenaIndexCondition};
        END;
        CREATE TRIGGER ${index}_delete AFTER DELETE ON messages WHEN ${matches('old.conversation')} BEGIN
          DELETE FROM ${index} WHERE rowid=old.rowid;
        END;
      `)
      this.db.prepare("INSERT INTO settings VALUES(?, 'ready')").run(key)
    })
  }

  close() {
    this.db.close()
  }

  private transaction<T>(write: () => T): T {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const result = write()
      this.db.exec('COMMIT')
      return result
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }

  private unpack<T>(record: { payload?: unknown } | undefined): T | undefined {
    return typeof record?.payload === 'string' ? JSON.parse(record.payload) as T : undefined
  }

  directory(): MessagingDirectory | null {
    // The worker may still be syncing. Project the owner's saved profile over
    // the raw roster, without ever matching another owner's athena:personal.
    const directory = this.storedDirectory()
    if (!directory) return null
    const names = new Map([directory.self, ...messagingDirectContacts(directory)].map(person => [person.id, person.name]))
    for (const peer of directory.contactAssistants ?? [])
      peer.name = primaryName(names.get(peer.ownerId))
    const profiles = new Map<string, AthenaProfile | undefined | null>()
    for (const room of directory.rooms) {
      const peer = room.contactAssistant
      const owner = peer?.ownerId && names.get(peer.ownerId)
      if (peer && owner) {
        peer.name = primaryName(owner)
        if (peer.ownerId !== this.owner) room.name = peer.name
        if (peer.ownerId === this.owner) {
          const local = this.athenaProfile()
          const visitor = peer.requesterId && names.get(peer.requesterId)
          if (visitor) room.name = (visitor + '与' + local.name).slice(0,157) + '的会话'
          peer.name = local.name
          peer.character = local.character
          if (local.appearance) peer.appearance = local.appearance
        }
      }
      if (!room.assistants) continue
      room.assistants = room.assistants.filter(seat => {
        if (seat.profileId === MESSAGING_ATHENA) {
          const owner = names.get(seat.ownerId) ?? room.externalMembers?.find(person => person.id === seat.ownerId)?.name
          seat.name = primaryName(owner)
        }
        if (seat.ownerId !== this.owner) return true
        // Only an explicit deletion wins over a stale roster. A missing profile
        // may still be downloading on a newly signed-in device.
        const id = seat.profileId
        if (!profiles.has(id)) profiles.set(id, this.assistantSyncDeleted(id) ? null : this.storedAthenaProfile(id))
        const profile = profiles.get(id)
        if (profile === null) return false
        if (profile) {
          seat.name = id === MESSAGING_ATHENA
            ? primaryName(directory.self.name)
            : directory.self.name + '的' + profile.name
          seat.character = profile.character
          if (id === MESSAGING_ATHENA && profile.appearance) seat.appearance = profile.appearance
        }
        return true
      })
    }
    return directory
  }

  storedDirectory(): MessagingDirectory | null {
    return this.unpack<MessagingDirectory>(this.db.prepare("SELECT payload FROM settings WHERE key='directory'").get()) ?? null
  }

  // Kept in the current account's chat database, outside the address book
  // and peer conversations. These are never relay, history or agent inputs.
  announcements() {
    return this.unpack<TalkAnnouncement[]>(this.db.prepare("SELECT payload FROM settings WHERE key='talks'").get()) ?? []
  }

  saveAnnouncements(talks: TalkAnnouncement[]) {
    this.db.prepare("INSERT OR REPLACE INTO settings VALUES('talks', ?)").run(JSON.stringify(talks))
  }

  stickers(): MessagingSticker[] {
    return this.db.prepare('SELECT id, name, data FROM stickers ORDER BY rowid DESC').all()
      .map(row => ({ id: String(row.id), name: String(row.name), bytes: row.data as Uint8Array }))
  }

  saveSticker(image: MessagingStickerImage): MessagingSticker {
    return this.transaction(() => {
      const result = this.db.prepare('INSERT INTO stickers SELECT ?, ?, ? WHERE (SELECT count(*) FROM stickers) < ?')
      const id = randomUUID()
      if (!result.run(id, image.name, image.bytes, MESSAGING_STICKER_COUNT).changes)
        throw Error(`最多保存 ${MESSAGING_STICKER_COUNT} 个自定义表情。`)
      return { id, ...image }
    })
  }

  removeSticker(id: string) {
    this.db.prepare('DELETE FROM stickers WHERE id=?').run(id)
  }

  reactions(messageId: string): MessagingReaction[] {
    return this.unpack<MessagingReaction[]>(this.db.prepare('SELECT payload FROM message_reactions WHERE message_id=?').get(messageId)) ?? []
  }

  saveReactions(states: MessagingReactionState[]) {
    this.transaction(() => {
      const save = this.db.prepare(`INSERT INTO message_reactions VALUES(?, ?) ON CONFLICT(message_id)
        DO UPDATE SET payload=excluded.payload WHERE payload<>excluded.payload`)
      const clear = this.db.prepare('DELETE FROM message_reactions WHERE message_id=?')
      for (const state of states) {
        const message = state.reactions.length && this.message(state.id)
        if (state.reactions.length && message && !message.recalled) save.run(state.id, JSON.stringify(state.reactions))
        else clear.run(state.id)
      }
    })
  }

  recentReactions(emoji?: string): string[] {
    const recent = this.unpack<string[]>(this.db.prepare("SELECT payload FROM settings WHERE key='recent-reactions'").get()) ?? []
    if (!emoji) return recent
    const next = [emoji, ...recent.filter(item => item !== emoji)].slice(0, 14)
    this.db.prepare("INSERT OR REPLACE INTO settings VALUES('recent-reactions', ?)").run(JSON.stringify(next))
    return next
  }

  addedContactIds(directory: MessagingDirectory | null): string[] {
    if (!directory?.organization) return []
    const current = new Set(directory.contacts.map(person => person.id))
    return this.db.prepare('SELECT contact FROM added_contacts WHERE organization=?').all(directory.organization.id)
      .map(row => String(row.contact)).filter(id => current.has(id))
  }

  addContact(organizationId: string, contactId: string) {
    return this.db.prepare('INSERT OR IGNORE INTO added_contacts VALUES(?, ?)').run(organizationId, contactId).changes > 0
  }

  saveDirectory(directory: MessagingDirectory) {
    this.transaction(() => {
      this.db.prepare("INSERT OR REPLACE INTO settings VALUES('directory', ?)").run(JSON.stringify(directory))
      const people = new Map(messagingDirectContacts(directory).map(person => [person.id, person]))
      const saveJoin = this.db.prepare('INSERT OR IGNORE INTO group_join_events VALUES(?, ?, ?, ?)')
      const saveInitialRoster = this.db.prepare('INSERT OR IGNORE INTO group_join_notices VALUES(?, ?)')
      for (const room of directory.rooms) {
        const id = messagingConversationId('group', room.id)
        for (const notice of [...(room.joinNotices ?? []), ...(room.assistantDepartures ?? [])])
          saveJoin.run(notice.id, id, notice.createdAt, JSON.stringify(notice))
        if (this.db.prepare('SELECT 1 FROM removed_conversations WHERE id=?').get(id)) continue
        this.upsertConversation({ id, title: room.name, kind: 'group', memberIds: room.memberIds, ownerId: room.ownerId }, 0)
        const external = new Map(room.externalMembers?.map(person => [person.id, person]))
        const joined: MessagingPerson[] = room.memberIds.flatMap(member => {
          const person = member === directory.self.id ? directory.self : people.get(member) ?? external.get(member)
          return person ? [{ id: person.id, name: person.name }] : []
        })
        joined.push(...messagingRoomAssistantPeople(room))
        const laterJoiners = new Set(room.joinNotices?.flatMap(notice => notice.people.map(person => person.id)))
        saveInitialRoster.run(id, JSON.stringify(joined.filter(person => !laterJoiners.has(person.id))))
      }
      for (const contact of [directory.self, ...messagingDirectContacts(directory)]) {
        const id = messagingConversationId('direct', contact.id)
        if (this.findConversation(id)) this.upsertConversation({ id, title: contact.name, kind: 'direct', memberIds: [...new Set([contact.id, directory.self.id])] }, 0)
      }
      if (directory.self.id === this.owner) {
        this.updateAssistantTitle(MESSAGING_ATHENA, primaryName(directory.self.name))
      }
    })
    if (directory.self.id === this.owner) this.displayName = directory.self.name
  }

  activeRoom(conversationId: string, directory = this.directory()): MessagingRoom | undefined {
    if (!directory?.organization) return undefined
    return directory.rooms.find(room => messagingConversationId('group', room.id) === conversationId &&
      room.memberIds.includes(directory.self.id))
  }

  upsertConversation(conversation: Omit<StoredConversation, 'updatedAt'>, updatedAt: number): MessagingConversation {
    this.db.prepare(`
      INSERT INTO conversations VALUES(?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET payload=excluded.payload, updated_at=max(conversations.updated_at, excluded.updated_at)
    `).run(conversation.id, JSON.stringify(conversation), updatedAt)
    return this.conversation(conversation.id)!
  }

  openConversation(conversation: Omit<StoredConversation, 'updatedAt'>, updatedAt: number): MessagingConversation {
    return this.transaction(() => {
      this.db.prepare('DELETE FROM removed_conversations WHERE id=?').run(conversation.id)
      return this.upsertConversation(conversation, updatedAt)
    })
  }

  private findConversation(id: string) {
    const row = this.db.prepare('SELECT payload, updated_at FROM conversations WHERE id=?').get(id)
    const value = this.unpack<StoredConversation>(row)
    return value && { ...value, updatedAt: Number(row?.updated_at) }
  }

  private summarize(value: StoredConversation, unread: number, directory: MessagingDirectory | null) {
    const lastMessage = this.unpack<MessagingMessage>(this.db.prepare(`
      SELECT payload FROM messages WHERE conversation=? ORDER BY created_at DESC, id DESC LIMIT 1
    `).get(value.id))
    // Historical conversations can predate the current directory or be
    // replayed from an older client. Their saved title isn't an identity.
    if (value.id === MESSAGING_ATHENA) value.title = this.primaryTitle()
    const room = value.kind === 'group' && this.activeRoom(value.id, directory)
    if (room && room.contactAssistant?.ownerId) value.title = room.name
    return { ...value, unread, lastMessage, ...(value.kind === 'group' && !this.activeRoom(value.id, directory) && { readOnly: true }) }
  }

  conversation(id: string): MessagingConversation | undefined {
    const value = this.findConversation(id)
    if (!value) return undefined
    const { unread } = this.db.prepare('SELECT count(*) AS unread FROM messages WHERE conversation=? AND unread=1').get(id)!
    return this.summarize(value, Number(unread), value.kind === 'group' ? this.directory() : null)
  }

  conversations(): MessagingConversation[] {
    const rows = this.db.prepare(`
      SELECT c.id, c.payload, c.updated_at, coalesce(m.unread, 0) AS unread
      FROM conversations c
      LEFT JOIN (SELECT conversation, count(*) AS unread FROM messages WHERE unread=1 GROUP BY conversation) m
        ON m.conversation=c.id
      ORDER BY c.updated_at DESC, json_extract(c.payload, '$.title'), c.id
    `).all()
    const directory = this.directory()
    return rows.map(row => this.summarize({ ...this.unpack<StoredConversation>(row)!, updatedAt: Number(row.updated_at) }, Number(row.unread), directory))
  }

  unreadCount(): number {
    return Number(this.db.prepare('SELECT count(*) AS total FROM messages WHERE unread=1').get()!.total)
  }

  markRead(conversation: string) {
    return this.db.prepare('UPDATE messages SET unread=0 WHERE conversation=? AND unread=1').run(conversation).changes > 0
  }

  draft(conversationId: string | null): MessagingDraft {
    const saved = this.unpack<MessagingDraft & { labels?: MessagingPerson[] }>(
      this.db.prepare('SELECT payload FROM drafts WHERE conversation=?').get(conversationId ?? ''))
    if (!saved) return { conversationId, text: '', attachments: [], mentions: [] }
    const { labels, ...draft } = saved
    if (conversationId && labels?.length) {
      const room = this.activeRoom(conversationId)
      const people = messagingRoomAssistantPeople(room)
      draft.text = refreshDraftMentions(draft, labels, people)
      if (room) draft.mentions = draft.mentions.filter(id => !isMessagingGroupAssistant(id) || people.some(person => person.id === id))
    }
    return draft
  }

  saveDraft(draft: MessagingDraft) {
    const labels = draft.conversationId && draft.mentions.some(isMessagingGroupAssistant)
      ? messagingRoomAssistantPeople(this.activeRoom(draft.conversationId)).filter(person => draft.mentions.includes(person.id))
      : undefined
    this.db.prepare('INSERT OR REPLACE INTO drafts VALUES(?, ?)').run(draft.conversationId ?? '', JSON.stringify({ ...draft, labels }))
    return draft
  }

  addDraftAttachments(conversationId: string | null, assets: StoredAttachment[]) {
    return this.transaction(() => {
      const draft = this.draft(conversationId)
      if (draft.attachments.length + assets.length > MESSAGING_ATTACHMENT_COUNT) throw Error('每条消息最多添加 4 个附件。')
      for (const asset of assets) this.insertAttachment(asset)
      return this.saveDraft({ ...draft, attachments: [...draft.attachments, ...assets.map(asset => asset.attachment)] })
    })
  }

  private insertAttachment({ attachment, bytes, sourcePath }: StoredAttachment) {
    this.db.prepare('INSERT OR IGNORE INTO attachments VALUES(?, ?, ?)').run(attachment.id, JSON.stringify(attachment), bytes)
    if (sourcePath) this.rememberAttachmentPath(attachment.id, sourcePath)
  }

  rememberAttachmentPath(id: string, path: string) {
    this.db.prepare('INSERT OR REPLACE INTO attachment_paths VALUES (?, ?)').run(id, path)
  }

  attachmentPath(id: string) {
    return this.db.prepare('SELECT path FROM attachment_paths WHERE id=?').get(id)?.path as string | undefined
  }

  hasAttachment(id: string) {
    return !!this.db.prepare('SELECT 1 FROM attachments WHERE id=?').get(id)
  }

  attachment(id: string): StoredAttachment | undefined {
    const row = this.db.prepare('SELECT payload, data FROM attachments WHERE id=?').get(id)
    return row && { attachment: this.unpack<MessagingAttachment>(row)!, bytes: row.data as Uint8Array }
  }

  removeDraftAttachment(conversationId: string | null, id: string) {
    return this.transaction(() => {
      const draft = this.draft(conversationId)
      if (!draft.attachments.some(attachment => attachment.id === id)) return draft
      this.db.prepare('DELETE FROM attachments WHERE id=?').run(id)
      return this.saveDraft({ ...draft, attachments: draft.attachments.filter(attachment => attachment.id !== id) })
    })
  }

  replaceDraftAttachment(conversationId: string | null, id: string, asset: StoredAttachment) {
    return this.transaction(() => {
      const draft = this.draft(conversationId)
      if (!draft.attachments.some(attachment => attachment.id === id)) throw Error('此附件已不在当前草稿中。')
      this.insertAttachment(asset)
      const updated = this.saveDraft({
        ...draft, attachments: draft.attachments.map(attachment => attachment.id === id ? asset.attachment : attachment)
      })
      this.db.prepare('DELETE FROM attachments WHERE id=?').run(id)
      return updated
    })
  }

  thread(conversationId: string | null, before?: Cursor, reconcileSince?: number, reconcileIds?: string[]): MessagingThread {
    const rows = conversationId === null ? [] : before
      ? this.db.prepare(`
          SELECT payload FROM messages WHERE conversation=? AND (created_at, id)<(?, ?)
          ORDER BY created_at DESC, id DESC LIMIT ?
        `).all(conversationId, before.createdAt, before.id, threadPage)
      : this.db.prepare(`
          SELECT payload FROM messages WHERE conversation=? ORDER BY created_at DESC, id DESC LIMIT ?
        `).all(conversationId, threadPage)
    const recalledIds = conversationId && reconcileSince !== undefined ? this.db.prepare(`
      SELECT id FROM messages WHERE conversation=? AND created_at>=? AND json_extract(payload, '$.recalled')=1
    `).all(conversationId, reconcileSince).map(row => String(row.id)) : undefined
    const removedIds = reconcileIds?.length ? this.db.prepare(`
      SELECT r.id FROM json_each(?) known JOIN removed_messages r ON r.id=known.value
    `).all(JSON.stringify(reconcileIds)).map(row => String(row.id)) : undefined
    const joinNotice = conversationId?.startsWith('group:') && !before
      ? this.unpack<MessagingPerson[]>(this.db.prepare('SELECT payload FROM group_join_notices WHERE conversation=?').get(conversationId))
      : undefined
    const joinNotices = conversationId?.startsWith('group:') && !before
      ? this.db.prepare('SELECT payload FROM group_join_events WHERE conversation=? ORDER BY created_at, id').all(conversationId)
        .map(row => this.unpack<MessagingGroupMemberNotice>(row)!)
      : undefined
    // Older snapshots omitted the viewer. Never backdate a later invitation.
    if (conversationId && joinNotice && !joinNotice.some(person => person.id === this.owner) &&
        !joinNotices?.some(event => !event.reason && event.people.some(person => person.id === this.owner))) {
      const directory = this.directory()
      if (directory?.self.id === this.owner && this.activeRoom(conversationId, directory)) {
        joinNotice.unshift({ id: this.owner, name: directory.self.name })
      }
    }
    return {
      conversationId,
      messages: rows.reverse().map(row => this.unpack<MessagingMessage>(row)!),
      draft: this.draft(conversationId),
      ...(joinNotice?.length ? { joinNotice } : {}),
      ...(joinNotices?.length ? { joinNotices } : {}),
      ...(recalledIds?.length ? { recalledIds } : {}),
      ...(removedIds?.length ? { removedIds } : {})
    }
  }

  athenaSessionId(rotate?: 'fresh' | 'resume', assistantId = MESSAGING_ATHENA, newTopicId?: string) {
    const key = athenaKey('athena-session', assistantId)
    const existing = this.db.prepare('SELECT payload FROM settings WHERE key=?').get(key)?.payload
    if (!rotate && typeof existing === 'string') return existing
    const id = 'athena-' + randomBytes(32).toString('hex')
    this.transaction(() => {
      this.db.prepare('INSERT OR REPLACE INTO settings VALUES(?, ?)').run(key, id)
      this.db.prepare('INSERT OR REPLACE INTO settings VALUES(?, ?)').run(athenaKey('athena-resume', assistantId), rotate === 'resume' ? 'yes' : 'no')
      if (newTopicId) this.db.prepare('INSERT OR REPLACE INTO settings VALUES(?, ?)').run(athenaKey('athena-topic', assistantId), newTopicId)
    })
    return id
  }

  athenaResume(assistantId = MESSAGING_ATHENA) {
    return this.db.prepare('SELECT payload FROM settings WHERE key=?').get(athenaKey('athena-resume', assistantId))?.payload === 'yes'
  }

  athenaTopicId(assistantId: string) {
    const topic = this.db.prepare('SELECT payload FROM settings WHERE key=?').get(athenaKey('athena-topic', assistantId))?.payload
    return typeof topic === 'string' ? topic : undefined
  }

  recordAthenaTopicMessage(topicId: string, messageId: string) {
    this.db.prepare('INSERT OR IGNORE INTO athena_topic_messages VALUES(?, ?)').run(messageId, topicId)
  }

  athenaRecentMessages(assistantId: string, topicId: string | undefined) {
    if (!topicId) return this.thread(assistantId).messages
    return this.db.prepare(`
      SELECT message.payload FROM athena_topic_messages membership JOIN messages message ON message.id=membership.message_id
      WHERE membership.topic_id=? AND message.conversation=? ORDER BY message.created_at DESC, message.id DESC LIMIT ?
    `).all(topicId, assistantId, threadPage).reverse().map(row => this.unpack<MessagingMessage>(row)!)
  }

  // Device-local, encrypted by the caller. Never part of assistant sync.
  twinSummaryCache() {
    const row = this.db.prepare("SELECT payload FROM settings WHERE key='twin-summary'").get()
    return typeof row?.payload === 'string' ? row.payload : undefined
  }

  saveTwinSummaryCache(ciphertext?: string) {
    if (ciphertext) this.db.prepare("INSERT OR REPLACE INTO settings VALUES ('twin-summary', ?)").run(ciphertext)
    else this.db.prepare("DELETE FROM settings WHERE key='twin-summary'").run()
  }

  athenaProfile(): AthenaProfile
  athenaProfile(assistantId: string): AthenaProfile | undefined
  athenaProfile(assistantId = MESSAGING_ATHENA) {
    const stored = this.storedAthenaProfile(assistantId)
    if (assistantId !== MESSAGING_ATHENA) return stored
    const profile = stored ?? DEFAULT_ATHENA_PROFILE
    return { ...profile, name: this.primaryTitle() }
  }

  private primaryTitle() {
    return this.verifiedPrimaryName() ?? primaryName('')
  }

  verifiedPrimaryName() {
    if (this.displayName === undefined) {
      const self = this.storedDirectory()?.self
      this.displayName = (self?.id === this.owner && self.name) || this.accountName || ''
    }
    return this.displayName ? primaryName(this.displayName) : undefined
  }

  private updateAssistantTitle(id: string, name: string) {
    this.db.prepare("UPDATE conversations SET payload=json_set(payload, '$.title', ?) WHERE id=?").run(name, id)
  }

  private storedAthenaProfile(assistantId: string) {
    return this.unpack<AthenaProfile>(this.db.prepare('SELECT payload FROM settings WHERE key=?').get(athenaKey('athena-profile', assistantId)))
  }

  assistantSyncProfile(assistantId: string, native: string[]): PortableAthenaProfile | null | undefined {
    if (this.assistantSyncDeleted(assistantId)) return null
    // An unnamed offline store cannot author a profile rename. Once the
    // directory arrives, use its verified owner name, including on migration.
    const profile = this.athenaProfile(assistantId)
    if (assistantId === MESSAGING_ATHENA && profile && !this.displayName)
      profile.name = this.storedAthenaProfile(assistantId)?.name ?? DEFAULT_ATHENA_PROFILE.name
    return profile && portableAthenaProfile({ ...profile, skillIds: profile.skillIds?.filter(id => native.includes(id)) })
  }

  assistantSyncIds() {
    const prefix = 'athena-deleted:'
    const removed = this.db.prepare("SELECT key FROM settings WHERE key GLOB 'athena-deleted:*'").all()
      .map(row => String(row.key).slice(prefix.length)).filter(isMessagingAssistant)
    return [MESSAGING_ATHENA, ...this.subAssistants().map(assistant => assistant.id), ...removed]
  }

  assistantSyncDeleted(assistantId: string) {
    return Boolean(this.db.prepare('SELECT 1 FROM settings WHERE key=?').get(athenaKey('athena-deleted', assistantId)))
  }

  assistantSyncCheckpoint(kind: AssistantSyncKind, assistantId: string) {
    return this.unpack<AssistantSyncCheckpoint>(this.db.prepare('SELECT payload FROM settings WHERE key=?')
      .get(athenaKey(`assistant-sync-${kind}`, assistantId)))
  }

  recordAssistantSync(kind: AssistantSyncKind, assistantId: string, checkpoint: AssistantSyncCheckpoint) {
    this.db.prepare('INSERT OR REPLACE INTO settings VALUES(?, ?)').run(athenaKey(`assistant-sync-${kind}`, assistantId), JSON.stringify(checkpoint))
  }

  assistantMemoryUpload(assistantId: string) {
    return this.unpack<AssistantMemoryUpload>(this.db.prepare('SELECT payload FROM settings WHERE key=?')
      .get(athenaKey('assistant-memory-upload', assistantId)))
  }

  recordAssistantMemoryUpload(assistantId: string, upload: AssistantMemoryUpload) {
    this.db.prepare('INSERT OR REPLACE INTO settings VALUES(?, ?)').run(athenaKey('assistant-memory-upload', assistantId), JSON.stringify(upload))
  }

  clearAssistantMemoryUpload(assistantId: string) {
    this.db.prepare('DELETE FROM settings WHERE key=?').run(athenaKey('assistant-memory-upload', assistantId))
  }

  restoreAthenaProfile(assistantId: string, profile: PortableAthenaProfile, native: string[] | undefined) {
    const existing = this.athenaProfile(assistantId)
    const groupPermissions = existing?.groupPermissions
    // A single switch now controls both the local selection and its shared
    // instructions. A revocation on another device must clear that switch here.
    // Keep unrelated device-only choices, including when talking to an old server.
    const withdrawn = new Set(native ? existing?.instructionSkills?.filter(item =>
      !profile.instructionSkills?.some(incoming => incoming.id === item.id)).map(item => item.id) : [])
    const localSkills = existing?.skillIds?.filter(id => !native?.includes(id) && !withdrawn.has(id)) ?? []
    const skillIds = [...(profile.skillIds ?? []), ...localSkills]
    this.transaction(() => {
      this.writeAthenaProfile({ ...profile,
        ...(assistantId === MESSAGING_ATHENA && !profile.appearance && existing?.appearance && { appearance: existing.appearance }),
        ...(assistantId === MESSAGING_ATHENA && !profile.voice && existing?.voice && { voice: existing.voice }),
        ...(!native && existing?.instructionSkills && { instructionSkills: existing.instructionSkills }),
        ...(skillIds.length && { skillIds }), ...(groupPermissions && { groupPermissions }) }, assistantId)
      if (!this.findConversation(assistantId)) {
        this.db.prepare('DELETE FROM removed_conversations WHERE id=?').run(assistantId)
        this.upsertConversation({ id: assistantId, kind: 'direct', title: this.athenaProfile(assistantId)!.name, memberIds: [this.owner, assistantId] }, 0)
      }
    })
    if (existing && (JSON.stringify(existing.skillIds ?? []) !== JSON.stringify(skillIds) || existing.knowledgeFolderId !== profile.knowledgeFolderId || !!existing.cloudKnowledge !== !!profile.cloudKnowledge))
      this.athenaSessionId('fresh', assistantId)
  }

  markAssistantSyncDeleted(assistantId: string) {
    this.db.prepare("INSERT OR IGNORE INTO settings VALUES(?, '1')").run(athenaKey('athena-deleted', assistantId))
    this.db.prepare('DELETE FROM settings WHERE key=?').run(athenaKey('assistant-sync-memory', assistantId))
    this.clearAssistantMemoryUpload(assistantId)
  }

  subAssistants() {
    const prefix = 'athena-profile:'
    return this.db.prepare("SELECT key, payload FROM settings WHERE key GLOB 'athena-profile:*' ORDER BY rowid").all().flatMap(row => {
      const id = String(row.key).slice(prefix.length)
      const profile = this.unpack<AthenaProfile>(row)
      return profile && isMessagingAssistant(id) && id !== MESSAGING_ATHENA ? [{ id, character: profile.character, name: profile.name }] : []
    })
  }

  createAssistant(profile: AthenaProfile, owner: string) {
    const id = `athena:${randomUUID()}`
    return this.transaction(() => {
      this.db.prepare('INSERT INTO settings VALUES(?, ?)').run(athenaKey('athena-profile', id), JSON.stringify(profile))
      return this.upsertConversation({ id, kind: 'direct', title: profile.name, memberIds: [owner, id] }, 0)
    })
  }

  saveAthenaProfile(profile: AthenaProfile, assistantId = MESSAGING_ATHENA) {
    this.transaction(() => this.writeAthenaProfile(profile, assistantId))
  }

  private writeAthenaProfile(profile: AthenaProfile, assistantId: string) {
    const before = this.athenaProfile(assistantId)
    const title = assistantId === MESSAGING_ATHENA ? this.primaryTitle() : profile.name
    if (assistantId === MESSAGING_ATHENA && this.displayName) profile = { ...profile, name: title }
    if (before && (before.name !== title || before.character !== profile.character)) {
      // A persistent runtime can retain the old role even after a rename back.
      // Renew both group contexts on next use. Keep private threads, memory and pending jobs.
      const forget = this.db.prepare('DELETE FROM settings WHERE key IN (?, ?)')
      for (const room of this.storedDirectory()?.rooms ?? []) for (const seat of room.assistants ?? []) {
        if (seat.ownerId === this.owner && seat.profileId === assistantId)
          forget.run(athenaKey('athena-session', seat.id), athenaKey('athena-session', 'group-memory:' + seat.id))
      }
    }
    this.db.prepare('INSERT INTO settings VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET payload=excluded.payload')
      .run(athenaKey('athena-profile', assistantId), JSON.stringify(profile))
    this.updateAssistantTitle(assistantId, title)
  }

  athenaHistory(query: string, offset = 0, assistantId = MESSAGING_ATHENA) {
    const terms = query.trim().toLowerCase().split(/\s+/u).filter(Boolean).slice(0, 6)
    const indexed = terms.filter(term => [...term].length >= 3)
    const short = terms.filter(term => !indexed.includes(term))
    const shortChecks = short.map(() => `AND instr(lower(${athenaIndexSource}), ?) > 0`).join(' ')
    const index = assistantId === MESSAGING_ATHENA ? 'athena_search' : 'athena_child_search'
    const rows = indexed.length
      ? this.db.prepare(`SELECT m.payload FROM ${index} JOIN messages m ON m.rowid=${index}.rowid
        WHERE m.conversation=? AND ${index} MATCH ? ${shortChecks} ORDER BY m.created_at DESC, m.id DESC LIMIT 15 OFFSET ?`)
        .all(assistantId, indexed.map(term => '"' + term.replaceAll('"', '""') + '"').join(' AND '), ...short, offset)
      : this.db.prepare(`SELECT payload FROM messages WHERE conversation=? AND ${athenaIndexCondition} ${shortChecks}
        ORDER BY created_at DESC, id DESC LIMIT 15 OFFSET ?`).all(assistantId, ...short, offset)
    const name = this.athenaProfile(assistantId)?.name
    return rows.map(row => {
      const message = this.unpack<MessagingMessage>(row)!
      return { id: message.id, sender: message.senderId === assistantId ? name ?? message.senderName : '我', createdAt: message.createdAt,
        text: message.text.slice(0, 1200), attachments: message.attachments.map(file => file.name) }
    })
  }

  searchChat(query: string, contacts: boolean, before?: Cursor): MessagingSearchPage {
    const terms = [...new Set(query.trim().toLowerCase().split(/\s+/u).filter(Boolean))].slice(0, 8)
    const page: MessagingSearchPage = {items: []}
    if (!terms.length) return page
    const accountId = this.owner
    if (!before) {
      const matches = (text: string) => terms.every(term => text.toLowerCase().includes(term))
      const directory = contacts ? this.directory() : null
      const matched = new Set<string>()
      if (directory) {
        for (const person of [directory.self, ...messagingDirectContacts(directory), ...(directory.personalContacts ?? [])]) {
          if (matched.has(person.id) || !matches(person.name)) continue
          page.items.push({ kind: 'contact', accountId, id: person.id, title: person.name, createdAt: 0 })
          matched.add(person.id)
        }
      }
      for (const row of this.db.prepare('SELECT id, updated_at, json_extract(payload, \'$.title\') AS title FROM conversations ORDER BY updated_at DESC, id').iterate()) {
        const id = String(row.id), title = String(row.title)
        if (!matches(title) || (id.startsWith('direct:') && matched.has(id.slice(7)))) continue
        page.items.push({ kind: 'conversation', accountId, id, title, conversationId: id, createdAt: Number(row.updated_at) })
      }
    }
    // Trigram MATCH needs at least three characters. For common one- and
    // two-character Chinese words, scan the already projected text instead.
    const indexed = terms.filter(term => [...term].length >= 3)
    const short = terms.filter(term => !indexed.includes(term))
    const match = indexed.map(term => '"' + term.replaceAll('"', '""') + '"').join(' AND ')
    const size = 30
    const rows = this.db.prepare(`
      SELECT m.id, m.conversation, m.created_at, json_extract(c.payload, '$.title') AS title, s.body
      FROM chat_search s JOIN messages m ON m.rowid=s.rowid JOIN conversations c ON m.conversation=c.id
      WHERE m.status='sent' AND coalesce(json_extract(m.payload,'$.recalled'),0)=0
        ${match ? 'AND chat_search MATCH ?' : ''}
        ${short.map(() => 'AND instr(lower(s.body), ?) > 0').join(' ')}
        ${before ? 'AND (m.created_at, m.id) < (?, ?)' : ''}
      ORDER BY m.created_at DESC, m.id DESC LIMIT ?
    `).all(...(match ? [match] : []), ...short, ...(before ? [before.createdAt, before.id] : []), size + 1)
    for (const row of rows.slice(0, size)) {
      const body = String(row.body).replace(/\s+/gu, ' ').trim()
      const start = Math.max(0, body.toLowerCase().indexOf(terms[0]!) - 45)
      const snippet = (start ? '…' : '') + body.slice(start, start + 170) + (body.length > start + 170 ? '…' : '')
      page.items.push({ kind: 'message', accountId, id: String(row.id), conversationId: String(row.conversation),
        title: String(row.title), snippet, createdAt: Number(row.created_at) })
    }
    if (rows.length > size) {
      const last = rows[size - 1]!
      page.before = { id: String(last.id), createdAt: Number(last.created_at) }
    }
    return page
  }

  searchMessages(query: string, title?: string, offset = 0, assistantId = MESSAGING_ATHENA) {
    const term = query.toLowerCase()
    const group = title?.toLowerCase() ?? null
    return this.db.prepare(`
      SELECT m.payload, json_extract(c.payload, '$.title') AS title
      FROM messages m JOIN conversations c ON c.id = m.conversation
      WHERE m.status = 'sent' AND coalesce(json_extract(m.payload, '$.recalled'), 0) = 0
        AND (m.conversation NOT GLOB 'athena:*' OR m.conversation = ?)
        AND (instr(lower(json_extract(m.payload, '$.text')), ?) > 0
          OR instr(lower(json_extract(m.payload, '$.senderName')), ?) > 0
          OR instr(lower(coalesce(json_extract(m.payload, '$.forwarded'), '')), ?) > 0)
        AND (? IS NULL OR instr(lower(json_extract(c.payload, '$.title')), ?) > 0)
      ORDER BY m.created_at DESC, m.id DESC LIMIT 15 OFFSET ?
    `).all(assistantId, term, term, term, group, group, offset).map(row => {
      const message = this.unpack<MessagingMessage>(row)!
      return {
        id: message.id, conversation: String(row.title), sender: message.senderName, createdAt: message.createdAt,
        text: (message.forwarded ? message.forwarded.messages.map(entry => entry.senderName + '：' + entry.text).join('\n') : message.text).slice(0, 1200), attachments: message.attachments.map(file => file.name)
      }
    })
  }

  message(id: string): MessagingMessage | undefined {
    return this.unpack<MessagingMessage>(this.db.prepare('SELECT payload FROM messages WHERE id=?').get(id))
  }

  groupPrivateDelivery(conversationId: string, requestId: string, assistantId: string) {
    return this.unpack<MessagingMessage>(this.db.prepare(
      "SELECT payload FROM messages WHERE conversation=? AND json_extract(payload, '$.groupPrivateResult.requestId')=? AND json_extract(payload, '$.groupPrivateResult.assistantId')=? ORDER BY created_at DESC LIMIT 1"
    ).get(conversationId, requestId, assistantId))
  }

  received(id: string) {
    return Boolean(this.db.prepare(`
      SELECT 1 FROM removed_messages WHERE id=? UNION ALL SELECT 1 FROM messages WHERE id=? AND status='sent'
    `).get(id, id))
  }

  removed(id: string) {
    return Boolean(this.db.prepare('SELECT 1 FROM removed_messages WHERE id=?').get(id))
  }

  private writeMessage(message: MessagingMessage, unread: boolean) {
    this.db.prepare(`
      INSERT INTO messages(id, conversation, created_at, payload, unread, status) VALUES(?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET created_at=excluded.created_at, payload=excluded.payload, status=excluded.status
    `).run(message.id, message.conversationId, message.createdAt, JSON.stringify(message), Number(unread), message.status)
    this.db.prepare('UPDATE conversations SET updated_at=max(updated_at, ?) WHERE id=?').run(message.createdAt, message.conversationId)
  }

  storeReceived(message: MessagingMessage, conversation: Omit<StoredConversation, 'updatedAt'>, files: StoredAttachment[], unread: boolean, athenaTopicId?: string) {
    return this.transaction(() => {
      if (this.received(message.id) || this.historyConversationDeleted(conversation.id, message.createdAt)) return false
      this.db.prepare('DELETE FROM removed_conversations WHERE id=?').run(conversation.id)
      this.upsertConversation(conversation, message.createdAt)
      for (const file of files) this.insertAttachment(file)
      for (const attachment of message.attachments) {
        if (!this.db.prepare('SELECT 1 FROM attachments WHERE id=?').get(attachment.id))
          throw Error('接收的附件尚未保存。')
      }
      this.writeMessage(message, unread)
      if (athenaTopicId) this.recordAthenaTopicMessage(athenaTopicId, message.id)
      return true
    })
  }

  enqueue(message: MessagingMessage, fromDraft: boolean, copied: StoredAttachment[] = []) {
    this.transaction(() => {
      for (const asset of copied) this.insertAttachment(asset)
      this.writeMessage(message, false)
      if (fromDraft) {
        const draft = this.draft(message.conversationId)
        const used = new Set(message.attachments.map(attachment => attachment.id))
        this.saveDraft({ ...draft, text: '', replyTo: undefined, mentions: [], attachments: draft.attachments.filter(file => !used.has(file.id)) })
      }
    })
    return message
  }

  enqueueForwards(originals: MessagingMessage[], prepare: (original: MessagingMessage, index: number) => {
    message: MessagingMessage; files: StoredAttachment[]
  }) {
    return this.transaction(() => originals.map((original, index) => {
      const { message, files } = prepare(original, index)
      for (const file of files) this.insertAttachment(file)
      this.writeMessage(message, false)
      return message
    }))
  }

  acknowledgeOutgoing(local: MessagingMessage, wire: MessagingWireMessage, replies: Array<{ assistantId: string; replyId: string }> = []) {
    this.transaction(() => {
      if (this.message(local.id)?.status === 'queued') {
        // Older Workers still acknowledge the accepted @ recipients.
        const assignments = wire.groupAssignments ?? local.groupAssignments?.filter(item => wire.mentions.includes(item.assistantId))
        this.writeMessage({ ...wire, ...(assignments?.length && { groupAssignments: assignments }),
          status: 'sent', conversationId: local.conversationId }, false)
        this.rememberGroupAssistantRequests(local.id, replies)
      }
    })
  }

  rememberGroupAssistantRequests(messageId: string, replies: Array<{ assistantId: string; replyId: string }>) {
    for (const { assistantId, replyId } of replies) {
      if (this.message(replyId) || this.removed(replyId)) continue
      this.db.prepare('INSERT OR IGNORE INTO group_assistant_requests VALUES(?, ?, ?)').run(messageId, assistantId, replyId)
    }
  }

  nextGroupAssistantRequests() {
    const rows = this.db.prepare(`
      SELECT job.assistant_id, job.reply_id, message.payload FROM group_assistant_requests job
      JOIN messages message ON message.id=job.message_id
      ORDER BY message.created_at, message.id, job.assistant_id
    `).all()
    const jobs = rows.map(row => {
      const message = this.unpack<MessagingMessage>(row)!
      const assistantId = String(row.assistant_id)
      const replyId = String(row.reply_id)
      if (!isMessagingGroupAssistant(message.senderId)) return { assistantId, replyId, message, summary: false }
      const room = this.activeRoom(message.conversationId)
      const name = room?.assistants?.find(assistant => assistant.id === assistantId)?.name
      const task = message.groupAssignments?.find(item => item.assistantId === assistantId)?.task ??
        (name && assignedGroupTask(message.text, name))
      return { assistantId, replyId, message, summary: isGroupSummaryTask(task) }
    })
    const contributing = new Set(jobs.filter(job => !job.summary).map(job => job.message.id))
    const seen = new Set<string>()
    return jobs.filter(job => {
      if (seen.has(job.assistantId)) return false
      seen.add(job.assistantId)
      // Contributors can run in parallel. The designated summarizer needs their replies.
      return !job.summary || !contributing.has(job.message.id)
    })
  }

  groupAssistantRoundReplies(conversationId: string, requestId: string) {
    return this.db.prepare(`
      WITH RECURSIVE replies(id, depth) AS (
        SELECT ?1, 0
        UNION ALL
        SELECT message.id, parent.depth + 1 FROM replies parent JOIN messages message
          ON message.conversation=?2 AND json_extract(message.payload, '$.replyTo')=parent.id
        WHERE parent.depth<?3 AND json_extract(message.payload, '$.senderId') GLOB 'assistant-*'
      )
      SELECT message.payload FROM replies JOIN messages message ON message.id=replies.id
      WHERE replies.depth>0 ORDER BY message.created_at, message.id
    `).all(requestId, conversationId, MESSAGING_GROUP_MEMBER_LIMIT).map(row => this.unpack<MessagingMessage>(row)!)
  }

  groupAssistantHistory(request: MessagingMessage, limit: number, before?: MessagingMessage, query = '') {
    return this.db.prepare(`
      SELECT payload FROM messages
      WHERE conversation=?1 AND created_at<=?2 AND id<>?3 AND ${athenaIndexCondition}
        AND json_extract(payload, '$.groupPrivateResult') IS NULL
        AND (trim(json_extract(payload, '$.text'))<>'' OR json_array_length(payload, '$.attachments')>0)
        AND (?4 IS NULL OR (created_at, id) < (?4, ?5))
        AND (?6='' OR instr(lower(${athenaIndexSource}), lower(?6)) > 0)
      ORDER BY created_at DESC, id DESC LIMIT ?7
    `).all(request.conversationId, request.createdAt, request.id, before?.createdAt ?? null, before?.id ?? null, query, limit)
      .map(row => this.unpack<MessagingMessage>(row)!)
  }

  finishGroupAssistantRequest(messageId: string, assistantId: string, reply?: MessagingMessage,
    files: StoredAttachment[] = [], privateDelivery?: MessagingMessage, privateFiles: StoredAttachment[] = []) {
    return this.transaction(() => {
      const removed = this.db.prepare('DELETE FROM group_assistant_requests WHERE message_id=? AND assistant_id=?').run(messageId, assistantId)
      if (!removed.changes || !reply) return false
      for (const file of files) this.insertAttachment(file)
      if (privateDelivery) {
        for (const file of privateFiles) this.insertAttachment(file)
        const { conversationId, senderId, senderName, createdAt } = privateDelivery
        this.db.prepare('DELETE FROM removed_conversations WHERE id=?').run(conversationId)
        if (!this.findConversation(conversationId)) this.upsertConversation({
          id: conversationId, title: senderName, kind: 'direct', memberIds: [this.owner, senderId]
        }, createdAt)
        this.writeMessage(privateDelivery, true)
        if (privateDelivery.groupPrivateResult)
          this.db.prepare('DELETE FROM history_pending WHERE id=?').run(privateDelivery.id)
      }
      this.writeMessage(reply, false)
      return !!privateDelivery
    })
  }

  setGroupResultAttachment(original: MessagingMessage, file: StoredAttachment) {
    return this.transaction(() => {
      const current = this.message(original.id)
      if (!current || current.recalled || current.groupPrivateResult?.kind !== 'file-choice')
        throw Error('这条私聊结果已不可用。')
      const previous = current.attachments.map(item => item.id)
      const updated = { ...current, attachments: [file.attachment] }
      this.insertAttachment(file)
      this.db.prepare('UPDATE messages SET payload=? WHERE id=?').run(JSON.stringify(updated), updated.id)
      this.removeUnreferencedAttachments(previous)
      return updated
    })
  }

  outbox(now: number) {
    return this.db.prepare(`
      SELECT pending.payload, pending.attempts, pending.uploaded FROM messages AS pending
      WHERE pending.status='queued' AND pending.retry_at<=?
        AND (json_extract(pending.payload, '$.forwardBatchId') IS NULL OR NOT EXISTS (
          SELECT 1 FROM messages AS earlier
          WHERE earlier.status='queued' AND earlier.retry_at>? AND earlier.conversation=pending.conversation
            AND earlier.created_at<pending.created_at
            AND json_extract(earlier.payload, '$.forwardBatchId')=json_extract(pending.payload, '$.forwardBatchId')
        ))
      ORDER BY pending.created_at, pending.id LIMIT 16
    `).all(now, now).map(row => ({ message: this.unpack<MessagingMessage>(row)!, attempts: Number(row.attempts), uploaded: Boolean(row.uploaded) }))
  }

  markUploaded(id: string, uploaded: boolean) {
    this.db.prepare("UPDATE messages SET uploaded=? WHERE id=? AND status='queued'").run(Number(uploaded), id)
  }

  updateOutbox(message: MessagingMessage, retryAt: number, attempts: number) {
    this.db.prepare('UPDATE messages SET payload=?, status=?, retry_at=?, attempts=? WHERE id=?')
      .run(JSON.stringify(message), message.status, retryAt, attempts, message.id)
  }

  private removeUnreferencedAttachments(ids: string[]) {
    if (!ids.length) return
    this.db.prepare(`
      WITH referenced(id) AS (
        SELECT json_extract(a.value, '$.id') FROM messages m, json_each(m.payload, '$.attachments') a
        UNION
        SELECT json_extract(a.value, '$.id') FROM drafts d, json_each(d.payload, '$.attachments') a
      )
      DELETE FROM attachments WHERE id IN (SELECT value FROM json_each(?))
        AND id NOT IN (SELECT id FROM referenced WHERE id IS NOT NULL)
    `).run(JSON.stringify(ids))
  }

  recallMessage(id: string) {
    return this.transaction(() => {
      const message = this.message(id)
      if (!message) {
        this.db.prepare('INSERT OR IGNORE INTO removed_messages VALUES(?)').run(id)
        return false
      }
      if (message.recalled) return false
      const recalled = recalledMessagingMessage(message)
      this.db.prepare("UPDATE messages SET payload=?, status='sent', unread=0 WHERE id=?").run(JSON.stringify(recalled), id)
      this.db.prepare('DELETE FROM message_reactions WHERE message_id=?').run(id)
      this.removeUnreferencedAttachments(message.attachments.map(attachment => attachment.id))
      const draft = this.draft(message.conversationId)
      if (draft.replyTo === id) this.saveDraft({ ...draft, replyTo: undefined })
      return true
    })
  }

  removeMessage(id: string) {
    const message = this.message(id)
    return !!message && this.removeMessages(message.conversationId, [id])
  }

  private deleteHistory(conversationId: string, messageIds?: string[], before?: number, sync = true) {
    const keys = messageIds ? JSON.stringify(messageIds) : null
    const scope = 'm.conversation=? AND (? IS NULL OR m.id IN (SELECT value FROM json_each(?))) AND m.created_at<=?'
    const args = [conversationId, keys, keys, before ?? Number.MAX_SAFE_INTEGER] as const
    const attachmentIds = this.db.prepare(`
      SELECT DISTINCT json_extract(a.value, '$.id') AS attachment
      FROM messages m, json_each(m.payload, '$.attachments') a WHERE ${scope}
    `).all(...args).map(row => String(row.attachment))
    this.db.prepare(`INSERT OR IGNORE INTO removed_messages SELECT m.id FROM messages m WHERE ${scope}`).run(...args)
    if (sync) this.db.prepare(`INSERT OR REPLACE INTO history_pending(id, deleted) SELECT m.id, 1 FROM messages m WHERE ${scope}`).run(...args)
    else this.db.prepare(`DELETE FROM history_pending WHERE id IN (SELECT m.id FROM messages m WHERE ${scope})`).run(...args)
    const count = this.db.prepare(`DELETE FROM messages AS m WHERE ${scope}`).run(...args).changes
    return { count, attachmentIds }
  }

  removeMessages(conversationId: string, messageIds: string[]) {
    return this.transaction(() => {
      const deleted = this.deleteHistory(conversationId, messageIds)
      if (!deleted.count) return false
      const draft = this.draft(conversationId)
      if (draft.replyTo && this.removed(draft.replyTo)) this.saveDraft({ ...draft, replyTo: undefined })
      this.removeUnreferencedAttachments(deleted.attachmentIds)
      this.db.prepare(`
        UPDATE conversations SET updated_at=(
          SELECT coalesce(max(created_at), 0) FROM messages WHERE conversation=?
        ) WHERE id=?
      `).run(conversationId, conversationId)
      return true
    })
  }

  removeConversation(conversationId: string, { removeAssistant = false } = {}) {
    const assistant = isMessagingAssistant(conversationId)
    return this.transaction(() => {
      if (assistant && !removeAssistant) {
        if (!this.db.prepare('UPDATE conversations SET updated_at=0 WHERE id=?').run(conversationId).changes) return false
      } else {
        if (!this.db.prepare('DELETE FROM conversations WHERE id=?').run(conversationId).changes &&
            !(removeAssistant && assistant && this.storedAthenaProfile(conversationId))) return false
        this.db.prepare('INSERT OR IGNORE INTO removed_conversations VALUES(?)').run(conversationId)
      }
      const before = Date.now()
      this.recordConversationDeletion(conversationId, before, true)
      const deleted = this.deleteHistory(conversationId, undefined, undefined, false)
      const draft = this.draft(conversationId)
      this.db.prepare('DELETE FROM drafts WHERE conversation=?').run(conversationId)
      if (assistant) {
        this.db.prepare('DELETE FROM settings WHERE key IN (?, ?, ?)').run(
          athenaKey('athena-session', conversationId), athenaKey('athena-resume', conversationId), athenaKey('athena-topic', conversationId))
        if (removeAssistant) {
          this.db.prepare('DELETE FROM settings WHERE key=?').run(athenaKey('athena-profile', conversationId))
          this.markAssistantSyncDeleted(conversationId)
        }
      }
      this.removeUnreferencedAttachments([...draft.attachments.map(attachment => attachment.id), ...deleted.attachmentIds])
      return true
    })
  }

  copyAttachments(message: MessagingMessage): StoredAttachment[] {
    return message.attachments.map(attachment => {
      const existing = this.attachment(attachment.id)
      if (!existing) throw Error('转发的消息附件尚未下载。')
      return { ...existing, attachment: { ...existing.attachment, id: randomUUID() } }
    })
  }
}
