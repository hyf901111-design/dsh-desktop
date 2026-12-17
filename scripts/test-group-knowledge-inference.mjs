import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { build } from 'esbuild'
import { Miniflare, convertV4MiniflareOptions } from 'miniflare'
import { hash } from '../services/accounts/auth.js'

const config = JSON.parse(await readFile('services/hosted-ai/wrangler.jsonc', 'utf8'))
const { outputFiles: [hosted] } = await build({
  entryPoints: ['services/hosted-ai/' + config.main],
  bundle: true, write: false, format: 'esm', platform: 'neutral', external: ['node:*', 'cloudflare:*']
})
const model = 'doubao-seed-2.1-lite'
const secret = 'synthetic-ark-key'
const providerCalls = []
const frame = entry => 'data: ' + JSON.stringify(entry) + '\n\n'
const workers = convertV4MiniflareOptions({ workers: [{
  name: 'messaging-fixture',
  modules: true, compatibilityDate: config.compatibility_date,
  serviceBindings: {
    HOSTED_AI: { name: config.name, entrypoint: 'GroupKnowledgeInference' },
    HOSTED_PUBLIC: config.name
  },
  script: `export default { async fetch(request, env) {
    if (new URL(request.url).pathname !== '/answer') return env.HOSTED_PUBLIC.fetch(request)
    try {
      return Response.json({ answer: await env.HOSTED_AI.answer(await request.json()) })
    } catch (error) {
      return Response.json({ error: error.message }, { status: 422 })
    }
  } }`
}, {
  name: config.name,
  modules: true, script: hosted.text, compatibilityDate: config.compatibility_date, compatibilityFlags: ['nodejs_compat'],
  d1Databases: { ACCOUNTS_DB: 'group-knowledge-inference-test' },
  ratelimits: { ARK_LIMITER: { namespace_id: '2026111202', simple: { limit: 60, period: 60 } } },
  bindings: { ARK_HOSTED_MODE: 'authorized-agent-plan', ARK_AGENT_PLAN_KEY: secret },
  outboundService: async request => {
    assert.equal(request.url, 'https://ark.cn-beijing.volces.com/api/plan/v3/chat/completions')
    assert.equal(request.headers.get('authorization'), 'Bearer ' + secret)
    const wire = await request.json()
    providerCalls.push(wire)
    const content = wire.messages.at(-1).content
    assert.equal(wire.stream, true)
    assert.equal(wire.stream_options.include_usage, true)
    const firstAttempt = providerCalls.filter(call => call.messages.at(-1).content === content).length === 1
    if (firstAttempt && content === 'retry-timeout') return new Response(null, { status: 504 })
    if (firstAttempt && content === 'default-retry') return new Response(null, { status: 524 })
    if (content === 'uncertain-rejected') return new Response(null, { status: firstAttempt ? 524 : 400 })
    if (content === 'retry-busy') return new Response(null, { status: 429, headers: { 'Retry-After': '60' } })
    if (content === 'rejected') return Response.json({ error: secret }, { status: 400 })
    if (content === 'timeout') return Response.json({ error: secret }, { status: 524 })
    const first = { choices: [{ index: 0, delta: { content: '群资料' }, finish_reason: null }] }
    const finish = { choices: [{ index: 0, delta: { content: '里的答案' }, finish_reason: 'stop' }] }
    const usage = { choices: [], usage: { prompt_tokens: 20, completion_tokens: 10, total_tokens: 30 } }
    const streamHeaders = { 'content-type': 'text/event-stream' }
    if (content === 'settled-cut') return new Response(frame(usage), { headers: streamHeaders })
    if (firstAttempt && content === 'retry-cut') return new Response(frame(first), { headers: streamHeaders })
    if (firstAttempt && ['idle', 'default-idle', 'progress', 'slow-drip'].includes(content)) {
      const encoder = new TextEncoder()
      let timer
      return new Response(new ReadableStream({
        start(controller) {
          if (content === 'slow-drip') {
            let remaining = 12
            const drip = () => {
              if (!remaining--) {
                controller.enqueue(encoder.encode(frame(finish) + frame(usage) + 'data: [DONE]\n\n'))
                controller.close()
                return
              }
              controller.enqueue(encoder.encode(frame({ choices: [{ index: 0, delta: { content: '旧草稿' } }] })))
              timer = setTimeout(drip, 4000).unref()
            }
            drip()
            return
          }
          controller.enqueue(encoder.encode(frame(first)))
          if (content === 'idle' || content === 'default-idle') return
          timer = setTimeout(() => {
            controller.enqueue(encoder.encode(frame({ choices: [{ index: 0, delta: { reasoning_content: '继续' } }] })))
            timer = setTimeout(() => {
              controller.enqueue(encoder.encode(frame(finish) + frame(usage) + 'data: [DONE]\n\n'))
              controller.close()
            }, 21_000)
          }, 21_000)
        },
        cancel() { clearTimeout(timer) }
      }), { headers: streamHeaders })
    }
    return new Response(content === 'cut' ? frame(first) : frame(first) + frame(finish) + frame(usage) + 'data: [DONE]\n\n',
      { headers: { 'content-type': 'text/event-stream' } })
  }
}] })
const mf = new Miniflare(workers)
try {
  const db = await mf.getD1Database('ACCOUNTS_DB', config.name)
  for (const name of ['0001_accounts.sql', '0005_ai_quota.sql']) {
    await db.exec((await readFile('services/accounts/migrations/' + name, 'utf8')).replaceAll('\n', ' '))
  }
  const now = Math.floor(Date.now() / 1000)
  await db.prepare('INSERT INTO invites(hash,expires_at,max_uses) VALUES(?,?,3)').bind('test-invite', now + 3600).run()
  for (const [id, disabled] of [['asker-a', 0], ['owner-b', 0], ['blocked-c', 1]]) {
    await db.prepare('INSERT INTO users(id,username,password_hash,created_at,invite_hash,disabled) VALUES(?,?,?,?,?,?)')
      .bind(id, id, 'unused', now, 'test-invite', disabled).run()
  }
  const input = { requestId: 'group-offline-1', userId: 'asker-a', model: 'custom-https-url',
    messages: [{ role: 'system', content: '根据资料回答' }, { role: 'user', content: '来自群资料的问题' }] }
  const post = async (path, payload, headers = {}) => mf.dispatchFetch('https://fixture.test' + path, {
    method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(payload)
  })
  const answer = async patch => (await post('/answer', { ...input, ...patch })).json()
  const ledgerRows = async requestId => (await db.prepare(
    'SELECT user_id, billed_units FROM ai_quota_requests WHERE request_id=? ORDER BY user_id'
  ).bind(requestId).all()).results

  assert.equal((await post('/v1/hosted-ai/group-knowledge', input)).status, 404)
  assert.equal((await post('/v1/hosted-ai/chat/completions', input, { 'x-ework-user-id': 'asker-a' })).status, 401)
  assert.equal(providerCalls.length, 0)

  const repeated = await Promise.all([answer(), answer()])
  assert.deepEqual(repeated.filter(result => result.answer), [{ answer: '群资料里的答案' }], 'only one concurrent call generates a response')
  assert.deepEqual(repeated.filter(result => result.error), [{ error: 'HOSTED_AI_DUPLICATE' }])
  assert.deepEqual(await answer(), { error: 'HOSTED_AI_DUPLICATE' }, 'settled replay must not spend again')
  assert.equal(providerCalls.length, 1)
  assert.equal(providerCalls[0].model, model)
  assert.deepEqual(providerCalls[0].messages, input.messages)
  assert.deepEqual(await ledgerRows(input.requestId), [{ user_id: 'asker-a', billed_units: 1500 }])
  assert.equal(await db.prepare('SELECT COUNT(*) AS total FROM sessions').first('total'), 0)

  assert.deepEqual(await answer({ requestId: 'group-approved-model', model: 'doubao-seed-2.0-mini' }), { answer: '群资料里的答案' })
  assert.equal(providerCalls.at(-1).model, 'doubao-seed-2.0-mini')
  assert.deepEqual(await ledgerRows('group-approved-model'), [{ user_id: 'asker-a', billed_units: 750 }])

  for (const userId of ['blocked-c', 'missing-d']) {
    assert.deepEqual(await answer({ requestId: 'group-inactive', userId }), { error: 'HOSTED_AI_NOT_ENABLED' })
  }
  assert.deepEqual(await answer({ requestId: 'group-invalid', messages: [{ role: 'user', content: [{ type: 'image_url' }] }] }), { error: 'INVALID_REQUEST' })
  assert.equal(providerCalls.length, 2)

  for (const [content, error, billed_units] of [
    ['rejected', 'HOSTED_AI_UPSTREAM', 0], ['cut', 'HOSTED_AI_STREAM_INTERRUPTED', null],
    ['timeout', 'HOSTED_AI_UPSTREAM_TIMEOUT', null]
  ]) {
    const requestId = 'group-' + content
    const patch = { requestId, model: undefined, messages: [{ role: 'user', content }] }
    assert.deepEqual(await answer(patch), { error })
    assert.deepEqual(await ledgerRows(requestId), [{ user_id: 'asker-a', billed_units }])
    assert.deepEqual(await answer(patch), { error: 'HOSTED_AI_DUPLICATE' })
  }
  assert.equal(providerCalls.length, 5, 'a failed or uncertain completion never causes a second provider call')

  // Public client-supplied IDs cannot block a trusted assignment with the
  // same request ID, and a completed assignment cannot replay into HTTP.
  const token = 'a'.repeat(64)
  const collision = 'parallel-public-id'
  await db.prepare('INSERT INTO sessions(hash,user_id,expires_at) VALUES(?,?,?)').bind(hash(token), 'asker-a', now + 3600).run()
  const publicChat = await post('/v1/hosted-ai/chat/completions', { ...input, stream: true, model }, {
    authorization: 'Bearer ' + token, 'x-ework-request-id': collision
  })
  assert.equal(publicChat.status, 200)
  assert.match(await publicChat.text(), /\[DONE\]/)
  assert.deepEqual(await answer({ requestId: collision }), { answer: '群资料里的答案' })
  assert.deepEqual(await ledgerRows(collision), [
    { user_id: 'asker-a', billed_units: 1500 }, { user_id: 'asker-a', billed_units: 1500 }
  ])

  const contact = async (content, attempts, error, billed, extra = {}) => {
    const requestId = extra.requestId ?? 'contact-' + content
    const patch = { requestId, contactChat: true, messages: [{ role: 'user', content }], ...extra }
    const before = providerCalls.filter(call => call.messages.at(-1).content === content).length
    assert.deepEqual(await answer(patch), error ? { error } : { answer: '群资料里的答案' })
    assert.deepEqual(await ledgerRows(requestId), [{ user_id: 'asker-a', billed_units: billed }])
    assert.deepEqual(await answer(patch), { error: 'HOSTED_AI_DUPLICATE' })
    assert.equal(providerCalls.filter(call => call.messages.at(-1).content === content).length - before, attempts)
  }
  await contact('retry-timeout', 2, null, 1500)
  await contact('retry-cut', 2, null, 1500)
  await contact('timeout', 2, 'HOSTED_AI_UPSTREAM_TIMEOUT', null)
  await contact('retry-busy', 1, 'HOSTED_AI_BUSY', 0)
  await contact('rejected', 1, 'HOSTED_AI_UPSTREAM', 0)
  await contact('settled-cut', 1, 'HOSTED_AI_STREAM_INTERRUPTED', 1500)
  await contact('uncertain-rejected', 2, 'HOSTED_AI_UPSTREAM', null, { model: undefined })
  await contact('timeout', 1, 'HOSTED_AI_UPSTREAM_TIMEOUT', null, { requestId: 'contact-short', deadlineAt: Date.now() + 10_000 })
  // The contact default uses the dated snapshot and the existing Flash quota rate.
  await contact('default-retry', 2, null, 7500, { model: undefined })
  for (const wire of providerCalls.slice(-2)) {
    assert.equal(wire.model, 'deepseek-v4-1-flash-261214')
    assert.deepEqual(wire.thinking, { type: 'disabled' })
  }
  await contact('chosen', 1, null, 750, { model: 'doubao-seed-2.0-mini' })
  assert.equal(providerCalls.at(-1).model, 'doubao-seed-2.0-mini')
  assert.equal(providerCalls.at(-1).thinking, undefined)
  await contact('chosen-flash', 1, null, 7500, { model: 'deepseek-v4.1-flash' })
  assert.equal(providerCalls.at(-1).model, 'deepseek-v4.1-flash')
  assert.equal(providerCalls.at(-1).thinking, undefined)
  await contact('external-choice', 1, null, 1500, { model: undefined, hasModelOverride: true })
  assert.equal(providerCalls.at(-1).model, model)
  const beforeExpired = providerCalls.length
  assert.deepEqual(await answer({ requestId: 'expired', contactChat: true, deadlineAt: Date.now() - 10 }),
    { error: 'HOSTED_AI_UPSTREAM_TIMEOUT' })
  assert.equal(providerCalls.length, beforeExpired)
  assert.deepEqual(await ledgerRows('expired'), [])
  if (process.env.TEST_REAL_DEADLINES) {
    await Promise.all([contact('idle', 2, null, 1500), contact('progress', 1, null, 1500),
      contact('default-idle', 2, null, 7500, { model: undefined }),
      contact('slow-drip', 2, null, 7500, { model: undefined })])
  }
  const callsBeforeQuota = providerCalls.length
  await db.prepare('INSERT INTO ai_quota_user_settings(user_id,five_hour_limit_units,paused,version) VALUES(?,0,0,1)').bind('asker-a').run()
  assert.deepEqual(await answer({ requestId: 'group-exhausted' }), { error: 'AI_QUOTA_FIVE_HOUR' })
  assert.equal(providerCalls.length, callsBeforeQuota, 'quota denial never reaches the provider')
  assert.deepEqual(await ledgerRows('group-exhausted'), [])
  assert.equal(await db.prepare('SELECT COUNT(*) AS total FROM ai_quota_requests WHERE user_id<>?').bind('asker-a').first('total'), 0)
  console.log('Group knowledge inference: private Worker RPC, caller billing, model fallback, duplicate, and failure accounting verified')
} finally {
  await mf.dispose()
}
