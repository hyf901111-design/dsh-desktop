export type ScheduledDeck = { sessionId: string; title: string; version: string; pages: number }
export type TheaterCommand = { id: string; profile: string; org?: string } & (
  | { action: 'enter' | 'stop' }
  | { action: 'present'; deck: ScheduledDeck }
)
export type TheaterResult = { id: string; ok: boolean; sessionId?: string; pages?: number; error?: string }
