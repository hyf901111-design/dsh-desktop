import folder from '../../browser/assets/folder.svg?raw'
import external from '../../browser/assets/external.svg?raw'

function filledClientIcon(svg: string) {
  const viewBox = svg.match(/\bviewBox="([^"]+)"/)![1]
  const path = svg.match(/<path\b[^>]*\bd="([^"]+)"/)![1]
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}"><path fill="currentColor" d="${path}"/></svg>`
}

export const documentCompareDraftIcon = 'data:image/svg+xml,' + encodeURIComponent(filledClientIcon(folder))
const legacyExport = '<button id="export" class="button" type="button" disabled><span data-icon="download"></span>'
const exportIcon = filledClientIcon(external).replace('<svg ', '<svg class="icon" aria-hidden="true" focusable="false" ')

export function documentComparePreviewIcons(html: string, draft: boolean) {
  if (!html.includes('<!-- odyssey-document-compare-drop-v1 -->')) return html
  // Keep already-published source and version metadata intact.
  const preview = html.replace(legacyExport, () => '<button id="export" class="button" type="button" disabled>' + exportIcon)
  return draft ? preview.replace('<span data-icon="compare" class="brand-icon"></span>',
    '<span data-icon="folder" class="brand-icon"></span>') : preview
}
