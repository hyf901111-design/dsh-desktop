import { furnishHome, decorateHome, inventory } from './town-decor.js'
import { townGuard } from './town-guard.js'
import { townTransaction, wallet } from './town-points.js'
import { townHomes, studyShares, homeStudio, buildHome } from './town-homes.js'
import { applyOfficeDirectory, isVenue, legacyVenueSeats, setOfficeDesk, setOfficePresence, townNotices, townPoster } from './digital-office.js'
import { officeReply } from './office-reply.js'
import { markTalks, schedule, talkInbox } from './theater-talks.js'
import { deskIds } from '../../packages/digital-efund/tools/seating.mjs'
import { primaryName, outfitCount } from '../../packages/digital-efund/tools/appearance.mjs'
import { primaryAssistant } from './contact-assistants.js'
import { nativeSkills, renderSkillArtifact } from './cloud-skills.js'
import { createHash } from 'node:crypto'
import { authenticate, authError, hash } from '../accounts/auth.js'
import { readForwardedRecord } from '../../src/shared/messaging-forwarded.ts'
import { MESSAGING_GROUP_TASK_LIMIT, MESSAGING_REACTION_BATCH, MESSAGING_REACTION_LIMIT } from '../../src/shared/messaging.ts'
import { isMessagingEmoji } from '../../src/shared/messaging-emoji.ts'
import {
  accessibleAttachment, acknowledge, addContact, addPersonalContact, createRoom, findContact, findPersonalContact, finishAttachment, getMembership,
  manageRoom, messagingDisplayName, openContactAssistant, ownedRoomAssistant, readAccountAvatar, readAssistantTyping, readContactAssistantRoom, readDirectory, readInbox, readMessageReactions, readRecalls, recallMessage, removeExpired, reserveAttachment, roomKnowledgeParticipants, sendMessage, setAssistantTyping, setMessageReaction, writeAccountAvatar
} from './repository.js'

import { deleteHistory, deleteHistoryConversation, findHistoryFile, importHistory, readHistory, saveHistoryFile } from './history.js'
import { groupReminderRequest, sendDueGroupReminders } from './group-reminders.js'
import { assistantSyncRoute, listAssistantSync, loadAssistantSync, readAssistantSyncValue, writeAssistantSync } from './assistant-sync.js'
import { cloudKnowledgeRoute, handleCloudKnowledge, pruneCloudKnowledge } from './cloud-knowledge.js'
import { answerGroupKnowledgeRequest, hostedGroupRequests, readGroupKnowledgeRequests, runGroupKnowledgeTasks } from './group-knowledge.js'
import {
  commitAssistantMemoryUpload, isAssistantMemoryManifest, loadAssistantMemoryPage, pruneExpiredAssistantMemoryUploads,
  stageAssistantMemoryPage
} from './assistant-memory-pages.js'

const PREFIX = '/v1/messaging'
const MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024
const MAX_AVATAR_BYTES = 512 * 1024
const MAX_JSON_BYTES = 64 * 1024
const MAX_ASSISTANT_PROFILE_BYTES = 96 * 1024
const MAX_LEGACY_ASSISTANT_MEMORY_REQUEST_BYTES = 1024 * 1024
const MAX_ASSISTANT_MEMORY_PART_BYTES = 256 * 1024
const MAX_INBOX_BYTES = 6 * 1024 * 1024
const MAX_TEXT_LENGTH = 8000
const MAX_ROOM_MEMBERS = 30
const MAX_ATTACHMENTS = 4
const MAX_ACK_IDS = 100
const isAccountId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value)
const isId = value => typeof value === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(value)
const isAssistantId = value => typeof value === 'string' && value.startsWith('assistant-') && isId(value.slice(10))
const isAssistantProfile = value => value === 'athena:personal' || (typeof value === 'string' && value.startsWith('athena:') && isId(value.slice(7)))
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

async function readJson(request, limit = MAX_JSON_BYTES) {
  requireRequest(request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() === 'application/json',
    'INVALID_CONTENT_TYPE', 415)
  const raw = await readBody(request, limit, 5000)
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

function failedHostedGroupReply(text) {
  return ['模型回复中断，请稍后重试。', '模型服务繁忙，请稍后重试。', '该技能已停用，本次未发送文件。', '本次处理超时。你可以重新发起这一步。', '发起人的模型额度不足，本次未能完成。',
    '这一步暂时未能完成，请重试。', '本次没有生成可显示的答复。'].includes(text)
}

async function runHostedKnowledge(env) {
  const db = env.ACCOUNTS_DB
  const send = async (task, id, output) => {
    const actor = await getMembership(db, task.deliveryUserId)
    if (actor?.membership_id !== task.owner_membership_id) return false
    const ownerName = messagingDisplayName({ display_name: task.ownerName, username: task.ownerUsername })
    const senderName = task.profileId === primaryAssistant ? primaryName(ownerName) : `${ownerName}的${task.assistantName}`
    const groupAssignments = Array.isArray(output) ? output : []
    const attachments = []
    if (!Array.isArray(output)) {
      const { name, mime, bytes } = renderSkillArtifact(output)
      const attachment = readAttachment({ id: output.attachmentId, name, mime, size: bytes.byteLength })
      if (await storeAttachment(db, env.MESSAGING_ATTACHMENTS, actor, attachment, bytes) !== true) return false
      attachments.push(attachment)
    }
    const message = { id, roomId: task.room_id, replyTo: task.message_id, senderId: task.assistant_id, senderName,
      text: task.answer, mentions: groupAssignments.map(item => item.assistantId), attachments, createdAt: Date.now(),
      ...(groupAssignments.length && { groupAssignments }),
      ...(failedHostedGroupReply(task.answer) && { groupRunFailed: true }) }
    const questions = groupAssignments.length ? hostedGroupRequests(message, [], true) : undefined
    const saved = await sendMessage(db, actor, message, hash(JSON.stringify([id, task.answer, ...attachments])), undefined,
      { enabled: true, replyTask: task.id, questions })
    return saved.result === 'accepted' || saved.result === 'recalled'
  }
  // A completed turn can create the next stage during the same queue drain.
  // Request, reports, synthesis, optional corrections, final synthesis.
  for (let stage = 0; stage < 5; stage++) {
    if (!await runGroupKnowledgeTasks(db, env.HOSTED_GROUP_AI, send)) break
  }
}

async function wakeHostedKnowledge(env, ctx, allowDeviceRelay = false) {
  const queue = env.GROUP_KNOWLEDGE_QUEUE
  if (!queue) return
  // HTTP waitUntil can expire before inference completes. D1 holds the tasks
  // and the scheduled handler can pick them up if the queue signal is lost.
  const wake = (allowDeviceRelay
    ? queue.sendBatch([{ body: 'drain' }, { body: 'drain', delaySeconds: 15 }])
    : queue.send('drain')).catch(error => console.warn('Group knowledge wake failed', error?.name ?? 'Error'))
  if (ctx) ctx.waitUntil(wake)
  else await wake
}

function supportsContactParticipation(request) {
  return request.headers.get('x-ework-im-contact-participation') === '1'
}

// Older clients reject the *entire* appearance when one garment is
// unrecognised. Substitute only the garment, only on their responses.
const classicOutfits = [2, 3, 2, 0]
const supportsOutfits = request => Number(request.headers.get('x-ework-outfits')) >= outfitCount
function classicLook(person) {
  const look = person?.appearance
  const fallback = classicOutfits[look?.outfit - 6]
  if (fallback !== undefined) person.appearance = { ...look, outfit: fallback }
}
function classicRoom(room) {
  classicLook(room?.contactAssistant)
  room?.assistants?.forEach(classicLook)
}

function supportsGroupContinuation(request) {
  return request.headers.get('x-ework-im-group-continuation') === '1'
}

function supportsGroupKnowledgeRelay(request) {
  return request.headers.get('x-ework-im-knowledge-relay') === '1'
}

async function postMessage(request, db, user, actor, path, env, ctx) {
  const { id, recipientId, roomId, text, replyTo, mentions = [], attachments = [], forwarded, forwardedChildren, assistantId, groupAssignments, groupRunFailed, officeThread } = await readJson(request)
  requireRequest(isId(id) && (isAccountId(recipientId) ? roomId === undefined : recipientId === undefined && isId(roomId)) &&
    recipientId !== user.id && (replyTo === undefined || isId(replyTo)) &&
    typeof text === 'string' && text.length <= MAX_TEXT_LENGTH &&
    Array.isArray(attachments) && attachments.length <= MAX_ATTACHMENTS)
  const files = attachments.map(readAttachment)
  requireRequest(new Set(files.map(file => file.id)).size === files.length && (text.trim() || files.length))
  const mentionIds = readIds(mentions, isAccountId, MAX_ROOM_MEMBERS)
  const office = path === '/digital-office/messages'
  const merged = !office && path !== '/messages'
  requireRequest(assistantId === undefined || (!merged && isAssistantId(assistantId) && roomId && replyTo &&
    mentionIds.every(isAssistantId) && (!files.length || !mentionIds.length)))
  requireRequest(groupAssignments === undefined || (assistantId && Array.isArray(groupAssignments) &&
    groupAssignments.length > 0 && groupAssignments.length === mentionIds.length &&
    groupAssignments.every(item => isObject(item) && mentionIds.includes(item.assistantId) &&
      typeof item.task === 'string' && item.task.trim().length > 0 && item.task.length <= MESSAGING_GROUP_TASK_LIMIT) &&
    new Set(groupAssignments.map(item => item.assistantId)).size === groupAssignments.length))
  requireRequest(merged ? text.trim() && replyTo === undefined && !mentionIds.length : forwarded === undefined)
  requireRequest(path === '/messages/merged/nested' ? Array.isArray(forwardedChildren) : forwardedChildren === undefined)
  const record = merged ? readForwardedRecord(forwarded, forwardedChildren, files.map(file => file.id)) : undefined
  requireRequest(!merged || record)
  requireRequest(groupRunFailed === undefined || (groupRunFailed === true && assistantId && !files.length && !mentionIds.length))
  const enabled = !!env.HOSTED_GROUP_AI
  const contact = roomId && await readContactAssistantRoom(db, actor, roomId)
  const ownerReply = !!contact?.requesterId && contact.ownerId === user.id
  // This only narrows model context inside an authorized shared contact room.
  // It is never a credential or a substitute for room membership checks.
  requireRequest(office
    ? contact?.requesterId === user.id && !replyTo && typeof officeThread === 'string' && /^[a-f0-9]{64}$/.test(officeThread)
    : officeThread === undefined)
  if (contact) {
    if (!enabled || contact.unavailable || (contact.requesterId && !supportsContactParticipation(request))) return authError('CONTACT_ASSISTANT_UNAVAILABLE', 403)
    if (assistantId) return authError('MESSAGE_TARGET_UNAVAILABLE', 403)
    requireRequest(!merged && !files.length && !mentionIds.length && !!text.trim())
  }
  const content = {
    id, ...(recipientId ? { recipientId } : { roomId }), text,
    mentions: contact && !ownerReply ? [contact.id] : mentionIds, attachments: files, ...(replyTo ? { replyTo } : {}),
    ...(groupAssignments && { groupAssignments: groupAssignments.map(({ assistantId, task }) => ({ assistantId, task: task.trim() })) }),
    ...(groupRunFailed && { groupRunFailed }), ...(officeThread && { officeThread }), ...record
  }
  const assistant = assistantId && await ownedRoomAssistant(db, actor, roomId, assistantId)
  if (assistantId && !assistant) return authError('MESSAGE_TARGET_UNAVAILABLE', 403)
  const displayName = messagingDisplayName(user)
  const senderName = !assistant ? displayName : assistant.profileId === primaryAssistant
    ? primaryName(displayName) : `${displayName}的${assistant.name}`
  const message = { ...content, senderId: assistantId ?? user.id, senderName, createdAt: Date.now() }
  let questions
  if (contact && !ownerReply) {
    questions = { [contact.id]: { text: text.trim(), kind: 'request' } }
  } else if (enabled && roomId && !merged && mentionIds.some(isAssistantId)) {
    const participants = assistantId ? [] : await roomKnowledgeParticipants(db, actor, roomId)
    questions = hostedGroupRequests(message, participants, !!assistantId)
  }
  const saved = await sendMessage(db, actor, message, hash(JSON.stringify({ ...content, assistantId })), undefined,
    { enabled, questions, privateChat: !!contact, ownerReply, sharedRequest: !!contact?.requesterId && !ownerReply,
      continuationClient: enabled && supportsGroupContinuation(request) })
  if (saved.result === 'conflict') return authError('MESSAGE_ID_CONFLICT', 409)
  if (saved.result === 'unavailable') return authError('MESSAGE_TARGET_UNAVAILABLE', 403)
  if (saved.result === 'recalled') return authError('MESSAGE_RECALLED', 409)
  if (saved.knowledgeAssignments?.length) await wakeHostedKnowledge(env, ctx, true)
  return json({ message: projectGroupAssignments({ ...message, mentions: saved.assistantMentions ?? message.mentions,
    ...(saved.knowledgeAssignments?.length && { groupKnowledgeAssignments: saved.knowledgeAssignments }),
    ...(saved.groupContinuation && { groupContinuation: saved.groupContinuation, groupReportIds: saved.groupReportIds }),
    createdAt: saved.createdAt, recallUntil: saved.recallUntil }, supportsGroupKnowledgeRelay(request), supportsGroupContinuation(request)) })
}

function projectGroupAssignments(message, relay = true, continuation = false) {
  if (message.groupKnowledgeAssignments?.length && !relay) {
    const { groupKnowledgeAssignments, ...body } = message
    message = { ...body, mentions: body.mentions.filter(id => !groupKnowledgeAssignments.includes(id)) }
  }
  if (!continuation && message.groupContinuation) {
    const { groupContinuation, groupReportIds, groupKnowledgeAssignments, ...body } = message
    // Pre-continuation clients cannot resume the authoring task on a server-created mention.
    // A hosted assignment without its mention also invalidates the entire history page.
    message = { ...body, mentions: [] }
  }
  if (!message.groupAssignments) return message
  const { groupAssignments, ...body } = message
  const accepted = groupAssignments.filter(item => message.mentions.includes(item.assistantId))
  return { ...body, ...(accepted.length && { groupAssignments: accepted }) }
}

function inboxResponse(messages, recalls, assistantTyping, knowledgeRequests, relay, continuation) {
  const opening = '{"messages":['
  const closing = `],"recalls":${JSON.stringify(recalls)}${assistantTyping ? `,"assistantTyping":${JSON.stringify(assistantTyping)}` : ''}${knowledgeRequests?.length ? `,"knowledgeRequests":${JSON.stringify(knowledgeRequests)}` : ''}}`
  let remaining = MAX_INBOX_BYTES - Buffer.byteLength(opening) - Buffer.byteLength(closing)
  const page = []
  // Keep older clients below their response limit. Unacknowledged messages stay in order for the next poll.
  for (const message of messages) {
    const item = JSON.stringify(projectGroupAssignments(message, relay, continuation))
    remaining -= Buffer.byteLength(item) + Number(page.length > 0)
    if (remaining < 0) break
    page.push(item)
  }
  return new Response(opening + page.join(',') + closing, { headers: { ...privateHeaders, 'content-type': 'application/json' } })
}

function readRoomAssistants(assistants) {
  requireRequest(Array.isArray(assistants) && assistants.length <= MAX_ROOM_MEMBERS)
  const entries = assistants.map(value => {
    requireRequest(isObject(value) && isAssistantId(value.id) && isAssistantProfile(value.profileId) &&
      isName(value.name) && value.name.length <= 48 && typeof value.character === 'string' && /^[a-z-]{1,24}$/.test(value.character))
    return { id: value.id, profileId: value.profileId, name: value.name.trim(), character: value.character }
  }).sort((left, right) => left.id.localeCompare(right.id))
  requireRequest(new Set(entries.map(entry => entry.id)).size === entries.length && new Set(entries.map(entry => entry.profileId)).size === entries.length)
  return entries
}

async function postRoom(request, db, user, actor, withAssistants) {
  const { id = crypto.randomUUID(), name, memberIds, assistants = [] } = await readJson(request)
  requireRequest(isId(id) && isRoomName(name))
  const members = readIds(memberIds, isAccountId, MAX_ROOM_MEMBERS)
  const roster = [...new Set([user.id, ...members])].sort()
  const entries = readRoomAssistants(assistants)
  requireRequest((withAssistants ? entries.length > 0 : entries.length === 0) &&
    roster.length + entries.length >= 2 && roster.length + entries.length <= MAX_ROOM_MEMBERS)
  const { result, room } = await createRoom(db, actor, { id, name: name.trim(), memberIds: roster, assistants: entries }, Date.now())
  if (result === 'unavailable') return authError('ROOM_MEMBERS_UNAVAILABLE', 403)
  if (result === 'conflict') return authError('ROOM_ID_CONFLICT', 409)
  if (!supportsOutfits(request)) classicRoom(room)
  return json({ room }, result === 'created' ? 201 : 200)
}

async function postRoomManagement(request, db, actor, withAssistants) {
  const change = await readJson(request)
  if (withAssistants) change.operation = 'invite'
  requireRequest(isId(change.id))
  switch (change.operation) {
    case 'rename':
      requireRequest(isRoomName(change.name))
      change.name = change.name.trim()
      break
    case 'invite':
      change.memberIds = readIds(change.memberIds, isAccountId, MAX_ROOM_MEMBERS)
      change.assistants = withAssistants ? readRoomAssistants(change.assistants) : []
      requireRequest(withAssistants ? change.assistants.length > 0 : change.memberIds.length > 0)
      requireRequest(change.memberIds.length + change.assistants.length <= MAX_ROOM_MEMBERS)
      break
    case 'remove':
      requireRequest(isAccountId(change.memberId) && change.memberId !== actor.user_id)
      break
    case 'leave':
      break
    default:
      throw new RequestError('INVALID_REQUEST')
  }
  const { result, room } = await manageRoom(db, actor, change, MAX_ROOM_MEMBERS, Date.now())
  if (result === 'missing') return authError('ROOM_NOT_FOUND', 404)
  if (result === 'forbidden') return authError('ROOM_MANAGEMENT_FORBIDDEN', 403)
  if (result === 'members') return authError('ROOM_MEMBERS_UNAVAILABLE', 403)
  if (result === 'limit') return authError('ROOM_MEMBER_LIMIT_REACHED', 409)
  if (!supportsOutfits(request)) classicRoom(room)
  return json({ room })
}

async function postContact(request, db, user, actor, adding) {
  const { publicId, contactId } = await readJson(request)
  requireRequest(typeof publicId === 'string' && /^\d{10}$/.test(publicId), 'INVALID_PUBLIC_ID')
  requireRequest(!adding || isAccountId(contactId))
  const match = actor
    ? adding ? await addContact(db, actor, publicId, contactId) : await findContact(db, actor, publicId)
    : adding ? await addPersonalContact(db, user.id, publicId, contactId) : await findPersonalContact(db, user.id, publicId)
  if (!match) return authError('MESSAGING_CONTACT_UNAVAILABLE', 404)
  if (match.id === user.id) return authError('MESSAGING_CONTACT_SELF', 409)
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
  const stored = await storeAttachment(db, bucket, actor, attachment, data)
  if (stored !== true) return authError('ATTACHMENT_UNAVAILABLE', stored)
  return json({ attachment })
}

async function storeAttachment(db, bucket, actor, attachment, data) {
  const fingerprint = createHash('sha256').update(data).digest('hex')
  const reserved = await reserveAttachment(db, actor, attachment, fingerprint, Date.now())
  if (!reserved) return 409
  if (reserved.ready !== 1) {
    await bucket.put(reserved.object_key, data, { onlyIf: new Headers({ 'if-none-match': '*' }), sha256: fingerprint })
    if (!await finishAttachment(db, actor, reserved.object_key, Date.now())) {
      await bucket.delete(reserved.object_key)
      return 403
    }
  }
  return true
}

async function download(db, bucket, actor, id) {
  const attachment = await accessibleAttachment(db, actor, id, Date.now())
  if (!attachment) return authError('ATTACHMENT_NOT_FOUND', 404)
  return attachmentResponse(bucket, attachment)
}

async function attachmentResponse(bucket, attachment) {
  const object = await bucket.get(attachment.object_key)
  if (!object) return authError('ATTACHMENT_NOT_FOUND', 404)
  const filename = encodeURIComponent(attachment.name).replace(/['()*]/g, char => '%' + char.charCodeAt(0).toString(16))
  return new Response(object.body, { headers: {
    ...privateHeaders, 'content-type': attachment.mime, 'content-length': String(attachment.size),
    'content-disposition': "attachment; filename*=UTF-8''" + filename
  } })
}

async function accountAvatar(request, db, user, owner, headers, limiter) {
  if (request.method === 'GET') {
    const avatar = await readAccountAvatar(db, user.id, owner)
    if (!avatar || (!avatar.revision && user.id !== owner)) return authError('AVATAR_NOT_FOUND', 404)
    if (!avatar.revision) return new Response(null, { status: 204, headers })
    const png = Uint8Array.from(avatar.png)
    return new Response(png, { headers: { ...headers, 'content-type': 'image/png', 'content-length': String(png.byteLength), etag: '"' + avatar.revision + '"' } })
  }
  if (limiter && !(await limiter.limit({ key: 'account-avatar:' + user.id })).success)
    return authError('MESSAGING_SERVICE_BUSY', 429)
  if (request.method === 'DELETE') {
    await writeAccountAvatar(db, user.id, null, null)
    return new Response(null, { status: 204, headers })
  }
  requireRequest(request.headers.get('content-type') === 'image/png', 'INVALID_CONTENT_TYPE', 415)
  const png = await readBody(request, MAX_AVATAR_BYTES, 5000)
  requireRequest(png.length >= 45 && png.readBigUInt64BE(0) === 0x89504e470d0a1a0an &&
    png.readUInt32BE(8) === 13 && png.toString('ascii', 12, 16) === 'IHDR' &&
    png.readUInt32BE(16) === 256 && png.readUInt32BE(20) === 256 &&
    png.subarray(-12).toString('hex') === '0000000049454e44ae426082', 'INVALID_AVATAR')
  const revision = hash(png)
  const saved = await writeAccountAvatar(db, user.id, revision, png, request.headers.get('if-none-match') === '*')
  if (!saved) return authError('AVATAR_ALREADY_CONFIGURED', 412)
  return new Response(null, { status: 204, headers })
}

async function postHistory(request, db, owner) {
  const { message, title } = await readJson(request, 96 * 1024)
  requireRequest(isObject(message) && isId(message.id) && isName(title) &&
    typeof message.senderName === 'string' && message.senderName.length <= 209 &&
    typeof message.text === 'string' && message.text.length <= MAX_TEXT_LENGTH &&
    Number.isSafeInteger(message.createdAt) && message.createdAt >= 0 &&
    (message.recalled === undefined || typeof message.recalled === 'boolean') &&
    (message.replyTo === undefined || isId(message.replyTo)) &&
    Array.isArray(message.attachments) && message.attachments.length <= MAX_ATTACHMENTS)
  const { id, conversationId, senderId, senderName, roomId, recipientId, createdAt, text, replyTo, recalled } = message
  if (isAssistantProfile(conversationId)) {
    requireRequest((senderId === owner || senderId === conversationId) && roomId === undefined && recipientId === undefined)
  } else if (roomId !== undefined) {
    requireRequest(isId(roomId) && conversationId === 'group:' + roomId && recipientId === undefined && isAccountId(senderId))
  } else {
    requireRequest(isAccountId(senderId) && isAccountId(recipientId) && (senderId === owner || recipientId === owner) &&
      conversationId === 'direct:' + (senderId === owner ? recipientId : senderId))
  }
  const attachments = message.attachments.map(readAttachment)
  const mentions = readIds(message.mentions, isAccountId, MAX_ROOM_MEMBERS)
  const forwarding = message.forwarded === undefined ? undefined
    : readForwardedRecord(message.forwarded, message.forwardedChildren, attachments.map(file => file.id))
  requireRequest(message.forwarded === undefined ? message.forwardedChildren === undefined : forwarding)
  const saved = { id, conversationId, senderId, senderName, createdAt,
    ...(roomId && { roomId }), ...(recipientId && { recipientId }),
    ...(recalled ? { recalled: true, text: '', mentions: [], attachments: [] }
      : { text, mentions, attachments, ...(replyTo && { replyTo }), ...forwarding }) }
  return json({ attachments: await importHistory(db, owner, saved, title) })
}

async function historyRequest(request, db, bucket, owner, path, url) {
  if (path === '/history') {
    const after = url.searchParams.get('after') ?? '0'
    requireRequest([...url.searchParams.keys()].every(key => key === 'after') && url.searchParams.getAll('after').length <= 1 &&
      /^\d+$/.test(after) && Number.isSafeInteger(Number(after)))
    const items = await readHistory(db, owner, Number(after))
    return json({ items: items.map(item => 'message' in item ? { ...item, message: projectGroupAssignments(item.message, true, supportsGroupContinuation(request)) } : item) })
  }
  if (path === '/history/import') return postHistory(request, db, owner)
  if (path === '/history/delete') {
    const { ids } = await readJson(request)
    await deleteHistory(db, owner, readIds(ids, isId, MAX_ACK_IDS))
    return json({ ok: true })
  }
  if (path === '/history/conversation/delete') {
    const { conversationId, before } = await readJson(request)
    requireRequest(typeof conversationId === 'string' &&
      (isAssistantProfile(conversationId) || /^(direct|group):[A-Za-z0-9_-]{1,128}$/u.test(conversationId)) &&
      Number.isSafeInteger(before) && before >= 0)
    await deleteHistoryConversation(db, owner, conversationId, Math.min(before, Date.now()))
    return json({ ok: true })
  }
  const attachmentId = path.slice('/history/attachments/'.length)
  if (request.method === 'GET') {
    const found = await findHistoryFile(db, owner, attachmentId)
    return found ? attachmentResponse(bucket, found) : authError('ATTACHMENT_NOT_FOUND', 404)
  }
  const messageId = url.searchParams.get('messageId')
  const mime = request.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
  requireRequest(isId(messageId) && url.searchParams.getAll('messageId').length === 1 && isMime(mime))
  const bytes = await readBody(request, MAX_ATTACHMENT_BYTES, 30_000)
  return await saveHistoryFile(db, bucket, owner, messageId, attachmentId, bytes, mime)
    ? json({ ok: true }) : authError('ATTACHMENT_UNAVAILABLE', 409)
}

const isAssistantSyncRevision = revision => Number.isSafeInteger(revision) && revision >= 0 && revision < Number.MAX_SAFE_INTEGER

function readSyncInteger(value) {
  if (value === null || !/^(0|[1-9]\d*)$/u.test(value)) return
  const number = Number(value)
  if (Number.isSafeInteger(number)) return number
}

async function assistantMemoryPageRequest(request, db, userId, route, params) {
  if (request.method === 'GET') {
    const part = readSyncInteger(params.get('part'))
    const revision = readSyncInteger(params.get('revision'))
    requireRequest(part !== undefined && params.getAll('part').length === 1 &&
      [...params.keys()].every(key => key === 'part' || key === 'revision') &&
      (params.has('revision') ? revision > 0 && params.getAll('revision').length === 1 : part === 0))
    const saved = await loadAssistantMemoryPage(db, userId, route.assistantId, part, revision)
    if (saved?.conflict) return authError('ASSISTANT_SYNC_CONFLICT', 409)
    return saved ? json(saved) : authError('ASSISTANT_SYNC_NOT_FOUND', 404)
  }
  const now = Date.now()
  if (route.operation === 'stage') {
    const body = await readJson(request, MAX_ASSISTANT_MEMORY_PART_BYTES)
    const { revision, value } = body
    requireRequest(Object.keys(body).length === 2 && isAssistantSyncRevision(revision))
    const snapshot = readAssistantSyncValue('memory', route.assistantId, value)
    requireRequest(snapshot !== undefined)
    const saved = await stageAssistantMemoryPage(db, userId, route, revision, snapshot, now)
    return saved ? json(saved) : authError('ASSISTANT_SYNC_CONFLICT', 409)
  }
  const body = await readJson(request)
  const { revision, uploadId, parts } = body
  requireRequest(Object.keys(body).length === 3 && isAssistantSyncRevision(revision) && isId(uploadId) &&
    Number.isSafeInteger(parts) && parts > 0)
  const saved = await commitAssistantMemoryUpload(db, userId, route.assistantId, { revision, uploadId, parts }, now)
  if (saved.conflict) return authError('ASSISTANT_SYNC_CONFLICT', 409)
  if (saved.incomplete) return authError('ASSISTANT_SYNC_UPLOAD_INCOMPLETE', 409)
  return json(saved)
}

async function assistantSyncRequest(request, db, user, route, url) {
  const userId = user.id
  const primary = route.kind === 'profile' && route.assistantId === primaryAssistant
  if (route.kind === 'index') return json({ items: await listAssistantSync(db, userId) })
  if (route.operation || url.search) return assistantMemoryPageRequest(request, db, userId, route, url.searchParams)
  if (request.method === 'GET') {
    const saved = await loadAssistantSync(db, userId, route)
    if (primary && saved?.value) {
      saved.value.name = primaryName(messagingDisplayName(user))
      if (!supportsOutfits(request)) classicLook(saved.value)
    }
    if (route.kind === 'memory' && isAssistantMemoryManifest(saved?.value)) return authError('ASSISTANT_SYNC_PAGES_REQUIRED', 409)
    return saved ? json(saved) : authError('ASSISTANT_SYNC_NOT_FOUND', 404)
  }
  const body = await readJson(request, route.kind === 'profile' ? MAX_ASSISTANT_PROFILE_BYTES : MAX_LEGACY_ASSISTANT_MEMORY_REQUEST_BYTES)
  const { revision, value } = body
  requireRequest(Object.keys(body).length === 2 && isAssistantSyncRevision(revision))
  const snapshot = readAssistantSyncValue(route.kind, route.assistantId, value)
  requireRequest(snapshot !== undefined)
  if (primary) snapshot.name = primaryName(messagingDisplayName(user))
  if (primary && revision && snapshot.appearance && !supportsOutfits(request)) {
    // A settings-only save from an older device echoes the substitute.
    // The revision predicate in writeAssistantSync guards this read.
    const previous = (await loadAssistantSync(db, userId, route))?.value?.appearance?.outfit
    if (classicOutfits[previous - 6] === snapshot.appearance.outfit) snapshot.appearance.outfit = previous
  }
  const saved = await writeAssistantSync(db, userId, route, revision, snapshot)
  if (saved) return json(saved)
  if (route.kind === 'memory' && isAssistantMemoryManifest((await loadAssistantSync(db, userId, route))?.value))
    return authError('ASSISTANT_SYNC_PAGES_REQUIRED', 409)
  return authError('ASSISTANT_SYNC_CONFLICT', 409)
}

export async function handleMessaging(request, env, ctx) {
  const url = new URL(request.url)
  const path = url.pathname.startsWith(PREFIX + '/') ? url.pathname.slice(PREFIX.length) : ''
  const attachmentId = path.startsWith('/attachments/') ? path.slice('/attachments/'.length) : null
  const historyAttachmentId = path.startsWith('/history/attachments/') ? path.slice('/history/attachments/'.length) : null
  const avatarOwner = path.startsWith('/avatars/') ? path.slice('/avatars/'.length) : null
  const method = request.method
  const assistantSync = assistantSyncRoute(path)
  const cloudKnowledge = cloudKnowledgeRoute(path)
  const groupKnowledgeId = path.startsWith('/group-knowledge/') && isId(path.slice('/group-knowledge/'.length)) ? path.slice('/group-knowledge/'.length) : undefined
  const assistantSyncMethod = assistantSync && (!assistantSync.operation && (assistantSync.kind === 'index' || method === 'GET') ? 'GET' : 'PUT')
  const expectedMethod = (groupKnowledgeId ? 'POST' : undefined) ?? assistantSyncMethod ?? ({
    '/digital-office/desk': 'POST', '/digital-office/presence': 'POST', '/digital-office/messages': 'POST', '/digital-office/reply': 'POST',
    '/digital-office/notices': 'GET', '/digital-office/homes': 'GET', '/digital-office/build': 'POST', '/digital-office/guard': 'POST',
    '/digital-office/credits': 'POST', '/digital-office/upgrade': 'POST', '/digital-office/decor': 'POST', '/digital-office/floor': 'POST',
    '/digital-office/talks': method === 'GET' ? 'GET' : 'POST', '/digital-office/talks/read': 'POST',
    '/digital-office/talks/members': 'GET',
    '/directory': 'GET', '/contacts/lookup': 'POST', '/contacts/add': 'POST', '/contacts/assistant-chat': 'POST',
    '/rooms': 'POST', '/rooms/with-assistants': 'POST', '/rooms/manage': 'POST', '/rooms/invite-with-assistants': 'POST',
    '/rooms/assistant-reminders': method === 'GET' ? 'GET' : 'POST', '/rooms/assistant-typing': 'POST', '/inbox': 'GET', '/ack': 'POST',
    '/messages': 'POST', '/messages/merged': 'POST', '/messages/merged/nested': 'POST', '/messages/recall': 'POST',
    '/messages/react': 'POST', '/messages/reactions': 'POST',
    '/history': 'GET', '/history/import': 'POST', '/history/delete': 'POST', '/history/conversation/delete': 'POST'
  })[path]
  const avatarRequest = path === '/avatar' || isAccountId(avatarOwner)
  if (!expectedMethod && !cloudKnowledge && !avatarRequest && !isId(attachmentId) && !isId(historyAttachmentId)) return authError('NOT_FOUND', 404)
  if (cloudKnowledge && !cloudKnowledge.methods.includes(method)) return authError('METHOD_NOT_ALLOWED', 405)
  if (expectedMethod ? expectedMethod !== method : avatarRequest
    ? method !== 'GET' && (path !== '/avatar' || !['PUT', 'DELETE'].includes(method)) : !cloudKnowledge && !['GET', 'PUT'].includes(method)) {
    return authError('METHOD_NOT_ALLOWED', 405)
  }

  const db = env.ACCOUNTS_DB
  const bucket = env.MESSAGING_ATTACHMENTS
  if (!db || (!assistantSync && !bucket)) return authError('MESSAGING_SERVICE_UNAVAILABLE', 503)
  try {
    requireRequest(!url.search || path === '/history' || ((attachmentId || historyAttachmentId) && method === 'PUT') ||
      (path === '/digital-office/homes' && (url.search === '?mine=1' || /^\?org=[a-zA-Z0-9_-]{1,128}(?:&resident=[a-zA-Z0-9_-]{1,128}(?:&studio=1)?)?$/.test(url.search))) ||
      (path === '/digital-office/notices' && /^\?(?:before=[1-9]\d{0,15}|screen=1|media=[1-9]\d{0,15}-[1-9]\d{0,15}-\d)$/.test(url.search)) ||
      (cloudKnowledge && !cloudKnowledge.id && method === 'GET') ||
      (assistantSync?.kind === 'memory' && !assistantSync.operation && method === 'GET'))
    const user = await authenticate(request, env, assistantSync?.kind === 'profile' || ['/directory', '/digital-office/messages', '/messages', '/messages/merged', '/messages/merged/nested'].includes(path))
    if (!user) return authError('LOGIN_REQUIRED')
    if (cloudKnowledge) {
      if (method !== 'GET' && env.MESSAGING_WRITE_LIMITER) {
        const { success } = await env.MESSAGING_WRITE_LIMITER.limit({ key: `cloud-knowledge:${user.id}` })
        if (!success) return authError('MESSAGING_SERVICE_BUSY', 429)
      }
      return await handleCloudKnowledge(request, { db, bucket, owner: user.id, route: cloudKnowledge,
        search: url.searchParams, requireRequest, readBody, readJson, json })
    }
    if (avatarRequest) return await accountAvatar(request, db, user, avatarOwner ?? user.id, privateHeaders, env.MESSAGING_WRITE_LIMITER)
    if (path === '/digital-office/talks/read') {
      await markTalks(db, user.id, await readJson(request, 8192), requireRequest)
      return json({ ok: true })
    }
    if (path === '/digital-office/talks' || path === '/digital-office/talks/members') {
      if (method === 'POST' && env.MESSAGING_WRITE_LIMITER) {
        const { success } = await env.MESSAGING_WRITE_LIMITER.limit({ key: 'theater-booking:' + user.id })
        if (!success) return authError('MESSAGING_SERVICE_BUSY', 429)
      }
      return await schedule(db, request, user, method === 'GET' ? null : await readJson(request),
        { requireRequest, json, authError, isId, members: path.endsWith('/members') })
    }
    if (path === '/digital-office/build') {
      if (env.MESSAGING_WRITE_LIMITER) {
        const { success } = await env.MESSAGING_WRITE_LIMITER.limit({ key: 'town-build:' + user.id })
        if (!success) return authError('MESSAGING_SERVICE_BUSY', 429)
      }
      return await buildHome(db, user.id, await readJson(request, 1024), { requireRequest, json, authError })
    }
    if (path === '/digital-office/guard') {
      if (env.MESSAGING_WRITE_LIMITER) {
        const { success } = await env.MESSAGING_WRITE_LIMITER.limit({ key: 'town-guard:' + user.id })
        if (!success) return authError('MESSAGING_SERVICE_BUSY', 429)
      }
      return await townGuard(env, user, await readJson(request, 6144), { json, authError, requireRequest, isId, isAccountId })
    }
    if (path === '/digital-office/credits' || path === '/digital-office/upgrade' || path === '/digital-office/decor' || path === '/digital-office/floor') {
      if (env.MESSAGING_WRITE_LIMITER) {
        const { success } = await env.MESSAGING_WRITE_LIMITER.limit({ key:'town-points:'+user.id })
        if (!success) return authError('MESSAGING_SERVICE_BUSY',429)
      }
      if (path === '/digital-office/floor') return await furnishHome(db,user.id,await readJson(request,12288),{ requireRequest,json,authError })
      if (path === '/digital-office/decor') return await decorateHome(db,user.id,await readJson(request,1024),{ requireRequest,json,authError })
      return await townTransaction(db,user.id,path.endsWith('/credits'),await readJson(request,6144),
        { requireRequest, json, authError })
    }
    if (path === '/digital-office/homes') {
      const org = url.searchParams.get('org')
      const resident = url.search === '?mine=1' ? user.id : url.searchParams.get('resident')
      if (url.searchParams.has('studio')) {
        const room = await homeStudio(db, user.id, org, resident)
        return room ? json(room) : authError('FORBIDDEN', 403)
      }
      const homes = resident ? await studyShares(db,user.id,org,resident) : await townHomes(db,user.id,org)
      if (!homes) return authError('FORBIDDEN',403)
      if (resident) return json(homes)
      const [points,owned] = await Promise.all([wallet(db,user.id), homes.closet ? inventory(db,user.id) : []])
      if (homes.closet) homes.closet.owned = owned
      const own = homes.homes.find(h => h.mine)
      if (own) own.level = points.level
      // Compute the tag only after rechecking the caller's memberships,
      // visibility rules and private wallet. Only unchanged data can be reused.
      const payload = JSON.stringify({...homes, wallet:points})
      const etag = '"' + hash(payload) + '"'
      const headers = {...privateHeaders, etag}
      if (request.headers.get('if-none-match') === etag) return new Response(null,{status:304,headers})
      return new Response(payload,{headers:{...headers,'content-type':'application/json'}})
    }
    if (path === '/digital-office/notices') {
      if (url.searchParams.has('screen')) return json(await townPoster(db, user.id))
      if (url.searchParams.has('media')) {
        const ref = url.searchParams.get('media').split('-').map(Number)
        requireRequest(ref.every(Number.isSafeInteger))
        const poster = await townPoster(db, user.id, env.TOWN_MEDIA, ref)
        return poster ?? authError('NOTICE_MEDIA_NOT_FOUND', 404)
      }
      const before = Number(url.searchParams.get('before') ?? Number.MAX_SAFE_INTEGER)
      requireRequest(Number.isSafeInteger(before) && before > 0)
      return json(await townNotices(db, user.id, before))
    }
    if (path === '/digital-office/desk') {
      const body = await readJson(request, 512)
      const { deskId, revision, org, area, renew } = body
      requireRequest(Object.keys(body).length === (renew ? 5 : 4) && isAccountId(org) && isAccountId(area) &&
        (deskId === null || deskIds.includes(deskId)) && (renew === undefined || (renew === true && deskId !== null)) &&
        Number.isSafeInteger(revision) && revision >= 0 && revision < Number.MAX_SAFE_INTEGER)
      if (env.MESSAGING_WRITE_LIMITER) {
        const { success } = await env.MESSAGING_WRITE_LIMITER.limit({ key: `office-desk:${user.id}` })
        if (!success) return authError('MESSAGING_SERVICE_BUSY', 429)
      }
      const status = await setOfficeDesk(db, user.id, body)
      if (status === 'unavailable') return authError('MESSAGING_SERVICE_UNAVAILABLE', 503)
      if (status === 'denied') return authError('OFFICE_DESK_UNAVAILABLE', 403)
      if (status === 'stale') return authError('OFFICE_DESK_CHANGED', 409)
      return json({ ok: true })
    }
    if (path === '/digital-office/presence') {
      const body = await readJson(request, 512)
      const { venue, revision } = body
      requireRequest(Object.keys(body).length === 2 && isVenue(venue) &&
        Number.isSafeInteger(revision) && revision >= 0 && revision < Number.MAX_SAFE_INTEGER)
      if (env.MESSAGING_WRITE_LIMITER) {
        const { success } = await env.MESSAGING_WRITE_LIMITER.limit({ key: `office-presence:${user.id}` })
        if (!success) return authError('MESSAGING_SERVICE_BUSY', 429)
      }
      const theaterOrg = request.headers.get('x-ework-organization')
      requireRequest(theaterOrg === null || (venue === 'theater' && /^[\w-]{1,128}$/.test(theaterOrg)))
      const status = await setOfficePresence(db, user.id, venue, revision, theaterOrg)
      if (status === 'denied') return authError('OFFICE_VENUE_UNAVAILABLE', 403)
      if (status === 'stale') return authError('OFFICE_PRESENCE_CHANGED', 409)
      return json({ venue, revision: revision + 1 })
    }
    if (path === '/directory') {
      const directory = await readDirectory(db, user, !!env.HOSTED_GROUP_AI, supportsContactParticipation(request))
      if (request.headers.get('x-ework-digital-office') === '1') {
        const venue = request.headers.get('x-ework-digital-venue') ?? 'office'
        requireRequest(isVenue(venue))
        const theaterOrg = request.headers.get('x-ework-organization')
        if (!await applyOfficeDirectory(db, directory, venue, theaterOrg))
          return authError('OFFICE_VENUE_UNAVAILABLE', 403)
        const fullRoom = request.headers.get('x-ework-single-level') === '1' ||
          (venue === 'office' && request.headers.get('x-ework-fukai-single-floor') === '1')
        if (!fullRoom) legacyVenueSeats(directory.digitalOffice,venue,user.id)
        if (venue !== 'library' && request.headers.get('x-ework-digital-library') !== '1') {
          // Three-venue clients reject the whole roster on unknown enum values.
          // Their presence check only distinguishes "here" from "elsewhere".
          // Encode the latter using a different known venue on this wire only.
          // Seats, permissions and the stored location always use the real venue.
          const presence = directory.digitalOffice.presence
          presence.allowed = presence.allowed.filter(id => id !== 'library')
          if (presence.venue === 'library') presence.venue = venue === 'theater' ? 'mcdonalds' : 'theater'
        }
        directory.officeThreads = true
        directory.officeReplies = !!env.HOSTED_GROUP_AI
      } else if (request.headers.get('x-ework-talk-inbox') === '1') {
        // Optional reminders must not interrupt contacts or ordinary chats.
        directory.talks = await talkInbox(db, user.id).catch(() => {
          console.warn('Theater inbox temporarily unavailable')
          return []
        })
      }
      if (!supportsOutfits(request)) {
        directory.contactAssistants?.forEach(classicLook)
        directory.rooms.forEach(classicRoom)
      }
      return json({ ...directory, historySync: true, assistantSync: true, assistantMemoryPages: true, assistantAppearance: true, assistantVoice: true,
        ...(supportsOutfits(request) && { assistantOutfitCount: outfitCount }),
        ...(bucket && env.HOSTED_GROUP_AI && { assistantCloudSkills: true, assistantSkillCatalog: { native: nativeSkills, instructions: true } }),
        ...(bucket && env.HOSTED_GROUP_AI && { cloudKnowledge: true }) })
    }
    if (assistantSync) {
      if (method === 'PUT' && env.MESSAGING_WRITE_LIMITER) {
        const { success } = await env.MESSAGING_WRITE_LIMITER.limit({ key: `assistant-sync:${user.id}` })
        if (!success) return authError('MESSAGING_SERVICE_BUSY', 429)
      }
      return await assistantSyncRequest(request, db, user, assistantSync, url)
    }
    if (path === '/history' || path === '/history/import' || path === '/history/delete' || path === '/history/conversation/delete' || historyAttachmentId) {
      if (method !== 'GET' && env.MESSAGING_WRITE_LIMITER) {
        const { success } = await env.MESSAGING_WRITE_LIMITER.limit({ key: `history:${user.id}` })
        if (!success) return authError('MESSAGING_SERVICE_BUSY', 429)
      }
      return await historyRequest(request, db, bucket, user.id, path, url)
    }
    const actor = await getMembership(db, user.id)
    const contactRequest = path === '/contacts/lookup' || path === '/contacts/add'
    if (!actor && !contactRequest) return authError('MESSAGING_ORGANIZATION_REQUIRED', 403)
    if (groupKnowledgeId) {
      if (!env.HOSTED_GROUP_AI) return authError('CLOUD_KNOWLEDGE_NOT_AVAILABLE', 503)
      if (env.MESSAGING_WRITE_LIMITER) {
        const { success } = await env.MESSAGING_WRITE_LIMITER.limit({ key: `group-knowledge-relay:${user.id}` })
        if (!success) return authError('MESSAGING_SERVICE_BUSY', 429)
      }
      const { available, items } = await readJson(request, 16 * 1024)
      requireRequest(typeof available === 'boolean' && Array.isArray(items) && items.length <= 5 &&
        items.every(item => isName(item?.title) && typeof item.text === 'string' && item.text.length > 0 && item.text.length <= 480) &&
        (available || items.length === 0))
      if (available && !await answerGroupKnowledgeRequest(db, actor, groupKnowledgeId,
        items.map(({ title, text }) => ({ title, text })), Date.now())) return authError('CLOUD_KNOWLEDGE_NOT_FOUND', 404)
      if (available) await wakeHostedKnowledge(env, ctx)
      return json({ ok: true })
    }
    if (contactRequest && !env.MESSAGING_WRITE_LIMITER) return authError('MESSAGING_SERVICE_UNAVAILABLE', 503)
    if ((method === 'POST' && path !== '/ack' && path !== '/messages/reactions' || method === 'PUT') && env.MESSAGING_WRITE_LIMITER) {
      const key = contactRequest ? `contacts:${user.id}` : path === '/rooms/assistant-typing' ? `typing:${user.id}` : user.id
      const { success } = await env.MESSAGING_WRITE_LIMITER.limit({ key })
      if (!success) return authError('MESSAGING_SERVICE_BUSY', 429)
    }
    if (contactRequest) return await postContact(request, db, user, actor, path === '/contacts/add')
    switch (path) {
      case '/digital-office/reply': {
        const body = await readJson(request)
        const {id,ownerId,venue,mode,text} = body
        requireRequest(Object.keys(body).length === 5 && isId(id) && isAccountId(ownerId) &&
          ownerId !== user.id && isVenue(venue) && ['same','meeting','split'].includes(mode) &&
          typeof text === 'string' && text.trim().length > 0 && text.length <= MAX_TEXT_LENGTH)
        if (!env.HOSTED_GROUP_AI) return authError('MESSAGING_SERVICE_UNAVAILABLE', 503)
        const answer = await officeReply(env,user,body,request.headers.get('x-ework-organization'))
        return answer ? json({id,text:answer}) : authError('OFFICE_SPEAKER_UNAVAILABLE', 403)
      }
      case '/contacts/assistant-chat': {
        const { ownerId } = await readJson(request, 1024)
        requireRequest(isAccountId(ownerId) && ownerId !== user.id)
        const room = env.HOSTED_GROUP_AI && await openContactAssistant(db, actor, ownerId, Date.now(), supportsContactParticipation(request))
        if (!supportsOutfits(request)) classicRoom(room)
        return room ? json({ room }) : authError('CONTACT_ASSISTANT_UNAVAILABLE', 403)
      }
      case '/rooms':
      case '/rooms/with-assistants':
        return await postRoom(request, db, user, actor, path === '/rooms/with-assistants')
      case '/rooms/manage':
      case '/rooms/invite-with-assistants':
        return await postRoomManagement(request, db, actor, path === '/rooms/invite-with-assistants')
      case '/rooms/assistant-reminders': {
        const result = await groupReminderRequest(db, actor, method === 'GET' ? { action: 'list' } : await readJson(request), Date.now())
        return result.error ? authError(result.error, result.status) : json(result)
      }
      case '/rooms/assistant-typing': {
        const { roomId, assistantId, messageId, active } = await readJson(request)
        requireRequest(isId(roomId) && isAssistantId(assistantId) && isId(messageId) && typeof active === 'boolean')
        return await setAssistantTyping(db, actor, { roomId, assistantId, messageId, active }, Date.now())
          ? json({ ok: true }) : authError('MESSAGE_TARGET_UNAVAILABLE', 403)
      }
      case '/digital-office/messages':
      case '/messages':
      case '/messages/merged':
      case '/messages/merged/nested':
        return await postMessage(request, db, user, actor, path, env, ctx)
      case '/messages/recall': {
        const { id } = await readJson(request)
        requireRequest(isId(id))
        return await recallMessage(db, actor, id, Date.now()) ? json({ ok: true }) : authError('MESSAGE_RECALL_UNAVAILABLE', 404)
      }
      case '/messages/react': {
        const { messageId, emoji, active } = await readJson(request)
        requireRequest(isId(messageId) && isMessagingEmoji(emoji) && typeof active === 'boolean')
        const reactions = await setMessageReaction(db, actor, messageId, emoji, active, Date.now(), MESSAGING_REACTION_LIMIT)
        if (!reactions) return authError('MESSAGE_REACTION_UNAVAILABLE', 404)
        if (active && !reactions.some(item => item.emoji === emoji && item.userId === user.id))
          return authError('MESSAGE_REACTION_LIMIT', 409)
        return json({ reactions })
      }
      case '/messages/reactions': {
        const { messageIds } = await readJson(request)
        return json({ messages: await readMessageReactions(db, actor, readIds(messageIds, isId, MESSAGING_REACTION_BATCH), Date.now()) })
      }
      case '/inbox': {
        const now = Date.now()
        const visibleRoom = request.headers.get('x-ework-im-visible-room')
        requireRequest(visibleRoom === null || isId(visibleRoom))
        const relay = supportsGroupKnowledgeRelay(request)
        const [messages, recalls, assistantTyping, knowledgeRequests] = await Promise.all([readInbox(db, actor, now), readRecalls(db, actor, now),
          visibleRoom ? readAssistantTyping(db, actor, visibleRoom, now) : undefined,
          relay && env.HOSTED_GROUP_AI ? readGroupKnowledgeRequests(db, actor, now) : undefined])
        return inboxResponse(messages, recalls, assistantTyping, knowledgeRequests, relay, supportsGroupContinuation(request))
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
  queue(_batch, env) {
    return runHostedKnowledge(env)
  },
  scheduled(controller, env, ctx) {
    const now = Date.now()
    if (controller.cron === '*/5 * * * *') ctx.waitUntil(Promise.all([
      removeExpired(env.ACCOUNTS_DB, env.MESSAGING_ATTACHMENTS, now),
      pruneExpiredAssistantMemoryUploads(env.ACCOUNTS_DB, now),
      pruneCloudKnowledge(env.ACCOUNTS_DB, env.MESSAGING_ATTACHMENTS, now)
    ]))
    else ctx.waitUntil(Promise.all([sendDueGroupReminders(env.ACCOUNTS_DB, now), runHostedKnowledge(env)]))
  }
}
