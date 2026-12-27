// Only the installed scene receives this narrow capability over its private
// port. Keys are ephemeral. No client paths, native session IDs or IPC names
// are exposed in the scene or in the conversation document.
export type ProjectionSource = 'sessions' | 'knowledge' | 'received' | 'cloud'
export type ProjectionItem = { key: string; title: string; group: string; detail?: string; updatedAt: number }
export type ProjectionCommand =
  | { op: 'list'; source: ProjectionSource; query?: string; offset?: number }
  | { op: 'open'; key: string; keep?: string }
  | { op: 'page'; book: string; index: number }
  | { op: 'close'; book: string }
export type ProjectionReply =
  | { kind: 'items'; rows: ProjectionItem[]; next?: number }
  | { kind: 'book'; id: string; title: string; count: number; page: Blob; cue?: string }
  | { kind: 'page'; page: Blob; cue?: string }
  | { kind: 'media'; file: File }
  | { kind: 'closed' }
export type ProjectionLink = {
  project(command: ProjectionCommand): Promise<ProjectionReply>
  screen(points: number[]): void
  sendStage?: (packet:object) => void
}
