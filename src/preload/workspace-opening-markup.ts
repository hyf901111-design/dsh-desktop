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

const spreadsheetOpeningColumns = '<i class="ew-skeleton-block ew-sheet-opening-column"></i>'.repeat(8)
const spreadsheetOpeningRow = '<i class="ew-skeleton-block ew-sheet-opening-row-header"></i>' +
  '<i class="ew-skeleton-block ew-sheet-opening-cell"></i>'.repeat(8)
export const spreadsheetOpeningGrid = '<div class="ew-sheet-opening-grid" aria-hidden="true">' +
  '<i class="ew-skeleton-block ew-sheet-opening-corner"></i>' + spreadsheetOpeningColumns + spreadsheetOpeningRow.repeat(14) + '</div>'
export const spreadsheetOpeningParts = part('ew-sheet-opening-ribbon', 7) + part('ew-sheet-opening-formula', 2) +
  spreadsheetOpeningGrid + part('ew-sheet-opening-tabs', 3) + part('ew-sheet-opening-status', 1)

export const researchOpeningCards = '<div class="ew-research-opening-cards" aria-hidden="true">' + blocks(5) + '</div>'
export const notesOpeningParagraphs = '<div class="en-opening-lines" aria-hidden="true">' + blocks(6) + '</div>'

export const imageOpeningTools = [2, 2, 3, 2].map(count => part('if-opening-tool-group', count)).join('')
export const imageOpeningArtwork = '<div class="if-opening-artwork">' +
  '<i class="ew-skeleton-block if-opening-photo"></i>' + part('if-opening-filmstrip', 3) + '</div>'
export const imageOpeningStatus = part('if-opening-readout', 2) + part('if-opening-zoom', 4)

export const factoryOpeningPreview = '<div class="af-opening-preview" aria-hidden="true">' +
  part('af-opening-navigation', 4) + part('af-opening-hero', 4) + part('af-opening-tiles', 3) + '</div>'
