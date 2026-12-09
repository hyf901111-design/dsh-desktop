import { traceFactoryIconMask } from '../../../packages/dsh-research-task-runtime/app-factory-icon-contours.js'
import { currentFactoryLibraryIcon } from './icon-library'
import { documentCompareIcon, legacyDocumentCompareIcon } from './document-compare/branding'

const svgUri = 'data:image/svg+xml,'
const scanlineHeader = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path transform="matrix('
const legacyPrefix = svgUri + encodeURIComponent(scanlineHeader)
const converted = new Map<string, string>()

// Only recognize the exact encoding and centering transform emitted by the old
// image generator. An imported or hand-drawn SVG keeps its own geometry.
function traceSavedScanlines(svg: string): string | undefined {
  const path = /^([\d.]+) 0 0 \1 (-?[\d.]+) (-?[\d.]+)\)" d="([^"]+)"\/><\/svg>$/.exec(svg.slice(scanlineHeader.length))
  if (!path) return
  const side = 112 // largest grid emitted by the previous generator
  const mask = new Uint8Array(side * side)
  const runs = /M(\d{1,3}) (\d{1,3})h(\d{1,3})v1H\1z/gy
  const d = path[4]!
  let left = side, top = side, right = 0, bottom = 0, previousEnd = -1
  while (runs.lastIndex < d.length) {
    const run = runs.exec(d)
    if (!run) return
    const x = Number(run[1]), y = Number(run[2]), width = Number(run[3])
    const start = y * side + x
    if (!width || x + width > side || y >= side || start < previousEnd) return
    previousEnd = start + width
    mask.fill(255, start, previousEnd)
    left = Math.min(left, x); top = Math.min(top, y)
    right = Math.max(right, x + width); bottom = y + 1
  }
  const scale = 20 / Math.max(right - left, bottom - top)
  if (path[1] !== scale.toFixed(5) || path[2] !== (12 - scale * (left + right) / 2).toFixed(3) ||
      path[3] !== (12 - scale * (top + bottom) / 2).toFixed(3)) return
  return svgUri + encodeURIComponent(traceFactoryIconMask(mask, side, side))
}

// Presentation only. Persist and compare releases using their original bytes.
export function displayFactoryIcon(icon: string): string {
  if (icon === legacyDocumentCompareIcon) return documentCompareIcon
  if (!icon.startsWith(legacyPrefix) || icon.length > 32_768) return currentFactoryLibraryIcon(icon)
  const hit = converted.get(icon)
  if (hit) return hit
  let rendered = icon
  try { rendered = traceSavedScanlines(decodeURIComponent(icon.slice(svgUri.length))) ?? icon } catch { /* Keep the saved artwork. */ }
  if (converted.size >= 64) converted.delete(converted.keys().next().value!)
  converted.set(icon, rendered)
  return rendered
}
