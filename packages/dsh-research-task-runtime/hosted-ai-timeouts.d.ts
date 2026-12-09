export const hostedChatUpstreamTimeoutMs: number
export const hostedChatBridgeTimeoutMs: number
export const hostedChatIdleTimeoutMs: number
export function createHostedChatIdleDeadline(timeoutMs: number): {
  readonly signal: AbortSignal
  touch(): void
  dispose(): void
}
