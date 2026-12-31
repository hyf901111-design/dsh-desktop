export const venues = ['mcdonalds', 'office', 'theater', 'library'] as const
export type Venue = (typeof venues)[number]
export type Presence = {
  venue: Venue
  revision: number
  allowed: Venue[]
  theaters?: {org:string; area:string; name:string}[]
  flex?: { available: string[]; current?: string }
}
// Only a connected, managed scene with a confirmed empty roster is vacant.
export type VacantVenue = { venue: Venue; access: 'elsewhere' | 'closed' | 'unknown' }
export const venueKey = 'ework.digital-efund.venue'
export const toVenue = (value: unknown): Venue =>
  value === 'mcdonalds' || value === 'theater' || value === 'library' ? value : 'office'
export function preferredVenue(win: Window): Venue {
  try {
    return toVenue(win.localStorage.getItem(venueKey))
  } catch {
    return 'office'
  }
}
export const inRestaurant = () => document.documentElement.dataset.odysseyVenue === 'mcdonalds'
export const inTheater = () => document.documentElement.dataset.odysseyVenue === 'theater'
export const inLibrary = () => document.documentElement.dataset.odysseyVenue === 'library'
export const meetingZone = () => (inTheater() ? '观众席' : inLibrary() ? '共读区' : inRestaurant() ? '长桌讨论区' : '会议室')
export const placeName = () => (inTheater() ? '剧院' : inLibrary() ? '图书馆' : inRestaurant() ? '门店' : '办公室')
export const venueNames: Record<Venue, string> = { mcdonalds: '餐厅', office: '数字富凯', theater: '方达剧院', library: '图书馆' }

// The desktop scene is sandboxed. Remember confirmed entries in the host window.
export function rememberVenue(win: Window, venue: Venue) {
  try {
    win.localStorage.setItem(venueKey, venue)
  } catch {
    // Storage can be disabled in a standalone sandbox.
  }
}
