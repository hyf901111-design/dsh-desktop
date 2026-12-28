// Only the installed scene receives this narrow capability over its private
// port. Keys are ephemeral. No client paths, native session IDs or IPC names
// are exposed in the scene or in the conversation document.
export type ProjectionSource = 'sessions' | 'knowledge' | 'received' | 'cloud'
export type ProjectionItem = { key: string; title: string; group: string; detail?: string; updatedAt: number }
// Coordinates and scrolling are in units of the visible film, never desktop pixels.
export type BoardGesture =
  | { type: 'watch' | 'leave' | 'dismiss' }
  | { type: 'jump'; index: number }
  | { type: 'scroll'; delta: number }
  | { type: 'move' | 'click'; x: number; y: number }
export type BoardPosition = { index: number; top: number; fraction: number; pointing?: boolean; menuOpen?: boolean }
export type ReadingState = 'idle' | 'loading' | 'playing' | 'paused' | 'finished'
export type ReadingUpdate = { book: string; index: number; run: number; state: ReadingState; error?: string }
export type ReadingAction = {
  op: 'narrate'; book: string; index: number; run: number
  action: 'start' | 'pause' | 'resume' | 'stop'
  draft?: string
}
export type ProjectionCommand =
  | ReadingAction
  | { op: 'list'; source: ProjectionSource; query?: string; offset?: number }
  | { op: 'open'; key: string; keep?: string }
  | { op: 'page'; book: string; index: number }
  | { op: 'board'; book: string; gesture: BoardGesture }
  | { op: 'close'; book: string }
export type ProjectionReply =
  | { kind: 'items'; rows: ProjectionItem[]; next?: number }
  | { kind: 'book'; id: string; title: string; count: number; page: Blob; cue?: string; board?: BoardPosition }
  | { kind: 'board'; position: BoardPosition; page?: Blob }
  | { kind: 'page'; page: Blob; cue?: string }
  | { kind: 'narration' }
  | { kind: 'media'; file: File }
  | { kind: 'closed' }
export type ProjectionLink = {
  project(command: ProjectionCommand): Promise<ProjectionReply>
  screen(points: number[]): void
  sendStage?: (packet:object) => void
}
