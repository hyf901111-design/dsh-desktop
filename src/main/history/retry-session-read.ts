import type { Rpc } from '../scheduled/task-runner'
import { historySessionId } from '../../shared/history-search'

// Chromium may still be waiting for a loopback connection. Limit the
// alternate path to the two reads used when opening a session.
export async function retrySessionRead(rpc: Rpc, method: unknown, sessionId: unknown) {
  if ((method !== 'session.history' && method !== 'session.models') ||
      typeof sessionId !== 'string' || !historySessionId.test(sessionId))
    throw Error('会话读取请求无效。')
  const payload = method === 'session.history' ? {sessionId, maxMessages: 50} : {sessionId}
  return rpc(method, payload, undefined, AbortSignal.timeout(10000))
}
