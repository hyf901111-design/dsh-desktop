// Allow the gateway to report a timed-out request before its downstream
// consumers abort. The deadlines measure inactivity within one paid model call.
export const hostedChatUpstreamTimeoutMs = 10 * 60_000
export const hostedChatBridgeTimeoutMs = hostedChatUpstreamTimeoutMs + 15_000
export const hostedChatIdleTimeoutMs = hostedChatBridgeTimeoutMs + 15_000

export function createHostedChatIdleDeadline(timeoutMs) {
  const controller = new AbortController()
  let timer, disposed = false
  const touch = () => {
    if (disposed || controller.signal.aborted) return
    clearTimeout(timer)
    timer = setTimeout(() => controller.abort(new DOMException('Hosted chat idle timeout', 'TimeoutError')), timeoutMs)
    timer.unref?.()
  }
  touch()
  return {
    signal: controller.signal,
    touch,
    dispose() {
      disposed = true
      clearTimeout(timer)
    }
  }
}
