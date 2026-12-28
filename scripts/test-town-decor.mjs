import assert from 'node:assert/strict'
import { decorCatalog, styles } from '../src/shared/town-decor.ts'

export async function checkTownDecor({ transport, read, run, db }) {
  const post = (user, path, data) =>
    transport(user)('https://local.test/v1/messaging/digital-office/' + path, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(data),
    })
  const local = (u = 'u1') => read(u)
  const who = (result, id = 'u1') => result.homes.find((h) => h.id === id)
  const cached = (id, tag) =>
    transport(id)('https://local.test/v1/messaging/digital-office/homes?org=ef', {
      method: 'GET',
      headers: tag ? { 'if-none-match': tag } : {},
    })
  const original = await cached('u0')
  const etag = original.headers.get('etag')
  assert.match(etag, /^"[a-f0-9]{64}"$/)
  assert.equal((await cached('u0', etag)).status, 304)
  assert.equal((await cached('u1', etag)).status, 200)
  assert.equal((await cached('u23', etag)).status, 403)
  const resident = await local()
  const lot = who(resident).lot
  assert.deepEqual(resident.closet, { version: 1, owned: [], starter: 'bauhaus' })
  assert.deepEqual(who(resident).look, { style: 'bauhaus' })
  assert.equal(who(await read('u23', '')), undefined)
  const buy = (sku, price, version, over = {}, user = 'u1') =>
    post(user, 'decor', { org: 'ef', lot, sku, price, version, ...over })
  const view = async () => who(await local('u0')).look
  const verify = async (task, status = 200) => {
    const r = await task
    const body = await r.json()
    assert.equal(r.status, status, JSON.stringify(body))
    return body
  }
  for (const extra of [
    { sku: 'other' },
    { sku: '__proto__' },
    { price: -1 },
    { price: 5 },
    { owner: 'u1' },
    { version: -1 },
    { org: 3 },
    { slot: 'style' },
  ])
    await verify(buy('pond', 20, 1, extra), 400)
  await verify(buy('pond', 20, 1, {}, 'u23'), 409)
  await verify(buy('pond', 20, 1, { org: 'other' }), 409)
  await verify(buy('pond', 20, 1, { lot: lot + 1 }), 409)
  await verify(buy('pond', 0, 1), 409)
  await verify(buy('pond', 20, 1), 409)
  assert.equal((await local()).wallet.balance, 0)
  const earn = (n, start = 0) =>
    post('u1', 'credits', {
      receipts: Array.from({ length: n }, (_, i) => (start + 1 + i).toString(16).padStart(64, '0')),
    })
  await verify(earn(4))
  const both = await Promise.all([buy('pond', 20, 1), buy('pond', 20, 1)])
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 409])
  const changed = await cached('u0', etag)
  assert.equal(changed.status, 200)
  assert.notEqual(changed.headers.get('etag'), etag)
  assert.deepEqual(await view(), { style: 'bauhaus', yard: 'pond' })
  assert.equal((await local()).wallet.balance, 20)
  await verify(post('u1', 'upgrade', { level: 2 }), 409)
  await verify(buy('terracotta', 0, 2), 409)
  await verify(buy('terracotta', 10, 2))
  await verify(buy('yard-base', 0, 3))
  assert.deepEqual(await view(), { style: 'bauhaus', roof: 'terracotta' })
  assert.equal((await verify(buy('pond', 0, 4))).spent, 0)
  assert.equal((await local()).wallet.balance, 10)
  await verify(earn(6, 4))
  await verify(buy('walnut', 20, 5))
  await verify(buy('minka', 30, 6))
  const active = { style: 'minka', yard: 'pond', roof: 'terracotta', room: 'walnut' }
  assert.deepEqual(await view(), active)
  const visitor = await local('u0')
  assert.deepEqual(visitor.closet.owned, [])
  assert.doesNotMatch(JSON.stringify(who(visitor)), /closet|receipt|balance|starter|owned|revision/)
  await verify(buy('bauhaus', 0, 7))
  assert.equal((await verify(buy('minka', 0, 8))).spent, 0)
  assert.equal((await local()).wallet.balance, 20)
  assert.deepEqual((await local()).closet.owned, ['minka', 'pond', 'terracotta', 'walnut'])
  await run("UPDATE digital_town_points SET created_at=created_at-86400 WHERE owner_id='u1'")
  await verify(earn(1, 10))
  const raced = await Promise.all([buy('modern', 30, 9), post('u1', 'upgrade', { level: 2 })])
  assert.deepEqual(raced.map((r) => r.status).sort(), [200, 409])
  assert.equal((await local()).wallet.balance, 0)
  assert.equal(who(await local('u0')).level, raced[0].ok ? 1 : 2)
  assert.equal((await view()).style, raced[0].ok ? 'modern' : 'minka')
  const fresh = await read('u0', '?org=other')
  assert.equal(who(fresh, 'u0').look.style, 'nordic')
  assert.equal(who(await local('u0'), 'u0').look.style, 'timber')
  await verify(buy('slate', 10, 1, { org: 'other', lot: who(fresh, 'u0').lot }, 'u0'))
  assert.equal(who(await read('u23', ''), 'u0').look.roof, 'slate')
  assert.equal(who(await local('u1'), 'u0').look.roof, undefined)
  assert.equal((await local('u0')).wallet.balance, 0)
  const mine = await read('solo', '')
  assert.equal(who(mine, 'solo').look.style, 'riviera')
  await verify(buy('cedar', 10, 1, { org: undefined, lot: who(mine, 'solo').lot }, 'solo'))
  assert.deepEqual(who(await read('solo', ''), 'solo').look, { style: 'riviera', roof: 'cedar' })
  assert.equal((await read('solo', '')).wallet.balance, 0)
  const legacy = await local('u4')
  await verify(buy('modern', 0, 0, { lot: who(legacy, 'u4').lot }, 'u4'))
  assert.equal(who(await local('u1'), 'u4').look.style, 'modern')
  assert.equal((await local('u4')).wallet.balance, 30)
  assert.equal(new Set(decorCatalog.map((v) => v.sku)).size, decorCatalog.length)
  assert.equal(styles.length, 6)
  const totals = await db
    .prepare("SELECT count(*) n FROM digital_town_purchases WHERE owner_id='u1' AND item='pond'")
    .first()
  assert.equal(totals.n, 1)
  console.log('装修同步通过，跨组织及个人住宅隔离、首套免费、重复换装、同组织访客、扣款并发、升级争用和搬家保留。')
}
