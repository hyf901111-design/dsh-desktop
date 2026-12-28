import assert from 'node:assert/strict'

// u18 and u19 are in the theater, u0 is outside and u23 is in another org.
export async function checkTalks({ mf, call, expect, tokens, area, db }) {
  const endpoint = '/api/digital-office/talks?organizationId=ef&areaId=' + area
  const api = async (id, body, endpoint = '/digital-office/talks', headers = {}) => {
    const response = await mf.dispatchFetch('https://local.test/v1/messaging' + endpoint, {
      method: body ? 'POST' : 'GET',
      headers: {
        authorization: 'Bearer ' + tokens.get(id),
        'x-ework-organization': 'ef',
        'x-ework-area': area,
        'content-type': 'application/json',
        ...headers,
      },
      body: body && JSON.stringify(body),
    })
    assert.equal(response.headers.get('cache-control'), 'no-store')
    return { status: response.status, data: await response.json() }
  }
  const inbox = async (id) => (await expect(api(id, undefined, '/directory', { 'x-ework-talk-inbox': '1' }))).talks
  const read = (id, card) =>
    expect(api(id, { items: [{ id: card.id, revision: card.revision }] }, '/digital-office/talks/read'))
  const startsAt = Math.ceil(Date.now() / 60000) * 60 + 3600
  const slot = (offset = 0) => ({
    title: '春季分享 · ' + offset,
    startsAt: startsAt + offset * 1800,
    endsAt: startsAt + (offset + 1) * 1800,
  })
  const book = (offset = 0) => ({
    action: 'reserve',
    operationId: crypto.randomUUID(),
    recipients: [],
    ...slot(offset),
  })
  const admin = (patch = {}) => ({
    organizationId: 'ef',
    areaId: area,
    action: 'publish',
    speaker: '主讲人',
    operationId: crypto.randomUUID(),
    reason: '剧院排期测试',
    ...slot(),
    ...patch,
  })
  const screen = (id = 'u18') => expect(api(id))
  await expect(api('u0'), 403)
  await expect(api('u23'), 403)
  await expect(api('u18', undefined, '/digital-office/talks', { 'x-ework-area': 'other' }), 403)
  await expect(api('u18', { ...book(), speaker: '别人' }), 400)
  await expect(api('u18', { ...book(), title: 'x\nx' }), 400)
  await expect(api('u18', { ...book(), endsAt: startsAt }), 400)
  await expect(api('u18', book(-5)), 409)
  await expect(call(endpoint, admin(), 'wrong'), 403)
  await expect(call(endpoint, admin({ areaId: 'other' })), 409)
  await expect(call(endpoint, admin({ title: '  ' })), 400)
  const choose = '/digital-office/talks/members'
  const candidates = (await expect(api('u18', undefined, choose))).members
  assert.ok(candidates.some(m=>m.id==='u19' && m.name==='用户19'))
  for (const id of ['u0','u20','u21']) assert.ok(candidates.some(m=>m.id===id))
  assert.ok(!candidates.some(m=>['u18','u23','u2'].includes(m.id)))
  await expect(api('u0', undefined, choose), 403)
  for (const who of ['u23', 'u2', 'missing']) await expect(api('u18', { ...book(), recipients: [who] }), 409)
  for (const ids of [['u18'], ['u19', 'u19']]) await expect(api('u18', { ...book(), recipients: ids }), 400)
  const booking = { ...book(), recipients: ['u19'] }
  await expect(api('u18', booking), 201)
  await expect(api('u18', booking))
  await expect(api('u18', { ...booking, recipients: [] }), 409)
  await expect(api('u19', book()), 409)
  await expect(call(endpoint, admin({ startsAt: startsAt + 60, endsAt: startsAt + 2100 })), 409)
  const first = (await screen()).items[0]
  assert.equal(first.mine, true)
  assert.equal(first.speaker, '用户18')
  assert.equal((await screen('u19')).items[0].mine, false)
  assert.equal('recipients' in first, false)
  assert.equal((await expect(call(endpoint))).items[0].reserved, 1)
  assert.equal((await expect(api('u18', undefined, '/directory'))).talks, undefined)
  for (const id of ['u0', 'u23', 'u20']) assert.deepEqual(await inbox(id), [])
  const card = (await inbox('u19'))[0]
  assert.equal(card.unread, true)
  assert.equal(card.kind, 'reserve')
  assert.equal((await inbox('u18')).length, 1)
  await read('u19', card)
  assert.equal((await inbox('u19'))[0].unread, false)
  assert.equal((await inbox('u18'))[0].unread, true)
  const who = { id: first.id, revision: 1 }
  await expect(api('u19', { action: 'withdraw', ...who }), 409)
  await expect(call(endpoint, admin({ action: 'edit', ...who, ...slot(2) })))
  await expect(call(endpoint, admin({ action: 'edit', ...who })), 409)
  await read('u19', card)
  const next = await inbox('u19')
  assert.equal(next.length, 1)
  assert.equal(next[0].unread, true)
  assert.equal(next[0].kind, 'edit')
  assert.equal(next[0].startsAt, slot(2).startsAt)
  await expect(api('u18', { action: 'withdraw', id: first.id, revision: 2 }))
  assert.equal((await screen()).items.length, 0)
  assert.equal((await inbox('u19'))[0].kind, 'withdraw')
  assert.equal((await expect(call(endpoint + '&view=withdrawn'))).items[0].id, first.id)
  await expect(call(endpoint, admin({ ...who, revision: 3, action: 'restore' })))
  const results = await Promise.all([api('u18', book()), api('u19', book()), call(endpoint, admin())])
  assert.equal(results.filter((r) => r.status === 409).length, 2)
  assert.equal(results.filter((r) => r.status === 201 || r.status === 200).length, 1)
  for (const index of [1, 3, 4, 5]) await expect(call(endpoint, admin(slot(index))))
  const page = await screen()
  assert.deepEqual(
    page.items.map((t) => t.startsAt),
    [0, 1, 2, 3].map((i) => slot(i).startsAt),
  )
  const last = await expect(api('u18', undefined, '/digital-office/talks', { 'x-ework-after': String(page.after) }))
  assert.deepEqual(
    last.items.map((t) => t.startsAt),
    [4, 5].map((i) => slot(i).startsAt),
  )
  assert.equal(last.after, null)
  const receipt = (await inbox('u19')).find((i) => i.id === first.id)
  assert.equal(receipt.kind, 'restore')
  const before = await inbox('u19')
  await expect(api('u18', book(6)), 201)
  assert.deepEqual(await inbox('u19'), before)
  assert.ok((await inbox('u18')).some((item) => item.startsAt === slot(6).startsAt))
  assert.ok(
    (await expect(api('u19', undefined, '/digital-office/talks', { 'x-ework-after': String(page.after) }))).items.some(
      (item) => item.startsAt === slot(6).startsAt,
    ),
  )
  const counts = await db.prepare('SELECT count(*) AS total FROM digital_office_talk_inbox').first()
  assert.equal(counts.total, results[2].status === 200 ? 3 : 4)
  console.log('隔离剧场排期通过 · 会员预约、身份与名单、冲突并发、后台管理、双端提醒、回执、分页')
  return inbox
}
