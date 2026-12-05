import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { build } from 'esbuild'
import { Miniflare, convertV4MiniflareOptions } from 'miniflare'
import { hash } from '../services/accounts/auth.js'
import { removeExpired } from '../services/messaging/repository.js'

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
    ratelimits: { MESSAGING_WRITE_LIMITER: { namespace_id: '2026120501', simple: { limit: 40, period: 60 } } }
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
  const body = await response.json()
  assert.equal(response.status, status, JSON.stringify(body))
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
const count = async (db, table) => (await db.prepare('SELECT COUNT(*) AS n FROM ' + table).first()).n

try {
  const db = await mf.getD1Database('ACCOUNTS_DB')
  const bucket = await mf.getR2Bucket('MESSAGING_ATTACHMENTS')
  for (const filename of [
    '0001_accounts.sql', '0002_research_boards.sql', '0010_yigoutong.sql', '0012_yigoutong_external_contacts.sql'
  ]) {
    const migration = await readFile('services/accounts/migrations/' + filename, 'utf8')
    await db.exec(migration.replaceAll('\n', ' '))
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
  const addMember = (user, org) => db.prepare(`
    INSERT INTO yigoutong_organization_members (user_id, organization_id, created_at) VALUES (?, ?, ?)
  `).bind(user, org, now).run()
  for (const user of ['alice', 'bob', 'carla', 'dave', 'disabled']) await addMember(user, 'A')
  await addMember('outsider', 'B')
  await addMember('neighbor', 'B')

  await error(request('/directory'), 401, 'LOGIN_REQUIRED')
  await error(request('/inbox', 'disabled'), 401, 'LOGIN_REQUIRED')
  await error(request('/inbox', 'unassigned'), 403, 'MESSAGING_ORGANIZATION_REQUIRED')
  assert.deepEqual(await getDirectory('unassigned'), {
    self: { id: 'unassigned', name: 'unassigned' }, organization: null, contacts: [], externalContacts: [], rooms: []
  })
  const directory = await getDirectory('alice')
  assert.deepEqual(directory.organization, { id: 'A', name: '同一组织' })
  assert.deepEqual(directory.contacts.map(contact => contact.id), ['bob', 'carla', 'dave'])
  const lookup = (user, publicId) => post('/contacts/lookup', user, { publicId })
  const addContact = (user, publicId, contactId) => post('/contacts/add', user, { publicId, contactId })
  const externalMatch = {
    contact: { id: 'outsider', name: 'outsider' }, organizationId: 'A', external: true, added: false
  }
  assert.deepEqual(await expectJson(await lookup('alice', '0000000005')), externalMatch)
  assert.deepEqual((await getDirectory('alice')).externalContacts, [])
  await error(lookup(undefined, '0000000002'), 401, 'LOGIN_REQUIRED')
  await error(lookup('unassigned', '0000000002'), 403, 'MESSAGING_ORGANIZATION_REQUIRED')
  await error(lookup('alice', 'bob'), 400, 'INVALID_PUBLIC_ID')
  const sameOrgMatch = { contact: { id: 'bob', name: 'bob' }, organizationId: 'A', external: false, added: false }
  assert.deepEqual(await expectJson(await lookup('alice', '0000000002')), sameOrgMatch)
  assert.deepEqual(await expectJson(await addContact('alice', '0000000002', 'bob')), sameOrgMatch)
  await error(lookup('alice', '0000000001'), 409, 'MESSAGING_CONTACT_SELF')
  await error(addContact('alice', '0000000001', 'alice'), 409, 'MESSAGING_CONTACT_SELF')
  await error(addContact('alice', '0000000005'), 400, 'INVALID_REQUEST')
  await error(addContact('alice', '0000000005', 'bob'), 404, 'MESSAGING_CONTACT_UNAVAILABLE')
  await error(addContact('unassigned', '0000000001', 'alice'), 403, 'MESSAGING_ORGANIZATION_REQUIRED')
  await error(addContact('disabled', '0000000001', 'alice'), 401, 'LOGIN_REQUIRED')
  for (const [publicId, contactId] of [['0000000006', 'unassigned'], ['0000000007', 'disabled'], ['9999999999', 'outsider']]) {
    await error(lookup('alice', publicId), 404, 'MESSAGING_CONTACT_UNAVAILABLE')
    await error(addContact('alice', publicId, contactId), 404, 'MESSAGING_CONTACT_UNAVAILABLE')
  }
  assert.equal(await count(db, 'yigoutong_external_contacts'), 0)

  const roomInput = { id: randomUUID(), name: '设计评审', memberIds: ['bob', 'carla', 'alice', 'bob'] }
  const room = (await expectJson(await post('/rooms', 'alice', roomInput), 201)).room
  assert.deepEqual(room, { id: roomInput.id, name: roomInput.name, memberIds: ['alice', 'bob', 'carla'] })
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
    contacts: [{ id: 'neighbor', name: 'neighbor' }], externalContacts: [{ id: 'alice', name: 'alice', added: false }], rooms: []
  })
  assert.deepEqual((await getDirectory('neighbor')).externalContacts, [])
  await error(send('neighbor', { id: randomUUID(), text: '同组织联系人不可传递授权', recipientId: 'alice' }),
    403, 'MESSAGE_TARGET_UNAVAILABLE')
  await error(post('/rooms', 'alice', { name: '跨组织群组', memberIds: ['bob', 'outsider'] }), 403, 'ROOM_MEMBERS_UNAVAILABLE')
  await error(send('outsider', { id: randomUUID(), text: '跨组织群组投递', roomId: room.id }), 403, 'MESSAGE_TARGET_UNAVAILABLE')
  await error(send('alice', { id: randomUUID(), text: '群内提到跨组织联系人', roomId: room.id, mentions: ['outsider'] }),
    403, 'MESSAGE_TARGET_UNAVAILABLE')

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

  assert.deepEqual(await ack('outsider', group.id), { ok: true })
  assert.deepEqual(await inbox('bob'), [first])
  await ack('bob', group.id)
  await ack('bob', group.id)
  await error(request('/attachments/' + attachment.id, 'bob'), 404, 'ATTACHMENT_NOT_FOUND')
  assert.equal((await request('/attachments/' + attachment.id, 'carla')).status, 200)
  await ack('carla', group.id)
  assert.equal(await count(db, 'yigoutong_mail'), 0)
  assert.equal(await count(db, 'yigoutong_deliveries'), 0)
  assert.equal((await bucket.list()).objects.length, 1)
  assert.deepEqual(await put(attachment.id, attachment.name, bytes), attachment)
  await error(request('/attachments/' + attachment.id, 'alice'), 404, 'ATTACHMENT_NOT_FOUND')
  await removeExpired(db, bucket, Date.now())
  assert.equal((await bucket.list()).objects.length, 0)
  assert.equal(await count(db, 'yigoutong_attachments'), 0)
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

  for (let attempt = 0; attempt < 40; attempt++) {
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
  assert.equal(await count(db, 'yigoutong_attachments'), 0)
  assert.equal((await bucket.list()).objects.length, 0)

  const finalAttachment = await put(randomUUID(), '组织删除.txt', 'remove org')
  await expectJson(await send('alice', { id: randomUUID(), text: '组织删除', recipientId: 'bob', attachments: [finalAttachment] }))
  await db.prepare("DELETE FROM yigoutong_organizations WHERE id = 'A'").run()
  assert.equal((await expectJson(await request('/directory', 'alice'))).organization, null)
  await error(request('/attachments/' + finalAttachment.id, 'bob'), 403, 'MESSAGING_ORGANIZATION_REQUIRED')
  await removeExpired(db, bucket, Date.now())
  assert.equal((await bucket.list()).objects.length, 0)
  assert.equal(await count(db, 'yigoutong_mail'), 0)
  assert.equal(await count(db, 'yigoutong_rooms'), 0)

  console.log('Messaging Worker passed exact-ID contact confirmation, bilateral direct delivery, rate limiting, organization and attachment scope, concurrent retries, ACK, revocation, and expiry.')
} finally {
  await mf.dispose()
}
