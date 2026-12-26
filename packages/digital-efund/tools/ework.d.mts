export class Notice extends Error {
  constructor(message: string, status?: number)
  status: number
}
export type OfficeTransport = (url: string, init: RequestInit & { signal: AbortSignal }) => Promise<Response>
export class EWork {
  constructor(transport: OfficeTransport)
  attach(accountId: string, venue?: import('./seating.mjs').VenueId): Promise<object>
  setPresence(venue: import('./seating.mjs').VenueId, revision: number): Promise<void>
  close(): Promise<void>
}
