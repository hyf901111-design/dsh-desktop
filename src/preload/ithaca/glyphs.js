const icons = {
  lock: '<rect width="14" height="11" x="5" y="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/>',
  back: '<path d="M15 5 8 12l7 7"/>',
  next: '<path d="m9 5 7 7-7 7"/>',
  reset: '<path d="M4 10a8 8 0 1 1 1.5 7M4 4v6h6"/>',
  edit: '<path d="m14 6 4 4M4 20l4.5-1 12-12-4-4-12 12z"/>',
  close: '<path d="m5 5 14 14M19 5 5 19"/>',
  cancel: '<path stroke-width="3" d="M6 12h12"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
  pause: '<path fill="currentColor" stroke="none" d="M6 5h4v14H6zm8 0h4v14h-4z"/>',
  sound:
    '<path fill="currentColor" stroke="none" d="M3 9h4l6-5v16l-6-5H3z"/><path d="M16 9a4.5 4.5 0 0 1 0 6m3-9a8.6 8.6 0 0 1 0 12"/>',
  silent: '<path fill="currentColor" stroke="none" d="M2 9h4l6-5v16l-6-5H2z"/><path d="m16 9 6 6m0-6-6 6"/>',
  cards:
    '<path d="m6 17-3 1L1 5l10-2 .5 2"/><path d="M8 7h11v14H8z" transform="rotate(12 13.5 14)"/><path fill="currentColor" stroke="none" d="m14 10 2.3 4-3.5 3-2-4z"/>',
  twin: '<path fill="currentColor" stroke="none" d="M2 1.5 7 3l10 11 2-2 1.7 1.6L18.6 16l3.4 3.4-.2 2.4-2.5.2L16 18.5l-2.4 2.2L12 19l2.1-2L3 6.5zM22 1.5l-5 1.6-4.3 4.7 3.1 3.3L21 6.4zM7.7 12.6l-1 1.2-1.8-1.7-1.7 1.7L5.4 16 2 19.5 2.2 22l2.4.1 3.5-3.5 2.3 2.2L12 19l-2-2 .9-.9z"/>',
  castle: '<path fill="currentColor" stroke="none" d="M2 4h4v3h3V3h6v4h3V4h4v7l-2 2v8h-6v-4a2 2 0 0 0-4 0v4H4v-8l-2-2z"/>',
  crown: '<path d="M4 17 2 6l6 4 4-7 4 7 6-4-2 11zm1 3h14"/><path d="m12 10 1.5 2-1.5 2-1.5-2z" fill="currentColor"/>',
  help: '<path d="M7.7 8c.1-5.9 9-5.7 8.8-.1 0 3.5-4.5 3-4.5 7M12 19h.01" stroke-width="2.55"/>',
  dash: '<path d="M3 12h18"/>',
  play: '<path d="m6 4 14 8-14 8Z" fill="currentColor" stroke="none"/>',
  book: '<path d="M3 5q5-2 9 1 4-3 9-1v14q-4-2-9 0-4-2-9 0zM12 6v13"/>',
  chest:
    '<path d="M2 11V9a5 5 0 0 1 5-5h10a5 5 0 0 1 5 5v10a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1v-8ZM7 4v16M17 4v16M2 11h20M12 11v3"/>',
  crystal: '<path fill="currentColor" stroke="none" d="m12 1 8 10-8 12L4 11z"/>',
}
export const icon = (name, size = 18) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`
