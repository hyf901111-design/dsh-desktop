import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { build } from 'esbuild'
import { Miniflare, convertV4MiniflareOptions } from 'miniflare'
import { notificationsPage } from '../services/collaboration/repository.js'
import { hash } from '../services/accounts/auth.js'
import { AiQuotaLedger, AFP_UNITS } from '../services/accounts/ai-quota.js'
import { cyclops, prize } from '../services/hosted-ai/cyclops.js'
import { CaveGame, step } from '../src/preload/cyclops/game.ts'
import { Movement } from '../src/preload/cyclops/movement.ts'
import { caveRandom, RunLog, verifyVictory } from '../src/preload/cyclops/replay.ts'
import { step as sail } from '../src/preload/sirens/course.js'
import { VoyageLog, beginVoyage, tickSeconds, verifyVoyage } from '../src/preload/sirens/replay.js'

function crossing(seed, retry = false, course = 1) {
  const g = beginVoyage(seed, retry, course)
  const log = new VoyageLog()
  let axis = 0
  while (log.ticks < 120 * 100) {
    if (log.ticks % 12 === 0) {
      const e = g.events.find(o => !o.done)
      let aim = 0
      // A singer stays on the bank. Hold the middle against her pull,
      // leaving room to turn for the next hazard on either side.
      if (e?.bank) aim = -.1 * (g.force || 0)
      else if (e?.kind === 'cove') aim = e.x
      else if (e?.kind === 'island' || e?.fork) aim = 4.95
      else if (e?.pack) aim = g.events.filter(o => o.pack).reduce((x,o) => x + o.x / 2, 0)
      else if (e && e.kind !== 'pursuit' && e.kind !== 'arm') aim = -Math.sign(e.x) * 4.8
      const off = aim - g.x - .18 * g.vx
      if (e?.kind === 'arm' && e.at - g.t < .83) axis = e.side
      else if (e?.kind === 'pursuit' && e.locked) axis = e.x > 0 ? -1 : 1
      else axis = Math.abs(off) > .45 ? Math.sign(off) : 0
    }
    log.tick(axis)
    const end = sail(g, tickSeconds, axis, () => {})
    if (end) {
      assert.equal(end, 'won')
      if (course === 3) {
        // The waves obscure existing obstacles. No new contact, fork, or
        // finish marker may be introduced into a signed voyage.
        const swells = g.events.filter(event => event.swell)
        assert.ok([3, 4].includes(swells.length))
        for (const event of swells) {
          assert.ok(['reef', 'wreck', 'ship'].includes(event.kind))
          assert.ok(event.warning && event.roaring && event.warningTime > event.swell.peak + 1.9)
        }
        const banks = g.events.filter(event => event.bank)
        assert.equal(banks.length, 6)
        for (let i = 0; i < banks.length; i += 2) {
          assert.equal(banks[i].side, -banks[i+1].side)
          assert(banks[i].heard && banks[i+1].heard)
        }
      }
      return { retry, ticks: log.ticks, events: log.events }
    }
  }
  assert.fail('No landfall')
}

function victory(seed, slide = false) {
  const movement = new Movement()
  let assisted = false
  const g = new CaveGame(false, undefined, caveRandom(seed))
  g.enter(true)
  const log = new RunLog()
  for (let i = 0; i < 7200 && g.scene !== 'won' && g.scene !== 'lost'; i++) {
    if (i === 0 || i === 1210) {
      const width = i ? 426 : 410
      g.resize(width, 630)
      log.size(width, 630)
    }
    if (g.active && !g.charging) {
      log.pull()
      g.pull()
    } else if (g.charge >= 0.999 && g.phase !== 'rush') {
      const p = g.scene === 'sleep' ? g.viewPoint(0.66, 0.31) : g.eye
      g.aim = p
      log.release(p.x, p.y)
      g.release()
    }
    let dx = 0,
      dy = 0
    if (g.phase === 'warn' && g.progress > 0.19 && g.progress < 0.84) {
      dx = g.hero.x < g.width / 2 ? 1 : -1
      dy = g.hero.y < g.height / 2 ? 1 : -1
      if (g.attack === 'rush') dy = 0
      if (g.attack === 'sweep' || g.attack === 'combo') {
        dx = g.hero.x < g.boss.x ? -1 : 1
        dy = g.hero.y < g.boss.y ? -1 : 1
      }
    }
    if (slide) {
      // Approach the lower left rubble before the first dodge.
      if (g.scene === 'fight' && g.time < 1.2 && !dx && !dy) {
        dx = -1
        dy = 1
      }
      const direction = movement.next(g, dx, dy)
      assisted ||= direction.x !== dx || direction.y !== dy
      dx = direction.x
      dy = direction.y
    }
    log.tick(dx, dy)
    g.tick(step, dx, dy)
  }
  if (slide) assert(assisted)
  return log
}
const slots = Array.from({ length: 100 }, (_, n) => prize(n))
assert.deepEqual(
  [10, 20, 30, 100].map((percent) => slots.filter((x) => x === percent).length),
  [50, 30, 15, 5]
)
const seed = 34
const { ticks, events } = victory(seed)
assert(verifyVictory(seed, false, 60, ticks, events))
const slidingRun = victory(seed, true)
assert(verifyVictory(seed, false, 60, slidingRun.ticks, slidingRun.events))
assert(!verifyVictory(seed, false, 1, ticks, events))
assert(!verifyVictory(seed, false, 60, ticks - 1, events))
assert(!verifyVictory(seed, false, 60, ticks, [events[0], [1, 'move', 5, 0]]))
const {
  outputFiles: [bundle]
} = await build({
  entryPoints: ['services/hosted-ai/worker.js'],
  bundle: true,
  write: false,
  format: 'esm',
  platform: 'neutral',
  external: ['node:*']
})
const mf = new Miniflare(
  convertV4MiniflareOptions({
    workers: [
      {
        modules: true,
        script: bundle.text,
        compatibilityDate: '2026-08-27',
        compatibilityFlags: ['nodejs_compat'],
        d1Databases: { ACCOUNTS_DB: 'local-chests' },
        ratelimits: { ARK_LIMITER: { namespace_id: '2026111202', simple: { limit: 24, period: 60 } } }
      }
    ]
  })
)
try {
  const db = await mf.getD1Database('ACCOUNTS_DB')
  for (const name of [
    '0001_accounts.sql',
    '0002_research_boards.sql',
    '0005_ai_quota.sql',
    '0006_ai_quota_controls.sql',
    '0038_cyclops_chests.sql'
  ]) {
    await db.exec((await readFile('services/accounts/migrations/' + name, 'utf8')).replaceAll('\n', ' '))
  }
  const sql = (text, ...values) => db.prepare(text).bind(...values)
  let at = Math.floor(Date.now() / 1000)
  const token = '1'.repeat(64)
  const invite = hash('chest-fixture')
  await sql('INSERT INTO invites(hash,expires_at,max_uses) VALUES(?,?,2)', invite, at + 5000).run()
  for (const user of ['alice', 'bob']) {
    await sql(
      'INSERT INTO users(id,username,password_hash,created_at,invite_hash) VALUES(?,?,?,?,?)',
      user,
      user,
      'fixture',
      at,
      invite
    ).run()
  }
  await sql('INSERT INTO sessions(hash,user_id,expires_at) VALUES(?,?,?)', hash(token), 'alice', at + 3600).run()
  // Pending chests and historical receipts survive the constraint change unchanged.
  await db.exec(`INSERT INTO cyclops_runs(id,user_id,started_at,seed,hard,won_at,taps,opened_at,percent,units)
    VALUES ('pending','alice',1,1,0,2,1,NULL,NULL,0), ('prior','bob',1,1,0,2,3,3,3,100)`.replaceAll('\n',' '))
  const receipts = () => db.prepare('SELECT * FROM cyclops_runs ORDER BY id').all().then(r => r.results)
  const old = await receipts()
  await db.exec((await readFile('services/accounts/migrations/0039_cyclops_prizes.sql', 'utf8')).replaceAll('\n', ' '))
  assert.deepEqual(await receipts(), old)
  await db.exec(`INSERT INTO cyclops_runs(id,user_id,started_at,seed,hard,won_at,taps,opened_at,percent,units)
    VALUES ('previous','alice',1,1,0,2,3,3,5,500), ('full','bob',1,1,0,2,3,3,100,700)`.replaceAll('\n',' '))
  const priorTiers = await receipts()
  await db.exec((await readFile('services/accounts/migrations/0040_cyclops_reward_tiers.sql', 'utf8')).replaceAll('\n', ' '))
  assert.deepEqual(await receipts(), priorTiers)
  const ledger = new AiQuotaLedger(db, { clock: () => at })
  const send = (body, auth = true, session = token) =>
    mf.dispatchFetch('https://local.test/v1/hosted-ai/cyclops', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(auth ? { authorization: 'Bearer ' + session } : {}) },
      body: JSON.stringify(body)
    })
  assert.equal((await send({ op: 'status' }, false)).status, 401)
  const api = async (body) => {
    const res = await send(body)
    const result = await res.json()
    assert.equal(res.status, 200, JSON.stringify(result))
    return result
  }
  assert.deepEqual(await api({ op: 'status' }), { state: 'available' })
  const run1 = await api({ op: 'start', hard: false })
  const run2 = await api({ op: 'start', hard: false })
  assert.equal(run1.state, 'playing')
  assert.notEqual(run1.id, run2.id)
  const proof = (id) => ({ op: 'win', id, ticks, events })
  assert.equal((await send({ ...proof(run1.id), events: [] })).status, 400)
  await assert.rejects(cyclops(ledger, 'bob', proof(run1.id)), { code: 'CYCLOPS_EXPIRED' })
  // Pin only the test session's clock and PRNG. The Worker must play out a real victory.
  await sql('UPDATE cyclops_runs SET started_at=?, seed=? WHERE user_id=?', at - 60, seed, 'alice').run()
  const [a, b] = await Promise.all([api(proof(run1.id)), api(proof(run2.id))])
  assert.equal(a.state, 'chest')
  assert.deepEqual(a, b)
  const tap = (tap) => ({ op: 'tap', id: a.id, tap })
  assert.equal((await send(tap(3))).status, 400)
  for (const n of [1, 1, 2]) {
    const first = await api(tap(n))
    assert.equal(first.taps, n)
    assert.deepEqual(await api({ op: 'status' }), first)
  }
  const use = async (userId, amount, settle = true) => {
    const request = { userId, requestId: crypto.randomUUID(), amountUnits: amount * AFP_UNITS }
    await ledger.reserve(request)
    if (settle) await ledger.settle({ ...request, actualUnits: request.amountUnits })
  }
  await use('alice', 35000)
  await use('alice', 100, false)
  const before = await ledger.user('alice')
  const bob = await ledger.user('bob')
  const month = (await ledger.snapshot()).month
  const inbox = (userId) => notificationsPage({ ACCOUNTS_DB: db }, userId)
  assert.equal((await inbox('alice')).unreadCount, 0)
  const results = await Promise.all(
    Array.from({ length: 4 }, () => cyclops(ledger, 'alice', { ...tap(3), percent: 100 }, () => 20))
  )
  for (const r of results)
    assert.deepEqual(r, { state: 'opened', percent: 20, restoredPercent: 20, restored: before.fiveHour.limit * 0.2, nextAt: a.nextAt })
  assert.deepEqual(await api(tap(3)), results[0])
  const page = await inbox('alice')
  assert.equal(page.unreadCount, 1)
  assert.equal(page.notifications.length, 1)
  const [notice] = page.notifications
  assert.equal(notice.notificationId, 'cyclops-chest:' + a.id)
  assert.equal(notice.category, 'cyclopsChest')
  assert.equal(notice.type, 'quotaReset')
  assert.equal(notice.restored, results[0].restored)
  assert.equal(notice.nextAt, a.nextAt)
  assert(notice.message.startsWith('已补充 5 小时额度的 20%。'))
  assert.equal(notice.restoredPercent, 20)
  const rule = '可随时继续游玩。距本次通关满 5 小时后，再次获胜即可开启下一个宝箱。'
  assert(notice.message.endsWith(rule))
  assert.equal((await inbox('bob')).unreadCount, 0)
  const outbox = await db.prepare('SELECT recipient_id,notification_id FROM research_notification_outbox').all()
  assert.deepEqual(outbox.results, [{ recipient_id: 'alice', notification_id: notice.notificationId }])
  const after = await ledger.user('alice')
  assert.equal(after.fiveHour.remaining, before.fiveHour.remaining + results[0].restored)
  assert.equal(after.fiveHour.reserved, 100)
  assert.deepEqual(after.week, before.week)
  assert.deepEqual((await ledger.snapshot()).month, month)
  assert.deepEqual(await ledger.user('bob'), bob)
  const win = async (user, percent) => {
    const start = await cyclops(ledger, user, { op: 'start', hard: false })
    assert.equal(start.state, 'playing')
    await sql('UPDATE cyclops_runs SET started_at=?, seed=? WHERE id=?', at - 60, seed, start.id).run()
    const chest = await cyclops(ledger, user, proof(start.id))
    assert.equal(chest.state, 'chest')
    for (let tap = 1; tap <= 3; tap++) {
      const result = await cyclops(ledger, user, { op: 'tap', id: chest.id, tap }, () => percent)
      if (tap === 3) return result
    }
  }
  // A different account is still eligible for a voyage in this same window.
  const game = 'sirens'
  const bobToken = '2'.repeat(64)
  await sql('INSERT INTO sessions(hash,user_id,expires_at) VALUES(?,?,?)', hash(bobToken), 'bob', at + 3600).run()
  const sea = async (input, code = 200) => {
    const res = await send({ game, ...input }, true, bobToken)
    const reply = await res.json()
    assert.equal(res.status, code, JSON.stringify(reply))
    return reply
  }
  await sea({ op: 'start', course: 88 }, 400)
  const reef = await sea({ op: 'start', course: 3 })
  assert.equal(reef.course, 3)
  const reefSeed = 84462687
  await sql('UPDATE cyclops_runs SET started_at=?, seed=? WHERE id=?', at - 100, reefSeed, reef.id).run()
  const oldLog = crossing(reefSeed, false, 2)
  assert(verifyVoyage(reefSeed, 100, oldLog, 2))
  assert(!verifyVoyage(reefSeed, 100, oldLog, 3))
  await sea({ op: 'win', id: reef.id, course: 2, ...oldLog }, 400)
  const sprint = await sea({ op: 'start', course: 2 })
  assert.equal(sprint.course, 2)
  const quick = crossing(sprint.seed, false, 2)
  assert(quick.ticks < 65 * 120)
  assert(verifyVoyage(sprint.seed, 65, quick, 2))
  assert(!verifyVoyage(sprint.seed, 65, quick, 1))
  assert(!verifyVoyage(sprint.seed, 45, quick, 2))
  await sea({ op: 'win', id: sprint.id, ...quick }, 400)
  await sql('UPDATE cyclops_runs SET started_at=? WHERE id=?', at - 100, sprint.id).run()
  await sea({ op: 'win', id: sprint.id, ...crossing(sprint.seed) }, 400)
  const start = await sea({ op: 'start' })
  assert.equal(start.course, undefined)
  const voyageProof = { op: 'win', id: start.id, ...crossing(start.seed) }
  assert.equal((await sea(voyageProof, 400)).error.code, 'CYCLOPS_INVALID')
  await sql('UPDATE cyclops_runs SET started_at=? WHERE id=?', at - 100, start.id).run()
  await sea({ ...voyageProof, game: 'cyclops' }, 400)
  await sea({ ...voyageProof, ticks: voyageProof.ticks - 1 }, 400)
  await sea({ ...voyageProof, events: [[0, 0]] }, 400)
  await sea({ ...voyageProof, events: [[0, 3]] }, 400)
  const treasure = await sea(voyageProof)
  assert.equal(treasure.state, 'chest')
  const knock = tap => ({ op: 'tap', id: treasure.id, tap })
  assert.equal((await sea(knock(1))).taps, 1)
  assert.equal((await sea({op:'status'})).taps, 1)
  assert.deepEqual(await cyclops(ledger,'bob',{ op:'start',hard:false }),
    { state:'cooldown', nextAt:treasure.nextAt, pendingGame:game })
  await sea(knock(3), 400)
  await sea(knock(2))
  const alreadyFull = await sea(knock(3))
  assert.equal(alreadyFull.state,'opened')
  assert.equal(alreadyFull.restored, 0)
  assert.deepEqual(await sea(knock(3)),alreadyFull)
  assert.equal((await inbox('bob')).notifications[0].boardTitle, '塞壬之歌宝箱')
  assert.deepEqual(await cyclops(ledger,'alice',{op:'start',game}), {state:'cooldown',nextAt:a.nextAt})
  assert.match((await inbox('bob')).notifications[0].message, /已满.*未增加/)
  at = a.nextAt - 1
  assert.equal((await cyclops(ledger, 'alice', { op: 'start', hard: true })).state, 'cooldown')
  at = a.nextAt
  assert.equal((await cyclops(ledger, 'alice', { op: 'status' })).state, 'available')
  await assert.rejects(cyclops(ledger, 'alice', tap(3)), { code: 'CYCLOPS_EXPIRED' })
  assert.equal((await ledger.user('alice')).fiveHour.used, 0)
  await use('alice', 30)
  const cap = (await ledger.user('alice')).fiveHour.limit
  const capped = await win('alice', 30)
  assert.equal(capped.restored, 30)
  assert.equal(capped.restoredPercent, 30 * 100 / cap)
  assert.equal((await ledger.user('alice')).fiveHour.used, 0)
  assert.match((await inbox('alice')).notifications[1].message, /已补充 5 小时额度的 [0-9.]+%/)
  // The authenticated Worker uses real time. Bob can win several seconds
  // after Alice on a busy machine. Use each receipt's own expiry.
  at = Math.max(at + 1, treasure.nextAt)
  assert.equal((await cyclops(ledger, 'bob', { op: 'status' })).state, 'available')
  await use('bob', 12456)
  await use('bob', 125, false)
  const depleted = await ledger.user('bob')
  const jackpot = await win('bob', 100)
  assert.equal(jackpot.restoredPercent, 12456 * 100 / depleted.fiveHour.limit)
  assert.match((await inbox('bob')).notifications[1].message, /已补充 5 小时额度的 [0-9.]+%/)
  assert.equal(jackpot.percent, 100)
  assert.equal(jackpot.restored, depleted.fiveHour.used)
  const full = await ledger.user('bob')
  assert.equal(full.fiveHour.used, 0)
  assert.equal(full.fiveHour.reserved, 125)
  assert.equal(full.fiveHour.remaining, full.fiveHour.limit - 125)
  assert.deepEqual(full.week, depleted.week)
  assert.equal((await cyclops(ledger, 'bob', { op: 'status' })).state, 'cooldown')
  // Exercise every ordinary prize on both sides of the 100% balance cap.
  for (const percent of [10, 20, 30]) {
    for (const spent of [0, 5000, 40000]) {
      at += 5 * 3600
      if (spent) await use('alice', spent)
      const initial = await ledger.user('alice')
      const reward = await win('alice', percent)
      const final = await ledger.user('alice')
      const expected = Math.min(spent, (initial.fiveHour.limit * percent) / 100)
      assert.equal(reward.percent, percent)
      assert.equal(reward.restored, expected)
      assert.equal(final.fiveHour.remaining, initial.fiveHour.remaining + expected)
      assert(final.fiveHour.remaining <= final.fiveHour.limit)
      assert.deepEqual(final.week, initial.week)
      const receipt = (await inbox('alice')).notifications.at(-1)
      assert.equal(receipt.restored, expected)
      assert.equal(receipt.restoredPercent, expected * 100 / initial.fiveHour.limit)
      assert.equal(reward.restoredPercent, receipt.restoredPercent)
      assert(!receipt.message.includes('AFP'))
      assert(receipt.message.endsWith(rule))
    }
  }
  // Both starts succeed. A victory in one game locks the other game even
  // if it is already in progress. An in-flight tap retry returns the same receipt.
  at += 18000
  const claim = input => cyclops(ledger, 'alice', input, () => 20)
  const openBoth = async () => {
    const cave = await claim({ op:'start',hard:false })
    const water = await claim({ op:'start',game })
    await sql('UPDATE cyclops_runs SET started_at=?,seed=? WHERE id IN (?,?)', at - 105, seed, cave.id, water.id).run()
    const log = crossing(seed, true)
    assert(verifyVoyage(seed, 105, log))
    assert(!verifyVoyage(seed, 105, { ...log, events: [[0,1],[0,0]] }))
    return [proof(cave.id),{ op:'win', game, id:water.id,...log }]
  }
  const [caveProof,seaProof] = await openBoth()
  const earned = await claim(seaProof)
  assert.equal(earned.state,'chest')
  assert.equal(earned.nextAt,at+18000)
  assert.equal((await claim(caveProof)).state,'cooldown')
  const click = tap => ({ game,op:'tap',id:earned.id,tap })
  await claim(click(1))
  await claim(click(2))
  await use('alice', 25000)
  const prior = await ledger.user('alice')
  const priorInbox = (await inbox('alice')).unreadCount
  const opened = await Promise.all(Array.from({length:4}, () => claim({ ...click(3),percent:100 })))
  for (const receipt of opened) assert.deepEqual(receipt, opened[0])
  assert.equal(opened[0].percent,20)
  const current = await ledger.user('alice')
  assert(opened[0].restored>0)
  assert.equal(current.fiveHour.remaining-prior.fiveHour.remaining,opened[0].restored)
  assert.deepEqual(current.week, prior.week)
  assert.equal((await inbox('alice')).unreadCount,priorInbox+1)
  console.log('Sirens, isolated D1. 5h remaining:',prior.fiveHour.remaining,'->',current.fiveHour.remaining, 'actual %:',opened[0].restoredPercent)
  at=earned.nextAt-1
  for (const name of ['cyclops','sirens']) assert.deepEqual(
    await claim({op:'start',game:name,hard:false}), {state:'cooldown',nextAt:earned.nextAt})
  at++
  const both=await openBoth()
  const race=await Promise.all(both.map(claim))
  assert.deepEqual(race.map(r=>r.state).sort(),['chest','cooldown'])
  assert.equal(race[0].nextAt,race[1].nextAt)
  assert.equal((await sql('SELECT COUNT(*) n FROM cyclops_runs WHERE user_id=? AND won_at=?','alice',at).first()).n,1)
  console.log('Shared chest OK: both directions, concurrent victories and taps, 5h boundary')
  if (process.argv.includes('--sirens-browser')) {
    const { playSirens } = await import('./lib/test-sirens-browser.mjs')
    at += 18000
    await use('alice', 25000)
    const before = await ledger.user('alice')
    await playSirens(async input => {
      assert.equal(input.game, 'sirens')
      if (input.op === 'start') assert.equal(input.course, 3)
      if (input.op === 'win') at += Math.ceil(input.ticks / 120)
      return claim(input)
    }, crossing)
    const after = await ledger.user('alice')
    assert.equal(after.fiveHour.remaining - before.fiveHour.remaining, before.fiveHour.limit * 0.2)
    assert.deepEqual(after.week, before.week)
    assert.equal((await claim({ op: 'status' })).state, 'cooldown')
    console.log('Sirens browser OK: prologue, steering, replay, interrupted tap, receipt, shared cooldown and tab disposal')
  }
  console.log('50 / 30 / 15 / 5, full refill:', depleted.fiveHour.used, '->', full.fiveHour.used)
  console.log(
    'Cyclops OK: real replay, authenticated Worker, prize odds, double taps, concurrent wins and opens, five-hour reset and credit caps'
  )
} finally {
  await mf.dispose()
}
