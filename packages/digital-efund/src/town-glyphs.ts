// Solid silhouettes stay legible at 14–18 px over the moving scenery.
// Interior details are cutouts and inherit the glass underneath.
const solid = (path: string) =>
  '<svg viewBox="0 0 24 24" fill="currentColor" fill-rule="evenodd" aria-hidden="true"><path d="' + path + '"/></svg>'

export const coin =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#d58824"/><circle cx="12" cy="11" r="10.85" fill="#ffe2a0"/><circle cx="12" cy="11" r="9.1" fill="#f7bd4a"/><path d="M12 3.8Q13.2 10 19.5 11Q13 12 12 18.6Q10.8 12 4.5 11Q10.7 10 12 3.8" fill="#fff8d2"/></svg>'
export const shop = solid(
  'M5 2.5h14q1.4 0 1.9 1.3L23 9a3.67 3.67 0 0 1-7.33 0 3.67 3.67 0 0 1-7.34 0A3.67 3.67 0 0 1 1 9l2.1-5.2q.5-1.3 1.9-1.3ZM3 14q3 .9 5.3-1.4 3.7 3.2 7.4 0 2.3 2.3 5.3 1.4v5.8q0 1.7-1.7 1.7H14V16h-4v5.5H4.7Q3 21.5 3 19.8Z',
)
export const shield = solid(
  'M11 1.6q1-.55 2 0Q17 4 20.4 4.5q1 .2 1 1.2v4.7Q21.4 18 12 23 2.6 18 2.6 10.4V5.7q0-1 1-1.2Q7 4 11 1.6ZM12 5.8l1.68 3.36 3.7.55-2.69 2.63.63 3.73L12 14.3l-3.32 1.77.63-3.73-2.69-2.63 3.7-.55Z',
)
export const home = solid(
  'M10.7 2.3a2 2 0 0 1 2.6 0l9.1 7.86a1.5 1.5 0 0 1-1 2.64H20v7a2 2 0 0 1-2 2h-4v-6h-4v6H6a2 2 0 0 1-2-2v-7H2.6a1.5 1.5 0 0 1-1-2.64Z',
)
export const map = solid('M2 4.6 7.7 2v17.1L2 21.8Zm7.5-2.5 5 2.6v17.2l-5-2.6Zm6.8 2.6L22 2.1v17.1l-5.7 2.6Z')
export const book = solid('M1 4q4.4-2 10.1 1.3v15.6Q6 18 1 19.7Zm22 0q-4.4-2-10.1 1.3v15.6Q18 18 23 19.7Z')
export const search = solid(
  'M16.97 14.63l5.2 5.2a1.66 1.66 0 0 1-2.34 2.34l-5.2-5.2a8.4 8.4 0 1 1 2.34-2.34ZM10 4.75a5.25 5.25 0 1 0 .01 10.5A5.25 5.25 0 0 0 10 4.75Z',
)
export const back = solid(
  'M9.7 3.9a1.6 1.6 0 0 1 2.24 2.28L7.7 10.4H21a1.6 1.6 0 0 1 0 3.2H7.7l4.24 4.22a1.6 1.6 0 0 1-2.24 2.28L2.67 13a1.4 1.4 0 0 1 0-2Z',
)
export const send = solid(
  'M10.96 2.4a1.44 1.44 0 0 1 2.08 0l7.2 7.2A1.56 1.56 0 0 1 18 11.8l-4.42-4.42V21a1.58 1.58 0 0 1-3.16 0V7.38L6 11.8a1.56 1.56 0 0 1-2.24-2.2Z',
)
export const chevron = solid('M4.3 8h15.4a1 1 0 0 1 .7 1.7l-7.5 7.5a1.27 1.27 0 0 1-1.8 0L3.6 9.7A1 1 0 0 1 4.3 8Z')
export const forward = solid(
  'M8.6 4.2a1.1 1.1 0 0 1 1.88-.78l7.5 7.5a1.52 1.52 0 0 1 0 2.16l-7.5 7.5a1.1 1.1 0 0 1-1.88-.78Z',
)
export const check = solid(
  'M2.86 13a1.72 1.72 0 0 1 2.42-2.43l4.02 4.04 9.4-9.44a1.72 1.72 0 0 1 2.44 2.42L10.5 18.26a1.7 1.7 0 0 1-2.4 0Z',
)
export const plus = solid(
  'M10.4 4a1.6 1.6 0 0 1 3.2 0v6.4H20a1.6 1.6 0 0 1 0 3.2h-6.4V20a1.6 1.6 0 0 1-3.2 0v-6.4H4a1.6 1.6 0 0 1 0-3.2h6.4Z',
)
export const minus = solid('M4 10.4h16a1.6 1.6 0 0 1 0 3.2H4a1.6 1.6 0 0 1 0-3.2Z')
export const close = solid(
  'M4.1 6.35A1.6 1.6 0 0 1 6.35 4.1L12 9.76l5.65-5.66a1.6 1.6 0 0 1 2.25 2.25L14.24 12l5.66 5.65a1.6 1.6 0 0 1-2.25 2.25L12 14.24 6.35 19.9a1.6 1.6 0 0 1-2.25-2.25L9.76 12Z',
)
export const rotate = solid(
  'M7.5 4.6C3.45 5.58.5 7.86.5 11.15c0 3.28 3.77 6.04 9.3 6.57v3q0 1.1.96.5l6.37-4.48a.8.8 0 0 0 0-1.32l-6.37-4.41q-.96-.64-.96.51v2.96c-3.72-.46-6.1-1.79-6.1-3.33 0-1.42 1.64-2.64 4.62-3.52a1.56 1.56 0 0 0-.82-3.03Zm9 0a1.56 1.56 0 0 0-.82 3.03c2.98.88 4.62 2.1 4.62 3.52 0 .7-.49 1.38-1.52 1.99a1.56 1.56 0 0 0 1.61 2.67c2.05-1.28 3.11-2.9 3.11-4.66 0-3.29-2.95-5.57-7-6.55Z',
)

export const trophy = solid(
  'M5 2h14v2h4v2c0 4.2-2 6.5-6.2 7.2-.9 1.3-2 2.1-3.3 2.5V18h3a2 2 0 0 1 2 2v2h-13v-2a2 2 0 0 1 2-2h3v-2.3c-1.3-.4-2.4-1.2-3.3-2.5C3 12.5 1 10.2 1 6V4h4Zm0 4H3q0 3.7 3.2 4.9Q5 8.8 5 6Zm14 0h2q0 3.7-3.2 4.9Q19 8.8 19 6Z',
)
export const sofa = solid(
  'M4 9V6a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3v3c-2 .5-3 2-3 4H7c0-2-1-3.5-3-4ZM1 13a2.4 2.4 0 0 1 4.8 0v1.5h12.4V13a2.4 2.4 0 0 1 4.8 0v4a2 2 0 0 1-2 2v2h-3v-2H6v2H3v-2a2 2 0 0 1-2-2Z',
)
export const remove = solid(
  'M9 2h6l1 2h5v3H3V4h5ZM5 9h14l-.8 11a2 2 0 0 1-2 2H7.8a2 2 0 0 1-2-2ZM9 11v8h1.6v-8Zm4.4 0v8H15v-8Z',
)
export const undo = solid('M2 10 11 2v5h2c6.2 0 9.6 4.4 9.6 11v2C20 14.3 17 12.6 13 12.6h-2v5.2Z')
export const tiles = solid('M2 3h8v9H2Zm10 0h10v5H12ZM2 14h8v7H2Zm10-4h10v11H12Z')
