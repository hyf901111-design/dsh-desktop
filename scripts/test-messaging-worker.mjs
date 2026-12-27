import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { crc32, deflateSync } from 'node:zlib'
import { build } from 'esbuild'
import { Miniflare, convertV4MiniflareOptions } from 'miniflare'
import { hash } from '../services/accounts/auth.js'
import { sendDueGroupReminders } from '../services/messaging/group-reminders.js'
import { removeExpired } from '../services/messaging/repository.js'

// Allow the multi-room deletion cases in this shared fixture. The limit test
// below still exhausts exactly this budget using a separate contact key.
const testWriteLimit = 80
const { outputFiles: [bundle] } = await build({
  entryPoints: ['services/messaging/worker.js'], bundle: true, write: false, format: 'esm',
  platform: 'neutral', external: ['node:*']
})
const mf = new Miniflare(convertV4MiniflareOptions({
  workers: [{
    modules: true, script: bundle.text, compatibilityDate: '2026-08-27',
    compatibilityFlags: ['nodejs_compat'],
    d1Databases: { ACCOUNTS_DB: 'messaging-test' },
    r2Buckets: ['MESSAGING_ATTACHMENTS'],
    ratelimits: { MESSAGING_WRITE_LIMITER: { namespace_id: '2026120501', simple: { limit: testWriteLimit, period: 60 } } }
  }]
}))

const accounts = ['alice', 'bob', 'carla', 'dave', 'outsider', 'unassigned', 'disabled', 'neighbor']
const tokens = Object.fromEntries(accounts.map((user, index) => [user, String(index + 1).repeat(64)]))
const request = (path, user, options = {}) =>
  mf.dispatchFetch('https://local.test/v1/messaging' + path, {
    ...options,
    headers: { ...(user ? { authorization: 'Bearer ' + tokens[user] } : {}), ...options.headers }
  })

const post = (path, user, body) => request(path, user, {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body)
})
const expectJson = async (response, status = 200) => {
  if (response.status !== status)
    assert.equal(response.status, status, response.headers.get('content-type') === 'image/png' ? 'Unexpected avatar image' : await response.text())
  const body = await response.json()
  return body
}
const getDirectory = async user => expectJson(await request('/directory', user))
const inbox = async user => (await expectJson(await request('/inbox', user))).messages
const ack = async (user, ...ids) => expectJson(await post('/ack', user, { ids }))
const raw = (id, name, bytes, user = 'alice') => request('/attachments/' + id + '?name=' + encodeURIComponent(name), user, {
  method: 'PUT', headers: { 'content-type': 'text/plain' }, body: bytes
})
const put = async (...args) => (await expectJson(await raw(...args))).attachment
const error = async (response, status, code) => assert.deepEqual(await expectJson(await response, status), { error: { code } })
const send = (user, body) => post('/messages', user, body)
const sendMerged = (user, body) => post('/messages/merged', user, body)
const sendNested = (user, body) => post('/messages/merged/nested', user, body)
const manage = (user, id, operation, fields = {}) => post('/rooms/manage', user, { id, operation, ...fields })
const count = async (db, table) => (await db.prepare('SELECT COUNT(*) AS n FROM ' + table).first()).n
function avatarPng(shade) {
  const chunk = (name, bytes) => {
    const length = Buffer.alloc(4)
    length.writeUInt32BE(bytes.length)
    const body = Buffer.concat([Buffer.from(name), bytes])
    const crc = Buffer.alloc(4)
    crc.writeUInt32BE(crc32(body))
    return Buffer.concat([length, body, crc])
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(256)
  header.writeUInt32BE(256, 4)
  header[8] = 8
  const row = Buffer.alloc(257, shade)
  row[0] = 0
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.concat(Array(256).fill(row)))), chunk('IEND', Buffer.alloc(0))])
}

try {
  const db = await mf.getD1Database('ACCOUNTS_DB')
  const bucket = await mf.getR2Bucket('MESSAGING_ATTACHMENTS')
  const applyMigration = async filename => {
    const migration = await readFile('services/accounts/migrations/' + filename, 'utf8')
    await db.exec(migration.replaceAll('\n', ' '))
  }
  for (const filename of [
    '0001_accounts.sql', '0002_research_boards.sql', '0010_yigoutong.sql', '0011_user_display_name.sql',
    '0012_yigoutong_external_contacts.sql'
  ]) {
    await applyMigration(filename)
  }
  const now = Date.now()
  const unixNow = Math.floor(now / 1000)
  const invite = hash('synthetic-test-invite')
  await db.prepare('INSERT INTO invites(hash,expires_at,max_uses) VALUES(?,?,?)')
    .bind(invite, unixNow + 3600, accounts.length).run()
  for (const user of accounts) {
    await db.prepare('INSERT INTO users (id,username,password_hash,created_at,invite_hash,disabled) VALUES (?,?,?,?,?,?)')
      .bind(user, user, 'test-only', unixNow, invite, Number(user === 'disabled')).run()
    await db.prepare('INSERT INTO sessions (hash,user_id,expires_at) VALUES (?,?,?)')
      .bind(hash(tokens[user]), user, unixNow + 3600).run()
    await db.prepare('UPDATE research_public_ids SET public_id=? WHERE user_id=?')
      .bind(String(accounts.indexOf(user) + 1).padStart(10, '0'), user).run()
  }
  await db.prepare("INSERT INTO yigoutong_organizations VALUES ('A','同一组织',?1,?1),('B','其他组织',?1,?1),('C','新组织',?1,?1)")
    .bind(now).run()
  const addMember = (user, org, createdAt = now) => db.prepare(`
    INSERT INTO yigoutong_organization_members (user_id, organization_id, created_at) VALUES (?, ?, ?)
  `).bind(user, org, createdAt).run()
  for (const [index, user] of ['disabled', 'dave', 'alice', 'bob', 'carla'].entries()) await addMember(user, 'A', now + index)
  await addMember('outsider', 'B')
  await addMember('neighbor', 'B')

  const legacyRoomId = randomUUID()
  await db.prepare(`
    INSERT INTO yigoutong_rooms (id, organization_id, name, created_at, creation_id) VALUES (?, 'A', '历史群聊', ?, ?)
  `).bind(legacyRoomId, now, randomUUID()).run()
  await db.prepare(`
    INSERT INTO yigoutong_room_members (room_id, membership_id)
    SELECT ?, membership_id FROM yigoutong_organization_members WHERE user_id IN ('carla', 'dave', 'disabled')
  `).bind(legacyRoomId).run()
  await applyMigration('0013_yigoutong_room_management.sql')
  await applyMigration('0014_yigoutong_cross_org_rooms.sql')
  await applyMigration('0015_yigoutong_message_recall.sql')
  await applyMigration('0016_yigoutong_multiple_organizations.sql')
  await applyMigration('0017_yigoutong_personal_contacts.sql')
  await applyMigration('0019_yigoutong_account_avatars.sql')
  await applyMigration('0020_yigoutong_group_assistants.sql')
  await applyMigration('0021_yigoutong_assistant_typing.sql')
  await applyMigration('0022_yigoutong_reactions.sql')
  await applyMigration('0023_yigoutong_group_reminders.sql')
  await applyMigration('0024_yigoutong_room_join_notices.sql')
  await applyMigration('0025_yigoutong_account_history.sql')
  await applyMigration('0026_yigoutong_assistant_sync.sql')
  await applyMigration('0027_yigoutong_assistant_memory_pages.sql')
  await applyMigration('0029_cloud_knowledge.sql')
  await applyMigration('0030_group_knowledge_tasks.sql')
  await applyMigration('0031_group_collaboration.sql')
  await applyMigration('0032_yigoutong_contact_assistants.sql')
  await applyMigration('0034_group_correction_round.sql')
  await applyMigration('0035_remove_deleted_group_assistants.sql')
  await applyMigration('0036_group_assistant_departures.sql')
  const legacyChat = randomUUID()
  await db.prepare("INSERT INTO yigoutong_rooms (id,organization_id,name,created_at,creation_id) VALUES (?1,'A','旧私聊',?2,?1)")
    .bind(legacyChat,now).run()
  await db.prepare(`INSERT INTO yigoutong_contact_assistant_rooms
    SELECT ?, membership_id, 'bob' FROM yigoutong_organization_members WHERE user_id='alice'`).bind(legacyChat).run()
  await applyMigration('0037_contact_assistant_participation.sql')
  assert.equal((await db.prepare('SELECT shared FROM yigoutong_contact_assistant_rooms WHERE room_id=?').bind(legacyChat).first()).shared, 0)
  await assert.rejects(db.prepare(`INSERT INTO yigoutong_room_members
    SELECT ?, membership_id FROM yigoutong_organization_members WHERE user_id='bob'`).bind(legacyChat).run(), /Private assistant conversation/)
  await db.prepare('DELETE FROM yigoutong_rooms WHERE id=?').bind(legacyChat).run()
  const roomHistory = process.argv.includes('--room-history')
  if (!roomHistory) await applyMigration('0028_yigoutong_room_history.sql')
  if (roomHistory) {
    const archive = async user => (await expectJson(await request('/history?after=0', user))).items
    const file = await put(randomUUID(), '群历史附件.txt', '入群前的附件', 'dave')
    const first = (await expectJson(await send('dave', {
      id: randomUUID(), roomId: legacyRoomId, text: '入群前的旧消息', attachments: [file]
    }))).message
    const withdrawn = (await expectJson(await send('dave', {
      id: randomUUID(), roomId: legacyRoomId, text: '已撤回的内容'
    }))).message
    await expectJson(await post('/messages/recall', 'dave', { id: withdrawn.id }))
    await expectJson(await manage('dave', legacyRoomId, 'invite', { memberIds: ['alice'] }))
    assert.ok(!(await archive('alice')).some(item => item.id === first.id))
    await expectJson(await post('/history/conversation/delete', 'carla', {
      conversationId: 'group:' + legacyRoomId, before: Date.now()
    }))
    await applyMigration('0028_yigoutong_room_history.sql')
    assert.deepEqual((await archive('alice')).find(item => item.id === first.id)?.message, first)
    const recalled = (await archive('alice')).find(item => item.id === withdrawn.id)?.message
    assert.equal(recalled?.recalled, true)
    assert.equal(recalled?.text, '')
    assert.ok(!(await archive('carla')).some(item => item.id === first.id))
    await expectJson(await post('/history/delete', 'alice', { ids: [first.id] }))
    await expectJson(await post('/history/delete', 'dave', { ids: [first.id] }))
    await removeExpired(db, bucket, Date.now() + 9 * 86400_000)
    await expectJson(await manage('dave', legacyRoomId, 'invite', { memberIds: ['bob'] }))
    assert.deepEqual((await archive('bob')).find(item => item.id === first.id)?.message, first)
    const response = await request('/history/attachments/' + file.id, 'bob')
    assert.equal(response.status, 200)
    assert.equal(await response.text(), '入群前的附件')
    assert.deepEqual(await inbox('bob'), [])
    assert.ok((await archive('alice')).find(item => item.id === first.id)?.deleted)
    await expectJson(await manage('dave', legacyRoomId, 'remove', { memberId: 'bob' }))
    assert.ok(!(await archive('bob')).some(item => item.id === first.id))
    await error(request('/history/attachments/' + file.id, 'bob'), 404, 'ATTACHMENT_NOT_FOUND')
    console.log('Group history passed migration backfill, late join, retention, deletion, recall and access revocation.')
  } else if (process.argv.includes('--history')) {
    const snapshot = async (user, after = 0) => expectJson(await request('/history?after=' + after, user))
    await error(request('/history?after=0'), 401, 'LOGIN_REQUIRED')
    const bytes = Buffer.from('跨设备恢复的附件')
    const file = await put(randomUUID(), 'history.txt', bytes)
    const id = randomUUID()
    const sent = (await expectJson(await send('alice', { id, recipientId: 'bob', text: '跨设备历史', attachments: [file] }))).message
    await ack('bob', id)
    assert.deepEqual(await inbox('bob'), [])
    const first = (await snapshot('bob')).items[0]
    assert.deepEqual(first.message, sent)
    assert.deepEqual((await snapshot('alice')).items[0].message, sent)
    assert.deepEqual((await snapshot('carla')).items, [])
    assert.deepEqual(Buffer.from(await (await request('/history/attachments/' + file.id, 'bob')).arrayBuffer()), bytes)
    await error(request('/history/attachments/' + file.id, 'carla'), 404, 'ATTACHMENT_NOT_FOUND')

    await expectJson(await post('/messages/recall', 'alice', { id }))
    // Older recall triggers left hosted assignment metadata behind after clearing mentions.
    await db.prepare("UPDATE yigoutong_history_messages SET payload=json_set(payload,'$.groupKnowledgeAssignments',json_array(?)) WHERE id=?")
      .bind('assistant-' + randomUUID(), id).run()
    const recalled = (await snapshot('bob', first.seq)).items[0]
    assert.equal(recalled.message.groupKnowledgeAssignments, undefined)
    assert.equal(recalled.message.recalled, true)
    assert.equal(recalled.message.text, '')
    assert.deepEqual(recalled.message.attachments, [])
    await error(request('/history/attachments/' + file.id, 'bob'), 404, 'ATTACHMENT_NOT_FOUND')

    const legacyId = randomUUID()
    const legacy = { id: legacyId, senderId: 'alice', senderName: 'Alice', recipientId: 'bob', createdAt: now,
      text: '原设备记录', mentions: [], attachments: [{ ...file, id: randomUUID() }], conversationId: 'direct:alice' }
    const legacyAttachment = '/history/attachments/' + legacy.attachments[0].id
    assert.deepEqual(await expectJson(await post('/history/import', 'bob', { message: legacy, title: 'Alice' })),
      { attachments: [legacy.attachments[0].id] })
    const legacyUpload = legacyAttachment + '?messageId=' + legacyId
    const uploadOptions = { method: 'PUT', body: bytes, headers: { 'content-type': 'text/plain' } }
    await error(request(legacyUpload, 'carla', uploadOptions), 409, 'ATTACHMENT_UNAVAILABLE')
    await expectJson(await request(legacyUpload, 'bob', uploadOptions))
    assert.deepEqual(await expectJson(await post('/history/import', 'bob', { message: legacy, title: 'Alice' })), { attachments: [] })
    assert.deepEqual(Buffer.from(await (await request(legacyAttachment, 'bob')).arrayBuffer()), bytes)
    await error(request(legacyAttachment, 'alice'), 404, 'ATTACHMENT_NOT_FOUND')
    await expectJson(await post('/history/import', 'bob', { message: legacy, title: 'Alice' }))
    assert.equal((await snapshot('bob')).items.filter(item => item.id === legacyId).length, 1)
    assert.equal((await snapshot('alice')).items.some(item => item.id === legacyId), false)
    await error(post('/history/import', 'carla', { message: legacy, title: 'Alice' }), 400, 'INVALID_REQUEST')
    await expectJson(await post('/history/delete', 'bob', { ids: [legacyId] }))
    await expectJson(await post('/history/import', 'bob', { message: legacy, title: 'Alice' }))
    assert.equal((await snapshot('bob')).items.find(item => item.id === legacyId).deleted, true)
    await error(request(legacyAttachment, 'bob'), 404, 'ATTACHMENT_NOT_FOUND')
    await removeExpired(db, bucket, Date.now() + 2 * 86_400_000)
    assert.equal((await bucket.list({ prefix: 'history/' })).objects.length, 0)

    const deletedFile = await put(randomUUID(), '整段删除.txt', bytes)
    const older = (await expectJson(await send('alice', {
      id: randomUUID(), recipientId: 'bob', text: '只在云端的旧消息', attachments: [deletedFile]
    }))).message
    const brother = (await expectJson(await send('alice', { id: randomUUID(), recipientId: 'bob', text: '旧设备缓存' }))).message
    const beforeDelete = (await snapshot('bob')).items.at(-1).seq
    const before = Date.now()
    await expectJson(await post('/history/conversation/delete', 'bob', { conversationId: 'direct:alice', before }))
    assert.deepEqual((await snapshot('bob', beforeDelete)).items.map(({ conversationId, before }) => ({ conversationId, before })),
      [{ conversationId: 'direct:alice', before }])
    assert.equal((await snapshot('bob')).items.some(item => item.id === older.id || item.id === brother.id), false)
    assert.equal((await snapshot('alice')).items.some(item => item.id === older.id), true)
    assert.equal((await inbox('bob')).some(item => item.id === older.id), false)
    await error(request('/history/attachments/' + deletedFile.id, 'bob'), 404, 'ATTACHMENT_NOT_FOUND')
    await error(request('/attachments/' + deletedFile.id, 'bob'), 404, 'ATTACHMENT_NOT_FOUND')
    assert.equal((await request('/history/attachments/' + deletedFile.id, 'alice')).status, 200)
    const staleId = randomUUID()
    await expectJson(await post('/history/import', 'bob', {
      message: { ...legacy, id: staleId, attachments: [] }, title: 'Alice'
    }))
    assert.equal((await snapshot('bob')).items.some(item => item.id === staleId), false)
    const fresh = (await expectJson(await send('alice', { id: randomUUID(), recipientId: 'bob', text: '删除后重新发出的消息' }))).message
    await expectJson(await post('/history/conversation/delete', 'bob', { conversationId: 'direct:alice', before }))
    assert.equal((await snapshot('bob')).items.some(item => item.id === fresh.id), true)

    const roomMessage = (await expectJson(await send('dave', { id: randomUUID(), roomId: legacyRoomId, text: '群历史' }))).message
    assert.equal((await snapshot('carla')).items.some(item => item.id === roomMessage.id), true)
    assert.equal((await snapshot('outsider')).items.some(item => item.id === roomMessage.id), false)
    await expectJson(await manage('dave', legacyRoomId, 'remove', { memberId: 'carla' }))
    assert.equal((await snapshot('carla')).items.some(item => item.id === roomMessage.id), false)
    console.log('Messaging history: delivery, account and group isolation, recall, attachment recovery, legacy import and whole-conversation deletion passed.')
  } else {
  const legacyOwner = await db.prepare(`
    SELECT member.user_id FROM yigoutong_rooms room
    JOIN yigoutong_organization_members member ON member.membership_id = room.owner_membership_id
    WHERE room.id = ?
  `).bind(legacyRoomId).first()
  assert.equal(legacyOwner.user_id, 'dave')
  assert.deepEqual((await getDirectory('carla')).rooms, [
    { id: legacyRoomId, name: '历史群聊', memberIds: ['carla', 'dave'], ownerId: 'dave' }
  ])
  assert.deepEqual(await expectJson(await manage('dave', legacyRoomId, 'leave')), { room: null })
  assert.equal((await getDirectory('carla')).rooms[0].ownerId, 'carla')
  assert.deepEqual(await expectJson(await manage('carla', legacyRoomId, 'leave')), { room: null })

  await error(request('/directory'), 401, 'LOGIN_REQUIRED')
  await error(request('/inbox', 'disabled'), 401, 'LOGIN_REQUIRED')
  await error(request('/inbox', 'unassigned'), 403, 'MESSAGING_ORGANIZATION_REQUIRED')
  assert.deepEqual(await getDirectory('unassigned'), {
    self: { id: 'unassigned', name: 'unassigned' }, organization: null, contacts: [], externalContacts: [], rooms: [],
    historySync: true, assistantSync: true, assistantMemoryPages: true, assistantAppearance: true, assistantVoice: true
  })
  const directory = await getDirectory('alice')
  assert.deepEqual(directory.organization, { id: 'A', name: '同一组织' })
  assert.deepEqual(directory.contacts.map(contact => contact.id), ['bob', 'carla', 'dave'])
  const uploadAvatar = (user, bytes, headers = {}) => request('/avatar', user, {
    method: 'PUT', headers: { 'content-type': 'image/png', ...headers }, body: bytes
  })
  const firstPortrait = avatarPng(70), nextPortrait = avatarPng(180)
  await error(uploadAvatar('alice', Buffer.from('invalid PNG')), 400, 'INVALID_AVATAR')
  assert.equal((await uploadAvatar('alice', firstPortrait)).status, 204)
  assert.equal((await getDirectory('bob')).contacts.find(contact => contact.id === 'alice').avatarRevision, hash(firstPortrait))
  const remotePortrait = await request('/avatars/alice', 'bob')
  assert.equal(remotePortrait.status, 200)
  assert.equal(remotePortrait.headers.get('etag'), '"' + hash(firstPortrait) + '"')
  assert.equal(remotePortrait.headers.get('cache-control'), 'no-store')
  assert.deepEqual(Buffer.from(await remotePortrait.arrayBuffer()), firstPortrait)
  await error(request('/avatars/alice'), 401, 'LOGIN_REQUIRED')
  await error(request('/avatars/alice', 'outsider'), 404, 'AVATAR_NOT_FOUND')
  await error(request('/avatars/alice', 'bob', { method: 'DELETE' }), 405, 'METHOD_NOT_ALLOWED')
  assert.equal((await uploadAvatar('alice', nextPortrait)).status, 204)
  assert.equal((await getDirectory('bob')).contacts.find(contact => contact.id === 'alice').avatarRevision, hash(nextPortrait))
  assert.deepEqual(Buffer.from(await (await request('/avatars/alice', 'bob')).arrayBuffer()), nextPortrait)
  await error(uploadAvatar('alice', firstPortrait, { 'if-none-match': '*' }), 412, 'AVATAR_ALREADY_CONFIGURED')
  assert.equal((await request('/avatar', 'alice', { method: 'DELETE' })).status, 204)
  assert.equal((await request('/avatar', 'alice')).status, 204)
  assert.equal((await getDirectory('bob')).contacts.find(contact => contact.id === 'alice').avatarRevision, undefined)
  await error(request('/avatars/alice', 'bob'), 404, 'AVATAR_NOT_FOUND')
  await error(uploadAvatar('alice', firstPortrait, { 'if-none-match': '*' }), 412, 'AVATAR_ALREADY_CONFIGURED')
  const lookup = (user, publicId) => post('/contacts/lookup', user, { publicId })
  const addContact = (user, publicId, contactId) => post('/contacts/add', user, { publicId, contactId })
  const externalMatch = {
    contact: { id: 'outsider', name: 'outsider' }, organizationId: 'A', external: true, added: false
  }
  assert.deepEqual(await expectJson(await lookup('alice', '0000000005')), externalMatch)
  assert.deepEqual((await getDirectory('alice')).externalContacts, [])
  await error(lookup(undefined, '0000000002'), 401, 'LOGIN_REQUIRED')
  const personalMatch = { contact: { id: 'bob', name: 'bob' }, organizationId: null, external: false, added: false }
  assert.deepEqual(await expectJson(await lookup('unassigned', '0000000002')), personalMatch)
  await error(addContact('unassigned', '0000000002', 'alice'), 404, 'MESSAGING_CONTACT_UNAVAILABLE')
  await error(addContact('unassigned', '0000000006', 'unassigned'), 409, 'MESSAGING_CONTACT_SELF')
  await error(lookup('unassigned', '0000000007'), 404, 'MESSAGING_CONTACT_UNAVAILABLE')
  assert.deepEqual(await expectJson(await addContact('unassigned', '0000000002', 'bob')), { ...personalMatch, added: true })
  assert.deepEqual(await expectJson(await addContact('unassigned', '0000000002', 'bob')), { ...personalMatch, added: true })
  assert.deepEqual((await getDirectory('unassigned')).personalContacts, [personalMatch.contact])
  assert.equal((await getDirectory('bob')).personalContacts, undefined)
  await error(send('unassigned', { id: randomUUID(), recipientId: 'bob', text: '个人联系人测试' }), 403, 'MESSAGING_ORGANIZATION_REQUIRED')
  await error(lookup('alice', 'bob'), 400, 'INVALID_PUBLIC_ID')
  const sameOrgMatch = { contact: { id: 'bob', name: 'bob' }, organizationId: 'A', external: false, added: false }
  assert.deepEqual(await expectJson(await lookup('alice', '0000000002')), sameOrgMatch)
  assert.deepEqual(await expectJson(await addContact('alice', '0000000002', 'bob')), sameOrgMatch)
  await error(lookup('alice', '0000000001'), 409, 'MESSAGING_CONTACT_SELF')
  await error(addContact('alice', '0000000001', 'alice'), 409, 'MESSAGING_CONTACT_SELF')
  await error(addContact('alice', '0000000005'), 400, 'INVALID_REQUEST')
  await error(addContact('alice', '0000000005', 'bob'), 404, 'MESSAGING_CONTACT_UNAVAILABLE')
  await error(addContact('disabled', '0000000001', 'alice'), 401, 'LOGIN_REQUIRED')
  for (const [publicId, contactId] of [['0000000006', 'unassigned'], ['0000000007', 'disabled'], ['9999999999', 'outsider']]) {
    await error(lookup('alice', publicId), 404, 'MESSAGING_CONTACT_UNAVAILABLE')
    await error(addContact('alice', publicId, contactId), 404, 'MESSAGING_CONTACT_UNAVAILABLE')
  }
  assert.equal(await count(db, 'yigoutong_external_contacts'), 0)

  const roomInput = { id: randomUUID(), name: '设计评审', memberIds: ['bob', 'carla', 'alice', 'bob'] }
  const room = (await expectJson(await post('/rooms', 'alice', roomInput), 201)).room
  await error(manage('bob', room.id, 'rename', { name: '非群主改名' }),
    403, 'ROOM_MANAGEMENT_FORBIDDEN')
  assert.deepEqual(room, { id: roomInput.id, name: roomInput.name, memberIds: ['alice', 'bob', 'carla'], ownerId: 'alice' })
  assert.deepEqual(await expectJson(await post('/rooms', 'alice', roomInput)), { room })
  assert.deepEqual((await expectJson(await request('/directory', 'bob'))).rooms, [room])
  assert.deepEqual((await expectJson(await request('/directory', 'dave'))).rooms, [])
  await error(post('/rooms', 'alice', { ...roomInput, name: '不同名称' }), 409, 'ROOM_ID_CONFLICT')

  const externalMessage = { id: randomUUID(), text: '跨组织消息', recipientId: 'outsider' }
  await error(send('alice', externalMessage), 403, 'MESSAGE_TARGET_UNAVAILABLE')
  await error(send('outsider', { id: randomUUID(), text: '查找不授权私聊', recipientId: 'alice' }),
    403, 'MESSAGE_TARGET_UNAVAILABLE')
  const confirmedMatch = { ...externalMatch, added: true }
  const concurrentAdds = await Promise.all(Array.from({ length: 3 }, () =>
    addContact('alice', '0000000005', 'outsider').then(response => expectJson(response))))
  assert.deepEqual(concurrentAdds, [confirmedMatch, confirmedMatch, confirmedMatch])
  assert.deepEqual(await expectJson(await lookup('alice', '0000000005')), confirmedMatch)
  assert.deepEqual(await expectJson(await lookup('outsider', '0000000001')), {
    contact: { id: 'alice', name: 'alice' }, organizationId: 'B', external: true, added: false
  })
  assert.deepEqual(await getDirectory('alice'), {
    ...directory,
    externalContacts: [{ id: 'outsider', name: 'outsider', added: true }],
    rooms: [room]
  })
  assert.deepEqual(await getDirectory('outsider'), {
    self: { id: 'outsider', name: 'outsider' }, organization: { id: 'B', name: '其他组织' },
    contacts: [{ id: 'neighbor', name: 'neighbor' }], externalContacts: [{ id: 'alice', name: 'alice', added: false }],
    rooms: [], historySync: true, assistantSync: true, assistantMemoryPages: true, assistantAppearance: true, assistantVoice: true
  })
  assert.deepEqual((await getDirectory('neighbor')).externalContacts, [])
  await error(send('neighbor', { id: randomUUID(), text: '同组织联系人不可传递授权', recipientId: 'alice' }),
    403, 'MESSAGE_TARGET_UNAVAILABLE')
  await error(post('/rooms', 'outsider', { name: '尚未添加对方', memberIds: ['alice'] }), 403, 'ROOM_MEMBERS_UNAVAILABLE')
  await error(post('/rooms', 'alice', { name: '无联系人关系', memberIds: ['neighbor'] }), 403, 'ROOM_MEMBERS_UNAVAILABLE')
  await error(manage('alice', room.id, 'invite', { memberIds: ['dave', 'neighbor'] }), 403, 'ROOM_MEMBERS_UNAVAILABLE')
  await error(manage('outsider', room.id, 'rename', { name: '跨组织群改名' }), 404, 'ROOM_NOT_FOUND')
  assert.deepEqual((await getDirectory('alice')).rooms, [room])
  await error(send('outsider', { id: randomUUID(), text: '跨组织群组投递', roomId: room.id }), 403, 'MESSAGE_TARGET_UNAVAILABLE')
  await error(send('alice', { id: randomUUID(), text: '群内提到跨组织联系人', roomId: room.id, mentions: ['outsider'] }),
    403, 'MESSAGE_TARGET_UNAVAILABLE')

  const crossInput = { id: randomUUID(), name: '跨组织项目群', memberIds: ['bob', 'outsider'] }
  const cross = (await expectJson(await post('/rooms', 'alice', crossInput), 201)).room
  assert.deepEqual(cross.externalMembers, [{ id: 'outsider', name: 'outsider' }])
  assert.deepEqual(await expectJson(await post('/rooms', 'alice', crossInput)), { room: cross })
  assert.deepEqual((await getDirectory('outsider')).rooms, [{
    id: cross.id, name: cross.name, ownerId: 'alice', memberIds: ['alice', 'bob', 'outsider'],
    externalMembers: [{ id: 'alice', name: 'alice' }, { id: 'bob', name: 'bob' }]
  }])
  const setDisplayName = (id, name) => db.prepare('UPDATE users SET display_name=? WHERE id=?').bind(name, id).run()
  await setDisplayName('alice', '林知夏')
  await setDisplayName('outsider', '周宁')
  assert.equal((await getDirectory('alice')).self.name, '林知夏')
  assert.equal((await getDirectory('bob')).contacts.find(person => person.id === 'alice').name, '林知夏')
  assert.equal((await getDirectory('alice')).externalContacts.find(person => person.id === 'outsider').name, '周宁')
  assert.equal((await getDirectory('outsider')).rooms[0].externalMembers.find(person => person.id === 'alice').name, '林知夏')
  assert.equal((await expectJson(await lookup('alice', '0000000005'))).contact.name, '周宁')
  const namedInput = { id: randomUUID(), recipientId: 'alice', text: '显示名称同步验收' }
  const named = (await expectJson(await send('outsider', namedInput))).message
  assert.equal(named.senderName, '周宁')
  await setDisplayName('outsider', '周老师')
  const renamedRetry = (await expectJson(await send('outsider', namedInput))).message
  assert.deepEqual(renamedRetry, { ...named, senderName: '周老师' })
  assert.deepEqual(await inbox('alice'), [renamedRetry])
  await ack('alice', named.id)
  await setDisplayName('alice', '   ')
  await setDisplayName('outsider', null)
  assert.equal((await getDirectory('alice')).self.name, 'alice')
  assert.equal((await getDirectory('alice')).externalContacts.find(person => person.id === 'outsider').name, 'outsider')
  assert.deepEqual((await getDirectory('neighbor')).rooms, [])
  await error(send('bob', { id: randomUUID(), text: '同群不自动获得私聊资格', recipientId: 'outsider' }), 403, 'MESSAGE_TARGET_UNAVAILABLE')
  const mixedFile = await put(randomUUID(), '组内文件.txt', '群组内容')
  const mixedMessage = (await expectJson(await send('alice', {
    id: randomUUID(), text: '@outsider 群消息', roomId: cross.id, mentions: ['outsider'], attachments: [mixedFile]
  }))).message
  assert.deepEqual(await inbox('outsider'), [mixedMessage])
  const mixedDownload = await request('/attachments/' + mixedFile.id, 'outsider')
  assert.equal(mixedDownload.status, 200)
  assert.equal(await mixedDownload.text(), '群组内容')
  await error(request('/attachments/' + mixedFile.id, 'neighbor'), 404, 'ATTACHMENT_NOT_FOUND')
  await ack('outsider', mixedMessage.id)
  await ack('bob', mixedMessage.id)
  const setReaction = (user, messageId, emoji, active) => post('/messages/react', user, { messageId, emoji, active })
  const readReactions = (user, ...messageIds) => post('/messages/reactions', user, { messageIds })
  const thumbsUp = { emoji: '👍', userId: 'bob', name: 'bob' }
  assert.deepEqual(await expectJson(await setReaction('bob', mixedMessage.id, '👍', true)), { reactions: [thumbsUp] })
  assert.deepEqual(await expectJson(await setReaction('bob', mixedMessage.id, '👍', true)), { reactions: [thumbsUp] })
  assert.deepEqual(await expectJson(await readReactions('outsider', mixedMessage.id)), { messages: [{ id: mixedMessage.id, reactions: [thumbsUp] }] })
  const sameEmoji = { emoji: '👍', userId: 'outsider', name: 'outsider' }
  assert.deepEqual(await expectJson(await setReaction('outsider', mixedMessage.id, '👍', true)), { reactions: [thumbsUp, sameEmoji] })
  assert.deepEqual(await expectJson(await readReactions('neighbor', mixedMessage.id)), { messages: [] })
  await error(setReaction('neighbor', mixedMessage.id, '👍', true), 404, 'MESSAGE_REACTION_UNAVAILABLE')
  await error(setReaction('bob', mixedMessage.id, '任意字符串', true), 400, 'INVALID_REQUEST')
  assert.deepEqual(await expectJson(await setReaction('bob', mixedMessage.id, '👍', false)), { reactions: [sameEmoji] })
  assert.deepEqual(await expectJson(await readReactions('alice', mixedMessage.id)), { messages: [{ id: mixedMessage.id, reactions: [sameEmoji] }] })
  const mixedReply = (await expectJson(await send('outsider', {
    id: randomUUID(), text: '@alice 群内回复', roomId: cross.id, mentions: ['alice'], replyTo: mixedMessage.id
  }))).message
  assert.deepEqual(await inbox('alice'), [mixedReply])
  const listRecalls = async user => (await expectJson(await request('/inbox', user))).recalls
  const recall = (user, id) => post('/messages/recall', user, { id })
  assert.ok(mixedMessage.recallUntil > mixedMessage.createdAt)
  await error(recall('outsider', mixedMessage.id), 404, 'MESSAGE_RECALL_UNAVAILABLE')
  assert.deepEqual(await expectJson(await recall('alice', mixedMessage.id)), { ok: true })
  assert.deepEqual(await expectJson(await readReactions('bob', mixedMessage.id)), { messages: [] })
  await error(setReaction('bob', mixedMessage.id, '👍', false), 404, 'MESSAGE_REACTION_UNAVAILABLE')
  assert.deepEqual(await expectJson(await recall('alice', mixedMessage.id)), { ok: true })
  assert.deepEqual(await listRecalls('outsider'), [mixedMessage.id])
  assert.deepEqual(await listRecalls('bob'), [mixedMessage.id])
  assert.deepEqual(await listRecalls('neighbor'), [])
  await ack('outsider', mixedMessage.id)
  assert.deepEqual(await listRecalls('outsider'), [mixedMessage.id])
  await expectJson(await post('/ack', 'outsider', { ids: [], recalls: [mixedMessage.id] }))
  assert.deepEqual(await listRecalls('outsider'), [])
  assert.deepEqual(await listRecalls('bob'), [mixedMessage.id])
  const pendingRecall = { id: randomUUID(), roomId: cross.id, text: '撤回尚未送达的消息' }
  const pendingMessage = (await expectJson(await send('alice', pendingRecall))).message
  assert.deepEqual(await inbox('outsider'), [pendingMessage])
  await expectJson(await recall('alice', pendingRecall.id))
  assert.deepEqual(await inbox('outsider'), [])
  assert.deepEqual(await listRecalls('outsider'), [pendingRecall.id])
  await error(send('alice', pendingRecall), 409, 'MESSAGE_RECALLED')
  await ack('alice', mixedReply.id)
  await ack('bob', mixedReply.id)
  await expectJson(await manage('alice', cross.id, 'remove', { memberId: 'outsider' }))
  assert.deepEqual((await getDirectory('outsider')).rooms, [])
  const invitedCross = (await expectJson(await manage('alice', cross.id, 'invite', { memberIds: ['outsider'] }))).room
  const { joinNotices: crossJoinNotices, ...invitedCrossRoster } = invitedCross
  assert.deepEqual(invitedCrossRoster, cross)
  assert.deepEqual(crossJoinNotices[0].people, [{ id: 'outsider', name: 'outsider' }])
  await expectJson(await manage('alice', cross.id, 'leave'))
  await expectJson(await manage('bob', cross.id, 'leave'))
  assert.equal((await getDirectory('outsider')).rooms[0].ownerId, 'outsider')
  await expectJson(await manage('outsider', cross.id, 'rename', { name: '移交后的群名' }))
  await expectJson(await manage('outsider', cross.id, 'leave'))

  const externalFile = await put(randomUUID(), '跨组织资料.txt', '仅 Alice 与 Outsider')
  await error(request('/attachments/' + externalFile.id, 'outsider'), 404, 'ATTACHMENT_NOT_FOUND')
  const sentExternal = (await expectJson(await send('alice', { ...externalMessage, attachments: [externalFile] }))).message
  assert.deepEqual(await inbox('outsider'), [sentExternal])
  const externalDownload = await request('/attachments/' + externalFile.id, 'outsider')
  assert.equal(externalDownload.status, 200)
  assert.equal(await externalDownload.text(), '仅 Alice 与 Outsider')
  for (const user of ['bob', 'neighbor']) {
    assert.deepEqual(await inbox(user), [])
    await error(request('/attachments/' + externalFile.id, user), 404, 'ATTACHMENT_NOT_FOUND')
  }

  const reverseFile = await put(randomUUID(), '跨组织回复.txt', '收到资料', 'outsider')
  const reverse = (await expectJson(await send('outsider', {
    id: randomUUID(), text: '批复', recipientId: 'alice', attachments: [reverseFile], replyTo: sentExternal.id
  }))).message
  assert.deepEqual(await inbox('alice'), [reverse])
  const reverseDownload = await request('/attachments/' + reverseFile.id, 'alice')
  assert.equal(reverseDownload.status, 200)
  assert.equal(await reverseDownload.text(), '收到资料')
  await ack('outsider', sentExternal.id)
  await error(request('/attachments/' + externalFile.id, 'outsider'), 404, 'ATTACHMENT_NOT_FOUND')
  await ack('alice', reverse.id)
  await removeExpired(db, bucket, Date.now())
  assert.equal(await count(db, 'yigoutong_external_contacts'), 1)
  assert.deepEqual(await expectJson(await addContact('outsider', '0000000001', 'alice')), {
    contact: { id: 'alice', name: 'alice' }, organizationId: 'B', external: true, added: true
  })
  assert.deepEqual((await getDirectory('alice')).externalContacts, [{ id: 'outsider', name: 'outsider', added: true }])
  assert.deepEqual((await getDirectory('outsider')).externalContacts, [{ id: 'alice', name: 'alice', added: true }])
  await error(send('dave', { id: randomUUID(), text: '非群成员', roomId: room.id }), 403, 'MESSAGE_TARGET_UNAVAILABLE')
  await error(send('alice', { id: randomUUID(), text: '@dave', roomId: room.id, mentions: ['dave'] }),
    403, 'MESSAGE_TARGET_UNAVAILABLE')
  await error(send('alice', { id: randomUUID(), text: 'x'.repeat(8001), recipientId: 'bob' }), 400, 'INVALID_REQUEST')
  await error(raw(randomUUID(), '../private.txt', 'bad path'), 400, 'INVALID_REQUEST')
  await error(raw(randomUUID(), 'large.txt', Buffer.alloc(20 * 1024 * 1024 + 1)), 413, 'REQUEST_TOO_LARGE')

  const bytes = Buffer.from('设计评审附件')
  const attachment = await put(randomUUID(), '评审资料.txt', bytes)
  assert.deepEqual(await put(attachment.id, attachment.name, bytes), attachment)
  await error(raw(attachment.id, attachment.name, Buffer.from('same name / different bytes')), 409, 'ATTACHMENT_UNAVAILABLE')
  await error(request('/attachments/' + attachment.id, 'bob'), 404, 'ATTACHMENT_NOT_FOUND')
  await error(send('bob', { id: randomUUID(), text: '未授权附件', recipientId: 'carla', attachments: [attachment] }),
    403, 'MESSAGE_TARGET_UNAVAILABLE')
  await error(send('alice', { id: randomUUID(), text: '伪造附件属性', recipientId: 'bob',
    attachments: [{ ...attachment, name: 'wrong.txt' }] }), 403, 'MESSAGE_TARGET_UNAVAILABLE')

  const group = { id: randomUUID(), text: '@bob 请评审附件', roomId: room.id, mentions: ['bob'], attachments: [attachment] }
  const results = await Promise.all([send('alice', group), send('alice', group)])
  const first = (await expectJson(results[0])).message
  assert.deepEqual((await expectJson(results[1])).message, first)
  assert.deepEqual(first.mentions, ['bob'])
  assert.equal(first.senderId, 'alice')
  assert.ok(Math.abs(first.createdAt - now) < 30_000)
  assert.equal(await count(db, 'yigoutong_mail'), 1)
  assert.equal(await count(db, 'yigoutong_deliveries'), 2)
  assert.deepEqual(await inbox('bob'), [first])
  assert.deepEqual(await inbox('carla'), [first])
  assert.deepEqual(await inbox('dave'), [])
  assert.deepEqual(await inbox('outsider'), [])
  await error(request('/attachments/' + attachment.id), 401, 'LOGIN_REQUIRED')
  await error(request('/attachments/' + attachment.id, 'dave'), 404, 'ATTACHMENT_NOT_FOUND')
  await error(request('/attachments/' + attachment.id, 'outsider'), 404, 'ATTACHMENT_NOT_FOUND')
  const download = await request('/attachments/' + attachment.id, 'bob')
  assert.equal(download.status, 200)
  assert.equal(download.headers.get('cache-control'), 'no-store')
  assert.match(download.headers.get('content-disposition'), /^attachment; filename\*=UTF-8''%/)
  const downloaded = Buffer.from(await download.arrayBuffer())
  assert.deepEqual(downloaded, bytes)
  // Forwarding uses a distinct copy staged by the previous recipient.
  const forwardedFile = await put(randomUUID(), attachment.name, downloaded, 'bob')
  assert.notEqual(forwardedFile.id, attachment.id)
  const forward = { id: randomUUID(), text: first.text, recipientId: 'dave', attachments: [forwardedFile] }
  const forwarded = (await expectJson(await send('bob', forward))).message
  assert.deepEqual(await inbox('dave'), [forwarded])
  const forwardedDownload = await request('/attachments/' + forwardedFile.id, 'dave')
  assert.equal(forwardedDownload.status, 200)
  assert.deepEqual(Buffer.from(await forwardedDownload.arrayBuffer()), bytes)
  await error(request('/attachments/' + attachment.id, 'dave'), 404, 'ATTACHMENT_NOT_FOUND')
  await error(request('/attachments/' + forwardedFile.id, 'alice'), 404, 'ATTACHMENT_NOT_FOUND')
  await ack('dave', forward.id)
  await removeExpired(db, bucket, Date.now())

  const mergedFile = await put(randomUUID(), attachment.name, downloaded, 'bob')
  const mergedForward = {
    id: randomUUID(), recipientId: 'dave', text: '合并转发 · 2 条消息', mentions: [], attachments: [mergedFile],
    forwarded: { title: '设计评审的聊天记录', messages: [
      { senderName: '林知夏', text: '评审资料在附件中。', createdAt: now - 2000, attachmentIds: [mergedFile.id] },
      { senderName: '陈予安', text: '收到，谢谢。', createdAt: now - 1000, attachmentIds: [] }
    ] }
  }
  await error(sendMerged('carla', { ...mergedForward, id: randomUUID() }), 403, 'MESSAGE_TARGET_UNAVAILABLE')
  const mergedAttempts = await Promise.all([
    sendMerged('bob', { ...mergedForward, senderId: 'alice', senderName: '林知夏' }), sendMerged('bob', mergedForward)
  ])
  const merged = (await expectJson(mergedAttempts[0])).message
  assert.deepEqual(await expectJson(mergedAttempts[1]), { message: merged })
  assert.deepEqual(merged.forwarded, mergedForward.forwarded)
  assert.equal(merged.text, '合并转发 · 2 条消息')
  assert.equal(merged.senderId, 'bob')
  assert.equal(merged.senderName, 'bob')
  assert.deepEqual(await inbox('dave'), [merged])
  const mergedDownload = await request('/attachments/' + mergedFile.id, 'dave')
  assert.equal(mergedDownload.status, 200)
  assert.deepEqual(Buffer.from(await mergedDownload.arrayBuffer()), bytes)
  await error(request('/attachments/' + mergedFile.id, 'carla'), 404, 'ATTACHMENT_NOT_FOUND')
  await error(request('/attachments/' + attachment.id, 'dave'), 404, 'ATTACHMENT_NOT_FOUND')
  await error(sendMerged('bob', { ...mergedForward, forwarded: { ...mergedForward.forwarded, title: '同一 ID，另一份聊天记录' } }),
    409, 'MESSAGE_ID_CONFLICT')
  const { forwarded: forwardedHistory, ...ordinaryFields } = mergedForward
  await error(send('bob', { ...mergedForward, id: randomUUID() }), 400, 'INVALID_REQUEST')
  await error(send('bob', ordinaryFields), 409, 'MESSAGE_ID_CONFLICT')
  await ack('dave', merged.id)
  assert.deepEqual(await inbox('dave'), [])
  await error(request('/attachments/' + mergedFile.id, 'dave'), 404, 'ATTACHMENT_NOT_FOUND')

  const [forwardedFirst, forwardedSecond] = forwardedHistory.messages
  const nestedFile = await put(randomUUID(), attachment.name, downloaded, 'bob')
  const nestedForward = {
    ...mergedForward, id: randomUUID(), attachments: [nestedFile],
    forwarded: { title: '再转发的聊天记录', messages: [
      { ...forwardedFirst, text: '[聊天记录] 设计评审的聊天记录', attachmentIds: [nestedFile.id] },
      forwardedSecond
    ] },
    forwardedChildren: [{ index: 0, forwarded: { ...forwardedHistory, messages: [
      { ...forwardedFirst, attachmentIds: [nestedFile.id] }, forwardedSecond
    ] } }]
  }
  await error(sendMerged('bob', nestedForward), 400, 'INVALID_REQUEST')
  await error(sendNested('bob', { ...nestedForward, forwardedChildren: [
    { ...nestedForward.forwardedChildren[0], index: 1 }
  ] }), 400, 'INVALID_REQUEST')
  const nestedDelivery = (await expectJson(await sendNested('bob', nestedForward))).message
  assert.deepEqual(nestedDelivery.forwarded, nestedForward.forwarded)
  assert.deepEqual(nestedDelivery.forwardedChildren, nestedForward.forwardedChildren)
  assert.deepEqual(await inbox('dave'), [nestedDelivery])
  const nestedDownload = await request('/attachments/' + nestedFile.id, 'dave')
  assert.equal(nestedDownload.status, 200)
  assert.deepEqual(Buffer.from(await nestedDownload.arrayBuffer()), bytes)
  await ack('dave', nestedDelivery.id)
  await removeExpired(db, bucket, Date.now())

  const groupMerged = {
    ...mergedForward, id: randomUUID(), recipientId: undefined, roomId: room.id, attachments: [],
    forwarded: { ...forwardedHistory, messages: [{ ...forwardedFirst, attachmentIds: [] }, forwardedSecond] }
  }
  await error(sendMerged(undefined, groupMerged), 401, 'LOGIN_REQUIRED')
  await error(sendMerged('dave', groupMerged), 403, 'MESSAGE_TARGET_UNAVAILABLE')
  await error(sendMerged('dave', { ...mergedForward, id: randomUUID(), recipientId: 'neighbor', attachments: [],
    forwarded: groupMerged.forwarded }), 403, 'MESSAGE_TARGET_UNAVAILABLE')
  const groupMessage = (await expectJson(await sendMerged('carla', groupMerged))).message
  assert.deepEqual(await expectJson(await sendMerged('carla', groupMerged)), { message: groupMessage })
  assert.deepEqual(await inbox('alice'), [groupMessage])
  assert.deepEqual((await inbox('bob')).filter(message => message.id === groupMessage.id), [groupMessage])
  assert.deepEqual(await inbox('dave'), [])
  await error(recall('bob', groupMessage.id), 404, 'MESSAGE_RECALL_UNAVAILABLE')
  await expectJson(await recall('carla', groupMessage.id))
  assert.deepEqual(await inbox('alice'), [])
  assert.ok((await listRecalls('alice')).includes(groupMessage.id))
  assert.ok((await listRecalls('bob')).includes(groupMessage.id))
  await error(sendMerged('carla', groupMerged), 409, 'MESSAGE_RECALLED')

  const malformedMerged = (messages, fields = {}) => ({ ...mergedForward, id: randomUUID(),
    forwarded: { ...forwardedHistory, messages }, ...fields })
  for (const invalid of [
    malformedMerged(forwardedHistory.messages, { forwarded: undefined }),
    malformedMerged([forwardedFirst]),
    malformedMerged(Array(31).fill(forwardedSecond)),
    malformedMerged([{ ...forwardedFirst, createdAt: -1 }, forwardedSecond]),
    malformedMerged([{ ...forwardedFirst, attachmentIds: [randomUUID()] }, forwardedSecond]),
    malformedMerged([forwardedFirst, { ...forwardedSecond, attachmentIds: [mergedFile.id] }]),
    malformedMerged([{ ...forwardedFirst, attachmentIds: [] }, forwardedSecond]),
    malformedMerged([forwardedFirst, { ...forwardedSecond, text: ' ' }]),
    malformedMerged(forwardedHistory.messages, { mentions: ['dave'] }),
    malformedMerged(forwardedHistory.messages, { replyTo: first.id })
  ]) await error(sendMerged('dave', { ...invalid, recipientId: 'carla' }), 400, 'INVALID_REQUEST')
  await error(sendMerged('dave', { ...malformedMerged(Array(3).fill({ ...forwardedSecond, text: '字'.repeat(8000) }),
    { attachments: [] }), recipientId: 'carla' }), 413, 'REQUEST_TOO_LARGE')
  await removeExpired(db, bucket, Date.now())

  assert.deepEqual(await ack('outsider', group.id), { ok: true })
  assert.deepEqual(await inbox('bob'), [first])
  await ack('bob', group.id)
  await ack('bob', group.id)
  await error(request('/attachments/' + attachment.id, 'bob'), 404, 'ATTACHMENT_NOT_FOUND')
  assert.equal((await request('/attachments/' + attachment.id, 'carla')).status, 200)
  await ack('carla', group.id)
  assert.equal(await count(db, 'yigoutong_mail'), 0)
  assert.equal(await count(db, 'yigoutong_deliveries'), 0)
  assert.equal((await request('/history/attachments/' + attachment.id, 'bob')).status, 200)
  assert.deepEqual(await put(attachment.id, attachment.name, bytes), attachment)
  await error(request('/attachments/' + attachment.id, 'alice'), 404, 'ATTACHMENT_NOT_FOUND')
  await removeExpired(db, bucket, Date.now())
  assert.equal((await request('/history/attachments/' + attachment.id, 'alice')).status, 200)
  assert.deepEqual(await expectJson(await send('alice', group)), { message: first })
  await error(send('alice', { ...group, text: '同一 ID，不同内容' }), 409, 'MESSAGE_ID_CONFLICT')
  assert.deepEqual(await inbox('carla'), [])

  const directFile = await put(randomUUID(), '不应跨成员关系保留.txt', '临时附件')
  const direct = { id: randomUUID(), text: '私聊', recipientId: 'bob', attachments: [directFile], replyTo: group.id }
  const directMessage = (await expectJson(await send('alice', direct))).message
  assert.deepEqual(await inbox('bob'), [directMessage])
  assert.deepEqual(await inbox('carla'), [])
  const revokeMember = user => db.prepare('DELETE FROM yigoutong_organization_members WHERE user_id = ?').bind(user).run()
  await revokeMember('bob')
  await error(request('/inbox', 'bob'), 403, 'MESSAGING_ORGANIZATION_REQUIRED')
  await addMember('bob', 'A')
  assert.deepEqual((await expectJson(await request('/directory', 'bob'))).rooms, [])
  assert.deepEqual(await inbox('bob'), [])
  await error(request('/attachments/' + directFile.id, 'bob'), 404, 'ATTACHMENT_NOT_FOUND')
  await assert.rejects(db.prepare("UPDATE yigoutong_organization_members SET organization_id='B' WHERE user_id='bob'").run(),
    /REPLACE_MEMBERSHIP_TO_CHANGE_ORGANIZATION/)

  const beforeTransferFile = await put(randomUUID(), '转组前发来的资料.txt', '尚未确认', 'outsider')
  const beforeTransfer = (await expectJson(await send('outsider', {
    id: randomUUID(), text: '转组前来信', recipientId: 'alice', attachments: [beforeTransferFile]
  }))).message
  assert.deepEqual(await inbox('alice'), [beforeTransfer])
  const disableOutsider = disabled => db.prepare("UPDATE users SET disabled = ? WHERE id = 'outsider'").bind(disabled).run()
  await disableOutsider(1)
  assert.deepEqual((await getDirectory('alice')).externalContacts, [])
  assert.deepEqual(await inbox('alice'), [])
  await error(request('/attachments/' + beforeTransferFile.id, 'alice'), 404, 'ATTACHMENT_NOT_FOUND')
  await error(addContact('alice', '0000000005', 'outsider'), 404, 'MESSAGING_CONTACT_UNAVAILABLE')
  await disableOutsider(0)
  const pendingFile = await put(randomUUID(), '转组前发出的资料.txt', '待接收')
  const pending = (await expectJson(await send('alice', {
    id: randomUUID(), text: '转组前去信', recipientId: 'outsider', attachments: [pendingFile]
  }))).message
  assert.deepEqual(await inbox('outsider'), [pending])
  await revokeMember('outsider')
  await addMember('outsider', 'C')
  assert.deepEqual((await getDirectory('alice')).externalContacts, [])
  assert.deepEqual((await getDirectory('outsider')).externalContacts, [])
  assert.deepEqual(await expectJson(await lookup('alice', '0000000005')), externalMatch)
  assert.deepEqual(await inbox('alice'), [])
  assert.deepEqual(await inbox('outsider'), [])
  await error(request('/attachments/' + beforeTransferFile.id, 'alice'), 404, 'ATTACHMENT_NOT_FOUND')
  await error(request('/attachments/' + pendingFile.id, 'outsider'), 404, 'ATTACHMENT_NOT_FOUND')
  await error(send('alice', { ...externalMessage, id: randomUUID() }), 403, 'MESSAGE_TARGET_UNAVAILABLE')
  assert.equal(await count(db, 'yigoutong_external_contacts'), 0)

  for (let attempt = 0; attempt < testWriteLimit; attempt++) {
    await error(lookup('neighbor', '0000000008'), 409, 'MESSAGING_CONTACT_SELF')
  }
  await error(addContact('neighbor', '0000000008', 'neighbor'), 429, 'MESSAGING_SERVICE_BUSY')
  assert.deepEqual(await expectJson(await lookup('alice', '0000000005')), externalMatch)

  const abandonedUpload = await put(randomUUID(), '未发送附件.txt', 'abandoned')
  const expiringAttachment = await put(randomUUID(), '过期附件.txt', 'expires')
  const expiring = { id: randomUUID(), text: '过期邮件', recipientId: 'bob', attachments: [expiringAttachment] }
  const expiringMessage = (await expectJson(await send('alice', expiring))).message
  await removeExpired(db, bucket, Date.now() + 25 * 3600_000)
  await error(request('/attachments/' + abandonedUpload.id, 'alice'), 404, 'ATTACHMENT_NOT_FOUND')
  assert.equal((await request('/attachments/' + expiringAttachment.id, 'bob')).status, 200)
  assert.deepEqual(await inbox('bob'), [expiringMessage])
  const future = Date.now() + 9 * 86400_000
  await removeExpired(db, bucket, future)
  assert.equal(await count(db, 'yigoutong_mail'), 0)
  assert.equal(await count(db, 'yigoutong_send_receipts'), 0)
  assert.equal((await request('/history/attachments/' + expiringAttachment.id, 'bob')).status, 200)
  assert.equal(await db.prepare('SELECT 1 FROM yigoutong_attachments WHERE id=?').bind(abandonedUpload.id).first(), null)

  const managedRoom = (await expectJson(await post('/rooms', 'alice', { name: '评审讨论', memberIds: ['bob', 'carla'] }), 201)).room
  const rename = { name: '  产品评审  ' }
  const renamedRoom = { ...managedRoom, name: '产品评审' }
  assert.deepEqual(await expectJson(await manage('alice', managedRoom.id, 'rename', rename)), { room: renamedRoom })
  assert.deepEqual(await expectJson(await manage('alice', managedRoom.id, 'rename', rename)), { room: renamedRoom })
  await error(manage('dave', managedRoom.id, 'invite', { memberIds: ['dave'] }), 404, 'ROOM_NOT_FOUND')
  await error(manage('bob', managedRoom.id, 'remove', { memberId: 'carla' }), 403, 'ROOM_MANAGEMENT_FORBIDDEN')
  await error(manage('alice', managedRoom.id, 'remove', { memberId: 'alice' }), 400, 'INVALID_REQUEST')
  await error(manage('alice', managedRoom.id, 'invite', { memberIds: ['disabled'] }), 403, 'ROOM_MEMBERS_UNAVAILABLE')

  const groupFile = await put(randomUUID(), '退群前的群附件.txt', '群组内容')
  const groupBeforeRemoval = (await expectJson(await send('alice', {
    id: randomUUID(), text: '移除前的消息', roomId: managedRoom.id, attachments: [groupFile]
  }))).message
  const independentDirect = (await expectJson(await send('alice', {
    id: randomUUID(), text: '独立的私聊', recipientId: 'bob'
  }))).message
  assert.equal((await request('/attachments/' + groupFile.id, 'bob')).status, 200)
  const bobRemoved = { ...renamedRoom, memberIds: ['alice', 'carla'] }
  assert.deepEqual(await expectJson(await manage('alice', managedRoom.id, 'remove', { memberId: 'bob' })), { room: bobRemoved })
  assert.deepEqual(await expectJson(await manage('alice', managedRoom.id, 'remove', { memberId: 'bob' })), { room: bobRemoved })
  await error(send('bob', { id: randomUUID(), text: '移除后发群聊', roomId: managedRoom.id }), 403, 'MESSAGE_TARGET_UNAVAILABLE')
  assert.deepEqual(await inbox('bob'), [independentDirect])
  await error(request('/attachments/' + groupFile.id, 'bob'), 404, 'ATTACHMENT_NOT_FOUND')
  assert.deepEqual(await inbox('carla'), [groupBeforeRemoval])
  assert.equal((await request('/attachments/' + groupFile.id, 'carla')).status, 200)
  const historyAtInvite = async () => (await expectJson(await request('/history?after=0', 'dave'))).items
  assert.ok(!(await historyAtInvite()).some(item => item.id === groupBeforeRemoval.id))
  await error(request('/history/attachments/' + groupFile.id, 'dave'), 404, 'ATTACHMENT_NOT_FOUND')
  const daveAdded = { ...renamedRoom, memberIds: ['alice', 'bob', 'carla', 'dave'] }
  const { room: afterInvite } = await expectJson(await manage('carla', managedRoom.id, 'invite', { memberIds: ['bob', 'dave', 'bob'] }))
  const { joinNotices, ...rosterAfterInvite } = afterInvite
  assert.deepEqual(rosterAfterInvite, daveAdded)
  assert.deepEqual((await historyAtInvite()).find(item => item.id === groupBeforeRemoval.id)?.message, groupBeforeRemoval)
  assert.ok(!(await historyAtInvite()).some(item => item.id === independentDirect.id))
  assert.ok(!(await inbox('dave')).some(message => message.id === groupBeforeRemoval.id))
  const restoredGroupFile = await request('/history/attachments/' + groupFile.id, 'dave')
  assert.equal(restoredGroupFile.status, 200)
  assert.equal(await restoredGroupFile.text(), '群组内容')
  assert.equal(joinNotices?.length, 1)
  assert.ok(joinNotices[0].createdAt >= groupBeforeRemoval.createdAt)
  assert.deepEqual(joinNotices[0].people.map(person => person.id), ['bob', 'dave'])
  assert.deepEqual((await getDirectory('carla')).rooms.find(room => room.id === managedRoom.id).joinNotices, joinNotices)
  assert.deepEqual(await expectJson(await manage('alice', managedRoom.id, 'invite', { memberIds: ['bob', 'dave'] })), { room: afterInvite })

  const assistant = { id: 'assistant-' + randomUUID(), profileId: 'athena:personal', name: 'Apollo', character: 'apollo' }
  const inviteAssistants = (user, fields = {}) => post('/rooms/invite-with-assistants', user, {
    id: managedRoom.id, memberIds: [], assistants: [assistant], ...fields
  })
  await error(inviteAssistants('outsider'), 404, 'ROOM_NOT_FOUND')
  await error(inviteAssistants('bob', { memberIds: ['neighbor'] }), 403, 'ROOM_MEMBERS_UNAVAILABLE')
  const { room: withAssistant } = await expectJson(await inviteAssistants('bob'))
  assert.deepEqual(withAssistant.assistants?.map(({ id, profileId, ownerId }) => ({ id, profileId, ownerId })),
    [{ id: assistant.id, profileId: assistant.profileId, ownerId: 'bob' }])
  assert.deepEqual(withAssistant.joinNotices.at(-1).people, [{
    id: assistant.id, name: withAssistant.assistants[0].name, assistantCharacter: 'apollo'
  }])
  assert.deepEqual(await expectJson(await inviteAssistants('bob', { assistants: [{ ...assistant, id: 'assistant-' + randomUUID() }] })),
    { room: withAssistant })
  await error(manage('carla', managedRoom.id, 'remove', { memberId: assistant.id }), 403, 'ROOM_MANAGEMENT_FORBIDDEN')
  await error(manage('outsider', managedRoom.id, 'remove', { memberId: assistant.id }), 404, 'ROOM_NOT_FOUND')
  const withoutOwn = (await expectJson(await manage('bob', managedRoom.id, 'remove', { memberId: assistant.id }))).room
  assert.deepEqual(withoutOwn.memberIds, withAssistant.memberIds)
  assert.equal(withoutOwn.assistants?.length ?? 0, 0)
  assert.equal(withoutOwn.assistantDepartures.length, 1)
  assert.equal(withoutOwn.assistantDepartures[0].reason, 'removed')
  const retryRemoval = await expectJson(await manage('bob', managedRoom.id, 'remove', { memberId: assistant.id }), 403)
  assert.equal(retryRemoval.error.code, 'ROOM_MANAGEMENT_FORBIDDEN')
  await error(send('carla', { id: randomUUID(), roomId: managedRoom.id, text: '旧席位', mentions: [assistant.id] }),
    403, 'MESSAGE_TARGET_UNAVAILABLE')
  const again = { ...assistant, id: 'assistant-' + randomUUID() }
  const rejoined = (await expectJson(await inviteAssistants('bob', { assistants: [again] }))).room
  assert.deepEqual(rejoined.assistants.map(item => item.id), [again.id])
  await expectJson(await manage('alice', managedRoom.id, 'remove', { memberId: again.id }))
  assert.deepEqual(await inbox('bob'), [independentDirect])
  await error(request('/attachments/' + groupFile.id, 'bob'), 404, 'ATTACHMENT_NOT_FOUND')
  assert.equal((await request('/history/attachments/' + groupFile.id, 'bob')).status, 200)
  await ack('bob', independentDirect.id)
  assert.deepEqual(await expectJson(await manage('carla', managedRoom.id, 'leave')), { room: null })
  assert.deepEqual(await expectJson(await manage('carla', managedRoom.id, 'leave')), { room: null })
  assert.deepEqual(await inbox('carla'), [])
  await error(request('/attachments/' + groupFile.id, 'carla'), 404, 'ATTACHMENT_NOT_FOUND')

  const leaveFile = await put(randomUUID(), '群主退群前的附件.txt', '仍可交付其他成员', 'dave')
  const awaitingOwner = (await expectJson(await send('dave', {
    id: randomUUID(), text: '群主退群前的消息', roomId: managedRoom.id, attachments: [leaveFile], replyTo: groupBeforeRemoval.id
  }))).message
  assert.deepEqual(await inbox('alice'), [awaitingOwner])
  assert.deepEqual(await expectJson(await manage('alice', managedRoom.id, 'leave')), { room: null })
  assert.equal((await getDirectory('dave')).rooms.find(candidate => candidate.id === managedRoom.id).ownerId, 'bob')
  await error(manage('alice', managedRoom.id, 'rename', rename), 404, 'ROOM_NOT_FOUND')
  assert.deepEqual(await inbox('alice'), [])
  await error(request('/attachments/' + leaveFile.id, 'alice'), 404, 'ATTACHMENT_NOT_FOUND')
  assert.deepEqual(await inbox('bob'), [awaitingOwner])
  assert.equal((await request('/attachments/' + leaveFile.id, 'bob')).status, 200)
  await ack('bob', awaitingOwner.id)
  const ownerTransferred = { ...renamedRoom, memberIds: ['alice', 'bob', 'dave'], ownerId: 'bob' }
  const { room: afterTransfer } = await expectJson(await manage('bob', managedRoom.id, 'invite', { memberIds: ['alice'] }))
  const { joinNotices: transferNotices, assistantDepartures, ...rosterAfterTransfer } = afterTransfer
  assert.deepEqual(assistantDepartures.map(event => event.people[0].id), [assistant.id, again.id])
  assert.deepEqual(rosterAfterTransfer, ownerTransferred)
  assert.deepEqual(transferNotices.at(-1).people.map(person => person.id), ['alice'])
  await error(manage('alice', managedRoom.id, 'rename', rename), 403, 'ROOM_MANAGEMENT_FORBIDDEN')

  const capacityAccounts = Array.from({ length: 28 }, (_, index) => `capacity_${index}`)
  const capacityInvite = hash('capacity-test-invite')
  await db.prepare('INSERT INTO invites(hash,expires_at,max_uses) VALUES(?,?,?)')
    .bind(capacityInvite, unixNow + 3600, capacityAccounts.length).run()
  for (const account of capacityAccounts) {
    await db.prepare('INSERT INTO users (id,username,password_hash,created_at,invite_hash) VALUES (?,?,?,?,?)')
      .bind(account, account, 'test-only', unixNow, capacityInvite).run()
    await addMember(account, 'A')
  }
  const capacityRoom = (await expectJson(await post('/rooms', 'bob', { name: '名额校验', memberIds: ['alice'] }), 201)).room
  const almostFull = await expectJson(await manage('bob', capacityRoom.id, 'invite', { memberIds: capacityAccounts.slice(0, 27) }))
  assert.equal(almostFull.room.memberIds.length, 29)
  const lastSeat = await Promise.all([capacityAccounts[27], 'dave'].map(memberId =>
    manage('bob', capacityRoom.id, 'invite', { memberIds: [memberId] })))
  assert.deepEqual(lastSeat.map(response => response.status).sort(), [200, 409])
  const fullRoom = (await expectJson(lastSeat.find(response => response.status === 200))).room
  await error(lastSeat.find(response => response.status === 409), 409, 'ROOM_MEMBER_LIMIT_REACHED')
  assert.equal(fullRoom.memberIds.length, 30)
  assert.deepEqual(await expectJson(await manage('bob', capacityRoom.id, 'invite', { memberIds: ['alice'] })), { room: fullRoom })

  await revokeMember('bob')
  const reowned = (await getDirectory('alice')).rooms.find(candidate => candidate.id === managedRoom.id)
  assert.deepEqual(reowned, { ...renamedRoom, memberIds: ['alice', 'dave'], ownerId: 'dave', joinNotices: transferNotices, assistantDepartures })
  await addMember('bob', 'A')
  assert.deepEqual((await getDirectory('bob')).rooms, [])
  const mixedInviteRoom = (await expectJson(await post('/rooms', 'alice', {
    name: '普通成员同时邀请联系人和智能体', memberIds: ['bob']
  }), 201)).room
  const { room: mixedInvite } = await expectJson(await inviteAssistants('bob', {
    id: mixedInviteRoom.id, memberIds: ['carla']
  }))
  assert.deepEqual(mixedInvite.memberIds, ['alice', 'bob', 'carla'])
  assert.equal(mixedInvite.ownerId, 'alice')
  assert.equal(mixedInvite.assistants[0].ownerId, 'bob')
  assert.deepEqual(mixedInvite.joinNotices[0].people.map(person => person.id), ['carla', assistant.id])
  assert.deepEqual((await getDirectory('carla')).rooms.find(room => room.id === mixedInviteRoom.id).joinNotices,
    mixedInvite.joinNotices)
  await removeExpired(db, bucket, Date.now())

  const addAssignment = (id, org) => db.prepare(
    'INSERT INTO yigoutong_org_assignments (user_id, organization_id, created_at) VALUES (?,?,?)'
  ).bind(id, org, now).run()
  const readSeat = id => db.prepare('SELECT organization_id, membership_id FROM yigoutong_organization_members WHERE user_id=?').bind(id).first()
  const daveSeat = await readSeat('dave')
  await addAssignment('dave', 'B')
  await addAssignment('bob', 'B')
  const multiple = await getDirectory('dave')
  assert.deepEqual(multiple.organizations.map(org => org.id), ['A', 'B'])
  assert.deepEqual(multiple.contacts.filter(contact => contact.id === 'bob'), [
    { id: 'bob', name: 'bob', organizationIds: ['A', 'B'] }
  ])
  assert.deepEqual(multiple.contacts.find(contact => contact.id === 'alice')?.organizationIds, ['A'])
  assert.deepEqual(multiple.contacts.find(contact => contact.id === 'neighbor')?.organizationIds, ['B'])
  assert.ok((await getDirectory('neighbor')).contacts.some(contact => contact.id === 'dave'))
  assert.equal((await expectJson(await lookup('dave', '0000000008'))).external, false)
  const groupFromSecondOrg = (await expectJson(await post('/rooms', 'dave', {
    name: '从第二组织选人', memberIds: ['neighbor']
  }), 201)).room
  assert.deepEqual(groupFromSecondOrg.memberIds, ['dave', 'neighbor'])
  const fromSecondOrg = (await expectJson(await send('neighbor', {
    id: randomUUID(), text: '第二组织可直接沟通', recipientId: 'dave'
  }))).message
  assert.ok((await inbox('dave')).some(message => message.id === fromSecondOrg.id))

  const finalAttachment = await put(randomUUID(), '组织删除.txt', 'remove org')
  await expectJson(await send('alice', { id: randomUUID(), text: '组织删除', recipientId: 'bob', attachments: [finalAttachment] }))
  await db.prepare("DELETE FROM yigoutong_organizations WHERE id = 'A'").run()
  assert.equal((await expectJson(await request('/directory', 'alice'))).organization, null)
  await error(request('/attachments/' + finalAttachment.id, 'bob'), 404, 'ATTACHMENT_NOT_FOUND')
  assert.deepEqual(await readSeat('dave'), { ...daveSeat, organization_id: 'B' })
  assert.ok((await inbox('dave')).some(message => message.id === fromSecondOrg.id))
  await ack('dave', fromSecondOrg.id)
  await removeExpired(db, bucket, Date.now())
  assert.equal((await request('/history/attachments/' + finalAttachment.id, 'bob')).status, 200)
  await error(request('/history/attachments/' + finalAttachment.id, 'dave'), 404, 'ATTACHMENT_NOT_FOUND')
  assert.equal(await count(db, 'yigoutong_mail'), 0)
  assert.equal(await count(db, 'yigoutong_rooms'), 0)

  const bulk = (await expectJson(await sendMerged('neighbor', {
    id: randomUUID(), recipientId: 'dave', text: '合并转发 · 3 条消息',
    forwarded: { title: '长聊天记录', messages: Array.from({ length: 3 }, () => ({
      senderName: '周宁', text: '字'.repeat(7230), createdAt: now, attachmentIds: []
    })) }
  }))).message
  // Fill a 100-message inbox from an accepted near-limit bundle without exhausting the sender rate limit.
  const copies = Array.from({ length: 99 }, () => randomUUID())
  const seed = [bulk.id, JSON.stringify(copies)]
  await db.batch([
    db.prepare(`INSERT INTO yigoutong_send_receipts (id,sender_membership_id,attempt_id,fingerprint,created_at,expires_at)
      SELECT copy.value,receipt.sender_membership_id,copy.value,receipt.fingerprint,receipt.created_at+copy.key+1,receipt.expires_at
      FROM yigoutong_send_receipts receipt CROSS JOIN json_each(?2) copy WHERE receipt.id=?1`).bind(...seed),
    db.prepare(`INSERT INTO yigoutong_mail (id,payload,created_at,expires_at)
      SELECT copy.value,json_set(mail.payload,'$.id',copy.value,'$.createdAt',mail.created_at+copy.key+1),
        mail.created_at+copy.key+1,mail.expires_at
      FROM yigoutong_mail mail CROSS JOIN json_each(?2) copy WHERE mail.id=?1`).bind(...seed),
    db.prepare(`INSERT INTO yigoutong_deliveries (message_id,membership_id,created_at)
      SELECT copy.value,delivery.membership_id,delivery.created_at+copy.key+1
      FROM yigoutong_deliveries delivery CROSS JOIN json_each(?2) copy WHERE delivery.message_id=?1`).bind(...seed)
  ])
  const largeInbox = await request('/inbox', 'dave')
  assert.equal(largeInbox.status, 200)
  const inboxBody = await largeInbox.text()
  assert.ok(Buffer.byteLength(inboxBody) <= 6 * 1024 * 1024)
  const firstPage = JSON.parse(inboxBody).messages.map(message => message.id)
  assert.ok(firstPage.length > 0 && firstPage.length < 100)
  await ack('dave', ...firstPage)
  const secondPage = (await inbox('dave')).map(message => message.id)
  assert.deepEqual([...firstPage, ...secondPage], [bulk.id, ...copies])
  await ack('dave', ...secondPage)
  assert.deepEqual(await inbox('dave'), [])

  await db.prepare("UPDATE users SET display_name = '验收群主' WHERE id = 'dave'").run()
  const member = { id: 'assistant-' + randomUUID(), profileId: 'athena:personal', name: 'Apollo', character: 'apollo' }
  const peer = { id: 'assistant-' + randomUUID(), profileId: 'athena:' + randomUUID(), name: 'Nausicaa', character: 'nausicaa' }
  const groupInput = { id: randomUUID(), name: '智能体验收群', memberIds: ['neighbor'], assistants: [member, peer] }
  const newGroup = (await expectJson(await post('/rooms/with-assistants', 'dave', groupInput), 201)).room
  assert.deepEqual(newGroup.assistants, [member, peer].map(seat => ({ ...seat, name: seat === member ? '验收群主的数字分身' : '验收群主的' + seat.name, ownerId: 'dave' }))
    .sort((left, right) => left.id.localeCompare(right.id)))
  assert.deepEqual(newGroup.memberIds, ['dave', 'neighbor'])
  assert.deepEqual((await getDirectory('neighbor')).rooms.find(item => item.id === newGroup.id), newGroup)
  assert.ok(!(await getDirectory('outsider')).rooms.some(item => item.id === newGroup.id))
  assert.deepEqual((await expectJson(await post('/rooms/with-assistants', 'dave', groupInput))).room, newGroup)
  const mentioned = { id: randomUUID(), roomId: newGroup.id, text: '@验收群主的Apollo 帮我整理一下。', mentions: [member.id] }
  await expectJson(await send('neighbor', mentioned))
  assert.ok((await inbox('dave')).some(message => message.id === mentioned.id && message.mentions.includes(member.id)))
  await ack('dave', mentioned.id)
  const typing = { roomId: newGroup.id, assistantId: member.id, messageId: mentioned.id, active: true }
  const readTyping = async user => (await expectJson(await request('/inbox', user, { headers: {
    'x-ework-im-visible-room': newGroup.id
  } }))).assistantTyping
  assert.deepEqual(await readTyping('neighbor'), [])
  await error(post('/rooms/assistant-typing', 'neighbor', typing), 403, 'MESSAGE_TARGET_UNAVAILABLE')
  await error(post('/rooms/assistant-typing', 'dave', { ...typing, messageId: randomUUID() }), 403, 'MESSAGE_TARGET_UNAVAILABLE')
  await expectJson(await post('/rooms/assistant-typing', 'dave', typing))
  assert.deepEqual(await readTyping('neighbor'), [member.id])
  assert.deepEqual(await readTyping('outsider'), [])
  await expectJson(await post('/rooms/assistant-typing', 'dave', { ...typing, active: false }))
  assert.deepEqual(await readTyping('neighbor'), [])
  await expectJson(await post('/rooms/assistant-typing', 'dave', typing))
  const reply = { id: randomUUID(), roomId: newGroup.id, assistantId: member.id, replyTo: mentioned.id,
    text: '@验收群主的Nausicaa 请补充下一步。', mentions: [peer.id, member.id] }
  const assigned = { ...reply, groupAssignments: [{ assistantId: peer.id, task: '请补充下一步。' },
    { assistantId: member.id, task: '这个自我分工会被忽略' }] }
  await error(send('neighbor', { ...mentioned, id: randomUUID(), groupAssignments: [{ assistantId: member.id, task: '权限校验' }] }), 400, 'INVALID_REQUEST')
  await error(send('neighbor', reply), 403, 'MESSAGE_TARGET_UNAVAILABLE')
  await error(send('dave', { ...reply, id: randomUUID(), replyTo: randomUUID() }), 403, 'MESSAGE_TARGET_UNAVAILABLE')
  const delivered = (await expectJson(await send('dave', assigned))).message
  assert.equal(delivered.senderId, member.id)
  assert.equal(delivered.senderName, '验收群主的数字分身')
  assert.deepEqual(delivered.mentions, [peer.id])
  assert.deepEqual(delivered.groupAssignments, [{ assistantId: peer.id, task: '请补充下一步。' }])
  assert.deepEqual((await inbox('neighbor')).find(message => message.id === reply.id), delivered)
  assert.deepEqual(await readTyping('neighbor'), [])
  assert.deepEqual((await expectJson(await send('dave', assigned))).message, delivered)
  await error(send('dave', { ...reply, id: randomUUID() }), 403, 'MESSAGE_TARGET_UNAVAILABLE')
  await ack('neighbor', reply.id)
  const peerReply = { ...reply, id: randomUUID(), assistantId: peer.id, replyTo: reply.id,
    text: '@验收群主的Apollo 已准备好下一步。', mentions: [member.id],
    groupAssignments: [{ assistantId: member.id, task: '请再次检查。' }] }
  await error(send('dave', { ...peerReply, mentions: ['neighbor'] }), 400, 'INVALID_REQUEST')
  const peerSent = (await expectJson(await send('dave', peerReply))).message
  assert.deepEqual(peerSent.mentions, [])
  assert.equal(peerSent.groupAssignments, undefined)
  assert.deepEqual((await inbox('neighbor')).find(message => message.id === peerSent.id), peerSent)
  await error(send('dave', { ...reply, id: randomUUID(), replyTo: peerSent.id }), 403, 'MESSAGE_TARGET_UNAVAILABLE')
  await ack('neighbor', peerSent.id)
  const followUp = { ...mentioned, id: randomUUID(), replyTo: reply.id, text: '请把刚才的方案展开。' }
  await expectJson(await send('neighbor', followUp))
  const followed = (await expectJson(await send('dave', { ...reply, id: randomUUID(), replyTo: followUp.id, mentions: [] }))).message
  assert.equal(followed.replyTo, followUp.id)
  await ack('dave', followUp.id)
  await ack('neighbor', followed.id)
  // Old acknowledged replies no longer have a mail payload. Their recorded
  // agent assignment still provides the authoritative group scope.
  await db.prepare('UPDATE yigoutong_send_receipts SET reaction_room=NULL WHERE id=?').bind(followed.id).run()
  assert.equal(await db.prepare('SELECT id FROM yigoutong_mail WHERE id=?').bind(followed.id).first(), null)
  const agentReaction = { emoji: '👍', userId: 'neighbor', name: 'neighbor' }
  assert.deepEqual(await expectJson(await setReaction('neighbor', followed.id, '👍', true)), { reactions: [agentReaction] })
  assert.deepEqual(await expectJson(await readReactions('dave', followed.id)), { messages: [{ id: followed.id, reactions: [agentReaction] }] })
  assert.deepEqual(await readTyping('dave'), [])
  assert.deepEqual(await inbox('dave'), [])
  await error(setReaction('outsider', followed.id, '👍', true), 404, 'MESSAGE_REACTION_UNAVAILABLE')
  assert.deepEqual(await expectJson(await setReaction('neighbor', followed.id, '👍', false)), { reactions: [] })
  const myTask = { ...mentioned, id: randomUUID(), replyTo: reply.id, text: '那你做个 PPT 给我。' }
  const othersTask = { ...myTask, id: randomUUID() }
  const generated = await put(randomUUID(), '报告.txt', '智能体生成的报告', 'dave')
  const report = { ...reply, id: randomUUID(), replyTo: myTask.id, mentions: [], text: '报告已生成。', attachments: [generated] }
  await expectJson(await send('dave', myTask))
  await expectJson(await send('neighbor', othersTask))
  await error(send('dave', { ...report, id: randomUUID(), replyTo: othersTask.id }), 403, 'MESSAGE_TARGET_UNAVAILABLE')
  await ack('dave', othersTask.id)
  await error(send('neighbor', report), 403, 'MESSAGE_TARGET_UNAVAILABLE')
  await error(send('dave', { ...report, mentions: [peer.id] }), 400, 'INVALID_REQUEST')
  const fileReply = (await expectJson(await send('dave', report))).message
  assert.deepEqual(fileReply.attachments, [generated])
  assert.equal(fileReply.senderId, member.id)
  assert.deepEqual((await inbox('neighbor')).find(message => message.id === fileReply.id), fileReply)
  assert.equal(await (await request('/attachments/' + generated.id, 'neighbor')).text(), '智能体生成的报告')
  await error(request('/attachments/' + generated.id, 'outsider'), 404, 'ATTACHMENT_NOT_FOUND')
  assert.deepEqual((await expectJson(await send('dave', report))).message, fileReply)
  await ack('neighbor', myTask.id, fileReply.id)
  const profilePath = '/assistant-sync/profile/' + encodeURIComponent(member.profileId)
  const assistantProfile = { name: member.name, character: member.character, persona: '仅供此测试使用' }
  const saveProfile = (revision, value, user = 'dave') => request(profilePath, user, {
    method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ revision, value })
  })
  const pendingMention = { ...mentioned, id: randomUUID() }
  await expectJson(await send('neighbor', pendingMention))
  await expectJson(await post('/rooms/assistant-typing', 'dave', { ...typing, messageId: pendingMention.id }))
  await expectJson(await saveProfile(0, { ...assistantProfile, groupMentionEnabled: false }))
  await expectJson(await saveProfile(1, assistantProfile)) // Older clients omit the new field.
  const gatedSeat = (await getDirectory('neighbor')).rooms.find(item => item.id === newGroup.id).assistants.find(item => item.id === member.id)
  assert.equal(gatedSeat.groupMentionEnabled, false)
  assert.equal(gatedSeat.persona, undefined)
  assert.deepEqual(await readTyping('neighbor'), [])
  await error(send('dave', { ...reply, id: randomUUID(), replyTo: pendingMention.id, mentions: [] }), 403, 'MESSAGE_TARGET_UNAVAILABLE')
  const blockedMention = { ...mentioned, id: randomUUID(), mentions: [member.id, 'neighbor', peer.id] }
  const acceptedMention = (await expectJson(await send('neighbor', blockedMention))).message
  assert.deepEqual(acceptedMention.mentions, ['neighbor', peer.id])
  assert.deepEqual((await inbox('dave')).find(message => message.id === blockedMention.id).mentions, acceptedMention.mentions)
  await error(post('/rooms/assistant-typing', 'dave', { ...typing, messageId: blockedMention.id }), 403, 'MESSAGE_TARGET_UNAVAILABLE')
  const blockedQuote = { ...mentioned, id: randomUUID(), replyTo: followed.id, text: '继续回答：验收口令是什么？' }
  assert.deepEqual((await expectJson(await send('neighbor', blockedQuote))).message.mentions, [])
  await error(send('dave', { ...reply, id: randomUUID(), replyTo: blockedQuote.id, mentions: [] }), 403, 'MESSAGE_TARGET_UNAVAILABLE')
  const handoffOrigin = { ...mentioned, id: randomUUID(), mentions: [peer.id], text: '@验收群主的Nausicaa 先做第一项。' }
  await expectJson(await send('dave', handoffOrigin))
  const blockedHandoff = { ...peerReply, id: randomUUID(), replyTo: handoffOrigin.id }
  const handoffResult = (await expectJson(await send('dave', blockedHandoff))).message
  assert.deepEqual(handoffResult.mentions, [])
  assert.equal(handoffResult.groupAssignments, undefined)
  await error(post('/rooms/assistant-typing', 'dave', { ...typing, messageId: blockedHandoff.id }), 403, 'MESSAGE_TARGET_UNAVAILABLE')
  await error(send('dave', { ...reply, id: randomUUID(), replyTo: blockedHandoff.id, mentions: [] }), 403, 'MESSAGE_TARGET_UNAVAILABLE')
  await ack('dave', pendingMention.id, blockedMention.id, blockedQuote.id)
  await ack('neighbor', blockedHandoff.id, handoffOrigin.id)
  await expectJson(await saveProfile(2, { ...assistantProfile, groupMentionEnabled: true }))
  assert.equal((await getDirectory('neighbor')).rooms.find(item => item.id === newGroup.id).assistants.find(item => item.id === member.id).groupMentionEnabled, undefined)
  const alone = (await expectJson(await post('/rooms/with-assistants', 'dave', { name: '自己和智能体', memberIds: [], assistants: [member] }), 201)).room
  const soloMention = { id: randomUUID(), roomId: alone.id, text: '@验收群主的Apollo 你好。', mentions: [member.id] }
  await expectJson(await saveProfile(3, { ...assistantProfile, character: 'paris', name: 'Paris' }))
  const renamedRooms = (await getDirectory('dave')).rooms
  for (const id of [newGroup.id, alone.id]) {
    const seat = renamedRooms.find(room => room.id === id).assistants.find(seat => seat.id === member.id)
    assert.equal(seat.name, '验收群主的数字分身')
    assert.equal(seat.character, 'paris')
  }
  await expectJson(await send('dave', soloMention))
  const soloResponse = await expectJson(await send('dave', { ...reply, id: randomUUID(), roomId: alone.id, replyTo: soloMention.id, mentions: [] }))
  assert.equal(soloResponse.message.senderName, '验收群主的数字分身')
  await error(send('dave', { ...reply, id: randomUUID(), roomId: alone.id }), 403, 'MESSAGE_TARGET_UNAVAILABLE')
  const reminders = (user, action, fields = {}) => action === 'list'
    ? request('/rooms/assistant-reminders', user) : post('/rooms/assistant-reminders', user, { action, ...fields })
  const instruction = {
    id: randomUUID(), roomId: newGroup.id,
    text: '@验收群主的Apollo 每天晚上8点在群里提醒大家看新闻', mentions: [member.id]
  }
  const reminderInput = {
    id: instruction.id, roomId: newGroup.id, assistantId: member.id, title: '晚上八点看新闻',
    body: '提醒大家，记得看新闻。',
    schedule: { frequency: 'daily', time: '20:00', timezone: 'Asia/Shanghai', weekday: 1, date: '' }
  }
  await expectJson(await send('dave', instruction))
  await error(await reminders('neighbor', 'create', reminderInput), 403, 'GROUP_REMINDER_UNAVAILABLE')
  await error(await reminders('dave', 'create', { ...reminderInput, id: mentioned.id }), 403, 'GROUP_REMINDER_UNAVAILABLE')
  await error(await reminders('dave', 'create', { ...reminderInput, id: reply.id, assistantId: peer.id }), 403, 'GROUP_REMINDER_UNAVAILABLE')
  await error(await reminders('dave', 'create', { ...reminderInput, roomId: alone.id }), 403, 'GROUP_REMINDER_UNAVAILABLE')
  await error(await reminders('dave', 'create', { ...reminderInput, schedule: { ...reminderInput.schedule, time: '30:00' } }), 400, 'INVALID_GROUP_REMINDER')
  const planned = (await expectJson(await reminders('dave', 'create', reminderInput))).task
  assert.equal(new Date(planned.nextRun).toISOString().slice(11, 16), '12:00')
  assert.deepEqual((await expectJson(await reminders('dave', 'create', reminderInput))).task, planned)
  assert.deepEqual((await expectJson(await reminders('neighbor', 'list'))).tasks, [])
  await error(await reminders('neighbor', 'pause', { id: planned.id }), 403, 'GROUP_REMINDER_UNAVAILABLE')
  const reminderInbox = async user => (await inbox(user)).filter(message => message.text === reminderInput.body)
  await sendDueGroupReminders(db, planned.nextRun - 1)
  assert.deepEqual(await reminderInbox('neighbor'), [])
  await Promise.all([sendDueGroupReminders(db, planned.nextRun), sendDueGroupReminders(db, planned.nextRun)])
  const [newsReminder] = await reminderInbox('neighbor')
  assert.equal(newsReminder.senderId, member.id)
  assert.equal(newsReminder.senderName, '验收群主的数字分身')
  await expectJson(await saveProfile(4, { ...assistantProfile, groupMentionEnabled: true }))
  assert.equal(newsReminder.replyTo, undefined)
  assert.deepEqual(newsReminder.mentions, [])
  assert.deepEqual(await reminderInbox('neighbor'), [newsReminder])
  assert.deepEqual(await reminderInbox('dave'), [newsReminder])
  assert.deepEqual(await reminderInbox('outsider'), [])
  await ack('neighbor', newsReminder.id)
  await ack('dave', newsReminder.id)
  const advanced = (await expectJson(await reminders('dave', 'list'))).tasks.find(task => task.id === planned.id)
  assert.equal(advanced.nextRun, planned.nextRun + 86400000)
  await sendDueGroupReminders(db, advanced.nextRun)
  assert.equal((await reminderInbox('neighbor')).length, 1)
  for (const user of ['dave', 'neighbor']) await ack(user, ...(await reminderInbox(user)).map(message => message.id))
  await expectJson(await reminders('dave', 'pause', { id: planned.id }))
  await sendDueGroupReminders(db, advanced.nextRun + 86400000)
  assert.deepEqual(await reminderInbox('neighbor'), [])
  await expectJson(await reminders('dave', 'resume', { id: planned.id }))
  const requestId = randomUUID()
  await expectJson(await reminders('dave', 'run', { id: planned.id, requestId }))
  await expectJson(await reminders('dave', 'run', { id: planned.id, requestId }))
  assert.equal((await reminderInbox('neighbor')).length, 1)
  for (const user of ['dave', 'neighbor']) await ack(user, ...(await reminderInbox(user)).map(message => message.id))
  await expectJson(await post('/messages/recall', 'dave', { id: instruction.id }))
  assert.deepEqual((await expectJson(await reminders('dave', 'list'))).tasks, [])
  await sendDueGroupReminders(db, advanced.nextRun + 86400000)
  assert.deepEqual(await reminderInbox('neighbor'), [])

  const once = { ...instruction, id: randomUUID(), text: '@验收群主的Apollo 明天早上9点在本群提醒交周报' }
  await expectJson(await send('dave', once))
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10)
  const oncePlan = (await expectJson(await reminders('dave', 'create', {
    ...reminderInput, id: once.id, title: '提交周报提醒', body: '请提交周报。',
    schedule: { ...reminderInput.schedule, frequency: 'once', time: '09:00', date: tomorrow }
  }))).task
  await sendDueGroupReminders(db, oncePlan.nextRun)
  await sendDueGroupReminders(db, oncePlan.nextRun + 86400000)
  const reportMessages = (await inbox('neighbor')).filter(message => message.text === '请提交周报。')
  assert.equal(reportMessages.length, 1)
  assert.equal(reportMessages[0].senderId, member.id)
  assert.equal((await expectJson(await reminders('dave', 'list'))).tasks[0].state, 'completed')

  const removedAgent = (await expectJson(await manage('dave', newGroup.id, 'remove', { memberId: member.id }))).room
  assert.equal(removedAgent.assistantDepartures.at(-1).reason, 'removed')
  assert.equal(removedAgent.assistantDepartures.at(-1).people[0].id, member.id)
  assert.deepEqual((await getDirectory('neighbor')).rooms.find(room => room.id === newGroup.id).assistantDepartures,
    removedAgent.assistantDepartures)
  assert.deepEqual(removedAgent.assistants.map(seat => seat.id), [peer.id])
  assert.deepEqual((await expectJson(await reminders('dave', 'list'))).tasks, [])
  await error(send('neighbor', { ...mentioned, id: randomUUID() }), 403, 'MESSAGE_TARGET_UNAVAILABLE')
  await error(send('dave', { ...reply, id: randomUUID() }), 403, 'MESSAGE_TARGET_UNAVAILABLE')

  // Upgrade an existing orphan, then cover deletion both before and after first sync.
  const writeChild = (child, revision, value) => request('/assistant-sync/profile/' + encodeURIComponent(child.profileId), 'dave', {
    method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ revision, value })
  }).then(response => expectJson(response))
  const inviteAgent = (who, id, seat) => post('/rooms/invite-with-assistants', who, { id, memberIds: [], assistants: [seat] })
  const seatIds = async id => (await getDirectory('neighbor')).rooms.find(room => room.id === id).assistants?.map(a => a.id) ?? []
  await db.exec('DROP TRIGGER yigoutong_assistant_delete_seats_on_insert')
  await writeChild(peer, 0, null)
  await applyMigration('0035_remove_deleted_group_assistants.sql')
  assert.deepEqual(await seatIds(newGroup.id), [])
  const child = { ...peer, id: 'assistant-' + randomUUID(), profileId: 'athena:' + randomUUID() }
  const otherOwner = { ...child, id: 'assistant-' + randomUUID() }
  const secondSeat = { ...child, id: 'assistant-' + randomUUID() }
  await writeChild(child, 0, assistantProfile)
  await expectJson(await inviteAgent('dave', newGroup.id, child))
  await expectJson(await inviteAgent('neighbor', newGroup.id, otherOwner))
  const secondGroup = { ...groupInput, id: randomUUID(), assistants: [secondSeat] }
  await expectJson(await post('/rooms/with-assistants', 'dave', secondGroup), 201)
  const childMention = { ...mentioned, id: randomUUID(), mentions: [child.id] }
  await expectJson(await send('neighbor', childMention))
  await expectJson(await post('/rooms/assistant-typing', 'dave', { ...typing, assistantId: child.id, messageId: childMention.id }))
  await writeChild(child, 1, null)
  const departures = async id => (await getDirectory('neighbor')).rooms.find(room => room.id === id).assistantDepartures
  for (const [roomId, seat] of [[newGroup.id, child], [secondGroup.id, secondSeat]]) {
    const events = (await departures(roomId)).filter(event => event.people[0].id === seat.id)
    assert.equal(events.length, 1)
    assert.equal(events[0].reason, 'deleted')
    assert.equal(events[0].people[0].name, '验收群主的' + assistantProfile.name)
    assert.ok(Number.isSafeInteger(events[0].createdAt) && events[0].createdAt >= now)
  }
  assert.deepEqual(await seatIds(newGroup.id), [otherOwner.id])
  assert.deepEqual(await seatIds(secondGroup.id), [])
  assert.deepEqual(await readTyping('neighbor'), [])
  assert.ok(await db.prepare('SELECT 1 FROM yigoutong_history_messages WHERE id=?').bind(childMention.id).first())
  await error(send('neighbor', { ...childMention, id: randomUUID() }), 403, 'MESSAGE_TARGET_UNAVAILABLE')
  await error(send('dave', { ...reply, id: randomUUID(), assistantId: child.id, replyTo: childMention.id, mentions: [] }), 403, 'MESSAGE_TARGET_UNAVAILABLE')
  await error(inviteAgent('dave', newGroup.id, child), 403, 'ROOM_MEMBERS_UNAVAILABLE')
  await error(post('/rooms/with-assistants', 'dave', { ...secondGroup, id: randomUUID() }), 403, 'ROOM_MEMBERS_UNAVAILABLE')
  const offline = { ...child, id: 'assistant-' + randomUUID(), profileId: 'athena:' + randomUUID() }
  await expectJson(await inviteAgent('dave', secondGroup.id, offline))
  assert.deepEqual(await seatIds(secondGroup.id), [offline.id])
  await writeChild(offline, 0, null)
  assert.equal((await departures(secondGroup.id)).filter(event => event.people[0].id === offline.id && event.reason === 'deleted').length, 1)
  assert.deepEqual(await seatIds(secondGroup.id), [])

  console.log('Messaging Worker passed display names, organization membership, group and contact authorization, direct delivery, merged forwarding and attachment access, inbox sizing, rate limiting, retries, recall, ACK, expiry, and cross-account scheduled group reminders.')
  }
} finally {
  await mf.dispose()
}
