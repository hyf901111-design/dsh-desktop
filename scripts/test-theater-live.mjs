import assert from 'node:assert/strict'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
import WebSocket from 'ws'
import { theaterFixture } from './lib/theater-fixture.mjs'

const local = await theaterFixture()
const sockets = []
async function waitFor(check, message) {
  for (let i = 0; i < 180; i++) {
    if (check()) return
    await delay(15)
  }
  assert.fail(message)
}
async function enter(id, { org, area, expected = 101 } = {}) {
  const socket = new WebSocket(local.endpoint, { headers: local.headers(id, org, area) })
  sockets.push(socket)
  const state = {
    frames: [],
    notices: [],
    socket,
    send(op, extra = {}) {
      socket.send(JSON.stringify({ op, epoch: state.epoch, ...extra }))
    },
    show(kind = 1, tag = 9, epoch = state.epoch, height = 1) {
      // Minimal frame header for transport checks. The browser test sends
      // full images and matches their decoded colors on the viewer screen.
      const frame = Buffer.from([
        kind,
        0,
        0,
        0,
        0,
        255,
        216,
        255,
        224,
        0,
        3,
        tag,
        255,
        192,
        0,
        11,
        8,
        0,
        1,
        0,
        1,
        1,
        1,
        17,
        0,
        255,
        217,
      ])
      frame.writeUInt32BE(epoch, 1)
      frame.writeUInt16BE(height, 17)
      socket.send(frame)
    },
  }
  socket.on('message', (data, isBinary) => {
    if (isBinary) {
      state.frames.push(data[11])
      return
    }
    const msg = JSON.parse(data.toString())
    if (msg.type === 'stage') Object.assign(state, msg)
    else if (msg.type === 'seating') {
      assert.equal(msg.epoch, state.epoch)
      state.seating = msg.seating
      if (msg.denied) state.denied = msg.denied
    }
    else state.notices.push(msg)
  })
  socket.on('error', () => {})
  socket.on('close', (code) => (state.closed = code))
  if (expected !== 101) {
    const [, res] = await once(socket, 'unexpected-response')
    assert.equal(res.statusCode, expected, id)
    res.resume()
    socket.terminate()
    return
  }
  await once(socket, 'open')
  await waitFor(() => state.epoch, 'missing initial state')
  return state
}
try {
  const url = local.endpoint.replace(/^ws:/, 'http:')
  const probe = await fetch(url, { method: 'HEAD' })
  assert.equal(probe.status, 204)
  assert.equal(probe.headers.get('x-ework-theater'), '1')
  assert.equal(probe.headers.get('x-ework-theater-seating'), '1')
  assert.equal((await fetch(url)).status, 401)
  assert.equal((await fetch(url + '?other=1')).status, 404)
  await enter('missing', { expected: 401 })
  await enter('u6', { expected: 401 })
  for (const id of ['u3', 'u4']) await enter(id, { expected: 403 })
  await enter('u0', { area: 'other', expected: 403 })
  const a = await enter('u0'),
    b = await enter('u1'),
    other = await enter('u3', { org: 'annex' })
  assert.equal(a.host, null)
  assert.deepEqual(a.seating, [])
  const middle = 'cinema-2-4'
  a.send('seat', { seat: middle, id: 'u1', name: 'fake' })
  b.send('seat', { seat: middle })
  await waitFor(() => a.seating.length && b.seating.length && (a.denied || b.denied), 'seat race not resolved')
  const [winner, runner, winnerId, runnerId] = a.denied ? [b, a, 'u1', 'u0'] : [a, b, 'u0', 'u1']
  assert.equal(runner.denied, 'occupied')
  assert.deepEqual(a.seating, [{ id: winnerId, seat: middle, moving: true }])
  assert.deepEqual(b.seating, a.seating)
  assert.deepEqual(other.seating, [])
  winner.send('seated', { seat: middle })
  runner.send('seat', { seat: 'cinema-5-8' })
  await waitFor(() => [a,b].every(s => s.seating.length === 2 && !s.seating[0].moving), 'missing arrival')
  const monitor = await enter(winnerId)
  const spectator = await enter('u2')
  assert.deepEqual(monitor.seating, a.seating)
  assert.deepEqual(spectator.seating, a.seating)
  assert.equal(spectator.seating[1].id, runnerId)
  monitor.socket.close()
  await waitFor(() => a.viewers === 3, 'monitor still in room')
  assert.equal(a.seating.length, 2)
  winner.send('seat', { seat: 'cinema-1-5' })
  winner.send('seated', { seat: middle })
  await waitFor(() => spectator.seating[0]?.seat === 'cinema-1-5', 'seat change not broadcast')
  assert.equal(spectator.seating[0].moving, true)
  spectator.send('seat', { seat: middle, id: winnerId })
  await waitFor(() => a.seating.length === 3, 'old seat did not become available')
  assert.deepEqual(a.seating.at(-1), { id: 'u2', seat: middle, moving: true })
  spectator.socket.close()
  await waitFor(() => a.seating.length === 2 && b.seating.length === 2, 'departed viewer retained seat')
  const hidden = await enter('u2')
  hidden.send('seat', { seat: middle })
  await waitFor(() => a.seating.length === 3, 'reconnected seat not visible')
  const sharing = enabled => local.run(
    "UPDATE yigoutong_assistant_sync SET payload=json_set(payload,'$.groupMentionEnabled',?) WHERE user_id='u2' AND kind='profile'",
    enabled,
  )
  await sharing(0)
  hidden.send('ping')
  await waitFor(() => a.seating.length === 2, 'hidden avatar retained its live seat')
  hidden.send('seat', { seat: middle })
  await waitFor(() => hidden.denied === 'unavailable', 'hidden avatar reclaimed a seat')
  assert.equal(hidden.closed, undefined)
  hidden.socket.close()
  await sharing(1)
  await waitFor(() => a.viewers === 2, 'extra participant still in room')
  for (const seat of ['cinema-entry', 'cinema-lectern', 'cinema-6-0', 'cinema-1-9', null])
    a.send('seat', { seat })
  a.send('seat', { seat: middle, epoch: a.epoch - 1 })
  a.send('ping')
  await waitFor(() => a.notices.some(m => m.type === 'pong'), 'missing check after stale actions')
  assert.equal(a.seating.some(p => p.seat === middle), false)
  console.log('exclusive seats, authenticated placement, late joins, arrivals, moves and last-window release passed')
  a.send('take')
  b.send('take')
  await waitFor(() => a.host && b.host, 'could not elect host')
  assert.notEqual(a.mine, b.mine)
  assert.equal(a.host.id, b.host.id)
  const [host, guest] = a.mine ? [a, b] : [b, a]
  const guestName = host === a ? '翎风' : '小岚'
  assert.deepEqual(host.audience, [guestName])
  assert.equal(guest.audience, null)
  assert.equal(other.audience, null)
  assert.equal(host.seating.length, 1)
  assert.notEqual(host.seating[0].id, host.host.id)
  host.send('seat', { seat: middle })
  const epoch = host.epoch
  host.show()
  await waitFor(() => guest.frames.length === 1, 'first page missing')
  const late = await enter('u2')
  await waitFor(() => late.frames[0] === 9, 'late arrival missed the current screen')
  await waitFor(() => host.audience.length === 2, 'late arrival missing from roster')
  assert.deepEqual(host.audience, [guestName, '思远'])
  assert.equal(late.audience, null)
  const same = await enter('u2')
  await waitFor(() => host.viewers === 3, 'extra receiver was not connected')
  assert.deepEqual(host.audience, [guestName, '思远'])
  same.socket.close()
  await waitFor(() => host.viewers === 2, 'extra receiver was not removed')
  assert.deepEqual(host.audience, [guestName, '思远'])
  assert.equal(other.host, null)
  assert.equal(other.frames.length, 0)
  guest.send('clear')
  guest.send('release')
  guest.send('grant', { id: 'wrong' })
  host.show(1, 10)
  await waitFor(() => late.frames.at(-1) === 10, 'page turn missing')
  assert.equal(host.mine, true)
  assert.equal(guest.requests.length, 0)
  const second = await enter(host.host.id)
  assert.equal(second.mine, false)
  await waitFor(() => host.viewers === 3, 'presenter monitor was not connected')
  assert.deepEqual(host.audience, [guestName, '思远'])
  assert.equal(second.audience, null)
  second.show(1, 200)
  await waitFor(() => second.closed === 4003, 'a second window replaced the live screen')
  assert.equal(late.frames.includes(200), false)
  const withdrawing = await enter(guest.host.id)
  withdrawing.send('ask')
  await waitFor(() => host.requests.length === 1, 'no pending request')
  const retired = host.requests[0].id
  withdrawing.send('cancel')
  await waitFor(() => !withdrawing.waiting && !host.requests.length, 'request not withdrawn')
  host.send('grant', { id: retired })
  withdrawing.socket.close()
  console.log(
    'exclusive lectern, simultaneous claims, synchronized page turns, late joins and tenant separation passed',
  )
  guest.send('ask')
  await waitFor(() => guest.waiting && host.requests.length === 1, 'missing request')
  assert.equal(late.requests.length, 0)
  const request = host.requests[0].id
  late.send('grant', { id: request })
  host.send('decline', { id: request })
  await waitFor(() => guest.notices.some((m) => m.reason === 'declined') && !guest.waiting, 'missing refusal')
  assert.equal(host.mine, true)
  late.send('ask')
  await waitFor(() => host.requests.length === 1, 'second request missing')
  const chosen = host.requests[0].id
  host.send('grant', { id: request })
  host.send('grant', { id: chosen })
  await waitFor(() => late.mine && !host.mine, 'could not pass lectern')
  assert.equal(host.audience, null)
  assert.deepEqual(late.audience, ['小岚', '翎风'])
  assert.equal(late.seating.length, 1)
  assert.equal(late.seating[0].id, guest === a ? 'u0' : 'u1')
  assert.notEqual(late.epoch, epoch)
  assert.equal(guest.host.id, 'u2')
  const newcomer = await enter(guest.host.id)
  assert.deepEqual(newcomer.frames, [])
  late.show(1, 51, epoch)
  late.show(2, 52)
  await waitFor(() => newcomer.frames.at(-1) === 52, 'video not following new host')
  assert.deepEqual(newcomer.frames, [52])
  host.show(1, 53)
  await waitFor(() => host.closed === 4003, 'former host still controls stage')
  await waitFor(() => late.audience.length === 1, 'disconnected viewer still on roster')
  assert.deepEqual(late.audience, [guestName])
  assert.equal(newcomer.frames.includes(53), false)
  late.send('clear')
  await waitFor(() => guest.notices.some((m) => m.type === 'clear'), 'clear not visible')
  console.log('private request, decline, approval, stale actions and previous-host exclusion passed')
  await local.run("UPDATE digital_office_presence SET venue='library', revision=2 WHERE user_id='u2'")
  late.send('ping')
  await waitFor(() => late.closed === 4003 && !guest.host, 'host retained rights in another venue')
  newcomer.send('ping')
  await waitFor(() => newcomer.closed === 4003, 'disconnected user still receiving')
  guest.send('take')
  await waitFor(() => guest.mine, 'did not unlock after logout')
  const duplicate = await enter(guest.host.id)
  guest.socket.close()
  await waitFor(() => !duplicate.host, 'left a ghost lock after disconnect')
  const testHost = await enter(guest.host.id)
  testHost.send('take')
  await waitFor(() => testHost.mine && duplicate.host, 'no host for frame validation')
  testHost.show(1, 129, testHost.epoch, 65000)
  await waitFor(() => testHost.closed === 4003 && !duplicate.host, 'invalid image was accepted')
  assert.equal(duplicate.frames.includes(129), false)
  await local.run(
    "INSERT INTO digital_office_settings VALUES('hall',1,'main',?,unixepoch())",
    JSON.stringify([
      {
        id: 'main',
        name: '主办公区',
        mode: 'all',
        members: [],
        seats: [],
        scenes: { theater: { mode: 'selected', members: [], seats: [] } },
      },
    ]),
  )
  // An empty legacy selection and an unpublished assistant do not block the stage.
  const unseated = await enter('u5')
  unseated.send('seat', { seat: middle })
  await waitFor(() => unseated.denied, 'a hidden twin reserved a seat')
  assert.equal(unseated.denied, 'unavailable')
  assert.equal(unseated.seating.some(p => p.id === 'u5'), false)
  duplicate.send('take')
  await waitFor(() => duplicate.mine && unseated.host, 'unseated viewer could not join')
  const departing = duplicate.host.id
  duplicate.show(1, 77)
  await waitFor(() => unseated.frames.includes(77), 'missing frames without configured seats')
  assert.equal(other.frames.includes(77), false)
  // Editing seat assignments must not remove a presenter or interrupt a viewer.
  const { memberId } = await local.db.prepare(
    "SELECT membership_id AS memberId FROM yigoutong_org_assignments WHERE user_id='u5' AND organization_id='hall'",
  ).first()
  await local.run(
    "UPDATE digital_office_settings SET revision=revision+1, areas=json_set(areas,'$[0].scenes.theater.seats',json(?)) WHERE organization_id='hall'",
    JSON.stringify([{ memberId, deskId: 'cinema-1-7', floor: 1 }]),
  )
  duplicate.show(1, 78)
  await waitFor(() => unseated.frames.includes(78), 'moving seats interrupted playback')
  assert.equal(other.frames.includes(78), false)
  await local.run("DELETE FROM yigoutong_org_assignments WHERE organization_id='hall' AND user_id=?", departing)
  duplicate.send('ping')
  await waitFor(() => duplicate.closed === 4003 && !unseated.host, 'revoked membership ignored')
  await enter(departing, { expected: 403 })
  unseated.send('take')
  await waitFor(() => unseated.mine, 'an unpublished assistant blocked presenting')
  // 2.1.1 names the organization only on its socket. A new authenticated
  // join supersedes that legacy binding. A heartbeat cannot reverse it.
  await local.run("INSERT INTO yigoutong_org_assignments(organization_id,user_id,created_at) VALUES('annex','u4',1)")
  await local.run("UPDATE digital_office_presence SET venue='theater',revision=2 WHERE user_id='u4'")
  const previous = await enter('u4')
  const next = await enter('u4', { org: 'annex' })
  previous.send('ping')
  await waitFor(() => previous.closed === 4003, 'legacy connection remained after switching auditoriums')
  await local.run(`UPDATE digital_office_presence SET theater_member=(SELECT membership_id FROM
    yigoutong_org_assignments WHERE user_id='u4' AND organization_id='hall'),theater_legacy_member=NULL,
    revision=revision+1 WHERE user_id='u4'`)
  next.send('ping')
  await waitFor(() => next.closed === 4003, 'old connection retained access after explicit selection')
  await enter('u4', { org: 'annex', expected: 403 })
  await enter('u4')
  const { n } = await local.db.prepare('SELECT COUNT(*) AS n FROM yigoutong_account_history').first()
  assert.equal(n, 0)
  console.log('unseated playback, presence and organization revocation, disconnect and zero chat writes passed')
} finally {
  sockets.forEach((s) => s.terminate())
  await local.close()
}
