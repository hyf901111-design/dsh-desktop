import React, { type CSSProperties } from 'react'
import arrow from '../image-factory/assets/arrow-up.svg?inline'
import chevron from '../image-factory/assets/chevron.svg?inline'
import paperclip from '../image-factory/assets/paperclip.svg?inline'

const solidBubbles = 'M9.8 2.5C4.9 2.5 1 5.8 1 10c0 1.9.7 3.5 2 4.8l-.9 3.5 3.7-1.6c1.2.5 2.5.8 4 .8 4.8 0 8.7-3.4 8.7-7.5s-3.9-7.5-8.7-7.5Zm10.5 5.3c.4.7.6 1.5.6 2.3 0 4.6-4 8.5-9.4 9.2 1 .7 2.4 1.2 3.9 1.2 1.2 0 2.3-.2 3.3-.6l3.1 1.3-.7-2.9c1.2-1.1 1.9-2.6 1.9-4.2 0-2.4-1-4.5-2.7-6.3Z'
export const messagingAppIcon = 'data:image/svg+xml,' + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="${solidBubbles}"/></svg>`
)

const clientIcons = { arrow, down: chevron, clip: paperclip } as const
const paths = {
  plus: 'M5 12h14m-7-7v14',
  close: 'm6 6 12 12M18 6 6 18',
  right: 'm9 6 6 6-6 6',
  smile: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM8.5 13.5c.7 1.6 1.9 2.5 3.5 2.5s2.8-.9 3.5-2.5M9 9.5h.01m5.99 0h.01',
  at: 'M15.5 8.5v5a2 2 0 0 0 4 0V12a7.5 7.5 0 1 0-3.3 6.2M15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0Z',
  scissors: 'M9 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Zm11 0a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0ZM7.8 14.8 17.5 5m-1.3 9.8L6.5 5',
  crop: 'M8 4H5a1 1 0 0 0-1 1v3m12-4h3a1 1 0 0 1 1 1v3m0 8v3a1 1 0 0 1-1 1h-3m-8 0H5a1 1 0 0 1-1-1v-3',
  recording: 'M20.5 12a8.5 8.5 0 1 1-17 0 8.5 8.5 0 0 1 17 0Z',
  people: 'M14 8a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM4 20v-2a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v2m0-15a3 3 0 0 1 0 6m1 3a4 4 0 0 1 3 4v2',
  reply: 'm10 7-5 5 5 5m-5-5h9a5 5 0 0 1 5 5v2',
  forward: 'm14 7 5 5-5 5m5-5h-9a5 5 0 0 0-5 5v2',
  copy: 'M9 8h11v12H9Zm6 0V4H4v12h5',
  document: 'M6 3h8l4 4v14H6Zm8 0v4h4M9 12h6m-6 4h6',
  image: 'M4 5h16v14H4Zm0 11 5-5 4 4 2-2 5 5m-4-9h.01',
  download: 'M12 3v11m-4-4 4 4 4-4M5 15v4h14v-4',
  open: 'M13 5h6v6m0-6-8 8M9 5H5v14h14v-4',
  trash: 'M5 7h14m-9 0V4h4v3M7 7l1 13h8l1-13m-7 3v6m4-6v6',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  search: 'M16 10.5a5.5 5.5 0 1 1-11 0 5.5 5.5 0 0 1 11 0Zm-1.6 3.9 5 4.6',
  check: 'm5 12 4 4L19 6',
  zoom: 'M16 10a6 6 0 1 1-12 0 6 6 0 0 1 12 0Zm-1.5 4.5L21 21M7 10h6m-3-3v6',
  rectangle: 'M4 5h16v14H4Z',
  undo: 'M8 6l-4 5 4 4m-4-4h11a4 4 0 0 1 0 8h-2',
  edit: 'M14 5l5 5m-14 9 1-5L16 4l4 4-10 10-5 1Z',
} as const

export type IconName = keyof typeof paths | keyof typeof clientIcons | 'chat'
export function MessagingIcon({ name }: { name: IconName }) {
  if (name === 'arrow' || name === 'down' || name === 'clip') {
    return <span className="im-icon im-client-icon" aria-hidden="true"
      style={{ '--im-client-glyph': `url("${clientIcons[name].replaceAll('"', '%22')}")` } as CSSProperties} />
  }
  return <svg className="im-icon" viewBox="0 0 24 24" aria-hidden="true">
    {name === 'chat'
      ? <path fill="currentColor" d={solidBubbles} />
      : <path d={paths[name]} fill="none" stroke="currentColor" strokeWidth={name === 'more' ? 2.8 : 1.75} strokeLinecap="round" strokeLinejoin="round" />}
    {name === 'recording' && <circle cx="12" cy="12" r="2.75" fill="currentColor" />}
  </svg>
}
