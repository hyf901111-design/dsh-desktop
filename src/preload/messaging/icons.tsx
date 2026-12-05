import React from 'react'

const solidBubbles = 'M9.8 2.5C4.9 2.5 1 5.8 1 10c0 1.9.7 3.5 2 4.8l-.9 3.5 3.7-1.6c1.2.5 2.5.8 4 .8 4.8 0 8.7-3.4 8.7-7.5s-3.9-7.5-8.7-7.5Zm10.5 5.3c.4.7.6 1.5.6 2.3 0 4.6-4 8.5-9.4 9.2 1 .7 2.4 1.2 3.9 1.2 1.2 0 2.3-.2 3.3-.6l3.1 1.3-.7-2.9c1.2-1.1 1.9-2.6 1.9-4.2 0-2.4-1-4.5-2.7-6.3Z'
export const messagingAppIcon = 'data:image/svg+xml,' + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="${solidBubbles}"/></svg>`
)

const solidPaths = {
  chat: solidBubbles,
  personAdd: 'M9.5 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm0 1.8c-4.1 0-7 2.2-7 5.3v1h13.7v-1c0-3.1-2.8-5.3-6.7-5.3Zm9.1-5.2a1 1 0 0 0-1 1v2.2h-2.2a1 1 0 1 0 0 2h2.2V16a1 1 0 1 0 2 0v-2.2h2.2a1 1 0 1 0 0-2h-2.2V9.6a1 1 0 0 0-1-1Z',
  smile: 'M12 2.65a9.35 9.35 0 1 0 0 18.7 9.35 9.35 0 0 0 0-18.7Z' +
    'M8.75 8a1.22 1.22 0 1 0 0 2.44 1.22 1.22 0 0 0 0-2.44Zm6.5 0a1.22 1.22 0 1 0 0 2.44 1.22 1.22 0 0 0 0-2.44Z' +
    'M7.67 13.15a.94.94 0 0 1 1.3.28 3.6 3.6 0 0 0 6.06 0 .94.94 0 1 1 1.58 1.01 5.48 5.48 0 0 1-9.22 0 .94.94 0 0 1 .28-1.29Z',
  at: 'M12 2.75a9.25 9.25 0 1 0 3.42 17.85 1.1 1.1 0 0 0-.81-2.05A7.05 7.05 0 1 1 19.05 12v1.33a1.1 1.1 0 0 1-2.2 0V9a1.1 1.1 0 0 0-2.16-.29 4.55 4.55 0 1 0 .42 6.99 3.3 3.3 0 0 0 6.14-2.37V12A9.25 9.25 0 0 0 12 2.75Z' +
    'M12 9.65a2.35 2.35 0 1 0 0 4.7 2.35 2.35 0 0 0 0-4.7Z',
  scissors: 'M7.55 2.76a1.12 1.12 0 0 0-1.8 1.33l4.87 6.64-2.62 3.57a3.72 3.72 0 1 0 1.78 1.54L12 12.7l2.22 3.14A3.72 3.72 0 1 0 16 14.3l-2.62-3.57 4.87-6.64a1.12 1.12 0 1 0-1.8-1.33L12 8.83 7.55 2.76Z' +
    'M6.55 16.22a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Zm10.9 0a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Z',
  down: 'M5.9 8.6h12.2a.9.9 0 0 1 .65 1.52l-5.92 6.23a1.14 1.14 0 0 1-1.66 0l-5.92-6.23A.9.9 0 0 1 5.9 8.6Z',
  clip: 'M14.2 4.8a3 3 0 0 0-6 0v11.75a4.7 4.7 0 0 0 9.4 0V7.1a1.15 1.15 0 1 0-2.3 0v9.45a2.4 2.4 0 1 1-4.8 0V4.8a.7.7 0 1 1 1.4 0v10.55a1.15 1.15 0 1 0 2.3 0V4.8Z',
  arrow: 'M10.98 4.13a1.45 1.45 0 0 1 2.04 0l5.62 5.62a1.3 1.3 0 0 1-1.84 1.84l-3.45-3.45v10.47a1.35 1.35 0 0 1-2.7 0V8.14L7.2 11.59a1.3 1.3 0 1 1-1.84-1.84l5.62-5.62Z',
  recording: 'M12 2.75a9.25 9.25 0 1 0 0 18.5 9.25 9.25 0 0 0 0-18.5Zm0 2.35a6.9 6.9 0 1 0 0 13.8 6.9 6.9 0 0 0 0-13.8Z' +
    'M12 8.4a3.6 3.6 0 1 0 0 7.2 3.6 3.6 0 0 0 0-7.2Z',
} as const

const paths = {
  plus: 'M5 12h14m-7-7v14',
  close: 'm6 6 12 12M18 6 6 18',
  right: 'm9 6 6 6-6 6',
  crop: 'M8 4H5a1 1 0 0 0-1 1v3m12-4h3a1 1 0 0 1 1 1v3m0 8v3a1 1 0 0 1-1 1h-3m-8 0H5a1 1 0 0 1-1-1v-3',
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

export type IconName = keyof typeof paths | keyof typeof solidPaths
export function MessagingIcon({ name }: { name: IconName }) {
  const filled = solidPaths[name as keyof typeof solidPaths]
  return <svg className="im-icon" viewBox="0 0 24 24" aria-hidden="true">
    {filled
      ? <path d={filled} fill="currentColor" fillRule="evenodd" transform={name === 'clip' ? 'rotate(45 12 12)' : undefined} />
      : <path d={paths[name as keyof typeof paths]} fill="none" stroke="currentColor" strokeWidth={name === 'more' ? 2.8 : 1.75} strokeLinecap="round" strokeLinejoin="round" />}
  </svg>
}
