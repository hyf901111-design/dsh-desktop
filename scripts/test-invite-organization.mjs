import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Miniflare, convertV4MiniflareOptions } from 'miniflare'
import { handleAccountRequest } from '../services/accounts/auth.js'
import { handleAdminApi } from '../services/admin-console/api.mjs'
import { AdminRepository } from '../services/admin-console/repository.mjs'

const sandbox = new Miniflare(convertV4MiniflareOptions({ workers: [{
  modules: true, script: 'export default {}', compatibilityDate: '2026-08-27',
  d1Databases: { ACCOUNTS_DB: 'invite-org-test' }
}] }))
try {
  const db = await sandbox.getD1Database('ACCOUNTS_DB')
  const migrate = name => db.exec(readFileSync(
    new URL('../services/accounts/migrations/' + name + '.sql', import.meta.url), 'utf8'
  ).replace(/^--.*$/gm, '').replaceAll('\n', ' '))
  for (const name of ['0001_accounts', '0002_research_boards', '0003_admin_console', '0010_yigoutong',
    '0011_user_display_name', '0016_yigoutong_multiple_organizations', '0018_invite_display_names']) await migrate(name)

  const admin = new AdminRepository(db)
  const action = data => ({ reason: '测试管理员预设组织', operationId: crypto.randomUUID(), ...data })
  const api = (data, path = '/api/invites') => handleAdminApi(new Request('https://admin.test' + path, data && {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data)
  }), admin)
  const input = data => action({ count: 1, maxUses: 1, days: 7, label: '林测试', ...data })
  const create = async data => {
    const response = await api(input(data))
    assert.equal(response.status, 200)
    return (await response.json()).invites
  }
  const register = async (username, invite, expected = 200) => {
    const response = await handleAccountRequest(new Request('https://accounts.test/v1/account/register', {
      method: 'POST', headers: { 'content-type': 'application/json', 'cf-connecting-ip': '192.0.2.71' },
      body: JSON.stringify({ username, invite: invite.code, password: 'Synthetic7Password', organizationId: 'forged' })
    }), { ACCOUNTS_DB: db })
    assert.equal(response.status, expected)
    return (await response.json()).user
  }
  const memberships = async id => (await db.prepare(`
    SELECT a.organization_id AS org, a.membership_id = s.membership_id AS sameSeat
    FROM yigoutong_org_assignments a JOIN yigoutong_organization_members s ON s.user_id=a.user_id
    WHERE a.user_id=?`).bind(id).all()).results
  const list = async () => (await (await api()).json()).invites
  await db.prepare("INSERT INTO yigoutong_organizations VALUES('team-a','研究部',1,1),('forged','另一个组织',1,1)").run()
  const [old] = await create({})
  const preset = { organizationId: 'team-a' }
  assert.equal((await api(input(preset))).status, 503)
  assert.equal((await list()).length, 1)
  await migrate('0056_invite_organization')
  assert.deepEqual(await memberships((await register('old_user', old)).id), [])
  const [unassigned] = await create({})
  assert.deepEqual(await memberships((await register('plain_user', unassigned)).id), [])
  for (const organizationId of ['bad id', {}, 2]) assert.equal((await api(input({ organizationId }))).status, 400)
  assert.equal((await api(input({ organizationId: 'missing' }))).status, 404)
  assert.equal((await list()).length, 2)
  const request = input(preset)
  const [personal] = (await (await api(request)).json()).invites
  assert.equal(personal.organizationName, '研究部')
  const audit = await db.prepare('SELECT target_label FROM admin_audit WHERE id=?').bind(request.operationId).first()
  assert.match(audit.target_label, /研究部/)
  assert.ok(!audit.target_label.includes(personal.code))
  assert.equal((await api(request)).status, 409)
  const owner = await register('named_user', personal)
  assert.equal(owner.displayName, '林测试')
  assert.deepEqual(await memberships(owner.id), [{ org: 'team-a', sameSeat: 1 }])
  await register('exhausted_user', personal, 400)

  const batch = await create({ ...preset, count: 2, maxUses: 2 })
  assert.equal(batch.length, 2)
  await db.prepare("UPDATE yigoutong_organizations SET name='研究中心' WHERE id='team-a'").run()
  const rows = await list()
  assert.equal(rows.length, 5)
  for (const invite of [personal, ...batch]) {
    const row = rows.find(row => row.id === invite.id)
    assert.equal(row.organizationName, '研究中心')
    assert.equal(row.organizationId, 'team-a')
    assert.ok(!JSON.stringify(rows).includes(invite.code))
  }
  for (const [i, invite] of [batch[0], batch[1], batch[0]].entries()) {
    const user = await register('batch_user_' + i, invite)
    assert.equal(user.displayName, null)
    assert.deepEqual(await memberships(user.id), [{ org: 'team-a', sameSeat: 1 }])
  }
  await db.exec("CREATE TRIGGER reject_assignment BEFORE INSERT ON yigoutong_org_assignments BEGIN SELECT RAISE(ABORT,'TEST'); END;")
  await register('failed_join', batch[1], 400)
  assert.equal(await db.prepare("SELECT id FROM users WHERE username='failed_join'").first(), null)
  assert.equal((await db.prepare('SELECT uses FROM invites WHERE hash=?').bind(batch[1].id).first()).uses, 1)
  await db.exec('DROP TRIGGER reject_assignment')
  await db.prepare("DELETE FROM yigoutong_organizations WHERE id='team-a'").run()
  assert.ok((await list()).every(row => row.organizationId === null && row.organizationName === null))
  assert.deepEqual(await memberships((await register('after_delete', batch[1])).id), [])
  console.log('邀请码预选组织、旧码兼容、姓名、批量核销、事务回滚和组织变更验证通过。')
} finally {
  await sandbox.dispose()
}
