// OpenViking User keys are the isolation boundary. Agent IDs alone are not access control.
const ORIGIN = 'https://api.vikingdb.cn-beijing.volces.com/openviking'
const sensitive = /(?:sk-[A-Za-z0-9]{16,}|(?:password|api[_ -]?key|access[_ -]?token|密码|密钥|验证码)\s*[:：=]\s*\S{4,}|\b\d{15,19}\b)/iu

export function openVikingKey(env, accountId) {
  if (env.ARK_ENABLE_OPENVIKING !== 'true' || !env.OPENVIKING_USER_KEYS) return
  try {
    const map = JSON.parse(env.OPENVIKING_USER_KEYS)
    if (!Object.hasOwn(map, accountId)) return
    const key = map[accountId]
    if (typeof key !== 'string' || !key.trim() || /[\r\n]/.test(key) || Object.values(map).filter(value => value === key).length !== 1) return
    return key
  } catch { return undefined }
}

export async function vikingMemory(send, request, key, accountId, input, readJson, autoCapture = false) {
  const query = typeof input?.query === 'string' ? input.query.trim() : ''
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(3500)])
  const requestHeaders = { 'content-type': 'application/json', authorization: 'Bearer ' + key,
    'X-OpenViking-Agent': 'ework-' + accountId }
  const call = async (path, value) => {
    const response = await send(ORIGIN + path, { method: value === undefined ? 'GET' : 'POST', redirect: 'manual', signal, headers: requestHeaders, body: JSON.stringify(value) })
    if (!response.ok) { await response.body?.cancel(); throw Error('OpenViking unavailable') }
    const result = await readJson(response, 128_000)
    if (result?.status !== 'ok' || !result.result) throw Error('OpenViking unavailable')
    return result.result
  }
  if (typeof input?.taskId === 'string' && Object.keys(input).length === 1 && /^[a-zA-Z0-9_-]{1,128}$/u.test(input.taskId)) {
    const task = await call('/api/v1/tasks/' + input.taskId)
    const status = ['pending', 'running', 'completed', 'failed', 'cancelled', 'cancelling'].includes(task.status) ? task.status : 'unknown'
    return { memories: [], task: { status } }
  }
  if (!query || query.length > 1200 || sensitive.test(query)) return { memories: [] }
  if (input.remember === true || autoCapture && input.capture === true) {
    // Capture receives only an admitted, user-authored global preference.
    const text = autoCapture && input.capture === true && query.length >= 4 && query.length <= 500
      ? query : query.match(/^(?:(?:请|帮我|请帮我)?记住|remember(?: that)?)\s*[:：,，]?\s*(.{4,500})$/iu)?.[1]
    if (!text || sensitive.test(text)) return { memories: [] }
    const session = await call('/api/v1/sessions', {})
    const id = session.session_id
    if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(id)) throw Error('OpenViking unavailable')
    await call('/api/v1/sessions/' + id + '/messages', { role: 'user', parts: [{ type: 'text', text }] })
    const committed = await call('/api/v1/sessions/' + id + '/commit', { keep_recent_count: 0 })
    if (committed.status === 'skipped') return { memories: [], submission: { status: 'skipped' } }
    if (committed.status !== 'accepted' || typeof committed.task_id !== 'string' ||
        !/^[a-zA-Z0-9_-]{1,128}$/u.test(committed.task_id)) throw Error('Invalid OpenViking commit acknowledgement')
    return { memories: [], submission: { status: 'accepted', taskId: committed.task_id } }
  }
  const result = await call('/api/v1/search/find', { query, context_type: 'memory', limit: 4, level: 2, read_content: false })
  return { memories: (Array.isArray(result.memories) ? result.memories : []).slice(0,4)
    .filter(item => item?.context_type === 'memory' && Number.isFinite(item.score) && item.score >= .6 && typeof item.abstract === 'string')
    .map(item => item.abstract.trim().slice(0, 320))
    .filter(text => text && !sensitive.test(text)) }
}
