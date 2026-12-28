import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'

export async function checkTownPoints({ transport, read, run }) {
  const base = 'https://local.test/v1/messaging/'
  async function post(path, data, status = 200, user = 'u0') {
    const reply = await transport(user)(base + 'digital-office/' + path, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(data),
    })
    const body = await reply.json()
    assert.equal(reply.status, status, JSON.stringify(body))
    return body
  }
  const earn = (receipts, user = 'u0') => post('credits', { receipts }, 200, user)
  const upgrade = (level, status = 200) => post('upgrade', { level }, status)
  const upload = async (text, name) => {
    const form = new FormData()
    form.append('file', new Blob([text]), name)
    const body = new Response(form)
    const reply = await transport('u0')(base + 'cloud-knowledge', {
      method: 'POST',
      headers: { 'content-type': body.headers.get('content-type') },
      body: await body.arrayBuffer(),
    })
    const result = await reply.json()
    assert.equal(reply.status, text ? 201 : 400, JSON.stringify(result))
  }
  const proof = (text) => createHash('sha256').update('ework-town:knowledge:v1\0u0\0').update(text).digest('hex')
  const first = proof('new file')
  assert.deepEqual((await read()).wallet, { level: 1, today: 0, balance: 0 })
  await post('credits', { receipts: [first] }, 401, 'missing')
  await post('credits', { receipts: [first], owner: 'other' }, 400)
  await post('credits', { receipts: [first], points: 700 }, 400)
  await post('credits', { receipts: [first, 'private-name.pdf'] }, 400)
  await post('credits', { receipts: Array(65).fill(first) }, 400)
  await post('upgrade', { level: 2, owner: 'u0' }, 400)
  await post('upgrade', { level: 2, price: 0 }, 400)
  for (const invalid of [0, '2', 1, 4, 2.1, null]) await upgrade(invalid, 400)
  await upgrade(2, 409)
  await upload('', 'failed.pdf')
  await upload('image data', 'logo.png')
  assert.equal((await read()).wallet.balance, 0)
  await upload('new file', 'report.PDF')
  await upload('new file', 'renamed.docx')
  assert.deepEqual((await read()).wallet, { level: 1, today: 1, balance: 10 })
  assert.deepEqual(await earn([first, first]), { credited: 0 })
  const second = proof('next')
  const pair = await Promise.all([earn([second, second]), earn([first, second, proof('third')])])
  assert.equal(
    pair.reduce((total, r) => total + r.credited, 0),
    20,
  )
  await upgrade(3, 409)
  const builds = await Promise.all([upgrade(2), upgrade(2)])
  assert.deepEqual(
    builds.map((b) => b.spent).sort((a, b) => a - b),
    [0, 30],
  )
  assert.deepEqual((await read()).wallet, { level: 2, today: 3, balance: 0 })
  await upgrade(3, 409)
  const neighbour = await read('u1')
  assert.equal(neighbour.homes.find((h) => h.id === 'u0').level, 2)
  assert.deepEqual(neighbour.wallet, { level: 1, today: 0, balance: 0 })
  assert.doesNotMatch(JSON.stringify(neighbour.homes), /balance|receipt|today|wallet|report.PDF/)
  const pending = Array.from({ length: 15 }, (_, i) => proof('extra-' + i))
  const all = await Promise.all([earn(pending.slice(0, 4)), earn(pending.slice(4))])
  assert.equal(all[0].credited + all[1].credited, 70)
  assert.equal((await earn([proof('past limit')])).credited, 0)
  assert.deepEqual((await upgrade(3)).wallet, { level: 3, balance: 0, today: 10 })
  assert.equal((await upgrade(3)).spent, 0)
  await upgrade(2, 409)
  await run("UPDATE digital_town_points SET created_at=created_at-86400 WHERE owner_id='u0'")
  assert.deepEqual(await earn([first, proof('one more')]), { credited: 10 })
  assert.deepEqual((await read()).wallet, { level: 3, balance: 10, today: 1 })
  // An account with no avatar may earn before creating one, never debit.
  await earn(pending.slice(0, 3), 'u21')
  await post('upgrade', { level: 2 }, 409, 'u21')
  assert.equal((await read('u21')).wallet.balance, 30)
  assert.equal((await earn([first], 'solo')).credited, 10)
  assert.equal((await read('solo', '')).wallet.balance, 10)
  console.log('本地积分测试通过：云端上传、跨入口去重、并发封顶、原子升级、跨日保留与私有余额')
}
