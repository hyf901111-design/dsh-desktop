import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { build } from 'esbuild'
import { Miniflare, convertV4MiniflareOptions } from 'miniflare'
import { compatibilityDate as bundledRuntimeDate } from 'workerd'
import { hash } from '../services/accounts/auth.js'
import { ChatReplay, replayRetentionMs, replayWindowBytes } from '../services/hosted-ai/chat-replay.js'
import { createHostedAiHandler } from '../services/hosted-ai/worker.js'

const root = 'https://local.test/v1/hosted-ai/chat/'
const model = 'doubao-seed-2.1-lite'
const alice = '1'.repeat(64), bob = '2'.repeat(64)
const requestId = 'reconnect-while-generating'
const cap = 'x-ework-stream-resume', id = 'x-ework-request-id', position = 'x-ework-stream-offset'
const entered = Promise.withResolvers(), start = Promise.withResolvers(), finish = Promise.withResolvers()
const waitingForHeaders = Promise.withResolvers(), acceptHeaders = Promise.withResolvers()
const finishQuietGeneration = Promise.withResolvers()
const finishParallel = Promise.withResolvers()
const persist = await mkdtemp(join(tmpdir(), 'hosted-chat-resume-'))
const { outputFiles: [built] } = await build({
  entryPoints: ['services/hosted-ai/worker.js'], bundle: true, write: false, format: 'esm', platform: 'neutral', external: ['node:*']
})
const config = JSON.parse(await readFile('services/hosted-ai/wrangler.jsonc', 'utf8'))
const runtimeDate = process.env.MINIFLARE_WORKERD_PATH
  ? execFileSync(process.env.MINIFLARE_WORKERD_PATH, ['--version'], { encoding: 'utf8' }).match(/workerd (\d{4}-\d{2}-\d{2})/)?.[1]
  : bundledRuntimeDate
// The repository's older pinned workerd predates the production keep-alive flag.
const flags = config.compatibility_flags.filter(flag =>
  flag !== 'durable_object_io_tasks_prevent_eviction' || runtimeDate >= '2026-10-01')
const objects = Object.fromEntries((config.durable_objects?.bindings ?? []).map(binding =>
  [binding.name, { className: binding.class_name, useSQLite: true }]))
const calls = new Map()
const first = { choices: [{ index: 0, delta: { tool_calls: [
  { index: 0, id: 'local-call', type: 'function', function: { name: 'write_file', arguments: '{"title":"初始🌙' } }
] }, finish_reason: null }] }
const last = { choices: [{ index: 0, delta: { tool_calls: [
  { index: 0, function: { arguments: '","value":7}' } }
] }, finish_reason: 'tool_calls' }] }
const usage = { choices: [], usage: { prompt_tokens: 20, completion_tokens: 10, total_tokens: 30 } }
const wire = frame => 'data: ' + JSON.stringify(frame) + '\n\n'
const encoder = new TextEncoder()
const provider = async request => {
  const input = await request.json()
  const name = input.messages[0].content
  calls.set(name, (calls.get(name) ?? 0) + 1)
  if (name === 'rejected') return Response.json({ error: 'synthetic provider refusal' }, { status: 400 })
  if (name === 'quiet-timeout') return new Response(null, { status: 524 })
  if (name === 'held') {
    entered.resolve()
    await start.promise
  }
  if (name === 'headers-lost') {
    waitingForHeaders.resolve()
    await acceptHeaders.promise
  }
  return new Response(new ReadableStream({
    async start(controller) {
      controller.enqueue(encoder.encode(wire(first)))
      if (name === 'held') await finish.promise
      if (name === 'quiet-generation') await finishQuietGeneration.promise
      if (name === 'parallel') {
        await finishParallel.promise
        controller.enqueue(encoder.encode(wire({ choices: [{ index: 0, delta: { content: 'parallel-only' } }] })))
      }
      if (name === 'large') {
        const large = encoder.encode(wire({ choices: [{ index: 0, delta: { content: 'x'.repeat(65_536) }, finish_reason: null }] }))
        for (let index = 0; index < 140; index++) controller.enqueue(large)
      }
      if (name !== 'upstream-cut') controller.enqueue(encoder.encode(wire(last) + wire(usage) + 'data: [DONE]\n\n'))
      controller.close()
    }
  }), { headers: { 'content-type': 'text/event-stream' } })
}
const options = convertV4MiniflareOptions({ resourcePersistencePath: persist, workers: [{
  modules: true, script: built.text, compatibilityDate: config.compatibility_date, compatibilityFlags: flags,
  durableObjects: objects, d1Databases: { ACCOUNTS_DB: 'resumable-chat-test' }, outboundService: provider,
  ratelimits: { ARK_LIMITER: { namespace_id: '2026111202', simple: { limit: 60, period: 60 } } },
  bindings: { ARK_HOSTED_MODE: 'authorized-agent-plan', ARK_AGENT_PLAN_KEY: 'local-fixture' }
}] })
let mf = new Miniflare(options)
const post = (name, request, token = alice, negotiate = true) => mf.dispatchFetch(root + 'completions', {
  method: 'POST', headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json', [id]: request,
    ...(negotiate ? { [cap]: '1' } : {}) },
  body: JSON.stringify({ model, stream: true, messages: [{ role: 'user', content: name }] })
})
const resume = (request, offset, token = alice) => mf.dispatchFetch(root + 'resume', {
  headers: { authorization: 'Bearer ' + token, [id]: request, ...(offset === undefined ? {} : { [position]: String(offset) }) }
})
const checkCapability = (response, request) => {
  assert.equal(response.headers.get(cap), '1')
  assert.equal(response.headers.get(id), request)
}
const readRange = async offset => {
  const response = await resume(requestId, offset)
  assert.equal(response.status, 200)
  checkCapability(response, requestId)
  assert.equal(response.headers.get(position), String(offset))
  assert.match(response.headers.get('content-type'), /^text\/event-stream/)
  return Buffer.from(await response.arrayBuffer())
}
try {
  const db = await mf.getD1Database('ACCOUNTS_DB')
  for (const migration of ['0001_accounts.sql', '0005_ai_quota.sql']) {
    await db.exec((await readFile('services/accounts/migrations/' + migration, 'utf8')).replaceAll('\n', ' '))
  }
  const now = Math.floor(Date.now() / 1000)
  const invite = hash('local-invite')
  await db.prepare('INSERT INTO invites(hash,expires_at,max_uses) VALUES(?,?,2)').bind(invite, now + 3600).run()
  for (const [user, token] of [['alice', alice], ['bob', bob]]) {
    await db.prepare('INSERT INTO users(id,username,password_hash,created_at,invite_hash) VALUES(?,?,?,?,?)')
      .bind(user, user, 'unused', now, invite).run()
    await db.prepare('INSERT INTO sessions(hash,user_id,expires_at) VALUES(?,?,?)').bind(hash(token), user, now + 3600).run()
  }
  const unavailableRoute = {
    ACCOUNTS_DB: db, ARK_HOSTED_MODE: 'authorized-agent-plan', ARK_AGENT_PLAN_KEY: 'local-fixture',
    ARK_LIMITER: { limit: async () => ({ success: true }) },
    HOSTED_CHAT_STREAMS: { idFromName: name => name, get: () => ({ fetch: async () => { throw Error('lost object connection') } }) }
  }
  const handler = createHostedAiHandler()
  const syntheticHeaders = { authorization: 'Bearer ' + alice, [id]: 'uncertain-admission', [cap]: '1' }
  const uncertain = await handler(new Request(root + 'completions', { method: 'POST', headers: syntheticHeaders }), unavailableRoute)
  assert.equal(uncertain.status, 202, 'A lost object response header must prompt GET, even after quota admission')
  checkCapability(uncertain, 'uncertain-admission')
  const transient = await handler(new Request(root + 'resume', { headers: { ...syntheticHeaders, [position]: '0' } }), unavailableRoute)
  assert.equal(transient.status, 503)
  checkCapability(transient, 'uncertain-admission')
  const missing = await resume(requestId, 0)
  assert.equal(missing.status, 410, 'A supported gateway reports a cold, authenticated resume target')
  checkCapability(missing, requestId)
  assert.equal((await missing.json()).error.code, 'HOSTED_AI_STREAM_GONE')
  assert.equal((await resume(requestId, 0, 'invalid')).status, 401)
  const streams = await mf.getDurableObjectNamespace('HOSTED_CHAT_STREAMS')
  // Probe a specific address inside the isolated workerd fixture. A public
  // resume alone would also pass if every POST silently took the costly path.
  const probe = (key, request, offset = 0) => streams.get(streams.idFromName(JSON.stringify(key)))
    .fetch(root + 'resume', { headers: { [id]: request, [position]: String(offset) } })
  const opening = post('held', requestId)
  await entered.promise
  const pending = await resume(requestId, 0)
  assert.equal(pending.status, 202)
  checkCapability(pending, requestId)
  assert.equal(pending.headers.get('retry-after'), '1')
  assert.equal((await pending.json()).status, 'pending')
  assert.equal((await post('held', requestId)).status, 202)
  assert.equal((await post('held', requestId, alice, false)).status, 409)
  assert.equal((await resume(requestId, 1)).status, 416)
  start.resolve()
  const response = await opening
  assert.equal(response.status, 200)
  checkCapability(response, requestId)
  const parallel = await post('parallel', 'second-stream')
  assert.equal(parallel.status, 200)
  const parallelReader = parallel.body.getReader()
  const firstChunk = (await parallelReader.read()).value
  await parallelReader.cancel()
  const overflow = await post('extra-stream', 'overflow')
  const overflowBytes = await overflow.text()
  assert.match(overflowBytes, /\[DONE\]/)
  assert.equal(await (await probe(['alice', 'overflow'], 'overflow')).text(), overflowBytes)
  for (const key of [requestId, 'second-stream']) {
    const pooled = await probe(['alice'], key)
    assert.equal(pooled.status, 200, 'Two concurrent requests must share the account object')
    checkCapability(pooled, key)
    await pooled.body.cancel()
    assert.equal((await probe(['alice', key], key)).status, 410)
  }
  const reader = response.body.getReader()
  const prefix = Buffer.from((await reader.read()).value)
  assert.match(prefix.toString(), /初始🌙/)
  await reader.cancel()
  const resumed = await resume(requestId, prefix.length)
  assert.equal(resumed.status, 200)
  finish.resolve()
  const suffix = Buffer.from(await resumed.arrayBuffer())
  finishParallel.resolve()
  const parallelTail = await resume('second-stream', firstChunk.byteLength)
  checkCapability(parallelTail, 'second-stream')
  const parallelBytes = Buffer.from(await parallelTail.arrayBuffer())
  assert.match(parallelBytes.toString(), /parallel-only/)
  assert.doesNotMatch(suffix.toString(), /parallel-only/)
  assert.deepEqual(parallelBytes.subarray(-suffix.length), suffix)
  assert.equal(await (await resume('overflow', 0)).text(), overflowBytes)
  assert.equal(await (await post('extra-stream', 'overflow')).text(), overflowBytes)
  assert.equal(calls.get('extra-stream'), 1)
  const full = await readRange(0)
  assert.deepEqual(Buffer.concat([prefix, suffix]), full)
  assert.match(full.toString(), /data: \[DONE\]\n\n$/)
  const frames = full.toString().trim().split('\n\n').slice(0, -1).map(line => JSON.parse(line.slice(6)))
  const args = frames.flatMap(frame => frame.choices.flatMap(choice => choice.delta.tool_calls ?? []))
    .map(call => call.function.arguments).join('')
  assert.deepEqual(JSON.parse(args), { title: '初始🌙', value: 7 })
  const midChar = full.indexOf(Buffer.from('🌙')) + 2
  assert.deepEqual(await readRange(midChar), full.subarray(midChar))
  assert.deepEqual(await readRange(full.length), Buffer.alloc(0))
  for (const offset of [undefined, '0.5', '-1', '1e2', '9007199254740992', full.length + 1]) {
    assert.equal((await resume(requestId, offset)).status, 416)
  }
  const duplicate = await post('held', requestId)
  assert.equal(duplicate.status, 200)
  assert.deepEqual(Buffer.from(await duplicate.arrayBuffer()), full)
  assert.equal((await resume(requestId, 0, bob)).status, 410)
  const spoof = await mf.dispatchFetch(root + 'resume', { headers: {
    authorization: 'Bearer ' + bob, [id]: 'overflow', [position]: '0',
    'x-ework-internal-chat-object': streams.idFromName(JSON.stringify(['alice', 'overflow'])).toString()
  } })
  assert.equal(spoof.status, 410)
  assert.equal((await post('other-account', requestId, bob)).status, 200)
  assert.equal(calls.get('held'), 1)
  assert.equal(calls.get('other-account'), 1)
  assert.deepEqual(await db.prepare('SELECT billed_units FROM ai_quota_requests WHERE user_id=? AND request_id=?')
    .bind('alice', requestId).first(), { billed_units: 1500 })
  await db.prepare('INSERT INTO ai_quota_user_settings(user_id,paused,version) VALUES(?,1,1)').bind('alice').run()
  assert.equal((await resume(requestId, 0)).status, 403)
  assert.equal((await post('held', requestId)).status, 403)
  await db.prepare('DELETE FROM ai_quota_user_settings WHERE user_id=?').bind('alice').run()
  await db.prepare('UPDATE users SET disabled=1 WHERE id=?').bind('alice').run()
  assert.equal((await resume(requestId, 0)).status, 401)
  await db.prepare('UPDATE users SET disabled=0 WHERE id=?').bind('alice').run()

  const controller = new AbortController()
  const beforeHeaders = fetch(new URL('/v1/hosted-ai/chat/completions', await mf.ready), {
    method: 'POST', signal: controller.signal,
    headers: { authorization: 'Bearer ' + alice, 'content-type': 'application/json', [id]: 'missing-headers', [cap]: '1' },
    body: JSON.stringify({ model, messages: [{ role: 'user', content: 'headers-lost' }], stream: true })
  })
  await waitingForHeaders.promise
  controller.abort()
  await assert.rejects(beforeHeaders, { name: 'AbortError' })
  assert.equal((await resume('missing-headers', 0)).status, 202)
  acceptHeaders.resolve()
  let headerRecovery
  for (let attempt = 0; attempt < 40; attempt++) {
    headerRecovery = await resume('missing-headers', 0)
    if (headerRecovery.status !== 202) break
    await new Promise(resolve => setTimeout(resolve, 25))
  }
  assert.equal(headerRecovery.status, 200)
  assert.match(await headerRecovery.text(), /初始🌙[\s\S]*\[DONE\]/)
  assert.equal(calls.get('headers-lost'), 1)
  const cut = await post('upstream-cut', 'provider-went-away')
  const error = await cut.text()
  assert.match(error, /HOSTED_AI_STREAM_INTERRUPTED/)
  assert.doesNotMatch(error, /\[DONE\]/)
  assert.equal(await (await resume('provider-went-away', 0)).text(), error)
  const refused = await post('rejected', 'provider-refused')
  assert.equal(refused.status, 502)
  assert.equal(refused.headers.get(cap), null)
  assert.equal((await resume('provider-refused', 0)).status, 410)
  assert.equal((await post('rejected', 'provider-refused')).status, 409)
  assert.equal(calls.get('rejected'), 1)
  const timedOut = await post('quiet-timeout', 'provider-timed-out')
  assert.equal(timedOut.status, 504)
  const originalTimeout = await timedOut.json()
  assert.equal(originalTimeout.error.code, 'HOSTED_AI_UPSTREAM_TIMEOUT')
  for (const restored of [await resume('provider-timed-out', 0), await post('quiet-timeout', 'provider-timed-out')]) {
    assert.equal(restored.status, 504)
    checkCapability(restored, 'provider-timed-out')
    assert.equal(restored.headers.get('x-ework-stream-terminal'), '1')
    assert.deepEqual(await restored.json(), originalTimeout)
  }
  assert.equal((await resume('provider-timed-out', 1)).status, 416)
  assert.equal((await resume('provider-timed-out', 0, bob)).status, 410)
  assert.equal(calls.get('quiet-timeout'), 1)
  if (process.argv.includes('--check-retention')) {
    const quiet = await post('quiet-generation', 'no-connected-client')
    const quietReader = quiet.body.getReader()
    const reliableBytes = (await quietReader.read()).value.byteLength
    await quietReader.cancel()
    const expected = await (await post('timed', 'timed-expiry')).text()
    assert.equal(await (await probe(['alice'], 'timed-expiry')).text(), expected)
    await new Promise(resolve => setTimeout(resolve, 100_000))
    assert.equal(await (await resume('timed-expiry', 0)).text(), expected)
    finishQuietGeneration.resolve()
    const reconnected = await resume('no-connected-client', reliableBytes)
    assert.equal(reconnected.status, 200)
    assert.match(await reconnected.text(), /data: \[DONE\]\n\n$/)
    assert.equal(calls.get('quiet-generation'), 1)
    await new Promise(resolve => setTimeout(resolve, 21_000))
    const expired = await resume('timed-expiry', 0)
    assert.equal(expired.status, 410)
    checkCapability(expired, 'timed-expiry')
    // Expiration of an older response must not discard its younger sibling.
    assert.match(await (await resume('no-connected-client', reliableBytes)).text(), /data: \[DONE\]\n\n$/)
    assert.equal((await post('timed', 'timed-expiry')).status, 409)
    assert.equal(calls.get('timed'), 1)
  }
  const large = await post('large', 'bounded')
  const largeBytes = Buffer.from(await large.arrayBuffer())
  assert.ok(largeBytes.length > 8 * 1024 * 1024)
  const earliest = largeBytes.length - 8 * 1024 * 1024
  assert.equal((await resume('bounded', earliest - 1)).status, 416)
  const retained = await resume('bounded', earliest)
  assert.equal(retained.status, 200)
  assert.deepEqual(Buffer.from(await retained.arrayBuffer()), largeBytes.subarray(earliest))

  // Two full windows plus the smaller retained replies leave less than 8 MiB
  // free. The new chat must spill, without shortening the first large replay.
  const secondLarge = await post('large', 'bounded-two')
  assert.equal((await secondLarge.arrayBuffer()).byteLength, largeBytes.length)
  const spill = await post('budget-overflow', 'budget-overflow')
  const spillBytes = await spill.text()
  assert.match(spillBytes, /\[DONE\]/)
  assert.equal(await (await probe(['alice', 'budget-overflow'], 'budget-overflow')).text(), spillBytes)
  const tailOffset = largeBytes.length - 31
  assert.deepEqual(Buffer.from(await (await probe(['alice'], 'bounded', tailOffset)).arrayBuffer()), largeBytes.subarray(tailOffset))
  assert.deepEqual(Buffer.from(await (await resume('bounded-two', earliest)).arrayBuffer()), largeBytes.subarray(earliest))

  // Simulate a connection that never pulls without relying on the HTTP stack's
  // own socket buffer size. The direct production stream must bound all readers.
  const slowReplay = new ChatReplay('slow-readers')
  const readers = Array.from({ length: 4 }, () => slowReplay.response(0, true))
  assert.equal(slowReplay.response(0, true).status, 429)
  await readers.pop().body.cancel()
  const replacement = slowReplay.response(0, true)
  assert.equal(replacement.status, 200)
  const pendingRead = replacement.body.getReader()
  const waiting = pendingRead.read()
  await pendingRead.cancel()
  assert.equal((await waiting).done, true)
  slowReplay.append(largeBytes)
  slowReplay.finish()
  for (const stalled of readers) await assert.rejects(stalled.arrayBuffer(), /range unavailable/)
  assert.equal(slowReplay.response(0, true).status, 416)
  assert.deepEqual(Buffer.from(await slowReplay.response(largeBytes.length - 31, true).arrayBuffer()), largeBytes.subarray(-31))
  assert.equal(slowReplay.allocatedBytes, replayWindowBytes)
  assert.equal(replayRetentionMs, 120_000)
  const legacy = await post('legacy', 'old-desktop', alice, false)
  assert.equal(legacy.headers.get(cap), null)
  assert.match(await legacy.text(), /\[DONE\]/)
  assert.equal((await resume('old-desktop', 0)).status, 410)
  assert.equal((await post('legacy', 'old-desktop')).status, 409)
  let busy
  for (let attempt = 0; attempt <= 60; attempt++) {
    busy = await resume('unknown-to-bob', 0, bob)
    if (busy.status === 429) break
    assert.equal(busy.status, 410)
  }
  assert.equal(busy.status, 429)
  const independent = await post('new-after-resume-burst', 'new-request', bob)
  assert.equal(independent.status, 200, 'Resume polling must not consume the model admission rate limit')
  await independent.text()
  await mf.dispose()
  mf = new Miniflare(options)
  const gone = await resume(requestId, 0)
  assert.equal(gone.status, 410)
  checkCapability(gone, requestId)
  assert.equal((await post('held', requestId)).status, 409, 'A fresh object must reject spent IDs in D1')
  assert.equal(calls.get('held'), 1)
  console.log('Hosted chat workerd: disconnection, byte-exact replay, ownership, bounded range, upstream failure, cold restart and single charge passed')
} finally {
  start.resolve()
  finish.resolve()
  acceptHeaders.resolve()
  finishQuietGeneration.resolve()
  finishParallel.resolve()
  await mf.dispose()
  await rm(persist, { recursive: true, force: true })
}
