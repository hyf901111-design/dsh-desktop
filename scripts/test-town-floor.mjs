import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFloor, starterFloor, fits } from '../src/shared/town-floor.ts'

export async function checkTownFloor({ transport, read, db, expect, call }) {
  for (let i = 0; i <= 3; i++) assert.deepEqual(readFloor(starterFloor(i)), starterFloor(i))
  const owner = 'u4'
  const lotOf = (data, id = owner) => data.homes.find((h) => h.id === id)
  const admin = '/api/digital-office/awards?organizationId=ef'
  const org = await expect(call(admin))
  const keyOf = async (user) =>
    (
      await db
        .prepare("SELECT membership_id FROM yigoutong_org_assignments WHERE user_id=? AND organization_id='ef'")
        .bind(user)
        .first()
    ).membership_id
  const key = await keyOf(owner)
  assert.equal(org.people.find((p) => p.key === key).honorWall, false)
  assert(org.people.every((p) => !p.honorWall))
  for (let i = 0; i <= 3; i++) {
    assert(!starterFloor(i).pieces.some((p) => p.kind === 'cabinet'))
    assert.deepEqual(readFloor(starterFloor(i, true)), starterFloor(i, true))
  }
  const honor = { kind: 'cup', title: '年度协作奖', period: '2025', note: '合成测试数据' }
  const cmd = (action, override = {}) => ({
    organizationId: 'ef',
    key,
    action,
    operationId: randomUUID(),
    reason: '本地验证荣誉管理',
    honor,
    ...override,
  })
  await expect(call(admin, cmd('grant'), 'bad'), 403)
  await expect(call(admin, cmd('grant', { organizationId: 'other' })), 400)
  await expect(call(admin, cmd('grant', { key: 'obsolete' })), 409)
  await expect(call(admin, cmd('grant', { honor: { ...honor, title: '<script>' } })), 400)
  const { id } = await expect(call(admin, cmd('grant')))
  await expect(call(admin, cmd('grant')), 409)
  const second = await expect(
    call(admin, cmd('grant', { honor: { ...honor, title: '未陈列的奖状', kind: 'certificate' } })),
  )
  const other = await expect(call(admin, cmd('grant', { key: await keyOf('u1') })))
  assert.equal((await expect(call(admin))).awards.length, 3)
  // Granting an award is independent from authorizing a residential wall.
  const unconfigured = await read(owner)
  assert(!lotOf(unconfigured).honorWall && !unconfigured.awards)
  await expect(call(admin, cmd('enable-wall'), 'bad'), 403)
  await expect(call(admin, cmd('enable-wall', { key: 'obsolete' })), 409)
  await expect(call(admin, cmd('enable-wall', { organizationId: 'other' })), 400)
  const enable = cmd('enable-wall')
  assert.equal((await expect(call(admin, enable))).honorWall, true)
  await expect(call(admin, enable), 409)
  await expect(call(admin, cmd('enable-wall')), 409)
  assert.deepEqual(
    (await expect(call(admin))).people.filter((p) => p.honorWall).map((p) => p.key),
    [key],
  )
  const mine = await read(owner),
    lot = lotOf(mine).lot,
    version = mine.closet.version
  assert.equal(lotOf(mine).honorWall, true)
  assert.equal(mine.awards.length, 2)
  assert(!JSON.stringify(await read('u0')).includes(id))
  const save = async (floor, status = 200, extra = {}, account = owner, route = 'floor') => {
    const res = await transport(account)('https://local.test/v1/messaging/digital-office/' + route, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ org: 'ef', lot, version, ...(route === 'floor' && { floor }), ...extra }),
    })
    const value = await res.json()
    assert.equal(res.status, status, JSON.stringify(value))
    return value
  }
  const plan = starterFloor(0, true)
  const personal = { kind: 'medal', title: '完成项目', period: '2026-10', note: '个人记录' }
  plan.display = [
    { slot: 0, grant: id },
    { slot: 5, personal },
  ]
  await save(plan, 409, { org: 'other' })
  await save(plan, 409, {}, 'u1')
  await save(plan, 400, { owner: 'u0' })
  for (const invalid of [
    { ...plan, display: [{ slot: 1, grant: id, personal }] },
    { ...plan, display: [{ slot: 1, personal: { ...personal, issuer: 'organization' } }] },
    {
      ...plan,
      display: [
        { slot: 1, grant: id },
        { slot: 2, grant: id },
      ],
    },
    { ...plan, display: [{ slot: 6, grant: id }] },
    { ...plan, pieces: [] },
    { ...plan, pieces: [...plan.pieces, plan.pieces[0]] },
    { ...plan, pieces: [{ kind: 'sofa', x: 0, y: 0, turn: 0 }] },
    { ...plan, pieces: [{ kind: 'bed', x: 15, y: 7, turn: 1 }] },
    { ...plan, pieces: [{ kind: 'lamp', x: 7, y: 10, turn: 1 }] },
  ])
    await save(invalid, 400)
  await save({ ...plan, display: [{ slot: 2, grant: other.id }] }, 409)
  const piano = { pieces: [{ kind: 'piano', x: 10, y: 0, turn: 1 }], display: [] }
  assert(fits(piano.pieces[0], []))
  await save(piano, 409)
  assert.equal((await save(plan)).version, version + 1)
  await save(plan, 409)
  const seen = await read('u1')
  assert.deepEqual(lotOf(seen).floor, plan)
  assert.deepEqual(lotOf(seen).awards, [{ id, ...honor }])
  assert(!JSON.stringify(seen).includes(second.id))
  assert(!JSON.stringify(await read('u23', '')).includes(id))
  await expect(call(admin, cmd('disable-wall', { key: await keyOf('u1') })), 409)
  assert.equal((await expect(call(admin, cmd('disable-wall')))).honorWall, false)
  for (const account of [owner, 'u1']) {
    const data = await read(account)
    const hidden = lotOf(data)
    assert(!hidden.honorWall && !hidden.awards && !data.awards)
    assert.deepEqual(hidden.floor, starterFloor())
    assert(!JSON.stringify(data).includes(honor.title))
    assert(!JSON.stringify(data).includes(personal.title))
  }
  // A stale client, an empty case and a personal-only display all fail.
  for (const submitted of [plan, { ...plan, display: [] }, { ...plan, display: [plan.display[1]] }])
    await save(submitted, 409, { version: version + 1 })
  await expect(call(admin, cmd('enable-wall')))
  assert.deepEqual(lotOf(await read('u1')).floor, plan)
  const before = await read(owner)
  await expect(call(admin, cmd('revoke', { key: await keyOf('u1'), id })), 400)
  await expect(call(admin, cmd('revoke', { id })))
  const revoked = lotOf(await read('u1'))
  assert(!revoked.awards)
  assert.deepEqual(revoked.floor.display, [plan.display[1]])
  await save(plan, 409, { version: version + 1 })
  await save(null, 200, { version: version + 1, sku: 'concert', price: 20 }, owner, 'decor')
  assert.equal((await read(owner)).wallet.balance, before.wallet.balance - 20)
  assert.deepEqual(lotOf(await read('u0')).look, lotOf(mine).look)
  await save(piano, 200, { version: version + 2 })
  assert.deepEqual(lotOf(await read('u0')).floor, piano)
  await save(null, 200, { version: version + 3 })
  assert(!lotOf(await read(owner)).floor)
  assert.equal(
    (
      await db
        .prepare("SELECT count(*) AS n FROM admin_audit WHERE action IN ('grant-town-award','revoke-town-award')")
        .first()
    ).n,
    4,
  )
  await expect(call(admin, cmd('disable-wall')))
  await save(starterFloor(), 200, { version: version + 4 })
  assert.deepEqual(lotOf(await read('u1')).floor, starterFloor())
  assert.equal(
    (
      await db
        .prepare(
          "SELECT count(*) AS n FROM admin_audit WHERE action IN ('enable-town-honor-wall','disable-town-honor-wall')",
        )
        .first()
    ).n,
    4,
  )
  console.log('住宅荣誉墙默认关闭、逐人开关、隐藏旧陈列、阻止未授权布置和审计通过。')
  console.log('室内布置与荣誉陈列通过，分区放置、付费家具、并发编辑、本人记录、颁发撤回、私有库存与跨组织隔离。')
}
