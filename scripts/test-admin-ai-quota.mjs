import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Miniflare, convertV4MiniflareOptions } from 'miniflare'
import { AiQuotaLedger, AFP_UNITS } from '../services/accounts/ai-quota.js'
import { handleAccountRequest, hash } from '../services/accounts/auth.js'
import { handleAdminApi } from '../services/admin-console/api.mjs'
import { AdminRepository } from '../services/admin-console/repository.mjs'
import { notificationsPage } from '../services/collaboration/repository.js'

const mf = new Miniflare(convertV4MiniflareOptions({
  workers: [{ modules: true, script: 'export default {fetch(){return new Response()}}',
    compatibilityDate: '2026-08-27', d1Databases: { ACCOUNTS_DB: 'test-ai-quota' } }]
}))

try {
  const db = await mf.getD1Database('ACCOUNTS_DB')
  const migrate = name => db.exec(readFileSync(
    new URL('../services/accounts/migrations/' + name, import.meta.url), 'utf8'
  ).replaceAll('\n', ' '))
  for (const name of ['0001_accounts.sql', '0002_research_boards.sql', '0003_admin_console.sql', '0009_account_client_versions.sql', '0011_user_display_name.sql']) await migrate(name)
  const invite = 'synthetic-ai-quota-invite'
  await db.prepare('INSERT INTO invites(hash,expires_at,max_uses) VALUES(?,unixepoch()+3600,100)').bind(hash(invite)).run()
  const addUser = (id, disabled = 0) => db.prepare(
    'INSERT INTO users(id,username,password_hash,invite_hash,created_at,disabled) VALUES(?,?,?,?,unixepoch(),?)'
  ).bind(id, id, 'fixture', hash(invite), disabled).run()
  await addUser('user-one')
  await addUser('user-two')
  await addUser('disabled-user', 1)
  await migrate('0005_ai_quota.sql')
  await migrate('0006_ai_quota_controls.sql')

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

  assert.equal((await api('/api/ai-quota/reset', { operationId: { toString: null } })).status, 400)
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

  await db.prepare('INSERT INTO account_client_versions(user_id,version,reported_at) VALUES(?,?,?)')
    .bind('sort-fixture-28', '1.8.7', Date.now()).run()
  const cheapest = await list('fiveHour', 'asc')
  const laterPage = await list('fiveHour', 'asc', 2)
  assert.deepEqual(cheapest.data.users.slice(0, 2).map(user => user.id), ['sort-fixture-28', 'sort-fixture-27'])
  assert.deepEqual(cheapest.data.users.slice(0, 2).map(user => user.aiQuota.fiveHour.remaining), [2, 10])
  assert.equal(new Set([...cheapest.data.users, ...laterPage.data.users].map(user => user.id)).size, 28)
  const reverse = await list('week', 'desc', 2)
  assert.deepEqual(reverse.data.users.slice(-2).map(user => user.id), ['sort-fixture-27', 'sort-fixture-28'])
  assert.deepEqual(cheapest.data.users.slice(0, 2).map(user => user.clientVersion), ['1.8.7', null])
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

  const poolSettings = (version, values) => api('/api/ai-quota/settings', {
    operationId: crypto.randomUUID(), version, ...values
  })
  for (const [step,multiplier] of [2,3,1].entries()) {
    assert.equal((await poolSettings(step, {multiplier})).status, 200)
    const summary = await quota.summary()
    assert.equal(summary.fiveHour.limit, 100000 * multiplier)
    assert.equal(summary.week.limit, 350000 * multiplier)
    assert.equal(summary.month.limit, 900000)
  }
  assert.equal((await poolSettings(3,{fiveHourLimit:-1,weekLimit:640})).status, 400)
  const poolEdits = await Promise.all([
    poolSettings(3,{fiveHourLimit:320,weekLimit:640}),
    poolSettings(3,{fiveHourLimit:310,weekLimit:630})
  ])
  assert.deepEqual(poolEdits.map(result=>result.status).sort(), [200,409])
  const configured = await quota.summary()
  assert.ok(configured.fiveHour.limit === 320 && configured.week.limit === 640 ||
    configured.fiveHour.limit === 310 && configured.week.limit === 630)
  assert.equal(configured.settings.version, 4)
  assert.equal(configured.month.limit, 900000)

  const olderUsage = request('sort-fixture-27', 2 * AFP_UNITS)
  await quota.reserve(olderUsage)
  await quota.settle({...olderUsage, actualUnits: AFP_UNITS})
  at++
  const recentUsage = request('sort-fixture-28', 2 * AFP_UNITS)
  await quota.reserve(recentUsage)
  await quota.settle({...recentUsage, actualUnits: AFP_UNITS})
  const inFlight = request('sort-fixture-28', AFP_UNITS)
  await quota.reserve(inFlight)
  const beforeReset = await quota.summary()
  const reset = {operationId:crypto.randomUUID()}
  const resetResults = await Promise.all([api('/api/ai-quota/reset', reset), api('/api/ai-quota/reset', reset)])
  assert.deepEqual(resetResults.map(result => result.status).sort(), [200, 409])
  const recipients = (await db.prepare('SELECT id FROM users ORDER BY id').all()).results.map(user => user.id)
  const queued = (await db.prepare('SELECT recipient_id FROM research_notification_outbox ORDER BY recipient_id').all()).results
  assert.deepEqual(queued.map(row => row.recipient_id), recipients)
  for (const id of recipients) {
    const inbox = await notificationsPage({ ACCOUNTS_DB: db }, id)
    assert.equal(inbox.unreadCount, 1)
    assert.deepEqual(inbox.notifications.map(({ type, boardTitle, message, readAt }) => ({ type, boardTitle, message, readAt })), [{
      type: 'quotaReset', boardTitle: '船长，补给到了', message: '你的Odyssey额度已重置，请继续你的探索。', readAt: null
    }])
  }
  const afterReset = await quota.summary()
  assert.equal(afterReset.week.used, 0)
  assert.equal(afterReset.fiveHour.used, 0)
  assert.equal(afterReset.fiveHour.resetAt,beforeReset.fiveHour.resetAt)
  assert.deepEqual(afterReset.month,beforeReset.month)
  assert.equal((await quota.user('sort-fixture-28')).fiveHour.remaining, 2)
  assert.equal((await quota.user('sort-fixture-28')).week.remaining, 20)
  assert.equal((await quota.user(newId)).eligible, false)
  assert.equal((await quota.user('disabled-user')).eligible, false)
  assert.equal((await quota.reserve(inFlight)).duplicate, true)
  const afterResetRequest = request('sort-fixture-28', AFP_UNITS)
  await quota.reserve(afterResetRequest)
  await quota.settle({...afterResetRequest, actualUnits: AFP_UNITS})
  await quota.settle({...inFlight, actualUnits: AFP_UNITS})
  assert.equal((await api('/api/ai-quota/reset',reset)).status, 409)
  assert.equal((await quota.user('sort-fixture-28')).week.used, 1)
  assert.equal((await quota.summary()).month.used, beforeReset.month.used + 2)
  assert.equal((await api('/api/audit')).data.records.filter(row=>row.action==='reset-ai-quota-pool').length, 1)

  for (const [direction, ids] of [
    ['desc',['sort-fixture-28','sort-fixture-27']],
    ['asc',['sort-fixture-27','sort-fixture-28']]
  ]) {
    const active = await list('lastUsedAt', direction)
    assert.deepEqual(active.data.users.slice(0,2).map(user=>user.id), ids)
    assert.equal(active.data.users[2].aiQuota.lastUsedAt, null)
  }
  const lateUser = 'registered-after-reset'
  await addUser(lateUser)
  assert.deepEqual((await notificationsPage({ ACCOUNTS_DB: db }, lateUser)).notifications, [])

  await db.exec("CREATE TRIGGER reject_notice_fixture BEFORE INSERT ON research_notification_outbox BEGIN SELECT RAISE(ABORT, 'fixture outbox failure'); END;")
  const failedReset = { operationId: crypto.randomUUID() }
  assert.equal((await api('/api/ai-quota/reset', failedReset)).status, 503)
  assert.equal((await quota.user('sort-fixture-28')).week.used, 1)
  assert.equal((await notificationsPage({ ACCOUNTS_DB: db }, 'user-one')).unreadCount, 1)
  assert.equal(await db.prepare('SELECT id FROM admin_audit WHERE id=?').bind(failedReset.operationId).first(), null)
  await db.exec('DROP TRIGGER reject_notice_fixture')

  assert.equal((await api('/api/ai-quota/reset', failedReset)).status, 200)
  assert.equal((await notificationsPage({ ACCOUNTS_DB: db }, 'user-one')).unreadCount, 2)
  assert.equal((await notificationsPage({ ACCOUNTS_DB: db }, lateUser)).unreadCount, 1)
  await db.prepare('DELETE FROM ai_quota_pool WHERE id=1').run()
  assert.equal((await api('/api/ai-quota/reset', { operationId: crypto.randomUUID() })).status, 503)
  assert.equal((await notificationsPage({ ACCOUNTS_DB: db }, 'user-one')).unreadCount, 2)
  console.log('PASS AI 额度：注册重分、并发扣减、月度硬上限、跨页排序、全局档位、批量重置与活跃记录。')
} finally {
  await mf.dispose()
}
