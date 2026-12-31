import { isSkillId } from '../../shared/integration-ui'
import { validAnnouncements, type TalkAnnouncement, type TalkReceipt } from '../../shared/theater-talks'
import { validateSchedule, type ScheduledTask } from '../../shared/scheduled-tasks'
import { isDeepStrictEqual } from 'node:util'
import { createHash } from 'node:crypto'
import {
  isMessagingAssistant, isMessagingGroupAssistant, MESSAGING_ATTACHMENT_COUNT, MESSAGING_ATTACHMENT_LIMIT, MESSAGING_FORWARD_BYTES,
  MESSAGING_GROUP_MEMBER_LIMIT, MESSAGING_GROUP_TASK_LIMIT, MESSAGING_REACTION_LIMIT, MESSAGING_TEXT_LIMIT,
  type MessagingAttachment, type MessagingContactAssistant, type MessagingDirectory, type MessagingMessage,
  type MessagingGroupChange, type MessagingGroupJoinNotice, type MessagingOrganizationContact, type MessagingPerson,
  type MessagingReaction, type MessagingReactionState, type MessagingRoom, type MessagingRoomAssistantInput, type MessagingWireMessage
} from '../../shared/messaging'
import { isMessagingEmoji } from '../../shared/messaging-emoji'
import { isKnowledgeFileId } from '../../shared/knowledge-drag'
import { readAssistantMemorySyncValue, type AssistantMemorySyncValue } from '../../shared/assistant-memory-sync'
import { readForwardedRecord } from '../../shared/messaging-forwarded'
import { limitedResponse } from './attachments'
import type { StoredAttachment } from './store'
import type { AssistantSyncKind, AssistantSyncRemote, AssistantSyncMetadata } from './assistant-sync'
import { outfitCount } from '../../../packages/digital-efund/tools/appearance.mjs'

export type MessagingCloudRoute = '/digital-office/guard' | '/digital-office/credits' | '/digital-office/build' | '/digital-office/decor' | '/digital-office/floor' | '/digital-office/upgrade' | '/digital-office/homes' | '/digital-office/homes?mine=1' | `/digital-office/homes?org=${string}` |
  '/digital-office/desk' | '/digital-office/talks' | '/digital-office/talks/members' | '/digital-office/talks/read' |
  '/digital-office/notices?screen=1' | `/digital-office/notices?media=${number}-${number}-${number}` |
  '/digital-office/notices' | `/digital-office/notices?before=${number}` | '/directory' | '/digital-office/presence' | '/digital-office/messages' | '/digital-office/reply' | '/contacts/lookup' | '/contacts/add' | '/contacts/assistant-chat' | '/inbox' | '/ack' | '/rooms' | '/rooms/with-assistants' | '/rooms/manage' | '/rooms/invite-with-assistants' | '/rooms/assistant-typing' | '/rooms/assistant-reminders' | '/messages' | '/messages/merged' | '/messages/merged/nested' | '/messages/recall' | '/messages/react' | '/messages/reactions' | '/history/import' | '/history/delete' | '/history/conversation/delete' | `/history?after=${number}` | `/history/attachments/${string}` | '/assistant-sync' | `/assistant-sync/${AssistantSyncKind}/${string}` | '/avatar' | `/avatars/${string}` | `/attachments/${string}` | '/cloud-knowledge' | `/cloud-knowledge?${string}` | `/cloud-knowledge/${string}` | `/group-knowledge/${string}`
type MessagingHistoryEntryMessage = MessagingWireMessage & { recalled?: boolean; conversationId?: string }
export type MessagingHistoryEntry = { seq: number } & (
  { conversationId: string; before: number } |
  ({ id: string } & ({ deleted: true } | { message: MessagingHistoryEntryMessage; title?: string }))
)
export type MessagingTransport = (route: MessagingCloudRoute, init: RequestInit, signal: AbortSignal) => Promise<Response>

export class MessagingCloudError extends Error {
  constructor(readonly status: number, readonly code: string) {
    super({
      MESSAGING_ORGANIZATION_REQUIRED: '当前账号尚未加入组织。',
      MESSAGING_CONTACT_UNAVAILABLE: '找不到该用户，请核对用户 ID。',
      MESSAGING_CONTACT_SELF: '这是你自己的用户 ID。',
      CONTACT_ASSISTANT_UNAVAILABLE: '对方的主智能体暂不可聊天。',
      ROOM_MEMBERS_UNAVAILABLE: '部分群聊成员已不可用，请刷新通讯录。',
      ROOM_MANAGEMENT_FORBIDDEN: '只有群主可以管理群聊。',
      ROOM_MEMBER_LIMIT_REACHED: '群聊人数已达上限，最多 30 人。',
      ROOM_NOT_FOUND: '当前群聊已不可用。',
      GROUP_REMINDERS_NOT_AVAILABLE: '当前聊天服务尚未提供群聊定时提醒。',
      INVALID_GROUP_REMINDER: '提醒内容或执行时间无效，请检查执行时间和提醒正文。',
      GROUP_REMINDER_UNAVAILABLE: '群聊或智能体已不可用，或这条消息未授权设置群提醒。',
      ROOM_ASSISTANTS_UNAVAILABLE: '当前聊天服务还未开通群聊智能体。',
      MESSAGE_TARGET_UNAVAILABLE: '会话成员或消息附件已不可用。',
      MESSAGE_RECALL_UNAVAILABLE: '这条消息已无法撤回。',
      MESSAGE_REACTION_UNAVAILABLE: '这条消息已无法添加表情回应。',
      MESSAGE_REACTION_LIMIT: '同一条消息最多添加 8 种表情回应。',
      MESSAGING_ASSISTANT_ATTACHMENTS_UNAVAILABLE: '聊天服务尚未支持智能体发送文件，更新服务后可重试。',
      MESSAGING_REACTIONS_UNAVAILABLE: '当前聊天服务尚未开通表情回应。',
      MESSAGE_RECALLED: '这条消息已撤回。',
      MESSAGING_MERGED_UNAVAILABLE: '当前聊天服务尚不支持合并转发。',
      MESSAGING_NESTED_FORWARD_UNAVAILABLE: '当前聊天服务尚不支持转发嵌套聊天记录。',
      MESSAGING_MERGED_INVALID: '合并转发的聊天记录或附件无效。',
      MESSAGING_MERGED_TOO_LARGE: '聊天记录超过 64 KiB，请减少所选消息后再试。',
      ATTACHMENT_NOT_FOUND: '附件暂时无法下载。',
      ATTACHMENT_UNAVAILABLE: '附件暂时无法上传。',
      MESSAGING_SERVICE_BUSY: '消息发送较频繁，稍后会自动重试。'
    }[code] ?? (status === 401 ? '登录已过期，请重新登录 EWork。' : '聊天服务暂时无法完成请求。'))
  }

  get permanent() {
    return this.status >= 400 && this.status < 500 && ![401, 408, 425, 429].includes(this.status)
  }
}

export const validIdentifier = (id: unknown): id is string =>
  typeof id === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(id)
export const validAvatarRevision = (value: unknown): value is string => typeof value === 'string' && /^[a-f0-9]{64}$/u.test(value)
const bounded = (value: unknown, max: number): value is string =>
  typeof value === 'string' && value.length <= max
const validTime = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0

const person = (value: unknown): value is MessagingPerson => {
  const item = value as Partial<MessagingPerson> | null
  return validIdentifier(item?.id) && bounded(item?.name, 160) && !!item.name &&
    (item.avatarRevision === undefined || validAvatarRevision(item.avatarRevision))
}
const organizationContact = (value: unknown): value is MessagingOrganizationContact => {
  if (!person(value)) return false
  const ids = (value as Partial<MessagingOrganizationContact>).organizationIds
  return ids === undefined || (Array.isArray(ids) && ids.length > 0 && ids.every(validIdentifier))
}
const assistantIdentity = (value: unknown): value is Pick<MessagingContactAssistant, 'name' | 'character'> => {
  const item = value as Partial<MessagingContactAssistant> | null
  return bounded(item?.name, 48) && !!item.name && typeof item.character === 'string' && /^[a-z-]{1,24}$/u.test(item.character)
}
const groupJoinNotice = (value: unknown): value is MessagingGroupJoinNotice => {
  const item = value as Partial<MessagingGroupJoinNotice> | null
  return validIdentifier(item?.id) && validTime(item.createdAt) && Array.isArray(item.people) &&
    item.people.length > 0 && item.people.length < MESSAGING_GROUP_MEMBER_LIMIT && item.people.every(guest =>
      isMessagingGroupAssistant(guest?.id)
        ? bounded(guest.name, 209) && !!guest.name && typeof guest.assistantCharacter === 'string' && /^[a-z-]{1,24}$/u.test(guest.assistantCharacter)
        : person(guest))
}
const room = (value: unknown): value is MessagingRoom => {
  const item = value as Partial<MessagingRoom> | null
  const members = item?.memberIds
  const owner = item?.ownerId
  const assistants = item?.assistants
  const joinNotices = item?.joinNotices
  const departures = item?.assistantDepartures
  const contact = item?.contactAssistant
  return person(item) && Array.isArray(members) && members.length <= MESSAGING_GROUP_MEMBER_LIMIT &&
    members.every(validIdentifier) && (owner === undefined || validIdentifier(owner)) &&
    (contact === undefined || (assistants === undefined && assistantIdentity(contact) &&
      (contact.requesterId === undefined ? members.length === 1 :
        validIdentifier(contact.requesterId) && contact.requesterId !== contact.ownerId &&
        members.includes(contact.requesterId) && new Set(members).size === members.length &&
        members.every(id => id === contact.requesterId || id === contact.ownerId)) &&
      isMessagingGroupAssistant(contact.id) && (contact.ownerId === null || validIdentifier(contact.ownerId)) &&
      (contact.unavailable === undefined || contact.unavailable === true))) &&
    (joinNotices === undefined || (Array.isArray(joinNotices) && joinNotices.length <= 50 && joinNotices.every(groupJoinNotice))) &&
    (departures === undefined || (Array.isArray(departures) && departures.length <= 50 && departures.every(event =>
      (event?.reason === 'removed' || event?.reason === 'deleted') && groupJoinNotice(event) &&
      event.people.length === 1 && isMessagingGroupAssistant(event.people[0]?.id)))) &&
    (assistants === undefined || (Array.isArray(assistants) && members.length + assistants.length <= MESSAGING_GROUP_MEMBER_LIMIT &&
      new Set(assistants.map(assistant => assistant?.id)).size === assistants.length && assistants.every(assistant =>
        isMessagingGroupAssistant(assistant?.id) && isMessagingAssistant(assistant.profileId) && members.includes(assistant.ownerId) &&
        (assistant.groupMentionEnabled === undefined || assistant.groupMentionEnabled === false) &&
        bounded(assistant.name, 209) && !!assistant.name && typeof assistant.character === 'string' && /^[a-z-]{1,24}$/u.test(assistant.character))))
}
const attachment = (value: unknown): value is MessagingAttachment => {
  const item = value as Partial<MessagingAttachment> | null
  return validIdentifier(item?.id) && bounded(item?.name, 255) && !!item.name &&
    bounded(item?.mime, 120) && /^[a-z0-9][a-z0-9!#$&^_.+-]*\/[a-z0-9][a-z0-9!#$&^_.+-]*$/u.test(item.mime) &&
    validTime(item.size) && item.size > 0 && item.size <= MESSAGING_ATTACHMENT_LIMIT
}
function sendPayload({ id, senderId, recipientId, roomId, text, mentions, groupAssignments, groupRunFailed, attachments, replyTo, forwarded, forwardedChildren }: MessagingWireMessage) {
  return { id, recipientId, roomId, text, mentions, attachments, replyTo, forwarded, forwardedChildren,
    ...(roomId && isMessagingGroupAssistant(senderId) && { assistantId: senderId, groupAssignments, groupRunFailed }) }
}

export function validateMergedMessage(message: MessagingWireMessage): void {
  const record = readForwardedRecord(message.forwarded, message.forwardedChildren, message.attachments.map(file => file.id))
  if (!record || !isDeepStrictEqual(record.forwarded, message.forwarded) ||
      !isDeepStrictEqual(record.forwardedChildren, message.forwardedChildren) || message.mentions.length ||
      message.replyTo !== undefined || !message.text.trim()) throw new MessagingCloudError(400, 'MESSAGING_MERGED_INVALID')
  if (Buffer.byteLength(JSON.stringify(sendPayload(message))) > MESSAGING_FORWARD_BYTES)
    throw new MessagingCloudError(413, 'MESSAGING_MERGED_TOO_LARGE')
}

const wireMessage = (value: unknown, assistantConversation?: string): value is MessagingWireMessage => {
  const item = value as Partial<MessagingWireMessage> | null
  return validIdentifier(item?.id) && (validIdentifier(item.senderId) || item.senderId === assistantConversation) &&
    bounded(item.senderName, isMessagingGroupAssistant(item.senderId) ? 209 : 160) &&
    (assistantConversation ? item.roomId === undefined && item.recipientId === undefined :
      (validIdentifier(item.recipientId) && item.roomId === undefined || validIdentifier(item.roomId) && item.recipientId === undefined)) &&
    bounded(item.text, MESSAGING_TEXT_LIMIT) && validTime(item.createdAt) &&
    (item.recallUntil === undefined || validTime(item.recallUntil)) &&
    (item.replyTo === undefined || validIdentifier(item.replyTo)) && Array.isArray(item.mentions) &&
    item.mentions.length <= MESSAGING_GROUP_MEMBER_LIMIT && item.mentions.every(validIdentifier) &&
    (item.groupContinuation === undefined || (item.roomId !== undefined && isMessagingGroupAssistant(item.senderId) &&
      validIdentifier(item.groupContinuation))) &&
    (item.groupKnowledgeAssignments === undefined || (item.roomId !== undefined && Array.isArray(item.groupKnowledgeAssignments) &&
      item.groupKnowledgeAssignments.length <= item.mentions.length &&
      item.groupKnowledgeAssignments.every(id => isMessagingGroupAssistant(id) && item.mentions!.includes(id)))) &&
    (item.groupReportIds === undefined || (item.groupContinuation !== undefined &&
      Array.isArray(item.groupReportIds) && item.groupReportIds.length <= MESSAGING_GROUP_MEMBER_LIMIT && item.groupReportIds.every(validIdentifier))) &&
    (item.groupRunFailed === undefined || item.groupRunFailed === true && !!item.roomId && isMessagingGroupAssistant(item.senderId)) &&
    (item.groupAssignments === undefined || (item.roomId !== undefined && isMessagingGroupAssistant(item.senderId) &&
      Array.isArray(item.groupAssignments) && item.groupAssignments.length <= item.mentions.length &&
      item.groupAssignments.every(task => isMessagingGroupAssistant(task?.assistantId) && item.mentions!.includes(task.assistantId) &&
        bounded(task.task, MESSAGING_GROUP_TASK_LIMIT)))) && Array.isArray(item.attachments) &&
    item.attachments.length <= MESSAGING_ATTACHMENT_COUNT && item.attachments.every(attachment) &&
    (item.forwarded === undefined ? item.forwardedChildren === undefined : validMergedWire(item as MessagingWireMessage))
}

function validMergedWire(message: MessagingWireMessage) {
  try {
    validateMergedMessage(message)
    return true
  } catch { return false }
}

// Live delivery and account history must receive the same projection of a group report.
const participationHeaders = { 'x-ework-im-contact-participation': '1' }
const groupMessageHeaders = { ...participationHeaders, 'x-ework-im-knowledge-relay': '1', 'x-ework-im-group-continuation': '1' }

export class MessagingCloud {
  constructor(private readonly fetch: MessagingTransport) {}

  private async request(path: MessagingCloudRoute, init: RequestInit, signal: AbortSignal) {
    if (path === '/directory' || path === '/contacts/assistant-chat' ||
        path.startsWith('/rooms') || path.startsWith('/assistant-sync/profile/')) {
      const headers = new Headers(init.headers)
      headers.set('x-ework-outfits', String(outfitCount))
      init = { ...init, headers: Object.fromEntries(headers) }
    }
    const response = await this.fetch(path, init, signal)
    if (response.ok) return response
    let code = ''
    try {
      const text = await limitedResponse(response, 64 * 1024)
      const parsed = JSON.parse(text.toString('utf8'))
      if (bounded(parsed?.error?.code, 100)) code = parsed.error.code
    } catch {}
    throw new MessagingCloudError(response.status, code)
  }

  private async json<T>(path: MessagingCloudRoute, signal: AbortSignal, body?: unknown, headers?: Record<string, string>): Promise<T> {
    const response = await this.request(path, body === undefined ? { headers } : {
      method: 'POST', body: JSON.stringify(body), headers: { ...headers, 'content-type': 'application/json' }
    }, signal)
    return JSON.parse((await limitedResponse(response, 6 * 1024 * 1024)).toString('utf8')) as T
  }

  async assistantSyncList(signal: AbortSignal): Promise<AssistantSyncMetadata[]> {
    const result = await this.json<{ items?: unknown }>('/assistant-sync', signal, undefined, { 'cache-control': 'no-cache' })
    if (!Array.isArray(result.items) || !result.items.every(item => isMessagingAssistant(item?.assistantId) &&
        (item.kind === 'profile' || item.kind === 'memory') && Number.isSafeInteger(item.revision) && item.revision > 0 &&
        typeof item.deleted === 'boolean' && (!item.deleted || item.kind === 'profile' && item.assistantId !== 'athena:personal')))
      throw Error('智能体同步清单无效。')
    return result.items
  }

  async assistantSyncRead(kind: AssistantSyncKind, assistantId: string, signal: AbortSignal): Promise<AssistantSyncRemote> {
    const result = await this.json<AssistantSyncRemote>(`/assistant-sync/${kind}/${encodeURIComponent(assistantId)}`, signal)
    if (!result || !Number.isSafeInteger(result.revision) || result.revision < 1 || !Object.hasOwn(result, 'value'))
      throw Error('智能体云端记录无效。')
    return result
  }

  async assistantSyncWrite(kind: AssistantSyncKind, assistantId: string, revision: number, value: unknown, signal: AbortSignal): Promise<number> {
    const result = await this.assistantSyncPut(`/assistant-sync/${kind}/${encodeURIComponent(assistantId)}`, { revision, value }, signal)
    if (result?.revision !== revision + 1) throw Error('智能体同步回执无效。')
    return result.revision
  }

  private async assistantSyncPut(path: MessagingCloudRoute, body: unknown, signal: AbortSignal) {
    const response = await this.request(path, {
      method: 'PUT', body: JSON.stringify(body), headers: { 'content-type': 'application/json' }
    }, signal)
    return JSON.parse((await limitedResponse(response, 64 * 1024)).toString('utf8')) as { revision?: unknown; part?: unknown } | null
  }

  async assistantMemoryPage(assistantId: string, part: number, revision: number | undefined, signal: AbortSignal) {
    const cursor = revision === undefined ? '' : `&revision=${revision}`
    const result = await this.json<AssistantSyncRemote & { nextPart?: unknown }>(
      `/assistant-sync/memory/${encodeURIComponent(assistantId)}?part=${part}${cursor}`, signal)
    if (!result || !Number.isSafeInteger(result.revision) || result.revision < 1 ||
        (revision !== undefined && result.revision !== revision) || (result.nextPart !== null && result.nextPart !== part + 1))
      throw Error('智能体云端记忆分页无效。')
    return { revision: result.revision, value: readAssistantMemorySyncValue(result.value), more: result.nextPart !== null }
  }

  async stageAssistantMemory(assistantId: string, uploadId: string, part: number, revision: number, value: AssistantMemorySyncValue, signal: AbortSignal) {
    const result = await this.assistantSyncPut(`/assistant-sync/memory/${encodeURIComponent(assistantId)}/parts/${uploadId}/${part}`,
      { revision, value }, signal)
    if (result?.part !== part) throw Error('智能体云端记忆上传回执无效。')
  }

  async commitAssistantMemory(assistantId: string, uploadId: string, parts: number, revision: number, signal: AbortSignal) {
    const result = await this.assistantSyncPut(`/assistant-sync/memory/${encodeURIComponent(assistantId)}/commit`,
      { revision, uploadId, parts }, signal)
    if (result?.revision !== revision + 1) throw Error('智能体云端记忆同步回执无效。')
    return result.revision
  }

  async avatar(signal: AbortSignal, personId?: string, revision?: string) {
    const response = await this.request(personId ? `/avatars/${personId}` : '/avatar', { cache: 'no-store' }, signal).catch(error => {
      if (error instanceof MessagingCloudError && error.status === 404) return undefined
      throw error
    })
    if (!response) return undefined
    if (response.status === 204) return null
    const tag = response.headers.get('etag')?.match(/^"([a-f0-9]{64})"$/u)?.[1]
    if (!tag || (revision && revision !== tag) || response.headers.get('content-type') !== 'image/png') {
      await response.body?.cancel()
      return undefined
    }
    const bytes = await limitedResponse(response, 512 * 1024)
    if (createHash('sha256').update(bytes).digest('hex') !== tag) throw Error('头像校验失败。')
    return bytes
  }

  async updateAvatar(bytes: Buffer | null, signal: AbortSignal, ifMissing = false) {
    const response = await this.request('/avatar', bytes ? {
      method: 'PUT', body: new Uint8Array(bytes), headers: { 'content-type': 'image/png', ...(ifMissing ? { 'if-none-match': '*' } : {}) }
    } : { method: 'DELETE' }, signal)
    await response.body?.cancel()
  }

  async directory(signal: AbortSignal) {
    const value = await this.json<MessagingDirectory & { talks?: TalkAnnouncement[] }>('/directory', signal, undefined, {
      ...participationHeaders, 'x-ework-talk-inbox': '1'
    })
    if (!person(value?.self) || (value.historySync !== undefined && value.historySync !== true) ||
        (value.assistantSync !== undefined && value.assistantSync !== true) ||
        (value.assistantAppearance !== undefined && value.assistantAppearance !== true) ||
        (value.assistantOutfitCount !== undefined && (!Number.isSafeInteger(value.assistantOutfitCount) || value.assistantOutfitCount < 1)) ||
        (value.assistantVoice !== undefined && value.assistantVoice !== true) ||
        (value.contactParticipation !== undefined && value.contactParticipation !== true) ||
        (value.assistantCloudSkills !== undefined && value.assistantCloudSkills !== true) ||
        (value.assistantSkillCatalog !== undefined && (!value.assistantCloudSkills || value.assistantSkillCatalog?.instructions !== true ||
          !Array.isArray(value.assistantSkillCatalog.native) || !value.assistantSkillCatalog.native.every(id => isSkillId(id) && id.startsWith('builtin:')))) ||
        (value.assistantMemoryPages !== undefined && value.assistantMemoryPages !== true) ||
        (value.cloudKnowledge !== undefined && value.cloudKnowledge !== true) ||
        !(value.organization === null || person(value.organization)) ||
      (value.organizations !== undefined && (!Array.isArray(value.organizations) || !value.organizations.every(person))) ||
      !Array.isArray(value.contacts) || !value.contacts.every(organizationContact) ||
      (value.externalContacts !== undefined && (!Array.isArray(value.externalContacts) ||
        !value.externalContacts.every(contact => person(contact) && typeof contact.added === 'boolean'))) ||
      (value.personalContacts !== undefined && (!Array.isArray(value.personalContacts) || !value.personalContacts.every(person))) ||
      (value.contactAssistants !== undefined && (!Array.isArray(value.contactAssistants) || !value.contactAssistants.every(contact =>
        validIdentifier(contact?.ownerId) && assistantIdentity(contact)))) ||
      !Array.isArray(value.rooms) || !value.rooms.every(room)) throw Error('通讯录返回了无效数据。')
    if (value.talks !== undefined && !validAnnouncements(value.talks)) delete value.talks
    return value
  }

  async markTalks(items: TalkReceipt[], signal: AbortSignal) {
    const result = await this.json<{ ok: boolean }>('/digital-office/talks/read', signal, { items })
    if (result?.ok !== true) throw Error('公告已读状态未能同步。')
  }

  async resolveContact(publicId: string, signal: AbortSignal, contactId?: string) {
    type Response = { contact: unknown; organizationId: unknown; external?: unknown; added?: unknown }
    const lookup = () => this.json<Response>('/contacts/lookup', signal, { publicId })
    try {
      const value = contactId
        ? await this.json<Response>('/contacts/add', signal, { publicId, contactId }).catch(error => {
            // Older workers only support searching within the organization.
            if (error instanceof MessagingCloudError && error.status === 404 && error.code === 'NOT_FOUND') return lookup()
            throw error
          })
        : await lookup()
      if (!person(value?.contact) || !(validIdentifier(value.organizationId) || value.organizationId === null && value.external === false) ||
        (value.external !== undefined && typeof value.external !== 'boolean') ||
        (value.added !== undefined && typeof value.added !== 'boolean')) throw Error('联系人查询返回了无效数据。')
      return { contact: value.contact, organizationId: value.organizationId, external: value.external === true, added: value.added === true }
    } catch (error) {
      if (error instanceof MessagingCloudError && error.status === 429) throw Error('操作太频繁，请稍后再试。')
      throw error
    }
  }

  async createRoom(id: string, name: string, memberIds: string[], signal: AbortSignal, assistants: MessagingRoomAssistantInput[] = []) {
    const path = assistants.length ? '/rooms/with-assistants' : '/rooms'
    const result = await this.json<{ room: unknown }>(path, signal, { id, name, memberIds, ...(assistants.length && { assistants }) }).catch(error => {
      if (assistants.length && error instanceof MessagingCloudError && error.status === 404)
        throw new MessagingCloudError(404, 'ROOM_ASSISTANTS_UNAVAILABLE')
      throw error
    })
    const saved = result?.room
    if (!room(saved) || saved.id !== id || assistants.length !== (saved.assistants?.length ?? 0) ||
      assistants.some(assistant => !saved.assistants?.some(member => member.id === assistant.id && member.profileId === assistant.profileId)))
      throw Error('群聊创建返回了无效数据。')
    return saved
  }

  async openContactAssistant(ownerId: string, signal: AbortSignal) {
    const { room: saved } = await this.json<{ room: unknown }>('/contacts/assistant-chat', signal, { ownerId }, participationHeaders)
    if (!room(saved) || saved.contactAssistant?.ownerId !== ownerId || saved.contactAssistant.unavailable)
      throw Error('对方智能体会话返回了无效数据。')
    return saved
  }

  async manageRoom(id: string, change: Exclude<MessagingGroupChange, { operation: 'invite' }> |
    { operation: 'invite'; memberIds: string[]; assistants?: MessagingRoomAssistantInput[] }, signal: AbortSignal): Promise<MessagingRoom | null> {
    const invitedAssistants = change.operation === 'invite' ? change.assistants : undefined
    const path = invitedAssistants?.length ? '/rooms/invite-with-assistants' : '/rooms/manage'
    const result = await this.json<{ room: unknown }>(path, signal, { id, ...change }).catch(error => {
      if (error instanceof MessagingCloudError && error.status === 404 && error.code === 'NOT_FOUND') {
        if (path === '/rooms/invite-with-assistants') throw new MessagingCloudError(404, 'ROOM_ASSISTANTS_UNAVAILABLE')
        throw Error('当前服务暂未开通群聊管理。')
      }
      throw error
    })
    if (change.operation === 'leave' && result?.room === null) return null
    if (change.operation === 'leave' || !room(result?.room) || result.room.id !== id) throw Error('群聊管理返回了无效数据。')
    return result.room
  }

  async inbox(signal: AbortSignal, visibleRoom?: string) {
    type KnowledgeRequest = { id: string; assistantId: string; profileId: string; query: string; folderId: string; roomId: string; requesterId: string }
    const result = await this.json<{ messages: unknown; recalls?: unknown; assistantTyping?: unknown; knowledgeRequests?: KnowledgeRequest[] }>('/inbox', signal,
      undefined, { ...groupMessageHeaders, ...(visibleRoom && { 'x-ework-im-visible-room': visibleRoom }) })
    const recalls = result?.recalls ?? []
    const assistantTyping = result?.assistantTyping ?? []
    const knowledgeRequests = result?.knowledgeRequests ?? []
    if (!Array.isArray(result?.messages) || result.messages.length > 100 || !result.messages.every(message => wireMessage(message)) ||
      !Array.isArray(recalls) || recalls.length > 100 || !recalls.every(validIdentifier) ||
      !Array.isArray(assistantTyping) || assistantTyping.length >= MESSAGING_GROUP_MEMBER_LIMIT || !assistantTyping.every(isMessagingGroupAssistant) ||
      !Array.isArray(knowledgeRequests) || knowledgeRequests.length > 6 || !knowledgeRequests.every(item =>
        validIdentifier(item?.id) && isMessagingGroupAssistant(item.assistantId) && isMessagingAssistant(item.profileId) &&
        bounded(item.query, MESSAGING_TEXT_LIMIT) && isKnowledgeFileId(item.folderId) && validIdentifier(item.roomId) && validIdentifier(item.requesterId)))
      throw Error('收件箱返回了无效数据。')
    return { messages: result.messages, recalls: [...new Set(recalls)], assistantTyping: [...new Set(assistantTyping)], knowledgeRequests }
  }

  async answerGroupKnowledge(id: string, answer: { available: boolean; items: { title: string; text: string }[] }, signal: AbortSignal) {
    if (!validIdentifier(id)) throw Error('知识库请求标识无效。')
    return await this.json<{ ok: true }>(`/group-knowledge/${id}`, signal, answer)
  }

  async history(after: number, signal: AbortSignal) {
    const result = await this.json<{ items: unknown }>(`/history?after=${after}`, signal, undefined, groupMessageHeaders)
    if (!Array.isArray(result?.items) || result.items.length > 50) throw Error('云端聊天历史分页无效。')
    let previous = after
    return result.items.map((value: unknown): MessagingHistoryEntry => {
      const entry = value as { id?: string; seq?: number; conversationId?: string; before?: number;
        deleted?: boolean; message?: MessagingHistoryEntryMessage; title?: string } | null
      if (!entry || !validTime(entry.seq) || entry.seq <= previous) throw Error('云端聊天历史游标无效。')
      previous = entry.seq
      if (entry.id === undefined && typeof entry.conversationId === 'string' && validTime(entry.before) &&
        (isMessagingAssistant(entry.conversationId) || /^(direct|group):[A-Za-z0-9_-]{1,128}$/u.test(entry.conversationId))) {
        return { seq: previous, conversationId: entry.conversationId, before: entry.before }
      }
      if (!validIdentifier(entry.id)) throw Error('云端聊天历史标识无效。')
      if (entry.deleted === true) return { id: entry.id, seq: previous, deleted: true }
      // Legacy recall triggers emptied mentions but kept hosted assignments.
      // Drop obsolete actions before cross-field validation, never skip the page.
      const raw = entry.message
      const message = raw?.recalled === true ? {
        ...raw, groupAssignments: undefined, groupKnowledgeAssignments: undefined,
        groupContinuation: undefined, groupReportIds: undefined, groupRunFailed: undefined
      } : raw
      const assistant = isMessagingAssistant(message?.conversationId) ? message.conversationId : undefined
      if (!wireMessage(message, assistant) || message.id !== entry.id ||
        (message.recalled !== undefined && typeof message.recalled !== 'boolean') ||
        (message.conversationId !== undefined && typeof message.conversationId !== 'string') ||
        (entry.title !== undefined && !bounded(entry.title, 180))) throw Error('云端聊天历史内容无效。')
      return { id: entry.id, seq: previous, message, title: entry.title }
    })
  }

  async importHistory(message: MessagingMessage, title: string, signal: AbortSignal) {
    const { id, conversationId, senderId, senderName, recipientId, roomId, text, mentions, attachments,
      replyTo, forwarded, forwardedChildren, createdAt, recalled } = message
    const result = await this.json<{ attachments: unknown }>('/history/import', signal, {
      message: { id, conversationId, senderId, senderName, recipientId, roomId, text, mentions, attachments,
        replyTo, forwarded, forwardedChildren, createdAt, recalled },
      title
    })
    if (!Array.isArray(result?.attachments) || result.attachments.length > MESSAGING_ATTACHMENT_COUNT ||
        !result.attachments.every(id => attachments.some(file => file.id === id))) throw Error('云端聊天历史保存返回了无效数据。')
    return result.attachments as string[]
  }

  async deleteHistory(ids: string[], signal: AbortSignal) {
    const result = await this.json<{ ok: unknown }>('/history/delete', signal, { ids })
    if (result?.ok !== true) throw Error('云端聊天历史删除返回了无效数据。')
  }

  async deleteHistoryConversation(conversationId: string, before: number, signal: AbortSignal) {
    const result = await this.json<{ ok: unknown }>('/history/conversation/delete', signal, { conversationId, before })
    if (result?.ok !== true) throw Error('云端会话删除返回了无效数据。')
  }

  async uploadHistoryAttachment(messageId: string, file: StoredAttachment, signal: AbortSignal) {
    const { id, mime } = file.attachment
    const response = await this.request(`/history/attachments/${encodeURIComponent(id)}?messageId=${encodeURIComponent(messageId)}`, {
      method: 'PUT', body: file.bytes as Uint8Array<ArrayBuffer>, headers: { 'content-type': mime }
    }, signal)
    const result = JSON.parse((await limitedResponse(response, 1024)).toString('utf8'))
    if (result?.ok !== true) throw Error('历史附件上传返回了无效数据。')
  }

  async downloadHistoryAttachment(attachment: MessagingAttachment, signal: AbortSignal): Promise<StoredAttachment> {
    return this.readAttachment(`/history/attachments/${encodeURIComponent(attachment.id)}`, attachment, signal)
  }

  async groupReminder(value: Record<string, unknown>, signal: AbortSignal) {
    const result = await this.json<{ task?: unknown; tasks?: unknown[]; ok?: boolean }>(
      '/rooms/assistant-reminders', signal, value.action === 'list' ? undefined : value
    ).catch(error => {
      if (error instanceof MessagingCloudError && error.status === 404)
        throw new MessagingCloudError(404, 'GROUP_REMINDERS_NOT_AVAILABLE')
      throw error
    })
    const taskFrom = (raw: unknown): ScheduledTask => {
      const task = raw as Pick<ScheduledTask, 'id' | 'title' | 'prompt' | 'schedule' | 'state' | 'nextRun' | 'createdAt'> & { lastSentAt?: number }
      if (!validIdentifier(task?.id) || !bounded(task.title, 120) || !task.title.trim() || !bounded(task.prompt, 1000) ||
          !['paused', 'enabled', 'completed'].includes(task.state) || !validTime(task.createdAt) ||
          task.nextRun !== null && !validTime(task.nextRun)) throw Error('群聊提醒数据无效。')
      validateSchedule(task.schedule)
      return { id: task.id, title: task.title, prompt: task.prompt, schedule: task.schedule, state: task.state,
        createdAt: task.createdAt, nextRun: task.nextRun, workspaceId: '', notification: 'never', cloudGroupReminder: true,
        runs: validTime(task.lastSentAt) ? [{ id: task.id, startedAt: task.lastSentAt, finishedAt: task.lastSentAt, status: 'success' }] : [] }
    }
    if (value.action === 'list' && Array.isArray(result?.tasks)) return { tasks: result.tasks.map(taskFrom) }
    if ((value.action === 'create' || value.action === 'save') && result?.task) return { task: taskFrom(result.task) }
    if (result?.ok === true) return { ok: true }
    throw Error('群聊提醒服务没有返回操作结果。')
  }

  async assistantTyping(roomId: string, assistantId: string, messageId: string, active: boolean, signal: AbortSignal) {
    await this.json('/rooms/assistant-typing', signal, { roomId, assistantId, messageId, active })
  }

  async ack(ids: string[], signal: AbortSignal, recalls: string[]) {
    const response = await this.json<{ ok: boolean }>('/ack', signal, recalls.length ? { ids, recalls } : { ids })
    if (!response?.ok) throw Error('收件确认返回了无效数据。')
  }

  async recall(id: string, signal: AbortSignal) {
    const response = await this.json<{ ok: boolean }>('/messages/recall', signal, { id })
    if (response?.ok !== true) throw Error('撤回确认返回了无效数据。')
  }

  private readReactionItems(value: unknown): MessagingReaction[] {
    if (!Array.isArray(value) || value.length > MESSAGING_REACTION_LIMIT * MESSAGING_GROUP_MEMBER_LIMIT ||
      !value.every(item => item && isMessagingEmoji(item.emoji) && validIdentifier(item.userId) && bounded(item.name, 180)))
      throw Error('表情回应返回了无效数据。')
    return value
  }

  async listReactions(messageIds: string[], signal: AbortSignal): Promise<MessagingReactionState[] | undefined> {
    const result = await this.json<{ messages: Array<{ id: string; reactions: unknown }> }>('/messages/reactions', signal, { messageIds })
      .catch(error => {
        if (error instanceof MessagingCloudError && error.status === 404 && error.code === 'NOT_FOUND') return undefined
        throw error
      })
    if (!result) return undefined
    if (!Array.isArray(result.messages) || result.messages.length > messageIds.length ||
      !result.messages.every(item => item && messageIds.includes(item.id))) throw Error('表情回应返回了无效数据。')
    return result.messages.map(({ id, reactions }) => ({ id, reactions: this.readReactionItems(reactions) }))
  }

  async setReaction(messageId: string, emoji: string, active: boolean, signal: AbortSignal) {
    const result = await this.json<{ reactions: unknown }>('/messages/react', signal, { messageId, emoji, active }).catch(error => {
      if (error instanceof MessagingCloudError && error.status === 404 && error.code === 'NOT_FOUND')
        throw new MessagingCloudError(404, 'MESSAGING_REACTIONS_UNAVAILABLE')
      throw error
    })
    return this.readReactionItems(result?.reactions)
  }

  async send(message: MessagingWireMessage, signal: AbortSignal) {
    const { id, recipientId, roomId, forwarded, forwardedChildren, attachments } = message
    const path = forwardedChildren ? '/messages/merged/nested' : forwarded ? '/messages/merged' : '/messages'
    if (forwarded !== undefined) validateMergedMessage(message)
    const payload = sendPayload(message)
    const result = await this.json<{ message: unknown }>(path, signal, payload,
      roomId ? groupMessageHeaders : undefined).catch(error => {
      // Never turn a rejected delegation into a sent-looking text-only @.
      if (payload.assistantId && !payload.groupAssignments?.length && payload.mentions.length && error instanceof MessagingCloudError &&
        error.status === 400 && error.code === 'INVALID_REQUEST') {
        return this.json<{ message: unknown }>(path, signal, { ...payload, mentions: [], groupAssignments: undefined })
      }
      if (payload.assistantId && attachments.length && error instanceof MessagingCloudError &&
          error.status === 400 && error.code === 'INVALID_REQUEST')
        throw new MessagingCloudError(400, 'MESSAGING_ASSISTANT_ATTACHMENTS_UNAVAILABLE')
      if (forwarded === undefined || !(error instanceof MessagingCloudError)) throw error
      if (error.status === 404) {
        throw new MessagingCloudError(404, forwardedChildren ? 'MESSAGING_NESTED_FORWARD_UNAVAILABLE' : 'MESSAGING_MERGED_UNAVAILABLE')
      }
      if (error.status === 413) throw new MessagingCloudError(413, 'MESSAGING_MERGED_TOO_LARGE')
      if (error.status === 400 && error.code === 'INVALID_REQUEST') throw new MessagingCloudError(400, 'MESSAGING_MERGED_INVALID')
      throw error
    })
    if (!wireMessage(result?.message) || result.message.id !== id || result.message.senderId !== message.senderId ||
      result.message.recipientId !== recipientId || result.message.roomId !== roomId ||
      !isDeepStrictEqual(result.message.forwarded, forwarded) ||
      !isDeepStrictEqual(result.message.forwardedChildren, forwardedChildren) ||
      !isDeepStrictEqual(result.message.attachments, attachments))
      throw Error('消息发送返回了无效数据。')
    return result.message
  }

  async upload(file: StoredAttachment, signal: AbortSignal) {
    const { id, name, mime, size } = file.attachment
    const response = await this.request(`/attachments/${encodeURIComponent(id)}?name=${encodeURIComponent(name)}`, {
      method: 'PUT', body: file.bytes as Uint8Array<ArrayBuffer>, headers: { 'content-type': mime }
    }, signal)
    const value: { attachment: unknown } = JSON.parse((await limitedResponse(response, 64 * 1024)).toString('utf8'))
    if (!attachment(value?.attachment) || value.attachment.id !== id || value.attachment.name !== name ||
      value.attachment.mime !== mime || value.attachment.size !== size) throw Error('附件上传返回了无效数据。')
  }

  async download(attachment: MessagingAttachment, signal: AbortSignal): Promise<StoredAttachment> {
    return this.readAttachment(`/attachments/${encodeURIComponent(attachment.id)}`, attachment, signal)
  }

  private async readAttachment(route: MessagingCloudRoute, attachment: MessagingAttachment, signal: AbortSignal) {
    const response = await this.request(route, {}, signal)
    const bytes = await limitedResponse(response, attachment.size)
    if (bytes.byteLength !== attachment.size) throw Error('附件下载未完成。')
    return { attachment, bytes }
  }
}
