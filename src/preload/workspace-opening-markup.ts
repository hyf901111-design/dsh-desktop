// The navigation cover and the editors share their loading geometry.
const blocks = (count: number) => '<i class="ew-skeleton-block"></i>'.repeat(count)
const part = (name: string, count: number) => '<div class="' + name + '" aria-hidden="true">' + blocks(count) + '</div>'

const slideThumbnail = '<div class="presentation-opening-page-row"><i class="ew-skeleton-block presentation-opening-page-number"></i>' +
  '<i class="ew-skeleton-block presentation-opening-thumb"></i><i class="ew-skeleton-block presentation-opening-page-label"></i></div>'
const presentationPages = '<div class="presentation-opening-pages" aria-hidden="true">' +
  part('presentation-opening-pages-heading', 2) + slideThumbnail.repeat(5) + '</div>'

export const presentationOpeningParts = part('presentation-opening-ribbon', 9) + part('presentation-opening-info', 2) +
  presentationPages + part('presentation-opening-stage', 1) +
  part('presentation-opening-notes', 3) + part('presentation-opening-footer', 6)

export const spreadsheetOpeningGrid = part('ew-sheet-opening-grid', 36)
export const spreadsheetOpeningParts = part('ew-sheet-opening-ribbon', 7) + part('ew-sheet-opening-formula', 2) +
  spreadsheetOpeningGrid + part('ew-sheet-opening-tabs', 3) + part('ew-sheet-opening-status', 1)

export const researchOpeningCards = '<div class="ew-research-opening-cards" aria-hidden="true">' + blocks(5) + '</div>'
export const notesOpeningParagraphs = '<div class="en-opening-lines" aria-hidden="true">' + blocks(6) + '</div>'
