import { isDeepStrictEqual } from 'node:util'
import {
  MESSAGING_ATTACHMENT_COUNT, MESSAGING_ATTACHMENT_LIMIT, MESSAGING_FORWARD_BYTES, MESSAGING_FORWARD_LIMIT,
  MESSAGING_GROUP_MEMBER_LIMIT, MESSAGING_TEXT_LIMIT,
  type MessagingAttachment, type MessagingDirectory, type MessagingForwardedBundle, type MessagingForwardedEntry,
  type MessagingGroupChange, type MessagingOrganizationContact, type MessagingPerson,
  type MessagingRoom, type MessagingWireMessage
} from '../../shared/messaging'
import { limitedResponse } from './attachments'
import type { StoredAttachment } from './store'

export type MessagingCloudRoute = '/directory' | '/contacts/lookup' | '/contacts/add' | '/inbox' | '/ack' | '/rooms' | '/rooms/manage' | '/messages' | '/messages/merged' | '/messages/recall' | `/attachments/${string}`
export type MessagingTransport = (route: MessagingCloudRoute, init: RequestInit, signal: AbortSignal) => Promise<Response>

export class MessagingCloudError extends Error {
  constructor(readonly status: number, readonly code: string) {
    super({
      MESSAGING_ORGANIZATION_REQUIRED: '当前账号尚未加入组织。',
      MESSAGING_CONTACT_UNAVAILABLE: '找不到该用户，请核对用户 ID。',
      MESSAGING_CONTACT_SELF: '这是你自己的用户 ID。',
      ROOM_MEMBERS_UNAVAILABLE: '部分群聊成员已不可用，请刷新通讯录。',
      ROOM_MANAGEMENT_FORBIDDEN: '只有群主可以管理群聊。',
      ROOM_MEMBER_LIMIT_REACHED: '群聊人数已达上限，最多 30 人。',
      ROOM_NOT_FOUND: '当前群聊已不可用。',
      MESSAGE_TARGET_UNAVAILABLE: '会话成员或消息附件已不可用。',
      MESSAGE_RECALL_UNAVAILABLE: '这条消息已无法撤回。',
      MESSAGE_RECALLED: '这条消息已撤回。',
      MESSAGING_MERGED_UNAVAILABLE: '当前易沟通服务尚不支持合并转发。',
      MESSAGING_MERGED_INVALID: '合并转发的聊天记录或附件无效。',
      MESSAGING_MERGED_TOO_LARGE: '聊天记录超过 64 KiB，请减少所选消息后再试。',
      ATTACHMENT_NOT_FOUND: '附件暂时无法下载。',
      ATTACHMENT_UNAVAILABLE: '附件暂时无法上传。',
      MESSAGING_SERVICE_BUSY: '消息发送较频繁，稍后会自动重试。'
    }[code] ?? (status === 401 ? '登录已过期，请重新登录 EWork。' : '易沟通服务暂时无法完成请求。'))
  }

  get permanent() {
    return this.status >= 400 && this.status < 500 && ![401, 408, 425, 429].includes(this.status)
  }
}

export const validIdentifier = (id: unknown): id is string =>
  typeof id === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(id)
const bounded = (value: unknown, max: number): value is string =>
  typeof value === 'string' && value.length <= max
const validTime = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0

const person = (value: unknown): value is MessagingPerson => {
  const item = value as Partial<MessagingPerson> | null
  return validIdentifier(item?.id) && bounded(item?.name, 160) && !!item.name
}
const organizationContact = (value: unknown): value is MessagingOrganizationContact => {
  if (!person(value)) return false
  const ids = (value as Partial<MessagingOrganizationContact>).organizationIds
  return ids === undefined || (Array.isArray(ids) && ids.length > 0 && ids.every(validIdentifier))
}
const room = (value: unknown): value is MessagingRoom => {
  const item = value as Partial<MessagingRoom> | null
  const members = item?.memberIds
  const owner = item?.ownerId
  return person(item) && Array.isArray(members) && members.length <= MESSAGING_GROUP_MEMBER_LIMIT &&
    members.every(validIdentifier) && (owner === undefined || validIdentifier(owner))
}
const attachment = (value: unknown): value is MessagingAttachment => {
  const item = value as Partial<MessagingAttachment> | null
  return validIdentifier(item?.id) && bounded(item?.name, 255) && !!item.name &&
    bounded(item?.mime, 120) && /^[a-z0-9][a-z0-9!#$&^_.+-]*\/[a-z0-9][a-z0-9!#$&^_.+-]*$/u.test(item.mime) &&
    validTime(item.size) && item.size > 0 && item.size <= MESSAGING_ATTACHMENT_LIMIT
}
const forwardName = (value: unknown): value is string =>
  bounded(value, 180) && !!value.trim() && !/\p{Cc}/u.test(value)

function validForwardedBundle(value: unknown, attachments: MessagingAttachment[]): value is MessagingForwardedBundle {
  const bundle = value as Partial<MessagingForwardedBundle> | null
  if (!bundle || !forwardName(bundle.title) || !Array.isArray(bundle.messages) ||
      bundle.messages.length < 2 || bundle.messages.length > MESSAGING_FORWARD_LIMIT || Object.keys(bundle).length !== 2 ||
      attachments.length > MESSAGING_ATTACHMENT_COUNT) return false
  const unreferenced = new Set(attachments.map(attachment => attachment.id))
  if (unreferenced.size !== attachments.length) return false
  for (const value of bundle.messages as unknown[]) {
    const entry = value as Partial<MessagingForwardedEntry> | null
    if (!entry || !forwardName(entry.senderName) || !bounded(entry.text, MESSAGING_TEXT_LIMIT) ||
        !validTime(entry.createdAt) || !Array.isArray(entry.attachmentIds) ||
        entry.attachmentIds.length > MESSAGING_ATTACHMENT_COUNT || Object.keys(entry).length !== 4 ||
        (!entry.text.trim() && !entry.attachmentIds.length) ||
        !entry.attachmentIds.every(id => validIdentifier(id) && unreferenced.delete(id))) return false
  }
  return unreferenced.size === 0
}

function sendPayload({ id, recipientId, roomId, text, mentions, attachments, replyTo, forwarded }: MessagingWireMessage) {
  return { id, recipientId, roomId, text, mentions, attachments, replyTo, forwarded }
}

export function validateMergedMessage(message: MessagingWireMessage): void {
  if (!validForwardedBundle(message.forwarded, message.attachments) || message.mentions.length ||
      message.replyTo !== undefined || !message.text.trim()) throw new MessagingCloudError(400, 'MESSAGING_MERGED_INVALID')
  if (Buffer.byteLength(JSON.stringify(sendPayload(message))) > MESSAGING_FORWARD_BYTES)
    throw new MessagingCloudError(413, 'MESSAGING_MERGED_TOO_LARGE')
}

const wireMessage = (value: unknown): value is MessagingWireMessage => {
  const item = value as Partial<MessagingWireMessage> | null
  return validIdentifier(item?.id) && validIdentifier(item.senderId) && bounded(item.senderName, 160) &&
    (validIdentifier(item.recipientId) && item.roomId === undefined || validIdentifier(item.roomId) && item.recipientId === undefined) &&
    bounded(item.text, MESSAGING_TEXT_LIMIT) && validTime(item.createdAt) &&
    (item.recallUntil === undefined || validTime(item.recallUntil)) &&
    (item.replyTo === undefined || validIdentifier(item.replyTo)) && Array.isArray(item.mentions) &&
    item.mentions.length <= 30 && item.mentions.every(validIdentifier) && Array.isArray(item.attachments) &&
    item.attachments.length <= MESSAGING_ATTACHMENT_COUNT && item.attachments.every(attachment) &&
    (item.forwarded === undefined || validMergedWire(item as MessagingWireMessage))
}

function validMergedWire(message: MessagingWireMessage) {
  try {
    validateMergedMessage(message)
    return true
  } catch { return false }
}

export class MessagingCloud {
  constructor(private readonly fetch: MessagingTransport) {}

  private async request(path: MessagingCloudRoute, init: RequestInit, signal: AbortSignal) {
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

  private async json<T>(path: MessagingCloudRoute, signal: AbortSignal, body?: unknown): Promise<T> {
    const response = await this.request(path, body === undefined ? {} : {
      method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' }
    }, signal)
    return JSON.parse((await limitedResponse(response, 6 * 1024 * 1024)).toString('utf8')) as T
  }

  async directory(signal: AbortSignal) {
    const value = await this.json<MessagingDirectory>('/directory', signal)
    if (!person(value?.self) || !(value.organization === null || person(value.organization)) ||
      (value.organizations !== undefined && (!Array.isArray(value.organizations) || !value.organizations.every(person))) ||
      !Array.isArray(value.contacts) || !value.contacts.every(organizationContact) ||
      (value.externalContacts !== undefined && (!Array.isArray(value.externalContacts) ||
        !value.externalContacts.every(contact => person(contact) && typeof contact.added === 'boolean'))) ||
      !Array.isArray(value.rooms) || !value.rooms.every(room)) throw Error('通讯录返回了无效数据。')
    return value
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
      if (!person(value?.contact) || !validIdentifier(value.organizationId) ||
        (value.external !== undefined && typeof value.external !== 'boolean') ||
        (value.added !== undefined && typeof value.added !== 'boolean')) throw Error('联系人查询返回了无效数据。')
      return { contact: value.contact, organizationId: value.organizationId, external: value.external === true, added: value.added === true }
    } catch (error) {
      if (error instanceof MessagingCloudError && error.status === 429) throw Error('操作太频繁，请稍后再试。')
      throw error
    }
  }

  async createRoom(id: string, name: string, memberIds: string[], signal: AbortSignal) {
    const result = await this.json<{ room: unknown }>('/rooms', signal, { id, name, memberIds })
    if (!room(result?.room) || result.room.id !== id) throw Error('群聊创建返回了无效数据。')
    return result.room
  }

  async manageRoom(id: string, change: MessagingGroupChange, signal: AbortSignal): Promise<MessagingRoom | null> {
    const result = await this.json<{ room: unknown }>('/rooms/manage', signal, { id, ...change }).catch(error => {
      if (error instanceof MessagingCloudError && error.status === 404 && error.code === 'NOT_FOUND')
        throw Error('当前服务暂未开通群聊管理。')
      throw error
    })
    if (change.operation === 'leave' && result?.room === null) return null
    if (change.operation === 'leave' || !room(result?.room) || result.room.id !== id) throw Error('群聊管理返回了无效数据。')
    return result.room
  }

  async inbox(signal: AbortSignal) {
    const result = await this.json<{ messages: unknown; recalls?: unknown }>('/inbox', signal)
    const recalls = result?.recalls ?? []
    if (!Array.isArray(result?.messages) || result.messages.length > 100 || !result.messages.every(wireMessage) ||
      !Array.isArray(recalls) || recalls.length > 100 || !recalls.every(validIdentifier))
      throw Error('收件箱返回了无效数据。')
    return { messages: result.messages, recalls: [...new Set(recalls)] }
  }

  async ack(ids: string[], signal: AbortSignal, recalls: string[]) {
    const response = await this.json<{ ok: boolean }>('/ack', signal, recalls.length ? { ids, recalls } : { ids })
    if (!response?.ok) throw Error('收件确认返回了无效数据。')
  }

  async recall(id: string, signal: AbortSignal) {
    const response = await this.json<{ ok: boolean }>('/messages/recall', signal, { id })
    if (response?.ok !== true) throw Error('撤回确认返回了无效数据。')
  }

  async send(message: MessagingWireMessage, signal: AbortSignal) {
    const { id, recipientId, roomId, forwarded, attachments } = message
    const path = forwarded === undefined ? '/messages' : '/messages/merged'
    if (forwarded !== undefined) validateMergedMessage(message)
    const result = await this.json<{ message: unknown }>(path, signal, sendPayload(message)).catch(error => {
      if (forwarded === undefined || !(error instanceof MessagingCloudError)) throw error
      if (error.status === 404) throw new MessagingCloudError(404, 'MESSAGING_MERGED_UNAVAILABLE')
      if (error.status === 413) throw new MessagingCloudError(413, 'MESSAGING_MERGED_TOO_LARGE')
      if (error.status === 400 && error.code === 'INVALID_REQUEST') throw new MessagingCloudError(400, 'MESSAGING_MERGED_INVALID')
      throw error
    })
    if (!wireMessage(result?.message) || result.message.id !== id || result.message.senderId !== message.senderId ||
      result.message.recipientId !== recipientId || result.message.roomId !== roomId ||
      !isDeepStrictEqual(result.message.forwarded, forwarded) ||
      (forwarded !== undefined && !isDeepStrictEqual(result.message.attachments, attachments)))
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
    const response = await this.request(`/attachments/${encodeURIComponent(attachment.id)}`, {}, signal)
    const bytes = await limitedResponse(response, attachment.size)
    if (bytes.byteLength !== attachment.size) throw Error('附件下载未完成。')
    return { attachment, bytes }
  }
}
