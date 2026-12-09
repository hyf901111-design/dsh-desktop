import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Miniflare, convertV4MiniflareOptions } from 'miniflare'
import { handleAccountRequest, hash } from '../services/accounts/auth.js'
import { AdminRepository } from '../services/admin-console/repository.mjs'

const sandbox = new Miniflare(convertV4MiniflareOptions({
  workers: [{
    modules: true,
    script: 'export default {}',
    compatibilityDate: '2026-08-27',
    d1Databases: { ACCOUNTS_DB: 'invite-display-name-test' }
  }]
}))
try {
  const db = await sandbox.getD1Database('ACCOUNTS_DB')
  const migrate = name => db.exec(readFileSync(
    new URL('../services/accounts/migrations/' + name, import.meta.url), 'utf8'
  ).replace(/^--.*$/gm, '').replaceAll('\n', ' '))
  for (const name of ['0001_accounts.sql', '0002_research_boards.sql', '0003_admin_console.sql', '0011_user_display_name.sql']) {
    await migrate(name)
  }
  async function seedInvite(code, uses, label) {
    const digest = hash(code)
    await db.prepare('INSERT INTO invites(hash,expires_at,max_uses) VALUES(?,unixepoch()+3600,?)').bind(digest, uses).run()
    if (label !== undefined) await db.prepare(
      'INSERT INTO admin_invite_metadata(invite_hash,label,created_at,created_by) VALUES(?,?,1,?)'
    ).bind(digest, label, 'fixture').run()
    return digest
  }
  async function seedUser(username, digest, displayName) {
    await db.prepare('INSERT INTO users(id,username,password_hash,invite_hash,created_at,display_name) VALUES(?,?,?,?,unixepoch(),?)')
      .bind(crypto.randomUUID(), username, 'fixture-password-hash', digest, displayName).run()
  }
  const namedLegacy = await seedInvite('legacy-named-single', 1, '原备注')
  const missingLegacy = await seedInvite('legacy-missing-single', 1)
  const shared = await seedInvite('legacy-shared-group', 2, '团队备注')
  const unnamed = await seedInvite('legacy-unnamed-single', 1, '保留备注')
  const oldUnredeemed = 'legacy-unredeemed-code'
  await seedInvite(oldUnredeemed, 1, '历史的批次备注')
  await seedUser('legacy_named', namedLegacy, '修正姓名')
  await seedUser('legacy_missing', missingLegacy, '补上姓名')
  await seedUser('shared_first', shared, '共享第一人')
  await seedUser('shared_second', shared, '共享第二人')
  await seedUser('legacy_unnamed', unnamed, null)

  await migrate('0018_invite_display_names.sql')
  const inviteNote = digest => db.prepare(
    'SELECT label,created_at FROM admin_invite_metadata WHERE invite_hash=?'
  ).bind(digest).first()
  assert.deepEqual(await inviteNote(namedLegacy), { label: '修正姓名', created_at: 1 })
  assert.deepEqual(await inviteNote(missingLegacy), { label: '补上姓名', created_at: 0 })
  assert.deepEqual(await inviteNote(shared), { label: '团队备注', created_at: 1 })
  assert.deepEqual(await inviteNote(unnamed), { label: '保留备注', created_at: 1 })
  assert.equal((await inviteNote(hash(oldUnredeemed))).label, '历史的批次备注')
  const admin = new AdminRepository(db)
  const create = (label, count = 1, maxUses = 1) => admin.createInvites({
    operationId: crypto.randomUUID(), reason: '测试邀请码显示名', label, count, maxUses, days: 7
  })
  const auth = (action, data, token) => handleAccountRequest(new Request('https://account.test/v1/account/' + action, {
    method: data ? 'POST' : 'GET',
    headers: {
      'content-type': 'application/json', 'cf-connecting-ip': '192.0.2.19',
      ...(token ? { authorization: 'Bearer ' + token } : {})
    },
    ...(data ? { body: JSON.stringify(data) } : {})
  }), { ACCOUNTS_DB: db })
  const register = (username, invite) => auth('register', { username, invite, password: 'Synthetic7Password' })
  const personal = (await create('  李测试  ')).invites[0]
  const registration = await register('new_named_user', personal.code)
  assert.equal(registration.status, 200)
  const { token, user } = await registration.json()
  assert.equal(user.displayName, '李测试')
  assert.equal(user.username, 'new_named_user')
  assert.equal((await inviteNote(personal.id)).label, '李测试')
  assert.equal((await (await auth('me', null, token)).json()).user.displayName, '李测试')
  assert.equal((await register('second_redeemer', personal.code)).status, 400)

  const multiUse = (await create('团队试用', 1, 2)).invites[0]
  const batch = (await create('批量试用', 2)).invites[0]
  const blank = (await create('　 ')).invites[0]
  for (const [i, code] of [multiUse.code, batch.code, blank.code, oldUnredeemed].entries()) {
    const response = await register('username_' + i, code)
    assert.equal(response.status, 200)
    assert.equal((await response.json()).user.displayName, null)
  }
  await assert.rejects(create('名'.repeat(61)), /显示名称最多 60/)
  await assert.rejects(create('不可见\u202E控制符'), /无效字符/)

  console.log('邀请码个人备注、批量和共享备注、历史邀请码、注册返回与再次核销检查通过。')
} finally {
  await sandbox.dispose()
}
