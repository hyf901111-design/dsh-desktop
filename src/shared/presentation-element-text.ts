// Browser DOM and the host's HTML parser both expose these DOM properties.
type TextTree = {
  nodeType: number
  tagName?: string
  childNodes?: ArrayLike<TextTree>
  data?: string
  getAttribute?(name: string): string | null
}

export type PresentationTextRange = { start: number; quote: string }
// Line separators are virtual, so a text replacement cannot delete a paragraph boundary.
type TextSegment = { start: number; text: string; node?: TextTree & { data: string } }

export function presentationTextSegments(root: TextTree) {
  const segments: TextSegment[] = []
  const blockTags = new Set(['p', 'div', 'li', 'ul', 'ol'])
  const paragraphTags = new Set(['p', 'div'])
  let offset = 0
  let blockSeen = false
  const append = (text: string, node?: TextSegment['node']) => {
    segments.push({ start: offset, text, node })
    offset += text.length
  }
  const visit = (node: TextTree) => {
    if (node.nodeType === 3 && node.data) {
      append(node.data, node as TextSegment['node'])
      return
    }
    const tag = node.tagName?.toLowerCase() ?? ''
    if (tag === 'br' && node.getAttribute?.('class') !== 'ProseMirror-trailingBreak') append('\n')
    const children = Array.from(node.childNodes ?? [])
    const hasBlocks = children.some(child => blockTags.has(child.tagName?.toLowerCase() ?? ''))
    const isParagraph = (paragraphTags.has(tag) && !hasBlocks) ||
      (tag === 'li' && !children.some(child => paragraphTags.has(child.tagName?.toLowerCase() ?? '')))
    if (isParagraph) {
      if (blockSeen || offset) append('\n')
      blockSeen = true
    }
    for (const child of children) {
      // Whitespace between block tags has no corresponding editable text.
      if (hasBlocks && child.nodeType === 3 && !child.data?.trim()) continue
      visit(child)
    }
  }
  for (const child of Array.from(root.childNodes ?? [])) {
    if (child.nodeType !== 3 || child.data?.trim()) visit(child)
  }
  return segments
}

export function matchesPresentationTextRange(text: string, range: { start?: unknown; quote?: unknown }): range is PresentationTextRange {
  const { start, quote } = range
  return typeof start === 'number' && Number.isSafeInteger(start) && start >= 0 &&
    typeof quote === 'string' && !!quote.trim() && quote.length <= 16000 && text.slice(start, start + quote.length) === quote
}
