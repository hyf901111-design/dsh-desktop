import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { build } from 'esbuild'
import { Miniflare, convertV4MiniflareOptions } from 'miniflare'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { hash } from '../services/accounts/auth.js'

const accountTokens = { owner: '1'.repeat(64), other: '2'.repeat(64) }
const profile = { name: '评审助手', character: 'athena', persona: '保存团队确认的写作偏好。' }
const profilePath = id => '/assistant-sync/profile/' + encodeURIComponent(id)
const memoryPath = id => '/assistant-sync/memory/' + encodeURIComponent(id)
const child = () => 'athena:' + randomUUID()
const conflict = { error: { code: 'ASSISTANT_SYNC_CONFLICT' } }
const incomplete = { error: { code: 'ASSISTANT_SYNC_UPLOAD_INCOMPLETE' } }
const pagesRequired = { error: { code: 'ASSISTANT_SYNC_PAGES_REQUIRED' } }
let mf
let db

function record(index, content = '用中文先写摘要。') {
  return { id: 'fa000000-0000-4000-8000-' + String(index).padStart(12, '0'),
    title: '汇报偏好 ' + index, content, kind: 'preference', status: 'active', manualLocked: true,
    pinned: false, createdAt: 1, updatedAt: 2, lastConfirmedAt: 2 }
}
const page = (records, enabled = true) => ({ enabled, records })

beforeAll(async () => {
  const { outputFiles: [bundle] } = await build({
    entryPoints: ['services/messaging/worker.js'], bundle: true, write: false, format: 'esm',
    platform: 'neutral', external: ['node:*']
  })
  mf = new Miniflare(convertV4MiniflareOptions({ workers: [{
    modules: true, script: bundle.text, compatibilityDate: '2026-08-27', compatibilityFlags: ['nodejs_compat'],
    d1Databases: { ACCOUNTS_DB: 'assistant-memory-pages-test' }
  }] }))
  db = await mf.getD1Database('ACCOUNTS_DB')
  const migrate = async filename => {
    const sql = await readFile(new URL('../services/accounts/migrations/' + filename, import.meta.url), 'utf8')
    await db.exec(sql.replaceAll('\n', ' '))
  }
  for (const filename of ['0001_accounts.sql', '0026_yigoutong_assistant_sync.sql']) await migrate(filename)
  const expiresAt = Math.floor(Date.now() / 1000) + 3600
  const invite = hash('assistant-memory-pages-fixture')
  await db.prepare('INSERT INTO invites(hash,expires_at,max_uses) VALUES(?,?,?)').bind(invite, expiresAt, 2).run()
  for (const [user, token] of Object.entries(accountTokens)) {
    await db.prepare('INSERT INTO users(id,username,password_hash,invite_hash,created_at) VALUES(?,?,?,?,?)')
      .bind(user, user, 'fixture-only', invite, expiresAt - 3600).run()
    await db.prepare('INSERT INTO sessions(hash,user_id,expires_at) VALUES(?,?,?)').bind(hash(token), user, expiresAt).run()
  }
  await db.prepare(`
    INSERT INTO yigoutong_assistant_sync(user_id, assistant_id, kind, revision, payload)
    VALUES ('owner', 'athena:personal', 'memory', 6, ?)
  `).bind(JSON.stringify(page([record(1)], false))).run()
  await migrate('0027_yigoutong_assistant_memory_pages.sql')
}, 30000)

afterAll(async () => { await mf?.dispose() })

function request(path, user = 'owner', body) {
  return mf.dispatchFetch('https://assistant-memory-pages.test/v1/messaging' + path, {
    method: body === undefined ? 'GET' : 'PUT',
    headers: {
      ...(user && { authorization: 'Bearer ' + accountTokens[user] }),
      ...(body !== undefined && { 'content-type': 'application/json' })
    },
    ...(body !== undefined && { body: JSON.stringify(body) })
  })
}

async function json(pending, status = 200) {
  const response = await pending
  const body = await response.json()
  expect(response.status, JSON.stringify(body).slice(0, 256)).toBe(status)
  expect(response.headers.get('cache-control')).toBe('no-store')
  return body
}

const stage = (id, uploadId, part, revision, value, user) =>
  request(memoryPath(id) + '/parts/' + uploadId + '/' + part, user, { revision, value })
const commit = (id, uploadId, parts, revision, user) =>
  request(memoryPath(id) + '/commit', user, { revision, uploadId, parts })
const open = (id, part, revision, user) =>
  request(memoryPath(id) + '?part=' + part + (revision === undefined ? '' : '&revision=' + revision), user)
async function create(id) {
  await json(request(profilePath(id), 'owner', { revision: 0, value: profile }))
}

describe('paged account assistant memory', () => {
  it('preserves an old snapshot through migration and exposes it as one pinned page', async () => {
    const assistantId = 'athena:personal'
    const value = page([record(1)], false)
    expect(await json(request(memoryPath(assistantId)))).toEqual({ revision: 6, value })
    expect(await json(open(assistantId, 0))).toEqual({ revision: 6, value, nextPart: null })
    expect(await json(open(assistantId, 0, 6))).toEqual({ revision: 6, value, nextPart: null })
    expect(await json(open(assistantId, 0, 5), 409)).toEqual(conflict)
    await json(open(assistantId, 1, undefined), 400)
    await json(open(assistantId, 0, undefined, 'other'), 404)
    await json(open(assistantId, 0, undefined, null), 401)
  })

  it('round-trips more than 1000 records and one MiB through independently bounded requests', async () => {
    const id = child(), uploadId = randomUUID()
    await create(id)
    const records = Array.from({ length: 1400 }, (_, index) => record(index, '文字'.repeat(300)))
    expect(Buffer.byteLength(JSON.stringify(page(records)))).toBeGreaterThan(1024 * 1024)
    const slices = Array.from({ length: 14 }, (_, index) => page(records.slice(index * 100, (index + 1) * 100), false))
    for (const [part, value] of slices.entries()) {
      expect(await json(stage(id, uploadId, part, 0, value))).toEqual({ part })
    }
    expect(await json(stage(id, uploadId, 0, 0, slices[0]))).toEqual({ part: 0 })
    await json(open(id, 0), 404)
    expect(await json(commit(id, uploadId, slices.length, 0))).toEqual({ revision: 1 })
    expect(await json(commit(id, uploadId, slices.length, 0))).toEqual({ revision: 1 })
    const restored = []
    for (const part of slices.keys()) {
      const result = await json(open(id, part, part === 0 ? undefined : 1))
      expect(result).toEqual({ revision: 1, value: slices[part], nextPart: part + 1 < slices.length ? part + 1 : null })
      restored.push(...result.value.records)
    }
    expect(restored).toEqual(records)
    expect(await json(request(memoryPath(id)), 409)).toEqual(pagesRequired)
    expect(await json(request(memoryPath(id), 'owner', { revision: 1, value: page([]) }), 409)).toEqual(pagesRequired)
    await json(stage(id, randomUUID(), 0, 1, page(records.slice(0, 200)), 'owner'), 413)
    expect(await json(request('/assistant-sync'))).toEqual({ items: expect.arrayContaining([
      { assistantId: id, kind: 'memory', revision: 1, deleted: false }
    ]) })
  })

  it('publishes contiguous pages only and protects a pinned revision from concurrent devices', async () => {
    const id = child(), initial = randomUUID(), firstDevice = randomUUID(), secondDevice = randomUUID()
    await create(id)
    await json(stage(id, initial, 0, 0, page([record(0)])))
    await json(stage(id, initial, 2, 0, page([record(2)])))
    expect(await json(commit(id, initial, 3, 0), 409)).toEqual(incomplete)
    await json(stage(id, initial, 1, 0, page([record(1)], false)), 409)
    await json(stage(id, initial, 1, 0, page([record(1)])))
    await json(commit(id, initial, 3, 0))
    expect((await json(open(id, 0))).nextPart).toBe(1)
    await json(stage(id, firstDevice, 0, 1, page([record(3)])))
    await json(stage(id, secondDevice, 0, 1, page([record(4)])))
    const winners = await Promise.all([commit(id, firstDevice, 1, 1), commit(id, secondDevice, 1, 1)])
    expect(winners.map(response => response.status).sort()).toEqual([200, 409])
    expect(await json(open(id, 1, 1), 409)).toEqual(conflict)
    const latest = await json(open(id, 0))
    expect(latest.revision).toBe(2)
    expect(latest.value.records).toEqual([record(winners[0].ok ? 3 : 4)])
    const staged = await db.prepare('SELECT upload_id FROM yigoutong_assistant_memory_uploads WHERE assistant_id = ?').bind(id).all()
    expect(staged.results).toEqual([{ upload_id: winners[0].ok ? firstDevice : secondDevice }])
  })

  it('isolates uploads and purges committed and staged parts when their child assistant is removed', async () => {
    const id = child(), uploadId = randomUUID(), pending = randomUUID()
    await create(id)
    expect(await json(stage(id, uploadId, 0, 0, page([record(3)]), 'other'), 409)).toEqual(conflict)
    await json(stage(id, uploadId, 0, 0, page([record(3)])))
    expect(await json(commit(id, uploadId, 1, 0, 'other'), 409)).toEqual(conflict)
    await json(commit(id, uploadId, 1, 0))
    await json(open(id, 0, undefined, 'other'), 404)
    await json(stage(id, pending, 0, 1, page([record(4)])))
    await json(request(profilePath(id), 'owner', { revision: 1, value: null }))
    await json(open(id, 0), 404)
    expect(await json(open(id, 0, 1), 409)).toEqual(conflict)
    expect(await json(commit(id, pending, 1, 1), 409)).toEqual(conflict)
    for (const table of ['yigoutong_assistant_memory_uploads', 'yigoutong_assistant_memory_pages']) {
      expect(await db.prepare('SELECT assistant_id FROM ' + table + ' WHERE assistant_id = ?').bind(id).first()).toBeNull()
    }
  })

  it('restarts abandoned uploads without disturbing the committed revision', async () => {
    const id = child(), published = randomUUID(), expired = randomUUID(), fresh = randomUUID()
    await create(id)
    await json(stage(id, published, 0, 0, page([record(1)])))
    await json(commit(id, published, 1, 0))
    await json(stage(id, expired, 0, 1, page([record(2)])))
    await db.prepare('UPDATE yigoutong_assistant_memory_uploads SET expires_at = 1 WHERE assistant_id = ? AND upload_id = ?')
      .bind(id, expired).run()
    expect(await json(commit(id, expired, 1, 1), 409)).toEqual(incomplete)
    await json(stage(id, fresh, 0, 1, page([record(3)])))
    expect(await json(open(id, 0))).toEqual({ revision: 1, value: page([record(1)]), nextPart: null })
    const abandoned = await db.prepare('SELECT part FROM yigoutong_assistant_memory_pages WHERE assistant_id = ? AND upload_id = ?')
      .bind(id, expired).first()
    expect(abandoned).toBeNull()
  })
})
