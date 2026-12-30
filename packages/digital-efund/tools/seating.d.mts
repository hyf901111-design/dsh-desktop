export const automaticDesks: string[]
export const deskIds: string[]
export const officeRows: string[][]
export const legacyRoomLimit: number
export function deskLabel(id: string): string
export function isCinemaSeat(id: unknown): id is string

export type VenueId = 'office' | 'mcdonalds' | 'theater' | 'library'
type VenuePlan = { name:string; layout:string; deskIds:string[]; automaticDesks:string[] }
export const venuePlans: Record<VenueId,VenuePlan>
export function seatOrder(plan: VenuePlan): string[]
export function isVenue(id:unknown): id is VenueId
export type OfficeRoom = VenueId | `theater:${string}`
export function officeRoom(venue: VenueId, theaterOrg?: string): OfficeRoom
