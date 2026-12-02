import { Buffer } from 'node:buffer'
import { createHmac, timingSafeEqual } from 'node:crypto'
import { AFP_UNITS } from '../accounts/ai-quota.js'
import { ARK_PLAN_BASE } from './ark-catalog.js'
import { maxVideoBytes, safeSeedanceErrorCode, seedanceFailureMessages, seedanceModel, videoOptions } from '../../packages/dsh-research-task-runtime/seedance-profile.js'

const taskUrl = ARK_PLAN_BASE + '/contents/generations/tasks'
const taskIdPattern = /^cgt-[A-Za-z0-9-]{1,100}$/
const terminalFailures = new Set(['failed', 'cancelled', 'expired'])
const outputHosts = new Set([
  'ark-acg-cn-beijing.tos-cn-beijing.volces.com',
  'ark-content-generation-cn-beijing.tos-cn-beijing.volces.com'
])
const referenceImage = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/
const afpPerTenThousandTokens = 233
const toUnits = tokens => Math.ceil(tokens * afpPerTenThousandTokens * AFP_UNITS / 10_000)
const sign = (body, key) => createHmac('sha256', key).update('ework/seedance/v1:').update(body).digest()

export function seedanceEnabled(env) {
  return env.ARK_ENABLE_SEEDANCE === 'true'
}

function taskReceipt(task, secret) {
  const body = Buffer.from(JSON.stringify(task)).toString('base64url')
  return body + '.' + sign(body, secret).toString('base64url')
}

function readReceipt(receipt, userId, secret) {
  if (typeof receipt !== 'string' || !/^[A-Za-z0-9_-]{1,768}\.[A-Za-z0-9_-]{43}$/.test(receipt)) return
  const [body, mac] = receipt.split('.')
  const actual = Buffer.from(mac, 'base64url')
  const expected = sign(body, secret)
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return
  try {
    const task = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'))
    if (task.userId === userId && taskIdPattern.test(task.taskId) && Date.now() < task.expiresAt) return task
  } catch {}
}

function generationInput(input) {
  if (!input || typeof input.prompt !== 'string' || !input.prompt.trim() || input.prompt.length > 12_000 ||
      Object.keys(input).some(key => !['prompt','duration','ratio','resolution','generate_audio','references'].includes(key))) throw Error('video input')
  const options = videoOptions(input)
  const references = input.references ?? []
  if (!Array.isArray(references) || references.length > 4 ||
      references.some(image => typeof image !== 'string' || image.length > 5_500_000 || !referenceImage.test(image))) throw Error('video references')
  return {
    body: {
      model: seedanceModel,
      content: [{ type: 'text', text: input.prompt.trim() }, ...references.map(url => ({
        type: 'image_url', role: 'reference_image', image_url: { url }
      }))],
      ...options
    },
    // Round up to the widest supported output and reserve headroom above the
    // published pixel × frames estimate. Reconcile from the provider receipt.
    units: toUnits(Math.ceil((options.resolution === '720p' ? 930_000 : 440_000) * options.duration * 32 / 1024))
  }
}

function failureReason(providerStatus, providerCode, providerHttpStatus) {
  if (providerStatus === 'expired' || providerStatus === 'cancelled') return providerStatus
  if (/sensitivecontentdetected|contentfilter|contentpolicy/i.test(providerCode ?? '')) return 'contentRejected'
  if (/^invalidparameter(?:\.|$)/i.test(providerCode ?? '')) return 'invalidParameters'
  if (providerHttpStatus === 429) return 'rateLimited'
  if (providerHttpStatus === 401 || providerHttpStatus === 403) return 'permissionDenied'
  if (/^internal(?:error|serviceerror)(?:\.|$)/i.test(providerCode ?? '')) return 'serviceError'
  return providerStatus
}

export async function handleSeedance({ action, request, requestId, userId, secret, ledger, send, readJson, replyHeaders, fail, diagnostic }) {
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(85000)])
  const headers = { authorization: 'Bearer ' + secret, 'content-type': 'application/json' }
  const result = (body, status = 200) => Response.json(body, { status, headers: replyHeaders })
  const invalid = () => fail('INVALID_REQUEST', 400, '视频生成参数无效。')
  const providerFailure = (code, httpStatus, { providerStatus, error, providerHttpStatus, task }) => {
    const providerCode = safeSeedanceErrorCode(error?.code)
    const reason = failureReason(providerStatus, providerCode, providerHttpStatus)
    const videoFailure = { reason, providerStatus, ...(providerCode && { providerCode }) }
    diagnostic?.(code, { ...videoFailure, providerHttpStatus, ...(task && { arkTaskId: task.taskId, generationRequestId: task.requestId }) })
    return fail(code, httpStatus, seedanceFailureMessages[reason].zh, { videoFailure })
  }
  let input
  try { input = await readJson(request, action === 'videos' ? 12_000_000 : 2000) } catch { return invalid() }
  if (action === 'videos') {
    let generation
    try { generation = generationInput(input) } catch { return invalid() }
    const { units, body } = generation
    const reservation = { userId, requestId }
    const { duplicate } = await ledger.reserve({ ...reservation, amountUnits: units })
    if (duplicate) return fail('HOSTED_AI_DUPLICATE', 409, '视频任务已提交，请勿重复生成。')
    if (signal.aborted) {
      await ledger.settle({ ...reservation, actualUnits: 0 })
      return fail('HOSTED_AI_CANCELLED', 499, '视频提交已取消。')
    }
    const response = await send(taskUrl, { method: 'POST', headers, redirect: 'manual', signal, body: JSON.stringify(body) })
    if (!response.ok) {
      const upstream = await readJson(response, 16_000).catch(() => null)
      if (!response.bodyUsed) await response.body?.cancel()
      if ([400, 401, 403, 404, 422, 429].includes(response.status)) await ledger.settle({ ...reservation, actualUnits: 0 })
      return providerFailure('HOSTED_AI_VIDEO_UPSTREAM', response.status === 429 ? 429 : 502,
        { providerStatus: 'rejected', error: upstream?.error, providerHttpStatus: response.status })
    }
    const { id } = await readJson(response, 16_000)
    if (typeof id !== 'string' || !taskIdPattern.test(id)) return fail('HOSTED_AI_VIDEO_UPSTREAM', 502, '方舟未返回有效的视频任务编号。')
    return result({ receipt: taskReceipt({ ...reservation, taskId: id, units, expiresAt: Date.now() + 30 * 60_000 }, secret) }, 202)
  }

  const task = readReceipt(input?.receipt, userId, secret)
  if (!task) return fail('HOSTED_AI_VIDEO_RECEIPT', 403, '视频任务凭证无效或已过期。')
  const response = await send(taskUrl + '/' + task.taskId, { headers, redirect: 'manual', signal })
  if (!response.ok) {
    await response.body?.cancel()
    return fail('HOSTED_AI_VIDEO_STATUS', response.status === 429 ? 429 : 502, '暂时无法查询视频任务。')
  }
  const status = await readJson(response, 64_000)
  if (status?.id !== task.taskId) return fail('HOSTED_AI_VIDEO_STATUS', 502, '方舟返回的视频任务不匹配。')
  if (['queued','running'].includes(status.status)) return result({ status: status.status }, 202)
  const terminalFailure = terminalFailures.has(status.status)
  if (!terminalFailure && status.status !== 'succeeded')
    return fail('HOSTED_AI_VIDEO_STATUS', 502, '暂时无法确认方舟的视频任务状态。')
  const tokens = status.usage?.completion_tokens
  if (Number.isSafeInteger(tokens) && tokens >= 0) {
    const actualUnits = toUnits(tokens)
    if (actualUnits <= task.units) await ledger.settle({ userId, requestId: task.requestId, actualUnits })
  } else if (terminalFailure) {
    await ledger.settle({ userId, requestId: task.requestId, actualUnits: 0 })
  }
  if (terminalFailure) return providerFailure('HOSTED_AI_VIDEO_FAILED', 422, { providerStatus: status.status, error: status.error, task })
  let url
  try { url = new URL(status.content?.video_url) } catch {}
  if (url?.protocol !== 'https:' || !outputHosts.has(url.hostname) || url.port || url.username || url.password || url.hash)
    return fail('HOSTED_AI_VIDEO_DELIVERY', 502, '视频下载地址无效。')
  // The signed storage request does not receive the Ark API credential.
  const download = await send(url.href, { redirect: 'manual', signal })
  const length = Number(download.headers.get('content-length'))
  if (!download.ok || !download.body || !Number.isSafeInteger(length) || length <= 0 || length > maxVideoBytes) {
    await download.body?.cancel()
    return fail('HOSTED_AI_VIDEO_DELIVERY', 502, '视频读取失败或超出 64 MiB。')
  }
  return new Response(download.body, { headers: { ...replyHeaders, 'content-type': 'video/mp4', 'content-length': String(length) } })
}
