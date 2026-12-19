// Solid marks on a 16-pixel grid, shared by the controls and the battle HUD.
const icons = {
  lock: 'M5 1h6v2h2v4h2v8H1V7h2V3h2zM6 3v1H5v3h6V4h-1V3zM7 9v4h2V9z',
  back: 'M10 2h3v2h-2v2H9v2H7v1h2v2h2v2h2v2h-3v-1H8v-2H6v-2H4V7h2V5h2V3h2z',
  next: 'M6 2H3v2h2v2h2v2h2v1H7v2H5v2H3v2h3v-1h2v-2h2v-2h2V7h-2V5H8V3H6z',
  reset: 'M5 2v2h6v1h2v2h2v5h-2v2H8v-2h4V8h-1V7H5v3H4V9H3V8H2V7H1V5h1V4h1V3h1V2z',
  close: 'M2 2h3v2h2v2h2V4h2V2h3v3h-2v2h-2v2h2v2h2v3h-3v-2H9v-2H7v2H5v2H2v-3h2V9h2V7H4V5H2z',
  pause: 'M3 2h4v12H3zM10 2h4v12h-4z',
  sound: 'M1 6h3V5h1V4h1V3h2v10H6v-1H5v-1H4v-1H1zM10 6h1v1h1v2h-1v1h-1zM12 3h1v1h1v2h1v4h-1v2h-1v1h-1v-2h1V5h-1z',
  silent: 'M1 6h3V5h1V4h1V3h2v10H6v-1H5v-1H4v-1H1zM10 5h1v1h1v1h1V6h1V5h1v2h-1v2h1v2h-1v-1h-1V9h-1v1h-1v1h-1V9h1V7h-1z',
  cards: 'M1 2h10v1H3v10H1zM5 4h10v11H5zM6 5v9h8V5zM9 7h2v1h1v3h-1v1H9v-1H8V8h1z',
  twin: 'M1 1h3v1h1v1h1v1h1v1h1v1h1v1h1v1h1v1h1V8h1V7h1v2h-1v1h-1v1h1v1h2v3h-3v-2h-1v-1h-1v1H9v1H7v-1h1v-1h1v-1H8v-1H7V9H6V8H5V7H4V6H3V5H2V4H1zM15 1v3h-1v1h-1v1h-1v1h-1V6h-1V5H9V4h1V3h1V2h1V1zM1 12h2v-1h1v-1H3V9H2V7h1v1h1v1h1v1h1v1h1v1H5v1H4v2H1z',
  castle: 'M1 3h3v2h2V2h4v3h2V3h3v5h-1v5h1v1H1v-1h1V8H1zM6 14h4v-4H9V9H7v1H6z',
  crown: 'M1 4h2v1h1v1h1v1h1V5h1V3h2v2h1v2h1V6h1V5h1V4h2v3h-1v4H2V7H1zM2 12h12v2H2zM7 8v2h2V8z',
  help: 'M5 1h6v1h2v5h-2v1H9v2H6V7h2V6h2V3H6v2H3V2h2zM6 12h3v3H6z',
  play: 'M4 2h2v1h2v1h1v1h2v1h1v1h2v2h-2v1h-1v1H9v1H8v1H6v1H4z',
  chest: 'M3 2h10v1h1v1h1v10H1V4h1V3h1zM3 5v2h1V4H3zM6 4v3h4V4zM12 4v3h1V4zM3 9v3h1V9zM6 9v3h4V9H9v2H7V9zM12 9v3h1V9z',
  crystal: 'M7 1h2v2h2v2h2v2h1v2h-1v1h-2v2H9v2H8v1H7v-2H6v-1H5v-2H3V9H2V7h1V5h2V3h2zM7 4v2H5v2H4v1h2V8h1V6h1V4z',
}
export const icon = (name, size = 18) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 16 16" fill="currentColor" shape-rendering="crispEdges" aria-hidden="true"><path d="${icons[name]}" fill-rule="evenodd"/></svg>`

// Cut capitals for the title screen. The narrow slits are negative space.
export const crest = `<svg aria-hidden="true" viewBox="0 0 101 18" shape-rendering="crispEdges" fill="currentColor">
  <path fill-rule="evenodd" d="M0 1h11v1H9v1H8v12h1v1h2v1H0v-1h2v-1h1V3H2V2H0zM4 3h1v9H4z"/>
  <path fill-rule="evenodd" d="M12 0h1v1h14V0h1v6h-1V5h-1V4h-1V3h-3v12h1v1h2v1H15v-1h1v-1h1V3h-2v1h-1v1h-1v1h-1zM18 3h1v9h-1z"/>
  <path fill-rule="evenodd" d="M29 1h8v1h-1v6h5V2h-1V1h8v1h-1v1h-1v12h1v1h1v1h-8v-1h1v-6h-5v6h1v1h-8v-1h1v-1h1V3h-1V2h-1zM32 3h1v9h-1zM42 3h1v4h-1z"/>
  <path transform="translate(4)" id="ith-cut" fill-rule="evenodd" d="M54 0h3v2h1v3h1v3h1v3h1v3h1v2h1v1h-8v-1h1v-2h-1v-2h-4v2h-1v2h1v1h-5v-1h1v-2h1v-3h1V8h1V5h1V2h2V1h1zM53 5v2h-1v3h3V8h-1V5z"/>
  <path transform="translate(5)" fill-rule="evenodd" d="M67 1h9V0h1v6h-1V5h-1V4h-1V3h-5v1h-1v10h1v1h5v-1h1v-1h1v-1h1v5H66v-1h-2v-2h-1v-2h-1V6h1V4h1V3h1V2h2zM65 5h1v8h-1z"/>
  <use href="#ith-cut" x="34"/>
</svg>`
