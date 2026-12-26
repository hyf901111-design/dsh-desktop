export const venues = ['mcdonalds', 'office', 'theater'] as const
export type Venue = (typeof venues)[number]
export type Presence = { venue: Venue; revision: number; allowed: Venue[] }
// Only a connected, managed scene with a confirmed empty roster is vacant.
export type VacantVenue = { venue: Venue; access: 'elsewhere' | 'closed' | 'unknown' }
export const venueKey = 'ework.digital-efund.venue'
export const toVenue = (value: unknown): Venue =>
  value === 'mcdonalds' || value === 'theater' ? value : 'office'
export function preferredVenue(win: Window): Venue {
  try {
    return toVenue(win.localStorage.getItem(venueKey))
  } catch {
    return 'office'
  }
}
export const inRestaurant = () => document.documentElement.dataset.odysseyVenue === 'mcdonalds'
export const inTheater = () => document.documentElement.dataset.odysseyVenue === 'theater'
export const meetingZone = () => (inTheater() ? '观众席' : inRestaurant() ? '长桌讨论区' : '会议室')
export const placeName = () => (inTheater() ? '剧院' : inRestaurant() ? '门店' : '办公室')
export const venueNames: Record<Venue, string> = { mcdonalds: '餐厅', office: '数字富凯', theater: '方达剧院' }

// The lobby is the only scene picker. The renderer confirms entry before we
// remember the selection, so swiping through cards never changes a visit.
export function mountVenueHome(doc: Document, bar: HTMLElement, openHome: () => void, floating = false) {
  const home = doc.createElement('button')
  home.type = 'button'
  home.className = 'od-venue-home'
  home.title = '返回大厅'
  home.setAttribute('aria-label', home.title)
  home.innerHTML = '<svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3 5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zm10 0a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2zM3 15a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zm10 0a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2z"/></svg>'
  home.onclick = openHome
  home.hidden = true
  if (floating) home.setAttribute('data-floating', '')
  bar.append(home)
  return {
    reflect(venue: Venue) {
      home.hidden = false
      try {
        doc.defaultView?.localStorage.setItem(venueKey, venue)
      } catch {
        // Storage can be disabled in a standalone sandbox.
      }
    },
    hide() { home.hidden = true },
    dispose() { home.remove() },
  }
}
