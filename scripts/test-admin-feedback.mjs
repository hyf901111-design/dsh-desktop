import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { build } from 'esbuild'
import { Miniflare, convertV4MiniflareOptions } from 'miniflare'
import { passwordHash } from '../services/accounts/auth.js'

const origin = 'https://admin-feedback.test'
const bundle = await build({
  entryPoints: ['services/admin-console/worker.mjs'], bundle: true, write: false,
  format: 'esm', platform: 'neutral', external: ['node:*']
})
const worker = new Miniflare(convertV4MiniflareOptions({ workers: [{
  modules: true, script: bundle.outputFiles[0].text,
  compatibilityDate: '2026-08-27', compatibilityFlags: ['nodejs_compat'],
  bindings: { ADMIN_ORIGIN: origin, ADMIN_CSRF_SECRET: 'a'.repeat(64) },
  d1Databases: { ACCOUNTS_DB: 'admin-feedback-test' }
}] }))
const id = 'a'.repeat(64), older = 'b'.repeat(64), other = 'c'.repeat(64)
const image = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aQV8AAAAASUVORK5CYII='
const log = 'EWork Odyssey session diagnostics\nturn/end reason=error error=TIMEOUT\n'

try {
  const db = await worker.getD1Database('ACCOUNTS_DB')
  for (const file of ['0001_accounts', '0002_research_boards', '0003_admin_console', '0004_admin_auth',
    '0007_feedback_images', '0008_feedback_session_logs']) {
    await db.exec(readFileSync('services/accounts/migrations/' + file + '.sql', 'utf8').replaceAll('\n', ' '))
  }
  const password = 'synthetic-feedback-admin-password'
  await db.prepare('INSERT INTO admin_accounts(id,username,password_hash,created_at) VALUES(?,?,?,unixepoch())')
    .bind('admin-fixture', 'reviewer', passwordHash(password)).run()
  await db.prepare('INSERT INTO invites(hash,expires_at,max_uses) VALUES(?,unixepoch()+3600,10)').bind('fixture').run()
  await db.prepare('INSERT INTO users(id,username,password_hash,invite_hash,created_at) VALUES(?,?,?,?,unixepoch())')
    .bind('recipient', 'hyf90', 'fixture-only', 'fixture').run()
  const message = '导出失败\n' + '复现步骤。'.repeat(60)
  for (const [notificationId, type, payload, createdAt] of [
    [id, 'feedback', { actor: { userId: 'sender', username: '提交人' }, message, imageHashes: ['d'.repeat(64)], logHash: 'e'.repeat(64) }, 2000],
    [older, 'feedback', { actor: { username: '旧反馈' }, message: '原有文本反馈' }, 1000],
    [other, 'quotaReset', { message: '其他通知' }, 3000]
  ]) {
    await db.prepare(`INSERT INTO research_notifications(id,recipient_id,board_id,event_version,type,payload,created_at)
      VALUES(?,'recipient','',1,?,?,?)`).bind(notificationId, type, JSON.stringify(payload), createdAt).run()
  }
  await db.prepare('INSERT INTO research_feedback_images(notification_id,position,image) VALUES(?,0,?)').bind(id, image).run()
  await db.prepare('INSERT INTO research_feedback_session_logs(notification_id,log) VALUES(?,?)').bind(id, log).run()

  const get = (path, headers = {}) => worker.dispatchFetch(origin + path, { headers })
  assert.equal((await get('/api/feedback')).status, 401)
  assert.equal((await get(`/api/feedback/${id}/log`, { authorization: 'Bearer ' + 'd'.repeat(64) })).status, 401)
  const downloadUrl = notificationId => `/api/feedback/${notificationId}/log?download=1`
  assert.equal((await get(downloadUrl(id))).status, 401)
  const login = await worker.dispatchFetch(origin + '/api/auth/login', {
    method: 'POST', headers: { origin, 'content-type': 'application/json', 'cf-connecting-ip': '192.0.2.1' },
    body: JSON.stringify({ username: 'reviewer', password })
  })
  assert.equal(login.status, 200)
  const headers = { cookie: login.headers.get('set-cookie').split(';')[0] }
  const listResponse = await get('/api/feedback', headers)
  assert.equal(listResponse.status, 200)
  assert.equal(listResponse.headers.get('cache-control'), 'no-store')
  const list = await listResponse.json()
  assert.equal(list.total, 2)
  assert.deepEqual(list.records.map(record => record.id), [id, older])
  assert.equal(list.records[0].sender, '提交人')
  assert.equal(list.records[0].imageCount, 1)
  assert.equal(list.records[0].hasLog, true)
  assert.ok(list.records[0].message.length < message.length)
  assert.equal(JSON.stringify(list).includes('TIMEOUT'), false)
  assert.equal((await (await get(`/api/feedback/${id}`, headers)).json()).message, message)
  assert.deepEqual(await (await get(`/api/feedback/${id}/log`, headers)).json(), { log })
  const attachment = await get(downloadUrl(id), headers)
  assert.equal(attachment.headers.get('content-type'), 'text/plain; charset=utf-8')
  assert.equal(attachment.headers.get('content-disposition'), 'attachment; filename="ework-session-diagnostics-aaaaaaaa.txt"')
  assert.equal(attachment.headers.get('cache-control'), 'no-store')
  assert.equal(await attachment.text(), log)
  assert.deepEqual(await (await get(`/api/feedback/${id}/images/0`, headers)).json(), { image })
  assert.equal((await get(`/api/feedback/${other}`, headers)).status, 404)
  assert.equal((await get(`/api/feedback/${id}/images/1`, headers)).status, 404)
  assert.equal((await get(`/api/feedback/${older}/log`, headers)).status, 404)
  assert.equal((await get(downloadUrl(older), headers)).status, 404)
  assert.equal((await get(downloadUrl(id), { ...headers, 'sec-fetch-site': 'cross-site' })).status, 403)
  assert.equal((await get('/api/feedback', { ...headers, 'sec-fetch-site': 'cross-site' })).status, 403)
  console.log('PASS 管理员反馈列表、旧反馈、原文和附件，以及匿名、客户端凭据和跨站访问隔离')
} finally { await worker.dispose() }
