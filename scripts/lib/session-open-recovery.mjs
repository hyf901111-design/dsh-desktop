// Keep the native wire schema, generation checks and the caller's abort.
// Only the very first history page and model picker can use this fallback.
export async function openingResponse(message, signal, post, retry) {
  const {method, payload} = message
  const opening = method === 'session.history' && payload.beforeSeq === undefined && payload.maxMessages === 50
  if (!retry || (!opening && method !== 'session.models')) return post(signal)
  const deadline = AbortSignal.timeout(3000)
  try {
    const response = await post(signal ? AbortSignal.any([signal, deadline]) : deadline)
    return response
  } catch (error) {
    if (signal?.aborted || (!deadline.aborted && error?.name !== 'TypeError' && error?.name !== 'TimeoutError')) throw error
    const value = await retry(method, payload.sessionId)
    signal?.throwIfAborted()
    return { type:'server-response', rpcId:message.rpcId, result:{ok:true, value} }
  }
}

export function patchSessionOpenRecovery(source) {
  const before = 'const response = await this.postJson(`/api/${method}`, message, signal, timeoutPolicy);\n\t\t\t\tconst full = serverResponseSchema.parse(await response.json());'
  const marker = '/* ework:session-open-recovery */'
  const end = '/* ework:session-open-recovery:end */'
  const installed = marker + '\n' + openingResponse + `
        const full = serverResponseSchema.parse(await openingResponse(message, signal,
          async requestSignal => (await this.postJson('/api/'+method, message, requestSignal, timeoutPolicy)).json(),
          globalThis.dshDesktop?.retrySessionRead));
        ` + end
  if (source.includes(marker) && source.includes(end))
    source = source.slice(0,source.indexOf(marker)) + before + source.slice(source.indexOf(end)+end.length)
  if (source.split(before).length !== 2 || source.includes('ework:session-open-recovery'))
    throw Error('Session opening transport anchor drifted')
  return source.replace(before,()=>installed)
}
