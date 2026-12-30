import { compareDraftTitle, compareReviewControls } from '../../../../packages/dsh-research-task-runtime/document-compare-guide-copy.js'
import type { FactoryBoardItem } from '../board'

export const reviewControlHeight = 32
export const reviewControlGap = 10

type Kind = Extract<FactoryBoardItem, { text: string }>['kind']

function shape(kind: Kind, text: string, x: number, y: number, width: number, height: number) {
  return { action: 'add', kind, text, x, y, width, height } as const
}

// Follow the preview's .workspace tracks in view.css and the compact grid in demo-draft.ts.
// Subtract the gutters from each track, keeping the column boundaries in the same place.
export function documentComparePrototype(width: number, height: number) {
  const stacked = width < 520
  const inspectorWidth = stacked ? width : width <= 740 ? width / 3
    : width <= 1040 ? 270 : Math.min(350, Math.max(280, width / 4))
  const reviewLeft = width - inspectorWidth
  const middle = (stacked ? width : reviewLeft) / 2
  const margin = 10, halfGap = 4, inset = 12, documentTop = 56
  const bottom = height - margin
  // A frame caption sits 22px above the frame. Leave room for it even when stacked.
  const reviewTop = stacked ? Math.min(bottom - 146, Math.max(140, height - 270 + 28)) : 28
  const documentBottom = stacked ? reviewTop - 30 : bottom
  const documentRight = stacked ? width - margin : reviewLeft - halfGap
  const reviewX = stacked ? margin : reviewLeft + halfGap
  const documents = [
    shape('frame', '旧稿', margin, documentTop, middle - halfGap - margin, documentBottom - documentTop),
    shape('frame', '新稿', middle + halfGap, documentTop, documentRight - middle - halfGap, documentBottom - documentTop),
  ]
  const review = shape('frame', '差异列表', reviewX, reviewTop, width - margin - reviewX, bottom - reviewTop)
  const search = shape('input', compareReviewControls.search, review.x + inset, review.y + inset,
    review.width - inset * 2, reviewControlHeight)
  const layout = [shape('text', compareDraftTitle, margin - 6, 0, 126, 34), ...documents, review]
  const controls = [search]
  // Reserve the second row for the filter the viewer sees being drawn by hand.
  const changeY = search.y + 2 * (reviewControlHeight + reviewControlGap)
  const content = [shape('text', '修改 · 保留期限', search.x - 6, changeY, search.width + 12, 34)]
  if (changeY + 68 <= bottom) content.push(shape('text', '30 天 → 90 天', search.x - 6, changeY + 34, search.width + 12, 34))
  for (const doc of documents) {
    const centerX = doc.x + doc.width / 2
    const centerY = doc.y + doc.height / 2 + Math.max(0, Math.min(24, doc.height / 2 - 64))
    const buttonWidth = Math.min(112, doc.width - inset * 2)
    const short = doc.height < 120
    controls.push(shape('button', '选择' + doc.text, centerX - buttonWidth / 2,
      centerY + (short ? -reviewControlHeight / 2 : 24), buttonWidth, reviewControlHeight))
    if (short) continue
    const compact = doc.width < 176
    const hintWidth = compact ? 96 : 160
    content.push(
      shape('text', '添加' + doc.text, centerX - 40, centerY - 54, 80, 34),
      shape('text', compact ? '拖入或粘贴' : '拖入文件或粘贴正文', centerX - hintWidth / 2, centerY - 20, hintWidth, 34),
    )
  }
  return { layout, controls, content }
}
