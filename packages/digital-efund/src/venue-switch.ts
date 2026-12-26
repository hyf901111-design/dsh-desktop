export const venues = ['mcdonalds', 'office', 'theater', 'library'] as const
export type Venue = (typeof venues)[number]
export type Presence = { venue: Venue; revision: number; allowed: Venue[] }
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

// The lobby is the only scene picker. The renderer confirms entry before we
// remember the selection, so swiping through cards never changes a visit.
export function mountVenueHome(doc: Document, bar: HTMLElement, openHome: () => void, floating = false) {
  const home = doc.createElement('button')
  home.type = 'button'
  home.className = 'od-venue-home'
  home.title = '返回大厅'
  home.setAttribute('aria-label', home.title)
  home.innerHTML = `<svg width="19" height="19" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path fill-rule="evenodd" d="M10.66 2.55a2.1 2.1 0 0 1 2.68 0l9.24 7.7a1.37 1.37 0 0 1-.88 2.42h-1.05v7a2.1 2.1 0 0 1-2.1 2.1H5.45a2.1 2.1 0 0 1-2.1-2.1v-7H2.3a1.37 1.37 0 0 1-.88-2.42Z
      M11.94 10.04a.84.84 0 0 0-1.42-.61l-3.98 3.83a.95.95 0 0 0 0 1.38l3.98 3.82a.84.84 0 0 0 1.42-.6v-2.54h4.31a1.37 1.37 0 0 0 0-2.74h-4.31Z"/>
  </svg>`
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
