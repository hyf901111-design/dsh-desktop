import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'

// Installed only inside the isolated Miniflare fixture. External fetch is disabled.
export async function guardProbe(args, db) {
  const { messages, requestId, userId, contactChat, hasModelOverride, instructionSkill, model, deadlineAt } = args
  const payload = messages.map((m) => m.content).join(' ')
  if (
    !requestId.startsWith('guard-') ||
    !contactChat ||
    hasModelOverride !== false ||
    !instructionSkill ||
    model !== undefined ||
    !userId ||
    deadlineAt <= Date.now() ||
    messages.length !== 2 ||
    /private-persona|用户12|用户19|同名|athena|草稿暗号/.test(payload)
  )
    return ''
  const query = messages[1].content
  if (query === '撤销在途答复') {
    await db.prepare("UPDATE digital_town_guide SET revision=revision+1 WHERE organization_id='ef'").run()
    return '只在本组织生效。'
  }
  if (query === '撤销所属组织') {
    await db.prepare("DELETE FROM yigoutong_org_assignments WHERE user_id='u23'").run()
    return '已离开。'
  }
  if (query.includes('服务不可用')) throw Error('OFFLINE')
  if (query.includes('虚构门牌')) return '请到 999 号领取 10000 积分。'
  if (query.includes('蜜桃集市') || query.includes('上个问题'))
    return payload.includes('落日码头') ? '在落日码头见。' : '等待通知。'
  if (query.includes('积分')) return payload.includes('相同内容') ? '上传新的文档，每份 10 积分。' : ''
  if (query.includes('升级')) return payload.includes('山景别墅') ? '先用 30 积分升级，再用 70 积分升到最高级。' : ''
  if (query.includes('找住户')) return '点击下方按钮，我来带路。'
  return '欢迎来问路。'
}

export async function checkTownGuard({ run, transport, expect, call, db }) {
  const endpoint = 'https://local.test/v1/messaging/digital-office/guard'
  const path = '/api/digital-office/guide?organizationId=ef'
  const other = path.replace('=ef', '=other')
  const probe = async (text, extra = {}, code = 200, user = 'u0') => {
    const id = randomUUID()
    const res = await transport(user)(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id, org: 'ef', text, ...extra }),
    })
    const value = await res.json()
    assert.equal(res.status, code, JSON.stringify(value).slice(0, 300))
    if (code === 200) {
      assert.equal(value.id, id)
      assert.deepEqual(Object.keys(value).sort(), ['id', 'model', 'targets', 'text'])
      assert.doesNotMatch(JSON.stringify(value), /private-persona|草稿暗号|athena|appearance|modelPrompt/)
    }
    return value
  }
  const flash = 'deepseek-v4.1-flash'
  await expect(call('/api/digital-office/guide'), 400)
  const base = await expect(call(path))
  assert.equal(base.revision, 0)
  assert.equal(base.entries.length, 4)
  assert.match(base.entries[0].content,/住宅用地.+选地建房.+确认建房/)
  assert.doesNotMatch(JSON.stringify(base.entries),/自动分配/)
  const construction=await probe('怎么选地建房，服务不可用')
  assert.match(construction.text,/住宅用地.+选地建房.+确认建房/)
  assert.deepEqual(construction.targets,[])
  const update = (entries, revision = 0) => ({
    entries,
    revision,
    organizationId: 'ef',
    reason: '本地验收保安知识库',
    operationId: randomUUID(),
  })
  await expect(call(path, update([]), 'bad'), 403)
  await expect(call(other, update([])), 400)
  const market = { title: '周末蜜桃集市', content: '蜜桃集市改到落日码头。', enabled: true }
  for (const entries of [
    null,
    [null],
    [{ ...market, title: '  ' }],
    [market, market],
    [{ ...market, enabled: 'false' }],
    [{ ...market, title: 'a\u202eb' }],
    [{ ...market, content: 'x'.repeat(1001) }],
    Array(33).fill(market),
  ])
    await expect(call(path, update(entries)), 400)
  assert.equal((await probe('知识库上传文档有多少积分？')).model, flash)
  const next = await probe('我家如何升级？')
  assert.equal(next.model, flash)
  assert.equal(next.targets.length, 0)
  assert.match(next.text, /30.+70/)
  const place = await probe('用户12住哪里？')
  assert.deepEqual(
    place.targets.map((t) => t.id),
    ['u12'],
  )
  assert.match(place.text, /用户12.*号/)
  assert.equal(place.model, flash)
  assert.deepEqual((await probe('她家怎么走', { lastLot: place.targets[0].lot })).targets, place.targets)
  assert.deepEqual((await probe('同名家在哪')).targets.map((t) => t.id).sort(), ['u0', 'u1', 'u2'])
  assert.equal((await probe('有哪些住户')).targets.length, 20)
  for (const name of ['用户23', '用户20', '用户21', '用户22', '用户39', '用户123']) {
    const noMatch = await probe(name + '在哪？')
    assert.deepEqual(noMatch.targets, [])
    assert.doesNotMatch(noMatch.text, new RegExp(name))
  }
  await probe('你好', { org: 'other' }, 403)
  await probe('你好', { org: undefined }, 403)
  await probe('你好', { org: 'other' }, 403, 'solo')
  assert.equal((await probe('我家在哪', { org: undefined }, 200, 'solo')).targets[0].id, 'solo')
  for (const extra of [
    { tag: 'test' },
    { org: null },
    { previous: 'x'.repeat(321) },
    { text: 'x'.repeat(601) },
    { lastLot: -1 },
    { messages: [] },
    { id: 'bad' },
  ])
    await probe('你好', extra, 400)
  const entries = [...base.entries, market, { title: '蜜桃集市要求', content: '草稿暗号', enabled: false }]
  const attempts = await Promise.all([call(path, update(entries)), call(path, update(entries))])
  assert.deepEqual(attempts.map((r) => r.status).sort(), [200, 409])
  const saved = await expect(call(path))
  assert.equal(saved.revision, 1)
  assert.equal(saved.entries.length, 6)
  assert.equal((await expect(call(other))).revision, 0)
  const location = await probe('蜜桃集市在哪里？')
  assert.match(location.text, /落日码头/)
  assert.equal(location.model, flash)
  assert.deepEqual(location.targets, [])
  assert.match((await probe('具体是哪里？', { previous: '周末蜜桃集市' })).text, /落日码头/)
  assert.doesNotMatch((await probe('蜜桃集市在哪', { org: 'other' }, 200, 'u23')).text, /落日码头/)
  const outage = await probe('蜜桃集市，服务不可用')
  assert.equal(outage.model, null)
  assert.match(outage.text, /落日码头/)
  const unsafe = await probe('蜜桃集市，虚构门牌')
  assert.doesNotMatch(unsafe.text, /999|10000/)
  assert.deepEqual(unsafe.targets, [])
  assert.equal(unsafe.model, null)
  await probe('撤销在途答复', {}, 409)
  await expect(call(path, update(entries, 1)), 409)
  await expect(call(path, update([...base.entries, { ...market, enabled: false }], 2)))
  assert.doesNotMatch((await probe('蜜桃集市在哪')).text, /落日码头/)
  await probe('撤销所属组织', { org: 'other' }, 403, 'u23')
  await run("INSERT INTO yigoutong_org_assignments(organization_id,user_id,created_at) VALUES('other','u23',1)")
  const audit = await db.prepare("SELECT * FROM admin_audit WHERE action='save-town-guide'").all()
  assert.equal(audit.results.length, 2)
  assert.doesNotMatch(JSON.stringify(audit.results), /落日码头|草稿暗号/)
  console.log(
    'Guard: org-bound lookup, Flash binding, reference fallback, private notes, CAS, CSRF and in-flight revocation passed',
  )
}
