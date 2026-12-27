export type NarrationState = 'idle' | 'loading' | 'playing' | 'paused'
export function speechChunks(text: string): string[]
export function createNarrator(options: {
  load(text: string, demo: boolean, signal: AbortSignal): Promise<Blob>
  changed(state: NarrationState, error: string): void
  finished(): void
  nextNotes?(): string
  makeAudio?(): HTMLAudioElement
}): {
  stop(): void
  toggle(text: string, demo?: boolean): void
}
