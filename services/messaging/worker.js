import { createHash } from 'node:crypto'
import { authenticate, authError, hash } from '../accounts/auth.js'
import {
  accessibleAttachment, acknowledge, addContact, createRoom, findContact, finishAttachment, getMembership,
  manageRoom, messagingDisplayName, readDirectory, readInbox, readRecalls, recallMessage, removeExpired, reserveAttachment, sendMessage
} from './repository.js'

const PREFIX = '/v1/messaging'
const MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024
const MAX_JSON_BYTES = 64 * 1024
const MAX_INBOX_BYTES = 6 * 1024 * 1024
const MAX_TEXT_LENGTH = 8000
const MAX_ROOM_MEMBERS = 30
const MAX_FORWARDED_MESSAGES = 30
const MAX_ATTACHMENTS = 4
const MAX_ACK_IDS = 100
const isAccountId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value)
const isId = value => typeof value === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(value)
const isName = value => typeof value === 'string' && value.length <= 180 && value.trim().length > 0 &&
  !/[\p{Cc}]/u.test(value)
const isFileName = value => isName(value) && !/[/\\]/.test(value) && !['.', '..'].includes(value)
const isMime = value => typeof value === 'string' && value.length <= 120 &&
  /^[a-z0-9][a-z0-9!#$&^_.+-]*\/[a-z0-9][a-z0-9!#$&^_.+-]*$/.test(value)
const isObject = value => !!value && typeof value === 'object' && !Array.isArray(value)
const isRoomName = value => isName(value) && value.trim().length <= 120
const privateHeaders = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }
const json = (body, status = 200) => Response.json(body, { status, headers: privateHeaders })

class RequestError extends Error {
  constructor(code, status = 400) {
    super(code)
    this.status = status
  }
}

function requireRequest(condition, code = 'INVALID_REQUEST', status = 400) {
  if (!condition) throw new RequestError(code, status)
}

async function readBody(request, limit, timeoutMs) {
  const length = request.headers.get('content-length')
  requireRequest(length === null || /^\d+$/.test(length))
  requireRequest(length === null || Number(length) <= limit, 'REQUEST_TOO_LARGE', 413)
  const reader = request.body?.getReader()
  requireRequest(reader)
  const chunks = []
  let size = 0
  let timer
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new RequestError('REQUEST_TIMEOUT', 408)), timeoutMs)
  })
  try {
    while (true) {
      const { done, value } = await Promise.race([reader.read(), timeout])
      if (done) break
      size += value.byteLength
      requireRequest(size <= limit, 'REQUEST_TOO_LARGE', 413)
      chunks.push(value)
    }
    requireRequest(size > 0 && (length === null || size === Number(length)))
    return Buffer.concat(chunks, size)
  } finally {
    clearTimeout(timer)
    void reader.cancel().catch(() => {})
  }
}

async function readJson(request) {
  requireRequest(request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() === 'application/json',
    'INVALID_CONTENT_TYPE', 415)
  const raw = await readBody(request, MAX_JSON_BYTES, 5000)
  let value
  try { value = JSON.parse(raw.toString('utf8')) } catch { throw new RequestError('INVALID_REQUEST') }
  requireRequest(isObject(value))
  return value
}

function readIds(values, validate, limit) {
  requireRequest(Array.isArray(values) && values.length <= limit && values.every(value => validate(value)))
  return [...new Set(values)]
}

function readAttachment(value) {
  requireRequest(isObject(value) && isId(value.id) && isFileName(value.name) && isMime(value.mime) &&
    Number.isInteger(value.size) && value.size > 0 && value.size <= MAX_ATTACHMENT_BYTES)
  return { id: value.id, name: value.name, mime: value.mime, size: value.size }
}

function readForwarded(value, files) {
  requireRequest(isObject(value) && isName(value.title) && Array.isArray(value.messages) &&
    value.messages.length >= 2 && value.messages.length <= MAX_FORWARDED_MESSAGES)
  const unusedAttachments = new Set(files.map(file => file.id))
  const messages = value.messages.map(entry => {
    requireRequest(isObject(entry) && isName(entry.senderName) && typeof entry.text === 'string' &&
      entry.text.length <= MAX_TEXT_LENGTH && Number.isSafeInteger(entry.createdAt) && entry.createdAt >= 0 &&
      Array.isArray(entry.attachmentIds) && entry.attachmentIds.length <= MAX_ATTACHMENTS &&
      (entry.text.trim() || entry.attachmentIds.length) && entry.attachmentIds.every(id => unusedAttachments.delete(id)))
    return { senderName: entry.senderName, text: entry.text, createdAt: entry.createdAt, attachmentIds: entry.attachmentIds }
  })
  requireRequest(unusedAttachments.size === 0)
  return { title: value.title, messages }
}

async function postMessage(request, db, user, actor, merged) {
  const { id, recipientId, roomId, text, replyTo, mentions = [], attachments = [], forwarded } = await readJson(request)
  requireRequest(isId(id) && (isAccountId(recipientId) ? roomId === undefined : recipientId === undefined && isId(roomId)) &&
    recipientId !== user.id && (replyTo === undefined || isId(replyTo)) &&
    typeof text === 'string' && text.length <= MAX_TEXT_LENGTH &&
    Array.isArray(attachments) && attachments.length <= MAX_ATTACHMENTS)
  const files = attachments.map(readAttachment)
  requireRequest(new Set(files.map(file => file.id)).size === files.length && (text.trim() || files.length))
  const mentionIds = readIds(mentions, isAccountId, MAX_ROOM_MEMBERS)
  requireRequest(merged ? text.trim() && replyTo === undefined && !mentionIds.length : forwarded === undefined)
  const content = {
    id, ...(recipientId ? { recipientId } : { roomId }), text,
    mentions: mentionIds, attachments: files, ...(replyTo ? { replyTo } : {}),
    ...(merged && { forwarded: readForwarded(forwarded, files) })
  }
  const message = { ...content, senderId: user.id, senderName: messagingDisplayName(user), createdAt: Date.now() }
  const saved = await sendMessage(db, actor, message, hash(JSON.stringify(content)))
  if (saved.result === 'conflict') return authError('MESSAGE_ID_CONFLICT', 409)
  if (saved.result === 'unavailable') return authError('MESSAGE_TARGET_UNAVAILABLE', 403)
  if (saved.result === 'recalled') return authError('MESSAGE_RECALLED', 409)
  return json({ message: { ...message, createdAt: saved.createdAt, recallUntil: saved.recallUntil } })
}

function inboxResponse(messages, recalls) {
  const opening = '{"messages":['
  const closing = `],"recalls":${JSON.stringify(recalls)}}`
  let remaining = MAX_INBOX_BYTES - Buffer.byteLength(opening) - Buffer.byteLength(closing)
  const page = []
  // Keep older clients below their response limit. Unacknowledged messages stay in order for the next poll.
  for (const message of messages) {
    const item = JSON.stringify(message)
    remaining -= Buffer.byteLength(item) + Number(page.length > 0)
    if (remaining < 0) break
    page.push(item)
  }
  return new Response(opening + page.join(',') + closing, { headers: { ...privateHeaders, 'content-type': 'application/json' } })
}

async function postRoom(request, db, user, actor) {
  const { id = crypto.randomUUID(), name, memberIds } = await readJson(request)
  requireRequest(isId(id) && isRoomName(name))
  const members = readIds(memberIds, isAccountId, MAX_ROOM_MEMBERS)
  const roster = [...new Set([user.id, ...members])].sort()
  requireRequest(roster.length >= 2 && roster.length <= MAX_ROOM_MEMBERS)
  const { result, room } = await createRoom(db, actor, { id, name: name.trim(), memberIds: roster }, Date.now())
  if (result === 'unavailable') return authError('ROOM_MEMBERS_UNAVAILABLE', 403)
  if (result === 'conflict') return authError('ROOM_ID_CONFLICT', 409)
  return json({ room }, result === 'created' ? 201 : 200)
}

async function postRoomManagement(request, db, actor) {
  const change = await readJson(request)
  requireRequest(isId(change.id))
  switch (change.operation) {
    case 'rename':
      requireRequest(isRoomName(change.name))
      change.name = change.name.trim()
      break
    case 'invite':
      change.memberIds = readIds(change.memberIds, isAccountId, MAX_ROOM_MEMBERS)
      requireRequest(change.memberIds.length > 0)
      break
    case 'remove':
      requireRequest(isAccountId(change.memberId) && change.memberId !== actor.user_id)
      break
    case 'leave':
      break
    default:
      throw new RequestError('INVALID_REQUEST')
  }
  const { result, room } = await manageRoom(db, actor, change, MAX_ROOM_MEMBERS)
  if (result === 'missing') return authError('ROOM_NOT_FOUND', 404)
  if (result === 'forbidden') return authError('ROOM_MANAGEMENT_FORBIDDEN', 403)
  if (result === 'members') return authError('ROOM_MEMBERS_UNAVAILABLE', 403)
  if (result === 'limit') return authError('ROOM_MEMBER_LIMIT_REACHED', 409)
  return json({ room })
}

async function postContact(request, db, actor, adding) {
  const { publicId, contactId } = await readJson(request)
  requireRequest(typeof publicId === 'string' && /^\d{10}$/.test(publicId), 'INVALID_PUBLIC_ID')
  requireRequest(!adding || isAccountId(contactId))
  const match = adding ? await addContact(db, actor, publicId, contactId) : await findContact(db, actor, publicId)
  if (!match) return authError('MESSAGING_CONTACT_UNAVAILABLE', 404)
  if (match.id === actor.user_id) return authError('MESSAGING_CONTACT_SELF', 409)
  return json({
    contact: { id: match.id, name: match.name }, organizationId: match.organizationId,
    external: Boolean(match.external), added: Boolean(match.added)
  })
}

async function upload(request, db, bucket, actor, id, url) {
  const name = url.searchParams.get('name')
  const mime = request.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
  requireRequest(url.searchParams.getAll('name').length === 1 && isFileName(name) && isMime(mime))
  const data = await readBody(request, MAX_ATTACHMENT_BYTES, 30_000)
  const attachment = { id, name, mime, size: data.byteLength }
  const fingerprint = createHash('sha256').update(data).digest('hex')
  const reserved = await reserveAttachment(db, actor, attachment, fingerprint, Date.now())
  if (!reserved) return authError('ATTACHMENT_UNAVAILABLE', 409)
  if (reserved.ready !== 1) {
    await bucket.put(reserved.object_key, data, { onlyIf: new Headers({ 'if-none-match': '*' }), sha256: fingerprint })
    if (!await finishAttachment(db, actor, reserved.object_key, Date.now())) {
      await bucket.delete(reserved.object_key)
      return authError('ATTACHMENT_UNAVAILABLE', 403)
    }
  }
  return json({ attachment })
}

async function download(db, bucket, actor, id) {
  const attachment = await accessibleAttachment(db, actor, id, Date.now())
  if (!attachment) return authError('ATTACHMENT_NOT_FOUND', 404)
  const object = await bucket.get(attachment.object_key)
  if (!object) return authError('ATTACHMENT_NOT_FOUND', 404)
  const filename = encodeURIComponent(attachment.name).replace(/['()*]/g, char => '%' + char.charCodeAt(0).toString(16))
  return new Response(object.body, { headers: {
    ...privateHeaders, 'content-type': attachment.mime, 'content-length': String(attachment.size),
    'content-disposition': "attachment; filename*=UTF-8''" + filename
  } })
}

export async function handleMessaging(request, env) {
  const url = new URL(request.url)
  const path = url.pathname.startsWith(PREFIX + '/') ? url.pathname.slice(PREFIX.length) : ''
  const attachmentId = path.startsWith('/attachments/') ? path.slice('/attachments/'.length) : null
  const method = request.method
  const expectedMethod = ({
    '/directory': 'GET', '/contacts/lookup': 'POST', '/contacts/add': 'POST',
    '/rooms': 'POST', '/rooms/manage': 'POST', '/inbox': 'GET', '/ack': 'POST',
    '/messages': 'POST', '/messages/merged': 'POST', '/messages/recall': 'POST'
  })[path]
  if (!expectedMethod && !isId(attachmentId)) return authError('NOT_FOUND', 404)
  if (expectedMethod ? expectedMethod !== method : !['GET', 'PUT'].includes(method)) {
    return authError('METHOD_NOT_ALLOWED', 405)
  }

  const db = env.ACCOUNTS_DB
  const bucket = env.MESSAGING_ATTACHMENTS
  if (!db || !bucket) return authError('MESSAGING_SERVICE_UNAVAILABLE', 503)
  try {
    requireRequest(!url.search || (attachmentId && method === 'PUT'))
    const user = await authenticate(request, env, path === '/directory' || path === '/messages' || path === '/messages/merged')
    if (!user) return authError('LOGIN_REQUIRED')
    if (path === '/directory') return json(await readDirectory(db, user))
    const actor = await getMembership(db, user.id)
    if (!actor) return authError('MESSAGING_ORGANIZATION_REQUIRED', 403)

    const contactRequest = path === '/contacts/lookup' || path === '/contacts/add'
    if (contactRequest && !env.MESSAGING_WRITE_LIMITER) return authError('MESSAGING_SERVICE_UNAVAILABLE', 503)
    if ((method === 'POST' && path !== '/ack' || method === 'PUT') && env.MESSAGING_WRITE_LIMITER) {
      const { success } = await env.MESSAGING_WRITE_LIMITER.limit({ key: contactRequest ? `contacts:${user.id}` : user.id })
      if (!success) return authError('MESSAGING_SERVICE_BUSY', 429)
    }
    switch (path) {
      case '/contacts/lookup':
      case '/contacts/add':
        return await postContact(request, db, actor, path === '/contacts/add')
      case '/rooms':
        return await postRoom(request, db, user, actor)
      case '/rooms/manage':
        return await postRoomManagement(request, db, actor)
      case '/messages':
      case '/messages/merged':
        return await postMessage(request, db, user, actor, path === '/messages/merged')
      case '/messages/recall': {
        const { id } = await readJson(request)
        requireRequest(isId(id))
        return await recallMessage(db, actor, id, Date.now()) ? json({ ok: true }) : authError('MESSAGE_RECALL_UNAVAILABLE', 404)
      }
      case '/inbox': {
        const now = Date.now()
        const [messages, recalls] = await Promise.all([readInbox(db, actor, now), readRecalls(db, actor, now)])
        return inboxResponse(messages, recalls)
      }
      case '/ack': {
        const { ids, recalls = [] } = await readJson(request)
        await acknowledge(db, actor, readIds(ids, isId, MAX_ACK_IDS), readIds(recalls, isId, MAX_ACK_IDS))
        return json({ ok: true })
      }
      default:
        if (method === 'PUT') return await upload(request, db, bucket, actor, attachmentId, url)
        return await download(db, bucket, actor, attachmentId)
    }
  } catch (error) {
    if (error instanceof RequestError) return authError(error.message, error.status)
    return authError('MESSAGING_SERVICE_UNAVAILABLE', 503)
  }
}

export default {
  fetch: handleMessaging,
  scheduled(_controller, env, ctx) {
    ctx.waitUntil(removeExpired(env.ACCOUNTS_DB, env.MESSAGING_ATTACHMENTS, Date.now()))
  }
}
