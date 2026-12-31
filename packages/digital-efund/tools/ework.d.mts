export class Notice extends Error {
  constructor(message: string, status?: number)
  status: number
}
export type OfficeTransport = (url: string, init: RequestInit & { signal: AbortSignal }) => Promise<Response>
export class EWork {
  constructor(transport: OfficeTransport)
  community(orgId: string): Promise<object[]>
  attach(accountId: string, venue?: import('./seating.mjs').VenueId): Promise<object>
  setPresence(venue: import('./seating.mjs').VenueId, revision: number, theaterOrg?: string): Promise<void>
  setDesk(deskId: string | null, revision: number, org: string, area: string, renew?: boolean): Promise<void>
  close(): Promise<void>
}
