import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Miniflare, convertV4MiniflareOptions } from 'miniflare'
import { AiQuotaLedger, AFP_UNITS } from '../services/accounts/ai-quota.js'
import { handleAccountRequest, hash } from '../services/accounts/auth.js'
import { handleAdminApi } from '../services/admin-console/api.mjs'
import { AdminRepository } from '../services/admin-console/repository.mjs'

const mf = new Miniflare(convertV4MiniflareOptions({
  workers: [{ modules: true, script: 'export default {fetch(){return new Response()}}',
    compatibilityDate: '2026-08-27', d1Databases: { ACCOUNTS_DB: 'test-ai-quota' } }]
}))

try {
  const db = await mf.getD1Database('ACCOUNTS_DB')
  const migrate = name => db.exec(readFileSync(
    new URL('../services/accounts/migrations/' + name, import.meta.url), 'utf8'
  ).replaceAll('\n', ' '))
  for (const name of ['0001_accounts.sql', '0002_research_boards.sql', '0003_admin_console.sql']) await migrate(name)
  const invite = 'synthetic-ai-quota-invite'
  await db.prepare('INSERT INTO invites(hash,expires_at,max_uses) VALUES(?,unixepoch()+3600,100)').bind(hash(invite)).run()
  const addUser = (id, disabled = 0) => db.prepare(
    'INSERT INTO users(id,username,password_hash,invite_hash,created_at,disabled) VALUES(?,?,?,?,unixepoch(),?)'
  ).bind(id, id, 'fixture', hash(invite), disabled).run()
  await addUser('user-one')
  await addUser('user-two')
  await addUser('disabled-user', 1)
  await migrate('0005_ai_quota.sql')

  let at = Date.parse('2026-11-16T08:00:00+08:00') / 1000
  const quota = new AiQuotaLedger(db, { clock: () => at })
  const admin = new AdminRepository(db, { actor: 'quota-test-admin', quota })
  const api = async (path, data) => {
    const response = await handleAdminApi(new Request('https://admin.test' + path, {
      ...(data ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) } : {})
    }), admin)
    return { status: response.status, data: await response.json() }
  }
  const adjust = (id, settings) => api('/api/users/' + id + '/ai-quota', {
    operationId: crypto.randomUUID(), reason: '测试额度调整', paused: false,
    fiveHourLimit: null, weekLimit: null, version: 0, ...settings
  })
  const request = (userId, amountUnits, requestId = crypto.randomUUID()) => ({ userId, requestId, step: 0, amountUnits })

  const initial = await quota.summary()
  assert.equal(initial.eligibleUsers, 2)
  assert.equal(initial.month.limit, 900000)
  assert.equal((await quota.user('disabled-user')).week.remaining, 0)
  assert.ok(Math.abs((await quota.user('user-one')).week.remaining - initial.week.limit / 2) <= 1 / AFP_UNITS)
  const held = request('user-one', 100 * AFP_UNITS)
  assert.equal((await quota.reserve(held)).duplicate, false)
  assert.equal((await quota.reserve(held)).duplicate, true)
  const beforeJoin = await quota.summary()

  const registered = await handleAccountRequest(new Request('https://account.test/v1/account/register', {
    method: 'POST', headers: { 'content-type': 'application/json', 'cf-connecting-ip': '192.0.2.8' },
    body: JSON.stringify({ username: 'quota_new_user', password: 'synthetic-registration-password', invite })
  }), { ACCOUNTS_DB: db })
  assert.equal(registered.status, 200)
  const newId = (await registered.json()).user.id
  const joined = await quota.user(newId)
  for (const id of ['user-one', 'user-two', newId]) {
    const user = await quota.user(id)
    assert.ok(Math.abs(user.week.remaining - beforeJoin.week.remaining / 3) <= 1 / AFP_UNITS)
    assert.ok(Math.abs(user.fiveHour.remaining - beforeJoin.fiveHour.remaining / 3) <= 1 / AFP_UNITS)
  }
  assert.equal(joined.week.used, 0)
  assert.equal((await quota.user('user-one')).week.reserved, 100)
  await quota.settle({ ...held, actualUnits: 75 * AFP_UNITS })
  assert.equal((await quota.settle({ ...held, actualUnits: 75 * AFP_UNITS })).duplicate, true)
  await assert.rejects(quota.settle({ ...held, actualUnits: 76 * AFP_UNITS }), { code: 'AI_QUOTA_SETTLED' })
  assert.equal((await quota.user('user-one')).week.used, 75)
  assert.equal((await quota.user('user-one')).week.reserved, 0)
  assert.equal((await quota.user(newId)).week.remaining, joined.week.remaining)

  const updated = await adjust(newId, { fiveHourLimit: 4, weekLimit: 12 })
  assert.equal(updated.status, 200, JSON.stringify(updated.data))
  const detail = await api('/api/users/' + newId)
  assert.equal(detail.data.aiQuota.week.remaining, 12)
  assert.equal(detail.data.aiQuota.fiveHour.remaining, 4)
  assert.equal(detail.data.aiQuota.version, 1)
  assert.equal((await adjust(newId, { fiveHourLimit: 2 })).status, 409)
  assert.equal((await adjust(newId, { version: 1, weekLimit: -1 })).status, 400)
  assert.equal((await api('/api/audit')).data.records.filter(row => row.action === 'update-ai-quota').length, 1)

  const first = request(newId, 3 * AFP_UNITS)
  const competing = await Promise.allSettled([quota.reserve(first), quota.reserve(request(newId, 3 * AFP_UNITS))])
  assert.equal(competing.filter(result => result.status === 'fulfilled').length, 1)
  assert.equal(competing.find(result => result.status === 'rejected').reason.code, 'AI_QUOTA_FIVE_HOUR')
  assert.equal((await quota.user(newId)).fiveHour.remaining, 1)
  const pause = await adjust(newId, { version: 1, paused: true })
  assert.equal(pause.status, 200)
  const edits = await Promise.all([
    adjust(newId, { version: 2, paused: true, weekLimit: 15 }),
    adjust(newId, { version: 2, paused: true, weekLimit: 20 })
  ])
  assert.deepEqual(edits.map(result => result.status).sort(), [200, 409])
  assert.equal((await api('/api/audit')).data.records.filter(row => row.action === 'update-ai-quota').length, 3)
  assert.equal((await quota.summary()).eligibleUsers, 2)
  await assert.rejects(quota.reserve(request(newId, AFP_UNITS)), { code: 'AI_QUOTA_INELIGIBLE' })
  await db.prepare('UPDATE users SET disabled=1 WHERE id=?').bind('user-two').run()
  assert.equal((await quota.summary()).eligibleUsers, 1)
  await db.prepare('UPDATE users SET disabled=0 WHERE id=?').bind('user-two').run()
  assert.equal((await quota.summary()).eligibleUsers, 2)

  at += 5 * 3600
  const afterShort = await quota.user('user-one')
  assert.equal(afterShort.fiveHour.resetAt, null)
  assert.equal(afterShort.fiveHour.used, 0)
  assert.equal(afterShort.week.used, 75)
  at = Date.parse('2026-12-11T23:30:00+08:00') / 1000
  const carry = request('user-one', 10 * AFP_UNITS)
  await quota.reserve(carry)
  at += 3600
  const nextCycle = await quota.summary()
  assert.equal(nextCycle.month.used, 0)
  assert.equal(nextCycle.month.reserved, 13)
  await quota.settle({ ...carry, actualUnits: 8 * AFP_UNITS, chargedAt: at })
  assert.equal((await quota.summary()).month.used, 8)

  await db.prepare('UPDATE ai_quota_pool SET monthly_limit_units=? WHERE id=1').bind(12 * AFP_UNITS).run()
  assert.equal((await quota.summary()).month.remaining, 1)
  await assert.rejects(quota.reserve(request('user-one', 2 * AFP_UNITS)), { code: 'AI_QUOTA_MONTH' })
  assert.equal((await api('/api/ai-quota')).data.month.remaining, 1)

  await db.prepare('UPDATE ai_quota_pool SET monthly_limit_units=? WHERE id=1').bind(900000 * AFP_UNITS).run()
  for (let index = 1; index <= 28; index++) {
    const id = 'sort-fixture-' + String(index).padStart(2, '0')
    await addUser(id)
    await db.prepare('UPDATE users SET created_at=? WHERE id=?').bind(at - index, id).run()
  }
  assert.equal((await adjust('sort-fixture-28', { fiveHourLimit: 2, weekLimit: 20 })).status, 200)
  assert.equal((await adjust('sort-fixture-27', { fiveHourLimit: 10, weekLimit: 100 })).status, 200)
  const list = (sort, direction, page = 1) => api('/api/users?' + new URLSearchParams({
    q: 'sort-fixture-', sort, direction, page
  }))
  const newest = await list('createdAt', 'desc')
  assert.equal(newest.status, 200)
  assert.equal(newest.data.total, 28)
  assert.equal(newest.data.users[0].id, 'sort-fixture-01')
  assert.equal(newest.data.users.some(user => user.id === 'sort-fixture-28'), false)

  const cheapest = await list('fiveHour', 'asc')
  const laterPage = await list('fiveHour', 'asc', 2)
  assert.deepEqual(cheapest.data.users.slice(0, 2).map(user => user.id), ['sort-fixture-28', 'sort-fixture-27'])
  assert.deepEqual(cheapest.data.users.slice(0, 2).map(user => user.aiQuota.fiveHour.remaining), [2, 10])
  assert.equal(new Set([...cheapest.data.users, ...laterPage.data.users].map(user => user.id)).size, 28)
  const reverse = await list('week', 'desc', 2)
  assert.deepEqual(reverse.data.users.slice(-2).map(user => user.id), ['sort-fixture-27', 'sort-fixture-28'])
  const row = cheapest.data.users[0]
  const drawer = (await api('/api/users/' + row.id)).data.aiQuota
  assert.deepEqual(row.aiQuota.week, drawer.week)
  assert.equal((await list('username', 'desc')).data.users[0].id, 'sort-fixture-28')
  assert.equal((await list('createdAt; DROP TABLE users', 'asc')).status, 400)
  assert.equal((await list('createdAt', 'desc; DROP TABLE users')).status, 400)

  await db.prepare('INSERT INTO sessions(hash,user_id,expires_at) VALUES(?,?,unixepoch()+2592000)')
    .bind(hash('sort-session-fixture'), 'sort-fixture-28').run()
  for (const direction of ['asc', 'desc']) {
    const loginOrder = await list('lastLoginAt', direction)
    assert.equal(loginOrder.data.users[0].id, 'sort-fixture-28')
    assert.equal(loginOrder.data.users[1].lastLoginAt, null)
  }
  console.log('PASS AI 额度：注册重分、并发扣减、月度硬上限、表格与详情同源、筛选后跨页排序。')
} finally {
  await mf.dispose()
}
