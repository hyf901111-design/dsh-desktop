// Only the built-in campaign's host is given this capability. The child
// document never receives credentials, an arbitrary URL or a microphone track.
export type TroyJob =
  | { kind: 'ready' }
  | { kind: 'lease' | 'release' | 'cancel'; id: string }
  | { kind: 'text' | 'line'; id: string; body: string }
  | { kind: 'listen'; id: string; pcm: Uint8Array }

export type TroyReply = { status: number; body?: string | Uint8Array }
export type TroyService = (job: TroyJob) => Promise<TroyReply>
