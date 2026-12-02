import { afterEach, expect, it, vi } from 'vitest'
import { createHostedAiHandler } from '../services/hosted-ai/worker.js'
import { hostedChatUpstreamTimeoutMs } from '../packages/dsh-research-task-runtime/hosted-ai-timeouts.js'

const model = 'kimi-k3.1-pro'
const wire = delta => new TextEncoder().encode('data: ' + JSON.stringify({
  id: 'fixture', model, choices: [{ index: 0, delta, finish_reason: null }]
}) + '\n\n')

function openChat(send) {
  const ledger = {
    eligible: async () => true,
    reserve: async () => ({ duplicate: false, heldUnits: 100_000_000 }),
    settle: vi.fn(async () => {})
  }
  const handle = createHostedAiHandler({ send, ledgerFor: () => ledger })
  const request = new Request('https://worker.invalid/v1/hosted-ai/chat/completions', {
    method: 'POST',
    headers: { authorization: 'Bearer ' + 'a'.repeat(64), 'content-type': 'application/json' },
    body: JSON.stringify({ model, messages: [{ role: 'user', content: '在已有结果上继续校对字幕' }], stream: true, max_tokens: 64 })
  })
  const env = {
    ARK_HOSTED_MODE: 'authorized-agent-plan', ARK_AGENT_PLAN_KEY: 'fixture',
    ARK_LIMITER: { limit: async () => ({ success: true }) },
    ACCOUNTS_DB: { prepare: () => ({ bind: () => ({ first: async () => ({ id: 'owner' }) }) }) }
  }
  return handle(request, env)
}

afterEach(() => { vi.useRealTimers() })

it.each([408, 504, 524])('returns a typed first-output timeout for Ark HTTP %s', async status => {
  const response = await openChat(async () => new Response(null, { status }))
  expect(response.status).toBe(504)
  expect((await response.json()).error.code).toBe('HOSTED_AI_UPSTREAM_TIMEOUT')
})

it.each([true, false])('applies a rolling idle deadline, emitted output=%s', async emitsOutput => {
  vi.useFakeTimers()
  let upstream, signal
  const result = await openChat(async (_url, request) => {
    signal = request.signal
    return new Response(new ReadableStream({ start(controller) { upstream = controller } }), {
      headers: { 'content-type': 'text/event-stream' }
    })
  })
  expect(result.status).toBe(200)
  const resultText = result.text()
  try {
    await vi.advanceTimersByTimeAsync(hostedChatUpstreamTimeoutMs - 1)
    upstream.enqueue(wire(emitsOutput ? { reasoning_content: '正在比对已保存的字幕' } : { role: 'assistant' }))
    await vi.advanceTimersByTimeAsync(2)
    expect(signal.aborted).toBe(!emitsOutput)
    if (emitsOutput) await vi.advanceTimersByTimeAsync(hostedChatUpstreamTimeoutMs)
    expect(signal.aborted).toBe(true)
    expect(await resultText).toContain(emitsOutput ? 'HOSTED_AI_STREAM_INTERRUPTED' : 'HOSTED_AI_UPSTREAM_TIMEOUT')
  } finally {
    if (!signal?.aborted) upstream.close()
  }
})
