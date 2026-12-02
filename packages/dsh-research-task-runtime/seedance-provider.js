import { setTimeout as wait } from 'node:timers/promises'
import { maxVideoBytes, safeSeedanceErrorCode, seedanceFailureMessages } from './seedance-profile.js'

export async function readSeedanceVideo(response, signal) {
  const length = response.headers.get('content-length')
  if (response.headers.get('content-type') !== 'video/mp4' || !response.body ||
      length !== null && (!/^\d+$/.test(length) || Number(length) > maxVideoBytes)) {
    await response.body?.cancel()
    throw Error('Seedance 未返回有效的 MP4 视频。')
  }
  const chunks = []
  let bytes = 0
  const reader = response.body.getReader()
  const cancel = () => void reader.cancel().catch(() => {})
  signal.addEventListener('abort', cancel, { once: true })
  try {
    for (;;) {
      signal.throwIfAborted()
      const { done, value } = await reader.read()
      if (done) break
      if ((bytes += value.length) > maxVideoBytes) throw Error('视频超出 64 MiB。')
      chunks.push(value)
    }
    signal.throwIfAborted()
    const data = Buffer.concat(chunks, bytes)
    if (bytes < 16 || length !== null && Number(length) !== bytes || data.toString('ascii', 4, 8) !== 'ftyp')
      throw Error('Seedance 视频下载不完整或格式有误。')
    return data
  } finally {
    signal.removeEventListener('abort', cancel)
    cancel()
  }
}

export function seedanceProvider({ base, request, current, lifetime, ready, unavailableReason, delay = wait }) {
  return {
    available: () => current()?.video === true,
    ready,
    unavailableReason,
    capture() {
      const access = current()
      if (!access?.video) throw Error(unavailableReason?.() ?? '当前无法使用 Seedance 视频生成。')
      return async (input, { signal, requestId, assertCurrent, onProgress }) => {
        const active = AbortSignal.any([signal, lifetime])
        const check = () => {
          active.throwIfAborted()
          const now = current()
          if (!now?.video || now.key !== access.key) throw Error('账号或视频生成权限已变化。')
          assertCurrent()
        }
        const post = (action, body, id) => request(base + '/' + action, {
          method: 'POST', redirect: 'error', signal: active, body,
          headers: { authorization: 'Bearer ' + access.key, 'content-type': 'application/json', ...(id && { 'x-ework-request-id': id }) }
        })
        const failure = async response => {
          const error = await response.json().catch(() => null)
          const detail = error?.error
          const reason = detail?.videoFailure?.reason
          const providerCode = safeSeedanceErrorCode(detail?.videoFailure?.providerCode)
          let message = detail?.message || 'Seedance 暂时不可用。'
          if (Object.hasOwn(seedanceFailureMessages, reason)) {
            message = seedanceFailureMessages[reason].zh
            if (providerCode) message += '（方舟错误码：' + providerCode + '）'
          }
          return Object.assign(Error(message), { code: detail?.code })
        }
        check()
        const references = input.references.map(image => 'data:' + image.mediaType + ';base64,' + Buffer.from(image.data).toString('base64'))
        const body = JSON.stringify({ ...input, references })
        if (Buffer.byteLength(body) > 12_000_000) throw Error('视频参考图过大，请压缩后重试。')
        // A paid task is submitted once. Only the status lookup is retried.
        const admission = await post('videos', body, requestId)
        if (admission.status !== 202) throw await failure(admission)
        const { receipt } = await admission.json()
        if (typeof receipt !== 'string' || receipt.length > 820) throw Error('Seedance 未返回有效的视频任务凭证。')
        check()
        onProgress?.('submitted')
        const query = JSON.stringify({ receipt })
        for (;;) {
          await delay(4000, undefined, { signal: active })
          check()
          const response = await post('videos/status', query)
          if (response.status === 202) {
            const status = (await response.json().catch(() => undefined))?.status
            check()
            if (status === 'queued' || status === 'running') onProgress?.(status)
            continue
          }
          if (response.status === 429) {
            await response.body?.cancel()
            continue
          }
          if (!response.ok) {
            const error = await failure(response)
            if ([502, 503, 504].includes(response.status) && error.code !== 'HOSTED_AI_VIDEO_DELIVERY') continue
            throw error
          }
          check()
          onProgress?.('downloading')
          const data = await readSeedanceVideo(response, active)
          check()
          return data
        }
      }
    }
  }
}
