// Exercise the real Worker and a throwaway D1. No credentials, users or remote services.
import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { build } from 'esbuild'
import { Miniflare, convertV4MiniflareOptions } from 'miniflare'
import { hash } from '../services/accounts/auth.js'
import { scope } from '../packages/digital-efund/tools/ework.mjs'
import { setOfficeDesk } from '../services/messaging/digital-office.js'
import { deskIds } from '../packages/digital-efund/tools/seating.mjs'

const bundle = await build({
  entryPoints: ['services/messaging/worker.js'], bundle: true, write: false,
  format: 'esm', platform: 'neutral', external: ['node:*'],
})
const mf = new Miniflare(convertV4MiniflareOptions({ workers: [{
  modules: true, script: bundle.outputFiles[0].text, compatibilityDate: '2026-08-27',
  compatibilityFlags: ['nodejs_compat'], d1Databases: { ACCOUNTS_DB: 'office-desks-test' },
  r2Buckets: ['MESSAGING_ATTACHMENTS'], bindings: { HOSTED_GROUP_AI: true },
  outboundService() { throw Error('Unexpected external request') },
}] }))
try {
  const db = await mf.getD1Database('ACCOUNTS_DB')
  const dir = 'services/accounts/migrations/'
  const migrate = async file => db.exec((await readFile(dir + file, 'utf8')).replace(/^--.*$/gm, '').replaceAll('\n', ' '))
  for (const file of (await readdir(dir)).sort()) {
    const n = parseInt(file, 10)
    if (n <= 4 || file === '0006_knowledge_shares.sql' || (n >= 10 && n <= 37 && n !== 18) ||
        [41, 42, 43, 55, 56].includes(n)) await migrate(file)
  }
  const run = (sql, ...args) => db.prepare(sql).bind(...args).run()
  const one = (sql, ...args) => db.prepare(sql).bind(...args).first()
  await run("INSERT INTO yigoutong_organizations VALUES('ef','易方达',1,1),('outside','外部组织',1,1)")
  await run("INSERT INTO invites(hash,expires_at,max_uses) VALUES('fake',unixepoch()+3600,20)")
  const assign = (id, org, member = org + id) => run(
    'INSERT INTO yigoutong_org_assignments(organization_id,user_id,created_at,membership_id) VALUES(?,?,1,?)',
    org, String(id), member)
  const token = id => String(id + 10).repeat(32)
  for (let i = 0; i < 8; i++) {
    await run("INSERT INTO users(id,username,password_hash,created_at,invite_hash) VALUES(?,?, 'test',1,'fake')", String(i), 'test' + i)
    await run('INSERT INTO sessions VALUES(?,?,unixepoch()+3600)', hash(token(i)), String(i))
    await assign(i, i === 3 ? 'outside' : 'ef')
    if (i !== 6) await run("INSERT INTO yigoutong_assistant_sync VALUES(?,'athena:personal','profile',1,?)", String(i),
      JSON.stringify({ character: 'athena', name: '测试分身', groupMentionEnabled: i !== 5 }))
    if (i !== 7) await run('INSERT INTO digital_office_presence(user_id,venue,revision,updated_at) VALUES(?,?,1,1)',
      String(i), i === 2 ? 'library' : 'office')
  }
  const pin = (memberId, deskId, floor = 1) => ({ memberId, deskId, floor })
  const plan = (org, seats, area = 'main') => run(`
    INSERT INTO digital_office_settings VALUES(?,1,?,?,unixepoch())
    ON CONFLICT(organization_id) DO UPDATE SET areas=excluded.areas,current_area=excluded.current_area,revision=revision+1`,
    org, area, JSON.stringify([{ id: area, name: '测试办公区', layout: 'efund-v1', mode: 'all', members: [], seats }]))
  const reserved = [pin('ef2', 'd0'), pin('ef4', 'd1')]
  await plan('ef', reserved)
  await plan('outside', [pin('outside3', 'd2')])
  const call = async (id, path, data, headers = {}) => {
    const res = await mf.dispatchFetch('https://local.test/v1/messaging/' + path, {
      method: data ? 'POST' : 'GET', headers: { authorization: 'Bearer ' + token(id), 'content-type': 'application/json', ...headers },
      body: data && JSON.stringify(data),
    })
    return { status: res.status, body: await res.json() }
  }
  const check = async (request, status = 200) => {
    const reply = await request
    assert.equal(reply.status, status, JSON.stringify(reply.body).slice(0, 160))
    if (status === 200) assert.deepEqual(reply.body, { ok: true })
  }
  const office = async (id, full = true, venue = 'office') => {
    const { status, body } = await call(id, 'directory', null, {
      'x-ework-digital-office': '1', 'x-ework-digital-venue': venue, 'x-ework-digital-library': '1',
      ...(full && { 'x-ework-single-level': '1' }),
    })
    assert.equal(status, 200, JSON.stringify(body).slice(0, 160))
    return body.digitalOffice
  }
  const desk = (id, deskId, revision = 1, extra) =>
    call(id, 'digital-office/desk', { deskId, revision, org: 'ef', area: 'main', ...extra })
  const renew = { renew: true }
  const flex = async id => (await office(id)).presence.flex
  assert.equal(await flex(0), undefined)
  await check(desk(0, 'd3'), 503)
  await migrate('0057_digital_office_desks.sql')
  const before = () => one('SELECT revision,areas FROM digital_office_settings WHERE organization_id=?', 'ef')
  const saved = await before()
  assert.deepEqual((await flex(0)).available, deskIds.filter(d => !['d0', 'd1'].includes(d)))
  for (const id of [2, 3, 4, 5, 6, 7]) assert.equal(await flex(id), undefined)
  assert.equal((await office(0, false)).presence.flex, undefined)
  assert.equal((await office(0, true, 'theater')).presence.flex, undefined)
  assert.equal((await call(0, 'directory')).body.digitalOffice, undefined)
  await check(desk(8, 'd3'), 401)
  await check(desk(3, 'd3', 1, { org: 'outside' }), 403)
  await check(desk(0, 'd3', 1, { org: 'outside' }), 403)
  await check(desk(0, 'd3', 1, { area: 'old' }), 409)
  for (const id of [2, 4, 5, 6]) await check(desk(id, 'd3'), 403)
  await check(desk(7, 'd3', 0), 403)
  for (const id of ['d0', 'd1']) await check(desk(0, id), 409)
  for (const id of ['d40', 'reading-a1', 'constructor', 1]) await check(desk(0, id), 400)
  await check(desk(0, 'd3', 1, { userId: '1' }), 400)
  await check(desk(0, null, 1, renew), 400)
  await check(desk(0, 'd3', 1, renew), 409)
  await check(desk(0, 'd3', 1, { renew: false }), 400)
  console.log('Old schema, authenticated organization, presence, opt-in and reserved desks passed')

  const race = await Promise.all([desk(0, 'd3'), desk(1, 'd3')])
  assert.deepEqual(race.map(r => r.status).sort(), [200, 409])
  const a = race.findIndex(r => r.status === 200), b = 1 - a
  const occupied = await office(a)
  assert.equal(occupied.presence.revision, 2)
  assert.equal(occupied.presence.flex.current, 'd3')
  assert.ok(!occupied.presence.flex.available.includes('d3'))
  assert.ok(!occupied.visitors?.includes(String(a)))
  assert.ok(!(await flex(b)).available.includes('d3'))
  assert.deepEqual((await office(b)).seats.find(s => s.userId === String(a)), { userId: String(a), floor: 1, deskId: 'd3' })
  const view = await call(a, 'directory', null, { 'x-ework-digital-office':'1', 'x-ework-single-level':'1' })
  const roster = scope(view.body, { name:'测试分身', character:'athena' }, String(a))
  assert.equal(roster.presence.flex.current, 'd3')
  assert.equal(roster.agents.find(agent => agent.mine).deskId, 'd3')
  await check(desk(a, 'd4', 1), 409)
  await check(desk(a, 'd4', 2, renew), 409)
  await check(desk(a, 'd3', 2, renew))
  assert.equal((await office(a)).presence.revision, 2)
  await check(desk(b, 'director'))
  await check(desk(a, 'director', 2), 409)
  assert.equal((await flex(a)).current, 'd3')
  await check(desk(a, 'd4', 2))
  assert.ok((await flex(b)).available.includes('d3'))
  await check(desk(a, 'd3', 2, renew), 409)
  await check(desk(a, null, 3))
  assert.equal((await office(a)).presence.revision, 4)
  assert.equal((await flex(a)).current, undefined)
  await check(desk(b, 'director', 2, renew))
  const { remaining } = await one('SELECT expires_at-unixepoch() AS remaining FROM digital_office_desks WHERE user_id=?', String(b))
  assert.ok(remaining > 890 && remaining <= 900)
  await run('UPDATE digital_office_desks SET expires_at=unixepoch()-1 WHERE user_id=?', String(b))
  await check(desk(b, 'director', 2, renew), 409)
  assert.ok((await flex(b)).available.includes('director'))
  await check(desk(a, 'director', 4))
  assert.equal((await call(a, 'digital-office/presence', { venue: 'library', revision: 5 })).status, 200)
  assert.ok((await flex(b)).available.includes('director'))
  assert.deepEqual(await before(), saved)
  console.log('Atomic contention, stale requests, move, release, renewal, expiry and leaving office passed')

  await assign(b, 'outside')
  assert.ok(!(await flex(b)).available.includes('d2'))
  await check(desk(b, 'd2', 2), 409)
  await check(desk(b, 'd5', 2))
  await plan('ef', [...reserved, pin('ef6', 'd5')])
  assert.equal((await flex(b)).current, undefined)
  await check(desk(b, 'd5', 3, renew), 409)
  await plan('ef', reserved)
  assert.equal((await flex(b)).current, undefined)
  await check(desk(b, 'd5', 3))
  await plan('outside', [pin('outside' + b, 'd6')])
  assert.equal(await flex(b), undefined)
  await check(desk(b, 'd5', 4, renew), 403)
  await plan('outside', [])
  await check(desk(b, 'd4', 4))
  await run("DELETE FROM yigoutong_org_assignments WHERE user_id=? AND organization_id='ef'", String(b))
  assert.equal(await flex(b), undefined)
  await assign(b, 'ef', 'newmember')
  await check(desk(b, 'd4', 5, renew), 409)
  assert.equal((await flex(b)).current, undefined)
  await check(desk(b, 'd4', 5))
  await plan('ef', [], 'second')
  await check(desk(b, 'd4', 6, renew), 409)
  assert.equal((await flex(b)).current, undefined)
  console.log('Cross-membership pins, administrative reassignment, rejoining and area switch passed')
  // Both clients of one account submit the same presence revision.
  await plan('ef', [pin('ef2', 'd0'), pin('ef4', 'd0', 2)])
  assert.ok(!(await flex(b)).available.includes('d7')) // displaced second-floor reservation
  const same = await Promise.all([desk(b, 'd8', 6), desk(b, 'd9', 6)])
  assert.deepEqual(same.map(r => r.status).sort(), [200, 409])
  const mine = (await flex(b)).current
  assert.equal(mine, same[0].status === 200 ? 'd8' : 'd9')
  assert.equal((await office(b)).presence.revision, 7)
  await check(desk(b, null, 6), 409)
  assert.equal((await flex(b)).current, mine)

  // Insert an actual administrator edit between the read and conditional
  // write. The batch must recheck the plan, not trust the earlier result.
  let batches = 0
  const updated = {
    prepare: sql => db.prepare(sql),
    async batch(commands) {
      if (++batches === 2) await plan('ef', [...reserved, pin('ef6', 'd12')])
      return db.batch(commands)
    },
  }
  const incoming = { deskId:'d12', org:'ef', area:'main', revision:7 }
  assert.equal(await setOfficeDesk(updated, String(b), incoming), 'stale')
  assert.equal(batches, 2)
  assert.equal((await flex(b)).current, mine)
  assert.equal((await office(b)).presence.revision, 7)
  await run("UPDATE yigoutong_organizations SET name='其他组织' WHERE id='ef'")
  assert.equal(await flex(b), undefined)
  await check(desk(b, mine, 7, renew), 403)
  console.log('Multi-device revision, legacy floor, in-flight admin edit and organization rename passed')
} finally {
  await mf.dispose()
}
