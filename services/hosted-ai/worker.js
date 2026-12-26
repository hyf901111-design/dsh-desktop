import { embedDocuments, embeddingKey, embeddingTexts } from './embedding.js'
import { availableChatOutput } from '../../packages/dsh-research-task-runtime/chat-output-budget.js'
import { authenticate } from '../accounts/auth.js'
import { Buffer } from 'node:buffer'
import { AiQuotaError, AiQuotaLedger } from '../accounts/ai-quota.js'
import { openVikingKey, vikingMemory } from './openviking.js'
import { ARK_TEXT_MODELS, ARK_PLAN_BASE } from './ark-catalog.js'
import { deepSeekFlash } from '../../packages/dsh-research-task-runtime/deepseek-flash.js'
import { handleSeedance, seedanceEnabled } from './seedance.js'
import { ChatReplay, replayRetentionMs, replayWindowBytes, replayStatus, streamOffset } from './chat-replay.js'
import { createHostedChatIdleDeadline, hostedChatUpstreamTimeoutMs } from '../../packages/dsh-research-task-runtime/hosted-ai-timeouts.js'
import { hostedImageModel, legacyHostedImageModels } from '../../packages/dsh-research-task-runtime/hosted-image-model.js'

import { speechProfile } from './speech-profile.js'
import { speechUrl, speechInput, decodeSpeech } from './speech.js'
import { openComposerAsr } from './composer-asr.js'

const ROOT = '/v1/hosted-ai/'
const headers = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }
const json = (body, status = 200) => Response.json(body, { status, headers })
const fail = (code, status, message) => json({ error: { code, message } }, status)
const object = x => x !== null && typeof x === 'object' && !Array.isArray(x)
const validCount = x => Number.isSafeInteger(x) && x >= 0
const nonempty = x => typeof x === 'string' && x.trim().length > 0
const modelMap = new Map(ARK_TEXT_MODELS.map(model => [model.id, model]))
const definitiveUpstreamRejection = status => [400, 401, 403, 404, 422, 429].includes(status)
const upstreamTimedOut = status => [408, 504, 524].includes(status)
const encoder = new TextEncoder()
const inlineImage = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/
const arkImageHost = 'ark-acg-cn-beijing.tos-cn-beijing.volces.com'
const maxImageBytes = 10_000_000
const pngSignature = Buffer.from('89504e470d0a1a0a', 'hex')
const pngEnd = Buffer.from('0000000049454e44ae426082', 'hex')

async function readBounded(message, maxBytes, signal) {
  if (!message.body) throw Error('body')
  const reader = message.body.getReader()
  const cancel = () => void reader.cancel().catch(() => {})
  signal.addEventListener('abort', cancel, { once: true })
  try {
    const chunks = []
    let size = 0
    signal.throwIfAborted()
    for (;;) {
      const { value, done } = await reader.read()
      signal.throwIfAborted()
      if (done) break
      if ((size += value.byteLength) > maxBytes) throw Error('limit')
      chunks.push(value)
    }
    return Buffer.concat(chunks, size)
  } finally { signal.removeEventListener('abort', cancel); cancel() }
}

async function isChatContextRejection(response) {
  // Return a stable error to the agent loop without exposing upstream request data.
  try {
    const bytes = await readBounded(response, 8192, AbortSignal.timeout(3000))
    const { error } = JSON.parse(bytes.toString('utf8'))
    const detail = [error?.code, error?.type, error?.message].filter(value => typeof value === 'string').join(' ')
    return /context[_ -](?:window|length)[_ -]exceeded|maximum context length|(?:input|prompt|request).{0,100}exceeds?.{0,40}context (?:length|window)/i.test(detail)
  } catch { return false }
}

async function readJson(message, maxBytes) {
  if (!message.headers.get('content-type')?.toLowerCase().startsWith('application/json')) throw Error('content-type')
  const body = await readBounded(message, maxBytes, AbortSignal.timeout(10000))
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(body))
}

async function downloadArkImage(send, response, signal) {
  const result = await readJson(response, 64_000)
  const href = result?.data?.length === 1 ? result.data[0]?.url : undefined
  if (typeof href !== 'string') throw Error('missing generated image')
  const url = new URL(href)
  if (url.protocol !== 'https:' || url.hostname !== arkImageHost || url.port || url.username || url.password || url.hash) {
    throw Error('unexpected image origin')
  }
  // The signed GET is safe to retry. The paid generation POST is sent only once.
  for (let attempt = 0; attempt < 2; attempt++) {
    let png
    try {
      const download = await send(url.href, { redirect: 'manual', signal })
      if (!download.ok) {
        await download.body?.cancel()
        if (attempt === 0 && [408, 429, 500, 502, 503, 504].includes(download.status)) continue
        break
      }
      png = await readBounded(download, maxImageBytes, signal)
    } catch (error) {
      if (attempt === 0 && !signal.aborted && error instanceof TypeError) continue
      throw error
    }
    if (png.length < 45 || !png.subarray(0, pngSignature.length).equals(pngSignature) ||
        !png.subarray(-pngEnd.length).equals(pngEnd)) throw Error('invalid PNG')
    return png.toString('base64')
  }
  throw Error('image download failed')
}

function chatInput(input, { contactDefault = false, directAnswer = false } = {}) {
  if (!object(input) || !modelMap.has(input.model) || input.stream !== true ||
    !Array.isArray(input.messages) || !input.messages.length || input.messages.length > 512) throw Error('input')
  const model = modelMap.get(input.model)
  const max = input.max_completion_tokens ?? input.max_tokens ?? model.maxOutputTokens
  if (!validCount(max) || max === 0) throw Error('max_tokens')
  let imageCount = 0
  let encodedImageBytes = 0
  const out = {
    // Account against the catalog entry. Only the private contact RPC can
    // pin the provider snapshot, never an HTTP caller or profile string.
    model: contactDefault ? deepSeekFlash.snapshot : model.id, stream: true, stream_options: { include_usage: true },
    // Preserve multi-turn tool calls and inline images. The gateway never fetches caller URLs.
    messages: input.messages.map(msg => {
      if (!object(msg) || !['system', 'developer', 'user', 'assistant', 'tool'].includes(msg.role)) throw Error('role')
      const { role } = msg
      let content = msg.content
      if (Array.isArray(content)) {
        if (content.every(part => part?.type === 'text' && typeof part.text === 'string')) {
          content = content.map(part => part.text).join('\n')
        } else {
          if (role !== 'user' || !model.supportsImageInput) throw Error('modality')
          content = content.map(part => {
            if (part?.type === 'text' && typeof part.text === 'string') return { type: 'text', text: part.text }
            const url = part?.image_url?.url
            if (part?.type !== 'image_url' || typeof url !== 'string' || !inlineImage.test(url) || ++imageCount > 4) {
              throw Error('image')
            }
            encodedImageBytes += url.length
            return { type: 'image_url', image_url: { url } }
          })
        }
      }
      if (typeof content !== 'string' && !Array.isArray(content) && !(role === 'assistant' && content == null && Array.isArray(msg.tool_calls))) throw Error('content')
      const message = { role: role === 'developer' ? 'system' : role, content: content ?? null }
      if (role === 'assistant' && Array.isArray(msg.tool_calls)) {
        if (msg.tool_calls.length > 64) throw Error('calls')
        message.tool_calls = msg.tool_calls.map(call => {
          if (call?.type !== 'function' || !nonempty(call.id) || !nonempty(call.function?.name) || typeof call.function.arguments !== 'string') throw Error('call')
          return { id: call.id, type: 'function', function: { name: call.function.name, arguments: call.function.arguments } }
        })
      }
      if (role === 'assistant' && typeof msg.reasoning_content === 'string') message.reasoning_content = msg.reasoning_content
      if (role === 'tool') {
        if (!nonempty(msg.tool_call_id)) throw Error('tool_call_id')
        message.tool_call_id = msg.tool_call_id
      }
      return message
    })
  }
  if (input.temperature !== undefined) {
    if (!Number.isFinite(input.temperature) || input.temperature < 0 || input.temperature > 2) throw Error('temperature')
    // Ark fixes Kimi K3.1 Pro's temperature at 1 and rejects other values.
    if (model.id !== 'kimi-k3.1-pro') out.temperature = input.temperature
  }
  if (input.tools !== undefined) {
    if (!Array.isArray(input.tools) || input.tools.length > 128) throw Error('tools')
    out.tools = input.tools.map(tool => {
      if (tool?.type !== 'function' || !nonempty(tool.function?.name) || !object(tool.function.parameters)) throw Error('tool')
      const { name, description, parameters } = tool.function
      return { type: 'function', function: { name, ...(typeof description === 'string' ? { description } : {}), parameters } }
    })
    if (out.tools.length) out.tool_choice = 'auto'
  }
  // Keep the short contact reply budget available for visible output.
  if (contactDefault || (directAnswer && model.id === 'doubao-seed-2.1-lite')) out.thinking = { type: 'disabled' }
  const requested = Math.min(max, model.maxOutputTokens)
  // Serialize images and history once. The final token count is available after quota admission.
  const wirePrefix = JSON.stringify(out).slice(0, -1) + ',"max_tokens":'
  const suffixLength = String(requested).length + 1
  const textBytes = Buffer.byteLength(wirePrefix, 'utf8') - encodedImageBytes + suffixLength
  if (textBytes > 2_000_000) throw Error('limit')
  // Allow for chat framing, tools and vision without counting base64 as model input.
  const imageTokens = imageCount * (model.id.startsWith('doubao-') ? 5120 : 32768)
  const overhead = imageTokens + 4096 + out.messages.length * 24
  const textChars = wirePrefix.length - encodedImageBytes + suffixLength
  const maxOutput = availableChatOutput(model.contextWindow, requested, textBytes, textChars, out.messages.length, imageTokens)
  // Billing uses a separate worst-case byte bound. A completed call can never consume
  // more than the combined context window, even when its exact tokenization is unknown.
  const inputBound = Math.min(model.contextWindow, textBytes + overhead)
  const contextUnits = model.contextWindow * model.unitsPerToken
  return {
    amountUnits: Math.min(contextUnits, (inputBound + maxOutput) * model.unitsPerToken),
    minimumUnits: Math.min(contextUnits, (inputBound + 1) * model.unitsPerToken),
    wireForUnits(heldUnits) {
      const affordable = heldUnits >= contextUnits ? maxOutput : Math.floor(heldUnits / model.unitsPerToken) - inputBound
      return wirePrefix + Math.min(maxOutput, affordable) + '}'
    },
    billed: usage => (usage.prompt_tokens + usage.completion_tokens) * model.unitsPerToken }
}

function imageInput(input) {
  if (!object(input) || (input.model !== hostedImageModel && !legacyHostedImageModels.has(input.model)) ||
      !nonempty(input.prompt) || input.prompt.length > 16000 ||
      !['auto', '1024x1024', '1024x1536', '1536x1024'].includes(input.size)) throw Error('input')
  const refs = input.references ?? []
  if (!Array.isArray(refs) || refs.length > 4 || !refs.every(ref => typeof ref === 'string' && inlineImage.test(ref))) throw Error('reference')
  // Enterprise seat AFP for one 1K output (≤ 2.61 MP) plus every reference image.
  const amountUnits = 43_300_000 + refs.length * 16_600_000
  return { wire: JSON.stringify({ model: hostedImageModel, prompt: input.prompt + ({'1024x1024':'\n画面比例：1:1。','1024x1536':'\n画面比例：2:3。','1536x1024':'\n画面比例：3:2。'}[input.size] ?? ''),
    size: '1K', background: 'opaque', output_format: 'png', response_format: 'url',
    stream: false, watermark: false,
    ...(refs.length ? { image: refs.length === 1 ? refs[0] : refs } : {})
  }), amountUnits }
}

const trustedUsage = usage => object(usage) && validCount(usage.prompt_tokens) && validCount(usage.completion_tokens) &&
  usage.total_tokens === usage.prompt_tokens + usage.completion_tokens

// Forward model events and report failures without passing upstream error bodies through.
function chatStream(body, settle, estimate, interruptedLog, requestId, deadline) {
  let buffer = '', billed = false, finished = false, done = false, sawOutput = false
  let pending = '', flushTimer, sent = false
  const decoder = new TextDecoder()
  const reader = body.getReader()
  const abortRead = () => { void reader.cancel(deadline.signal.reason).catch(() => {}) }
  deadline.signal.addEventListener('abort', abortRead, { once: true })
  const releaseDeadline = () => {
    deadline.signal.removeEventListener('abort', abortRead)
    deadline.dispose()
  }
  const flush = controller => {
    clearTimeout(flushTimer)
    flushTimer = undefined
    if (!pending) return
    controller.enqueue(encoder.encode(pending))
    pending = ''
    sent = true
  }
  const sendEvent = (controller, data) => {
    pending += 'data: ' + data + '\n\n'
    // Forward the first event promptly, then group short deltas into bounded writes.
    if (!sent || pending.length >= 16_384) flush(controller)
    else flushTimer ??= setTimeout(() => flush(controller), 100)
  }
  const complete = controller => {
    done = true
    sendEvent(controller, '[DONE]')
  }
  async function drain(controller) {
    while (!done) {
      const next = buffer.indexOf('\n')
      if (next < 0) break
      const line = buffer.slice(0, next).trimEnd()
      buffer = buffer.slice(next + 1)
      if (!line.startsWith('data:')) continue
      const data = line.slice(5).trim()
      if (data === '[DONE]') {
        if (!finished || !billed) throw Error('Hosted AI ended without a settled completion')
        complete(controller)
        return
      }
      const frame = JSON.parse(data)
      if (!object(frame) || frame.error || !Array.isArray(frame.choices)) throw Error('Hosted AI stream failed')
      const hasUsage = trustedUsage(frame.usage)
      const terminal = frame.choices.some(choice => nonempty(choice.finish_reason))
      const progress = frame.choices.some(({ delta }) => nonempty(delta?.content) ||
        nonempty(delta?.reasoning_content) || nonempty(delta?.reasoning) || delta?.tool_calls?.length > 0)
      if (progress || terminal) {
        sawOutput = true
        deadline.touch()
      }
      // Ark sends the final total either in a separate usage event or alongside a finish reason.
      if (!billed && hasUsage && (frame.choices.length === 0 || terminal)) {
        await settle(estimate.billed(frame.usage))
        billed = true
      }
      const event = { id: frame.id, object: 'chat.completion.chunk', created: frame.created, model: frame.model,
        choices: frame.choices.map(choice => ({ index: choice.index, delta: choice.delta, finish_reason: choice.finish_reason })),
        ...(hasUsage ? { usage: frame.usage } : {}) }
      sendEvent(controller, JSON.stringify(event))
      if (terminal) finished = true
    }
    if (!done && buffer.length > 2_000_000) throw Error('Hosted AI frame too large')
  }
  const interrupted = (controller, reason) => {
    done = true
    const firstOutputTimeout = deadline.signal.aborted && !sawOutput
    const code = firstOutputTimeout ? 'HOSTED_AI_UPSTREAM_TIMEOUT' : 'HOSTED_AI_STREAM_INTERRUPTED'
    const message = firstOutputTimeout ? '方舟模型未在上游时限内开始响应。' : '方舟输出中断，未自动重试。'
    interruptedLog(code, { billed, finished, reason })
    sendEvent(controller, JSON.stringify({ error: { message, type: 'server_error', code, requestId } }))
  }
  const finish = (controller, reason) => {
    // A terminal choice and successfully settled usage establish completion
    // even if Ark closes before sending its final SSE marker.
    if (finished && billed) complete(controller)
    else interrupted(controller, reason)
  }
  return new ReadableStream({
    async pull(controller) {
      while (!done && controller.desiredSize > 0) {
        let chunk
        try { chunk = await reader.read() }
        catch { if (!done) finish(controller, 'upstream-read'); break }
        if (done) return
        try {
          buffer += chunk.done ? decoder.decode() + '\n' : decoder.decode(chunk.value, { stream: true })
          await drain(controller)
          if (chunk.done && !done) finish(controller, 'upstream-eof')
        } catch {
          if (!done) interrupted(controller, 'invalid-frame-or-settlement')
        }
      }
      if (done && controller.desiredSize !== null) {
        releaseDeadline()
        flush(controller)
        controller.close()
        void reader.cancel().catch(() => {})
      }
    },
    cancel(reason) {
      done = true
      releaseDeadline()
      clearTimeout(flushTimer)
      pending = ''
      return reader.cancel(reason)
    }
  })
}

class GroupKnowledgeInferenceError extends Error {}

export async function answerGroupKnowledge(args, env) {
  const { requestId, userId, model, messages } = args ?? {}
  if (typeof requestId !== 'string' || !/^[-a-zA-Z0-9_]{1,128}$/.test(requestId) ||
      !nonempty(userId) || userId.length > 128 || !Array.isArray(messages) || messages.length > 512 ||
      !messages.every(message => object(message) && typeof message.content === 'string' &&
        ['system', 'developer', 'user', 'assistant'].includes(message.role)) ||
      !messages.some(message => message.role === 'user' && nonempty(message.content))) {
    throw new GroupKnowledgeInferenceError('INVALID_REQUEST')
  }
  const contact = args.contactChat === true
  const contactDefault = contact && model === undefined && args.hasModelOverride !== true
  const groupModel = contactDefault ? deepSeekFlash.id : modelMap.has(model) ? model : 'doubao-seed-2.1-lite'
  let input
  try {
    input = chatInput({ model: groupModel, stream: true, max_completion_tokens: 2048,
      messages: messages.map(({ role, content }) => ({ role, content })) },
      { contactDefault, directAnswer: contact && args.instructionSkill === true })
  } catch {
    throw new GroupKnowledgeInferenceError('INVALID_REQUEST')
  }

  const ledger = new AiQuotaLedger(env.ACCOUNTS_DB)
  // A client can supply any public request ID, but only public ledger step 0.
  // Keep the trusted messaging assignment in a separate idempotency namespace.
  const key = { userId, requestId, step: 1 }
  // Only the private messaging binding can request contact-chat retries.
  // The original task lease also covers prompt construction and delivery.
  const started = Date.now()
  const end = Math.min(started + (contact || groupModel === 'kimi-k3.1-pro' ? 75_000 : 40_000),
    Number.isSafeInteger(args.deadlineAt) ? args.deadlineAt : Infinity)
  const diagnostic = (code, detail = {}) => console.warn({
    event: 'hosted_ai_failure', action: 'group-knowledge', requestId, code, model: groupModel,
    elapsedMs: Date.now() - started, ...detail
  })
  const allowAttempt = async () => {
    if (env.ARK_HOSTED_MODE !== 'authorized-agent-plan' || !nonempty(env.ARK_AGENT_PLAN_KEY) ||
        !(await ledger.eligible(userId))) throw new GroupKnowledgeInferenceError('HOSTED_AI_NOT_ENABLED')
    if (!env.ARK_LIMITER || !(await env.ARK_LIMITER.limit({ key: userId })).success) {
      throw new GroupKnowledgeInferenceError('HOSTED_AI_BUSY')
    }
  }
  try {
    await allowAttempt()
    if (end <= Date.now()) throw new GroupKnowledgeInferenceError('HOSTED_AI_UPSTREAM_TIMEOUT')
    const { duplicate, heldUnits } = await ledger.reserve({
      ...key, amountUnits: input.amountUnits, minimumUnits: input.minimumUnits
    })
    if (duplicate) throw new GroupKnowledgeInferenceError('HOSTED_AI_DUPLICATE')

    // Both attempts are buffered text generation. Never replay a delivery,
    // a tool, or a call whose settlement might already be running.
    let settling = false, uncertainAttempt = false
    const settle = actualUnits => {
      settling = true
      return ledger.settle({ ...key, actualUnits })
    }
    const wire = input.wireForUnits(heldUnits)
    for (let attempt = 1; ; attempt++) {
      const remaining = end - Date.now()
      if (remaining <= 0) throw new GroupKnowledgeInferenceError('HOSTED_AI_UPSTREAM_TIMEOUT')
      // Progress resets the idle timer, but must not exhaust the entire
      // contact lease. Leave 15s for a retry and up to 5s for Retry-After.
      const first = contact && attempt === 1
      const attemptMs = first && remaining >= 40_000 ? Math.min(45_000, remaining - 20_000) : remaining
      const idleMs = !contact || groupModel === 'kimi-k3.1-pro' ? attemptMs
        : first ? (contactDefault ? 12_000 : 30_000) : 40_000
      const deadline = createHostedChatIdleDeadline(idleMs)
      const signal = AbortSignal.any([AbortSignal.timeout(attemptMs), deadline.signal])
      let status, streamFailure, retryAfter, stage = 'connect'
      try {
        const response = await fetch(ARK_PLAN_BASE + '/chat/completions', {
          method: 'POST', redirect: 'manual', signal,
          headers: { 'content-type': 'application/json', authorization: 'Bearer ' + env.ARK_AGENT_PLAN_KEY },
          body: wire
        })
        status = response.status
        stage = 'headers'
        if (!response.ok || !response.body || !response.headers.get('content-type')?.includes('text/event-stream')) {
          void response.body?.cancel().catch(() => {})
          retryAfter = response.headers.get('retry-after')
          throw new GroupKnowledgeInferenceError(upstreamTimedOut(status) ? 'HOSTED_AI_UPSTREAM_TIMEOUT' :
            status === 429 ? 'HOSTED_AI_BUSY' : 'HOSTED_AI_UPSTREAM')
        }
        stage = 'stream'
        const stream = chatStream(response.body, units => {
          signal.throwIfAborted()
          return settle(units)
        }, input, (_code, detail) => { streamFailure = detail.reason }, requestId, deadline)
        const chunks = await readBounded(new Response(stream), 2_000_000, signal)
        const answer = parseGroupAnswer(chunks)
        if (attempt > 1) console.info({ event: 'hosted_ai_recovered', requestId, attempt, elapsedMs: Date.now() - started })
        return answer
      } catch (error) {
        const code = signal.aborted ? 'HOSTED_AI_UPSTREAM_TIMEOUT' :
          error instanceof GroupKnowledgeInferenceError ? error.message : 'HOSTED_AI_UNAVAILABLE'
        const transient = signal.aborted || stage === 'connect' ||
          [408, 429, 500, 502, 503, 504, 524].includes(status) ||
          ['upstream-read', 'upstream-eof'].includes(streamFailure)
        const delay = Math.max(300 + Math.floor(Math.random() * 300), retryAfter == null ? 0 :
          /^\d+$/.test(retryAfter) ? Number(retryAfter) * 1000 : Date.parse(retryAfter) - Date.now())
        const retry = first && transient && !settling && end - Date.now() - delay >= 15_000 && delay <= 5000
        diagnostic(code, { attempt, stage, upstreamStatus: status, streamFailure, settling, retry })
        if (!retry) {
          // A rejection on the retry cannot disprove an earlier generation.
          if (!settling && !uncertainAttempt && definitiveUpstreamRejection(status)) await settle(0)
          throw new GroupKnowledgeInferenceError(code)
        }
        uncertainAttempt = !definitiveUpstreamRejection(status)
        deadline.dispose()
        await new Promise(resolve => setTimeout(resolve, delay))
        if (end - Date.now() < 15_000) throw new GroupKnowledgeInferenceError(code)
        await allowAttempt()
      } finally {
        deadline.dispose()
      }
    }
  } catch (error) {
    // RPC transports the error message, not arbitrary properties. Return
    // stable codes without provider bodies, credentials, prompts, or answers.
    if (error instanceof GroupKnowledgeInferenceError) throw error
    if (error instanceof AiQuotaError) {
      throw new GroupKnowledgeInferenceError(error.code === 'AI_QUOTA_USER_MISSING' ? 'HOSTED_AI_NOT_ENABLED' : error.code)
    }
    diagnostic('HOSTED_AI_UNAVAILABLE')
    throw new GroupKnowledgeInferenceError('HOSTED_AI_UNAVAILABLE')
  }
}

function parseGroupAnswer(chunks) {
  let answer = '', completed = false
  for (const line of chunks.toString('utf8').split('\n')) {
    if (!line.startsWith('data: ')) continue
    const data = line.slice(6)
    if (data === '[DONE]') { completed = true; break }
    const frame = JSON.parse(data)
    if (frame.error) throw new GroupKnowledgeInferenceError('HOSTED_AI_STREAM_INTERRUPTED')
    const choice = frame.choices.find(value => value.index === 0)
    if (typeof choice?.delta?.content === 'string') answer += choice.delta.content
  }
  if (!completed || !nonempty(answer)) throw new GroupKnowledgeInferenceError('HOSTED_AI_STREAM_INTERRUPTED')
  return answer.trim()
}

export function createHostedAiHandler({ send = fetch, ledgerFor = db => new AiQuotaLedger(db) } = {}) {
  return async function handle(request, env, ctx) {
    const url = new URL(request.url)
    const action = url.pathname.slice(ROOT.length)
    if (url.search || !url.pathname.startsWith(ROOT) || !['catalog','quota','cyclops','chat/completions','chat/resume','images','videos','videos/status','memory','embeddings','speech','composer-asr'].includes(action)) return fail('NOT_FOUND', 404)
    const resume = action === 'chat/resume'
    const composerAsr = action === 'composer-asr'
    const readOnly = action === 'catalog' || action === 'quota' || resume || composerAsr
    if (request.method !== (readOnly ? 'GET' : 'POST')) return fail('METHOD_NOT_ALLOWED', 405)
    const suppliedId = request.headers.get('x-ework-request-id')
    if (suppliedId && !/^[-a-zA-Z0-9_]{1,128}$/.test(suppliedId)) return fail('INVALID_REQUEST', 400)
    const requestId = suppliedId || crypto.randomUUID()
    const requestHeaders = { ...headers, 'x-ework-request-id': requestId }
    const requestFailure = (code, status, message, details) =>
      Response.json({ error: { code, message, requestId, ...details } }, { status, headers: requestHeaders })
    let stage = 'authenticate'
    let chatUpstreamDeadline
    const started = Date.now()
    const diagnostic = (code, detail = {}) => console.warn({
      event: 'hosted_ai_failure', action, stage, requestId, code, elapsedMs: Date.now() - started, ...detail
    })
    try {
      const user = await authenticate(request, env)
      if (!user) return fail('LOGIN_REQUIRED', 401, '请先登录 EWork。')
      const active = env.ARK_HOSTED_MODE === 'authorized-agent-plan' && nonempty(env.ARK_AGENT_PLAN_KEY)
      const ledger = ledgerFor(env.ACCOUNTS_DB)
      if (composerAsr) {
        if (!active || env.ARK_ENABLE_ASR !== 'true' || !(await ledger.eligible(user.id))) return fail('HOSTED_AI_NOT_ENABLED', 403)
        if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') return fail('WEBSOCKET_REQUIRED', 426)
        if (!env.ARK_LIMITER || !(await env.ARK_LIMITER.limit({ key: action + ':' + user.id })).success) return fail('HOSTED_AI_BUSY', 429)
        return await openComposerAsr({ env, ctx, send, ledger, userId: user.id, requestId, signal: request.signal })
      }
      const negotiate = action === 'chat/completions' && suppliedId && request.headers.get('x-ework-stream-resume') === '1'
      if (resume || negotiate && env.HOSTED_CHAT_STREAMS) {
        if (!env.HOSTED_CHAT_STREAMS) return fail('NOT_FOUND', 404)
        if (!suppliedId) return fail('INVALID_REQUEST', 400)
        if (!active || !(await ledger.eligible(user.id))) return fail('HOSTED_AI_NOT_ENABLED', 403)
        if (resume && streamOffset(request) === undefined) return replayStatus(requestId, 'HOSTED_AI_STREAM_OFFSET', 416)
        if (!env.ARK_LIMITER || !(await env.ARK_LIMITER.limit({ key: action + ':' + user.id })).success) {
          return replayStatus(requestId, 'HOSTED_AI_STREAM_BUSY', 429)
        }
        stage = 'stream-route'
        const streams = env.HOSTED_CHAT_STREAMS
        const account = streams.idFromName(JSON.stringify([user.id]))
        // Overwrite even on GET. The client must never choose a fallback object.
        const routed = new Request(request)
        routed.headers.set(dedicatedHeader, streams.idFromName(JSON.stringify([user.id, requestId])).toString())
        return await streams.get(account).fetch(routed)
      }
      if (action === 'cyclops') {
        stage = 'cyclops'
        if (!env.ARK_LIMITER || !(await env.ARK_LIMITER.limit({ key: action + ':' + user.id })).success)
          return fail('HOSTED_AI_BUSY', 429)
        let input
        try { input = await readJson(request, 256_000) } catch { return fail('INVALID_REQUEST', 400) }
        const { cyclops } = await import('./cyclops.js')
        return json(await cyclops(ledger, user.id, input))
      }
      if (action === 'quota') {
        stage = 'quota'
        const { fiveHour, week, paused, monthResetAt } = await ledger.user(user.id)
        return json({ quota: { fiveHour, week, paused, monthResetAt, unit: 'AFP' } })
      }
      const memoryAccounts = (env.ARK_AUTHORIZED_ACCOUNT_IDS ?? '').split(',').map(id => id.trim())
      const memoryKey = memoryAccounts.includes(user.id) && openVikingKey(env, user.id)
      const vectorKey = active && embeddingKey(env)
      if (action === 'catalog') {
        stage = 'catalog'
        if ((!active && !memoryKey) || !(await ledger.eligible(user.id))) return json({ models: [], image: false })
        return json({ models: active ? ARK_TEXT_MODELS.map(({ unitsPerToken, ...model }) => model) : [],
          image: active && env.ARK_ENABLE_SEEDREAM === 'true',
          ...(active && seedanceEnabled(env) ? { video: true } : {}), ...(memoryKey ? { memory: true, ...(env.ARK_ENABLE_OPENVIKING_AUTO_CAPTURE === 'true' ? { memoryAuto: true } : {}) } : {}),
          ...(vectorKey ? { embeddings: true } : {}) })
      }
      if (action === 'videos' || action === 'videos/status') {
        stage = 'video'
        if (!active || !seedanceEnabled(env) || !(await ledger.eligible(user.id))) return fail('HOSTED_AI_NOT_ENABLED', 403, '当前账号未开通视频生成。')
        if (!env.ARK_LIMITER || !(await env.ARK_LIMITER.limit({ key: action + ':' + user.id })).success) return fail('HOSTED_AI_BUSY', 429)
        return await handleSeedance({ action, request, requestId, userId: user.id, secret: env.ARK_AGENT_PLAN_KEY,
          ledger, send, readJson, replyHeaders: requestHeaders, fail: requestFailure, diagnostic })
      }
      if (action === 'embeddings') {
        stage = 'embeddings'
        if (!vectorKey || !(await ledger.eligible(user.id))) return fail('HOSTED_AI_NOT_ENABLED', 403)
        if (!env.ARK_LIMITER || !(await env.ARK_LIMITER.limit({ key: 'embeddings:' + user.id })).success) return fail('HOSTED_AI_BUSY', 429)
        let texts
        try { texts = embeddingTexts(await readJson(request, 20_000)) }
        catch { return fail('INVALID_REQUEST', 400, '向量检索参数无效。') }
        return json(await embedDocuments(send, vectorKey, texts, request.signal, readJson))
      }
      if (action === 'memory') {
        stage = 'memory'
        if (!memoryKey || !(await ledger.eligible(user.id))) return fail('HOSTED_AI_NOT_ENABLED', 403)
        if (!env.ARK_LIMITER || !(await env.ARK_LIMITER.limit({ key: 'memory:' + user.id })).success) return fail('HOSTED_AI_BUSY', 429)
        const input = await readJson(request, 8000)
        const autoCapture = env.ARK_ENABLE_OPENVIKING_AUTO_CAPTURE === 'true'
        if (input?.capture === true && !autoCapture) return fail('HOSTED_AI_NOT_ENABLED', 403)
        return json(await vikingMemory(send, request, memoryKey, user.id, input, readJson, autoCapture))
      }
      const image = action === 'images'
      const speech = action === 'speech'
      if (!active || image && env.ARK_ENABLE_SEEDREAM !== 'true') return fail('HOSTED_AI_NOT_ENABLED', 403, '当前账号未开通该云端能力。')
      if (!env.ARK_LIMITER || !(await env.ARK_LIMITER.limit({ key: user.id })).success) return fail('HOSTED_AI_BUSY', 429, '请求较多，请稍后重试。')
      let input
      try { input = (speech ? speechInput : image ? imageInput : chatInput)(await readJson(request, speech ? 5000 : 12_000_000)) }
      catch { return fail('INVALID_REQUEST', 400, '方舟请求参数无效或超出大小限制。') }
      const key = { userId: user.id, requestId }
      stage = 'reserve'
      const { duplicate, heldUnits } = await ledger.reserve({ ...key, amountUnits: input.amountUnits, minimumUnits: input.minimumUnits })
      if (duplicate) return requestFailure('HOSTED_AI_DUPLICATE', 409, '请求已受理，请勿重复提交。')
      const settle = actualUnits => {
        stage = 'settle'
        return ledger.settle({ ...key, actualUnits })
      }
      if (request.signal.aborted) {
        await settle(0)
        return fail('HOSTED_AI_CANCELLED', 499)
      }
      stage = 'upstream'
      if (!speech && !image) chatUpstreamDeadline = createHostedChatIdleDeadline(hostedChatUpstreamTimeoutMs)
      const response = await send(speech ? speechUrl : ARK_PLAN_BASE + (image ? '/images/generations' : '/chat/completions'), {
        method: 'POST', redirect: 'manual',
        signal: speech ? AbortSignal.any([request.signal, AbortSignal.timeout(90000)]) : image ? AbortSignal.any([request.signal, AbortSignal.timeout(240000)]) : chatUpstreamDeadline.signal,
        headers: speech ? { 'content-type': 'application/json', 'X-Api-Key': env.ARK_AGENT_PLAN_KEY,
          'X-Api-Resource-Id': speechProfile.resource, 'X-Api-Request-Id': crypto.randomUUID(), 'X-Control-Require-Usage-Tokens-Return': '*'
        } : { 'content-type': 'application/json', authorization: 'Bearer ' + env.ARK_AGENT_PLAN_KEY },
        body: input.wireForUnits ? input.wireForUnits(heldUnits) : input.wire
      })
      chatUpstreamDeadline?.signal.throwIfAborted()
      if (!response.ok) {
        const timedOut = !image && !speech && upstreamTimedOut(response.status)
        diagnostic(timedOut ? 'HOSTED_AI_UPSTREAM_TIMEOUT' : 'HOSTED_AI_UPSTREAM', { upstreamStatus: response.status })
        const contextExceeded = !image && !speech && [400, 422].includes(response.status) && await isChatContextRejection(response)
        if (!response.body?.locked) await response.body?.cancel()
        // On a definitive validation/auth/rate-limit rejection no generation occurred.
        if (definitiveUpstreamRejection(response.status)) await settle(0)
        if (contextExceeded) return requestFailure('CONTEXT_WINDOW_EXCEEDED', 400, '当前对话已达到模型的上下文上限。')
        if (timedOut) {
          return requestFailure('HOSTED_AI_UPSTREAM_TIMEOUT', 504, '方舟模型未在上游时限内开始响应。')
        }
        return requestFailure('HOSTED_AI_UPSTREAM', response.status === 429 ? 429 : 502, '方舟暂时未能完成请求。')
      }
      if (speech) {
        stage = 'speech-delivery'
        const body = await readBounded(response, 8_000_000, AbortSignal.any([request.signal, AbortSignal.timeout(90000)]))
        const { audio, units } = decodeSpeech(body, input.amountUnits)
        if (units !== undefined) await settle(units)
        else diagnostic('HOSTED_AI_SPEECH_USAGE_MISSING')
        return new Response(audio, { headers: { ...requestHeaders, 'content-type': 'audio/mpeg',
          ...(input.voice && { 'x-ework-twin-voice': input.voice }) } })
      }
      if (!image) {
        stage = 'stream'
        if (!response.body || !response.headers.get('content-type')?.includes('text/event-stream')) {
          await response.body?.cancel()
          diagnostic('HOSTED_AI_STREAM_FORMAT')
          return requestFailure('HOSTED_AI_UPSTREAM', 502, '方舟模型返回了无效的输出流。')
        }
        const stream = chatStream(response.body, async units => {
          await settle(units)
          stage = 'stream'
        }, input, diagnostic, requestId, chatUpstreamDeadline)
        chatUpstreamDeadline = undefined
        const streamHeaders = { ...requestHeaders, 'content-type': 'text/event-stream' }
        if (!ctx) return new Response(stream, { headers: streamHeaders })
        const [client, accounting] = stream.tee()
        // A client can close after the last token and before the provider's usage event.
        ctx.waitUntil(accounting.pipeTo(new WritableStream()).catch(() => {}))
        return new Response(client, { headers: streamHeaders })
      }
      let b64
      stage = 'image-delivery'
      try {
        b64 = await downloadArkImage(send, response, AbortSignal.any([request.signal, AbortSignal.timeout(60000)]))
      } catch {
        if (request.signal.aborted) return fail('HOSTED_AI_CANCELLED', 499)
        diagnostic('HOSTED_AI_IMAGE_DELIVERY')
        return requestFailure('HOSTED_AI_IMAGE_DELIVERY', 502, 'Seedream 图片传输失败，请稍后重试。')
      }
      await settle(input.amountUnits)
      return Response.json({ data: b64 }, { headers: requestHeaders })
    } catch (error) {
      if (error instanceof AiQuotaError) return fail(error.code, error.status, error.message)
      if (request.signal.aborted) return fail('HOSTED_AI_CANCELLED', 499)
      if (stage === 'upstream' && chatUpstreamDeadline?.signal.aborted) {
        diagnostic('HOSTED_AI_UPSTREAM_TIMEOUT')
        return requestFailure('HOSTED_AI_UPSTREAM_TIMEOUT', 504, '方舟模型未在上游时限内开始响应。')
      }
      if (stage === 'stream-route') {
        diagnostic('HOSTED_AI_STREAM_ROUTE_UNAVAILABLE')
        // The object might already have admitted this POST. Recover its
        // acknowledgement by GET instead of issuing another model request.
        return resume ? replayStatus(requestId, 'HOSTED_AI_STREAM_ROUTE_UNAVAILABLE', 503)
          : replayStatus(requestId, 'HOSTED_AI_STREAM_PENDING', 202)
      }
      diagnostic('HOSTED_AI_UNAVAILABLE')
      return requestFailure('HOSTED_AI_UNAVAILABLE', 503, '云端 AI 暂时不可用。')
    } finally {
      chatUpstreamDeadline?.dispose()
    }
  }
}
const handle = createHostedAiHandler()
export default { fetch: handle }

// Overlapping replies for one authenticated account share wall-clock time.
// Keep the original per-request address for oversized/busy streams and cold
// resume lookups. Neither object writes model content to persistent storage.
const dedicatedHeader = 'x-ework-internal-chat-object'
const accountReplayBudget = 3 * replayWindowBytes
const maxActiveChats = 2
const maxCachedChats = 64
const maxPooledInputBytes = 1024 * 1024
const maxForwardedIds = 256

export class HostedChatStream {
  constructor(ctx, env) {
    this.ctx = ctx
    this.env = env
    this.chats = new Map()
    this.forwarded = new Set()
  }

  async fetch(request) {
    const id = request.headers.get('x-ework-request-id')
    const dedicated = request.headers.get(dedicatedHeader)
    const now = Date.now()
    let active = 0, reserved = 0, opening = false
    for (const [key, chat] of this.chats) {
      if (chat.replay?.expiresAt <= now || chat.rejection?.expiresAt <= now) {
        if (chat.replay) chat.discard(chat.replay)
        else this.chats.delete(key)
      } else if (chat.opening || (chat.replay && chat.replay.expiresAt === undefined)) {
        // Reserve the full sliding window before admission, even before headers.
        opening ||= chat.opening
        active++
        reserved += replayWindowBytes
      } else {
        reserved += chat.replay?.allocatedBytes ?? 0
      }
    }
    const existing = this.chats.get(id)
    if (existing) return existing.fetch(request)

    const resume = request.method === 'GET'
    // Chunked bodies may lack Content-Length. Avoid concurrent parsing even
    // in that case. The original readJson limit still applies to every POST.
    const length = Number(request.headers.get('content-length'))
    if (dedicated && (resume || this.forwarded.has(id) || length > maxPooledInputBytes ||
        opening || active >= maxActiveChats || reserved + replayWindowBytes > accountReplayBudget ||
        this.chats.size >= maxCachedChats)) {
      // A GET miss must still reach a dedicated stream after account eviction.
      // Remember recent POSTs so a duplicate follows the same route after load drops.
      if (!resume) {
        this.forwarded.add(id)
        if (this.forwarded.size > maxForwardedIds) this.forwarded.delete(this.forwarded.values().next().value)
      }
      const streams = this.env.HOSTED_CHAT_STREAMS
      const forwarded = new Request(request)
      forwarded.headers.delete(dedicatedHeader)
      return streams.get(streams.idFromString(dedicated)).fetch(forwarded)
    }
    if (resume) return replayStatus(id, 'HOSTED_AI_STREAM_GONE', 410)

    const chat = new ChatSession(this.ctx, this.env, () => {
      if (this.chats.get(id) === chat) this.chats.delete(id)
    })
    this.chats.set(id, chat)
    try {
      return await chat.fetch(request)
    } finally {
      if (!chat.replay && !chat.rejection) chat.remove()
    }
  }
}

// One admission, provider connection, replay window and expiry per request ID.
class ChatSession {
  constructor(ctx, env, remove) {
    this.remove = remove
    this.ctx = ctx
    this.env = env
  }

  async fetch(request) {
    const id = request.headers.get('x-ework-request-id')
    const resume = request.method === 'GET'
    const offset = resume ? streamOffset(request) : 0
    if (this.replay) return this.replay.response(offset, resume)
    if (this.rejection) {
      if (offset !== 0) return replayStatus(id, 'HOSTED_AI_STREAM_OFFSET', 416)
      return new Response(this.rejection.body, { status: 504, headers: this.rejection.headers })
    }
    if (this.opening) {
      return offset === 0 ? replayStatus(id, 'HOSTED_AI_STREAM_PENDING', 202) : replayStatus(id, 'HOSTED_AI_STREAM_OFFSET', 416)
    }
    if (resume) return replayStatus(id, 'HOSTED_AI_STREAM_GONE', 410)
    this.opening = true
    const admission = this.start(request, id).finally(() => { this.opening = false })
    this.ctx.waitUntil(admission.then(() => {}))
    return await admission
  }

  async start(request, id) {
    // Route through the same validation, rate limit and D1 admission as a legacy
    // request, without dispatching to ourselves or attaching the accounting tee.
    const input = new Request(request, { signal: new AbortController().signal })
    input.headers.delete('x-ework-stream-resume')
    const response = await handle(input, this.env)
    if (response.status === 504 && response.headers.get('x-ework-request-id') === id) {
      // Keep the definitive failure under its original request ID. A reader
      // that missed the headers can retrieve it without readmitting the call.
      const body = await response.clone().text(), headers = new Headers(response.headers)
      headers.set('x-ework-stream-resume', '1')
      headers.set('x-ework-stream-terminal', '1')
      this.rejection = {body, headers, expiresAt: Date.now() + replayRetentionMs}
    }
    if (!response.ok || !response.body || response.headers.get('content-type') !== 'text/event-stream') return response
    const replay = this.replay = new ChatReplay(id)
    this.ctx.waitUntil(this.drain(response.body, replay))
    return replay.response(0, false)
  }

  async drain(body, replay) {
    const reader = body.getReader()
    try {
      for (;;) {
        const { value, done } = await reader.read()
        if (done) break
        replay.append(value)
      }
      replay.finish()
      setTimeout(() => this.discard(replay), replayRetentionMs)
    } catch {
      // Provider failures already have a typed SSE event. Loss of these gateway
      // bytes makes this particular response unrecoverable.
      this.discard(replay)
      await reader.cancel().catch(() => {})
    } finally { reader.releaseLock() }
  }

  discard(replay) {
    replay.expire()
    if (this.replay === replay) {
      this.replay = undefined
      this.remove()
    }
  }
}
