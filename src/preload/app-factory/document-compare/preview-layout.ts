import folder from '../../browser/assets/folder.svg?raw'
import external from '../../browser/assets/external.svg?raw'
import exportToolbar from './export-toolbar.css?raw'
import { documentCompareDropMarker } from '../../../shared/document-compare-files'

function filledClientIcon(svg: string) {
  const viewBox = svg.match(/\bviewBox="([^"]+)"/)![1]
  const path = svg.match(/<path\b[^>]*\bd="([^"]+)"/)![1]
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}"><path fill="currentColor" d="${path}"/></svg>`
}

export const documentCompareDraftIcon = 'data:image/svg+xml,' + encodeURIComponent(filledClientIcon(folder))
const legacyExport = '<button id="export" class="button" type="button" disabled><span data-icon="download"></span>'
const exportIcon = filledClientIcon(external).replace('<svg ', '<svg class="icon" aria-hidden="true" focusable="false" ')

export function documentComparePreviewLayout(html: string) {
  if (!html.includes(documentCompareDropMarker)) return html
  // Keep already-published source and version metadata intact.
  let preview = html.replace(legacyExport, () => '<button id="export" class="button" type="button" disabled>' + exportIcon)
  const header = /<header class="app-header">\s*<h1>[^]*?<\/h1>\s*<div class="header-actions">([^]*?)<\/div>\s*<\/header>/u.exec(preview)
  const toolbar = /<div class="review-actions">([^]*?)<\/div>/u.exec(preview)
  if (!toolbar) return preview
  if (header) {
    const controls = header[1]!.replace(/(<button id="export" class="button" type="button") disabled>([^]*?)(导出差异(?: CSV)?)<\/button>/u,
      '$1 aria-label="$3" title="$3" disabled>$2<span class="export-label">$3</span></button>')
    preview = preview.replace(header[0], '')
      .replace('<main class="compare-app">', '<main class="compare-app" aria-label="文档比对">')
      .replace(toolbar[0], () => '<div class="review-actions">' + toolbar[1] + controls + '</div>')
  } else if (!toolbar[1]!.includes('id="export"')) {
    return preview
  }
  const style = '<style id="document-compare-export-toolbar">' + exportToolbar + '</style>'
  return preview.replace(/<style id="document-compare-export-toolbar">[^]*?<\/style>|<\/head>/u,
    match => match === '</head>' ? style + match : style)
}
