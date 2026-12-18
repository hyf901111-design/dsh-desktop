import { AiQuotaError, AFP_UNITS } from '../accounts/ai-quota.js'
import { chestNotificationMessage } from '../../src/shared/cyclops-reward.ts'
import { verifyVoyage } from '../../src/preload/sirens/replay.js'
import { verifyVictory } from '../../src/preload/cyclops/replay.ts'

const cooldown = 5 * 3600
const runLifetime = 3600
const invalid = () => new AiQuotaError('CYCLOPS_INVALID', '无效的游戏记录', 400)
const expired = () => new AiQuotaError('CYCLOPS_EXPIRED', '本局已失效', 409)
const denied = () => new AiQuotaError('AI_QUOTA_INELIGIBLE', '账号的 AI 额度已暂停', 403)

export const prize = (n) => (n < 50 ? 10 : n < 80 ? 20 : n < 95 ? 30 : 100)
function draw() {
  // Reject the incomplete third block of 100 to avoid modulo bias.
  const byte = new Uint8Array(1)
  do {
    crypto.getRandomValues(byte)
  } while (byte[0] >= 200)
  return prize(byte[0] % 100)
}
// Existing Cyclops run IDs are plain UUIDs. The server assigns the namespace
// at start, so a client cannot switch replay validators by changing the win body.
// Both games use the existing per-user index, grant ledger and receipt identity.
// v1 and v2 used the two hard-bit values. New voyages carry the
// course in the server-issued ID so in-flight runs keep their own rules.
const reefPrefix = 'sirens:3:'
const courseFor = run => run.id.startsWith(reefPrefix) ? 3 : run.hard ? 2 : 1
const gameFor = (id) => id.startsWith('sirens:') ? 'sirens' : 'cyclops'
function view(row, id, game) {
  if (!row) return { state: 'available' }
  const nextAt = row.won_at + cooldown
  if (gameFor(row.id) !== game)
    return { state: 'cooldown', nextAt, ...(row.taps < 3 && { pendingGame: gameFor(row.id) }) }
  if (row.taps < 3) return { state: 'chest', id: row.id, taps: row.taps, nextAt }
  if (id === row.id) return {
    state: 'opened', percent: row.percent, restored: row.units / AFP_UNITS, nextAt,
    ...(typeof row.restored_percent === 'number' && { restoredPercent: row.restored_percent })
  }
  return { state: 'cooldown', nextAt }
}

// One authenticated account, one rolling entitlement across all its devices.
// The client can request a tap, but can never submit a prize or a balance.
export async function cyclops(ledger, userId, input, roll = draw) {
  const { op, id, game = 'cyclops' } = input ?? {}
  if (game !== 'cyclops' && game !== 'sirens') throw invalid()
  const at = ledger.clock()
  const sql = (...args) => ledger.statement(...args)
  const recent = () =>
    sql(
      `SELECT c.*, CASE WHEN c.taps=3 THEN (
         SELECT json_extract(n.payload,'$.restoredPercent') FROM research_notifications n
         WHERE n.id='cyclops-chest:' || c.id AND n.recipient_id=c.user_id
       ) END AS restored_percent
       FROM cyclops_runs c WHERE c.user_id=? AND c.won_at>?
       ORDER BY c.won_at DESC LIMIT 1`,
      userId,
      at - cooldown
    ).first()
  if (!['status', 'start', 'win', 'tap'].includes(op)) throw invalid()
  if (!(await ledger.eligible(userId))) throw denied()
  const last = await recent()
  if (op === 'status' || (last && op !== 'tap')) return view(last, id, game)
  if (op === 'start') {
    if (game === 'cyclops' && typeof input.hard !== 'boolean') throw invalid()
    const course = game === 'sirens' ? input.course : undefined
    if (course !== undefined && course !== 2 && course !== 3) throw invalid()
    const prefix = game === 'cyclops' ? '' : course === 3 ? reefPrefix : 'sirens:'
    const run = prefix + crypto.randomUUID()
    const seed = crypto.getRandomValues(new Uint32Array(1))[0]
    await ledger.db.batch([
      sql('DELETE FROM cyclops_runs WHERE user_id=? AND won_at IS NULL AND started_at<?', userId, at - runLifetime),
      sql(
        'INSERT INTO cyclops_runs(id,user_id,started_at,seed,hard) VALUES(?,?,?,?,?)',
        run,
        userId,
        at,
        seed,
        Number(game === 'cyclops' ? input.hard : course !== undefined)
      )
    ])
    return { state: 'playing', id: run, seed, ...(course && { course }) }
  }
  if (typeof id !== 'string' || gameFor(id) !== game) throw invalid()
  const prefixLength = game === 'cyclops' ? 0 : id.startsWith(reefPrefix) ? reefPrefix.length : 'sirens:'.length
  if (id.length !== prefixLength + 36) throw invalid()
  if (op === 'win') {
    const run = await sql('SELECT * FROM cyclops_runs WHERE id=? AND user_id=?', id, userId).first()
    if (!run || run.won_at !== null || at - run.started_at > runLifetime) throw expired()
    const elapsed = at - run.started_at
    const valid = gameFor(run.id) === 'sirens'
      ? verifyVoyage(run.seed, elapsed, input, courseFor(run))
      : verifyVictory(run.seed, Boolean(run.hard), elapsed, input.ticks, input.events)
    if (!valid) throw invalid()
    // The exclusion is part of the write, not just the preliminary read.
    await sql(
      `UPDATE cyclops_runs SET won_at=? WHERE id=? AND user_id=? AND won_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM cyclops_runs WHERE user_id=? AND won_at>?)`,
      at,
      id,
      userId,
      userId,
      at - cooldown
    ).run()
    return view(await recent(), id, game)
  }
  const tap = input.tap
  if (![1, 2, 3].includes(tap)) throw invalid()
  if (!last || last.id !== id) throw expired()
  if (tap <= last.taps) return view(last, id, game)
  if (tap !== last.taps + 1) throw invalid()
  if (tap < 3) {
    await sql('UPDATE cyclops_runs SET taps=? WHERE user_id=? AND id=? AND taps=?', tap, userId, id, tap - 1).run()
    return view(await recent(), id, game)
  }
  const percent = roll()
  return ledger.retry(async () => {
    const data = await ledger.snapshot()
    const row = await recent()
    if (!row || row.id !== id || data.at >= row.won_at + cooldown) throw expired()
    if (row.taps === 3) return view(row, id, game)
    const person = data.people.find((p) => p.id === userId)
    if (!person || person.disabled || person.paused) throw denied()
    const w = data.fiveHour
    const { used = 0, reserved = 0, epochUnits = 0 } = w.usage.get(userId) ?? {}
    const available = Math.max(0, (w.grants.get(userId) ?? 0) - (w.reallocate ? 0 : epochUnits))
    const limit = used + reserved + Math.min(available, w.remaining, data.month.remaining)
    const units = Math.min(used, Number((BigInt(limit) * BigInt(percent) + 50n) / 100n))
    // A claim and its private receipt commit together. Replaying tap 3 reads
    // the original amount above, without enqueuing a second notification.
    const noticeId = 'cyclops-chest:' + row.id
    const restored = units / AFP_UNITS
    const restoredPercent = limit > 0 ? units * 100 / limit : 0
    const receipt = JSON.stringify({
      category: 'cyclopsChest',
      boardTitle: gameFor(row.id) === 'sirens' ? '塞壬之歌宝箱' : '独眼巨人宝箱',
      message: chestNotificationMessage({ restored, restoredPercent, percent }),
      restoredPercent,
      restored,
      percent,
      nextAt: row.won_at + cooldown
    })
    await ledger.write(data, [
      ...ledger.allocationWrites(data, false),
      sql(
        `UPDATE cyclops_runs SET taps=3, opened_at=?, percent=?, units=?, five_hour_at=?, generation=?
        WHERE user_id=? AND id=? AND taps=2`,
        data.at,
        percent,
        units,
        w.stored?.start_at ?? null,
        w.generation,
        userId,
        id
      ),
      // Use the existing plain-text notification format for older clients.
      sql(
        `INSERT INTO research_notifications(id,recipient_id,board_id,event_version,type,payload,created_at)
         VALUES(?,?,'',1,'quotaReset',?,?)`,
        noticeId,
        userId,
        receipt,
        Date.now()
      ),
      sql(
        'INSERT INTO research_notification_outbox(id,notification_id,recipient_id) VALUES(?,?,?)',
        noticeId,
        noticeId,
        userId
      )
    ])
    return view(await recent(), id, game)
  })
}
