export const automaticDesks: string[]
export const deskIds: string[]
export const officeRows: string[][]
export const floorCapacity: number
export function deskLabel(id: string): string

export type VenueId = 'office' | 'mcdonalds' | 'theater' | 'library'
type VenuePlan = { name:string; layout:string; deskIds:string[]; automaticDesks:string[] }
export const venuePlans: Record<VenueId,VenuePlan>
export function isVenue(id:unknown): id is VenueId
