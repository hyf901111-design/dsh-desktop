import type { Look } from './identity'

// Immediately readable silhouettes while the menu's WebGL renderer warms
// up. They also keep each option identifiable on software-only displays.
const silhouettes = [
  'M5 16Q3 7 13 4Q25 2 27 16L22 10Q16 14 10 11Z',
  'M5 17Q3 3 16 5Q29 3 27 17Q20 14 16 9Q10 15 5 17Z',
  'M6 16Q3 5 15 4L27 7L26 15L23 10L18 13L20 9L12 14L14 10Z',
  'M5 17Q1 10 6 7Q8 1 13 5Q21 1 24 5Q30 8 27 17L24 11L6 12Z',
  'M5 23V12Q6 3 17 4Q29 5 27 14V23L24 25L22 9L9 13L8 25Z',
  'M5 17Q4 7 11 6A5 5 0 1 1 21 6Q28 8 27 17L16 9Z',
  'M6 17Q3 4 16 4Q24 4 26 8Q32 9 29 17Q27 22 30 25Q23 26 23 11L11 11Z',
  'M4 27L5 12Q6 3 16 3Q28 4 27 14L28 27H22L21 10L10 12L9 27Z',
  'M6 16Q5 5 16 5Q27 5 26 16L22 10Q17 12 10 10Z',
  'M6 15Q2 7 11 3Q21 0 26 6L24 7L28 8L25 14L22 10Q16 8 10 10Z',
  'M5 16Q3 10 6 8L5 6L12 5L14 3L20 5L25 4L24 6L27 10L26 16L23 11L20 15L19 11L14 14L13 11L8 15Z',
  'M5 17Q0 14 4 10Q1 6 8 5Q8 1 14 3Q18 0 22 4Q29 3 28 10Q32 14 26 17L24 12L20 13L15 11L12 13L7 12Z',
  'M4 23V14Q4 3 16 3Q28 3 28 14V23L23 22V13H9V22Z',
  'M3 27Q0 23 4 18Q1 4 16 3Q30 4 28 19Q32 25 27 28L22 24L23 13L16 8L9 13L11 24L6 29Z',
  'M5 17L5 10A4.5 4.5 0 1 1 11 5Q16 3 21 5A4.5 4.5 0 1 1 27 10L27 17L16 9Z',
  'M6 16Q5 4 16 4Q27 4 26 16Q30 17 28 21Q31 24 28 29Q23 27 25 23Q22 20 24 16L16 9L8 16Q10 20 7 23Q9 27 4 29Q1 24 4 21Q2 17 6 16Z',
  'M6 16Q3 4 15 4Q28 3 27 19Q22 12 11 10Z',
  'M4 26V13Q4 5 12 6A4 4 0 1 1 20 6Q28 5 28 13V26H23L22 13L16 8L10 13L9 26Z',
  'M5 16Q5 4 16 4Q21 4 24 8Q33 5 30 15L30 23Q24 22 25 15L16 9Z',
  'M6 16L2 8L7 10L6 4L13 7L14 1L19 6L24 3L23 8L30 5L26 16L22 11L9 11Z',
]
const hex = (n: number) => '#' + n.toString(16).padStart(6, '0')
export function menuIcon(a: Look, outfit: boolean) {
  const color = hex(a.jacket)
  const garment = [
    '<path fill="#fff9ed" d="M11 4h10l-5 10Z"/><path stroke="#293850" d="M11 5l6 13 4-13" fill="none"/><rect x="15" y="17" width="4" height="5" fill="#fff9ed"/>',
    '<path fill="white" d="M10 4h12l-6 15Z"/><path d="M14 7h4l-2 10Z" fill="' + hex(a.tie) + '"/>',
    '<path d="M9 4h14l-7 11Z" fill="#fff"/>',
    '<path d="M16 5v21" stroke="#263748"/><path d="M16 7v4" stroke="#fff1ce" stroke-width="2"/>',
    '<path d="M8 7Q5 1 16 1T24 7L16 11Z" fill="' +
      color +
      '"/><path d="M11 19l2-3h6l2 3v4H11Z" opacity=".15"/><path d="M14 8v6m4-6v5" stroke="white"/>',
    '<path d="M9 11h14M9 15h14M9 19h14M9 23h14" stroke="#fff9e8" stroke-width="2"/>',
    '<path d="M10 5l3-2 3 4-4 3zm12 0-3-2-3 4 4 3z" fill="#f8eed9"/><path d="M16 7v5M3 13l5 1m16 0 5-1" stroke="#faf0d2"/>',
    '<path d="M9 5L8 16 6 27H1L4 10Q5 6 9 5M23 5l1 11 2 11h5L28 10Q27 6 23 5" fill="#ede0ce"/><path d="M16 5v22M9 25h14M11 4q5 6 10 0M18 10h3m-3 2h2m-2 2h3m-3 0v-4" fill="none" stroke="#fff8e6"/>',
    '<path d="M9 5L8 16 6 27H1L4 10Q5 6 9 5M23 5l1 11 2 11h5L28 10Q27 6 23 5M11 4h10l-5 7z" fill="#faf9ee"/><path d="M10 16l2-3 2 3-2 3zm4 0 2-3 2 3-2 3zm4 0 2-3 2 3-2 3z" fill="#eacf8c"/>',
    '<path d="M8 5l4-2 4 9-7-4 2-1zm16 0-4-2-4 9 7-4-2-1z" opacity=".28"/><path d="M9 19h14" stroke="#493325" stroke-width="2"/><path d="M14 18h4v2h-4zM13 12v1m6-1v1m-6 2v1m6-1v1" stroke="#edcb87" fill="none"/>',
  ]
  const cut = a.outfit === 6
    ? 'M8 5L12 4H20L24 5Q27 6 28 10L29 13L23 15V27H9V15L3 13 4 10Q5 6 8 5Z'
    : 'M8 5L12 4H20L24 5Q27 6 28 11L31 27L26 28L23 14V27H9V14L6 28L1 27L4 11Q5 6 8 5Z'
  const shape = outfit
    ? `<path fill="${color}" d="${cut}"/>${garment[a.outfit]}`
    : `<path fill="${hex(a.skin)}" d="M6 13Q6 6 16 6T26 13V19L21 25L16 26L11 25L6 19Z"/>
      <path fill="${hex(a.hair)}" d="${silhouettes[a.haircut]}"/>
      <path d="M12 16v2m8-2v2" stroke="#38242b" stroke-width="2" stroke-linecap="round"/>
      <path d="M14 21q2 2 4 0" fill="none" stroke="#913f41"/>`
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">${shape}</svg>`
}
