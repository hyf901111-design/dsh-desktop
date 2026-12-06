export type BlockStyle = 'title' | 'heading' | 'paragraph' | 'table'
export type PdfBounds = [left: number, top: number, right: number, bottom: number]
export type BlockDraft = {
  text: string
  style?: BlockStyle
  location?: string
  label?: string
  pdf?: { page: number; bounds: PdfBounds }
}
export type DocumentBlock = BlockDraft & { number: number; style: BlockStyle }
export type PdfSource = { data: Uint8Array; pages: number; pageSizes: { width: number; height: number }[]; textlessPages: number[] }
export type CompareDocument = { name: string; blocks: DocumentBlock[]; pdf?: PdfSource }
export type ChangeKind = 'added' | 'removed' | 'modified'
type Fragment = { text: string; changed: boolean }
export type CompareRow = {
  kind: 'equal' | ChangeKind
  left?: DocumentBlock
  right?: DocumentBlock
  leftFragments?: Fragment[]
  rightFragments?: Fragment[]
  changeId?: number
}

const blockLimit = 1400
const textLimit = 300_000
const normalized = (text: string) => text.replace(/\s+/gu, ' ').trim()

export function makeDocument(name: string, input: BlockDraft[]): CompareDocument {
  const populated = input.filter(block => block.text.trim().length)
  if (!populated.length) throw Error('文档没有可比较的文本。')
  if (populated.length > blockLimit || populated.reduce((length, block) => length + block.text.length, 0) > textLimit)
    throw Error('文档超出本地预览的比较范围，请拆分后再试。')
  return { name, blocks: populated.map((block, index) => ({ ...block, style: block.style ?? 'paragraph', number: index + 1 })) }
}

export function textDocument(name: string, text: string): CompareDocument {
  return makeDocument(name, text.replace(/^\uFEFF/u, '').split(/\r\n?|\n/u).map(line => {
    const markdown = /^(#{1,6})[ \t]+(.+)$/u.exec(line)
    if (markdown) return { text: markdown[2]!, style: markdown[1] === '#' ? 'title' : 'heading' }
    const isHeading = /^[一二三四五六七八九十]+[、．]/u.test(line.trim())
    return { text: line, style: isHeading ? 'heading' : 'paragraph' }
  }))
}

function matchingPairs(left: readonly string[], right: readonly string[]): Array<[number, number]> {
  const width = right.length + 1
  const lengths = new Uint32Array((left.length + 1) * width)
  for (let i = left.length - 1; i >= 0; i--) {
    for (let j = right.length - 1; j >= 0; j--) {
      const cell = i * width + j
      lengths[cell] = left[i] === right[j]
        ? lengths[cell + width + 1]! + 1
        : Math.max(lengths[cell + width]!, lengths[cell + 1]!)
    }
  }
  const pairs: Array<[number, number]> = []
  let i = 0, j = 0
  while (i < left.length && j < right.length) {
    const cell = i * width + j
    if (left[i] === right[j]) { pairs.push([i++, j++]); continue }
    if (lengths[cell + width]! >= lengths[cell + 1]!) i++
    else j++
  }
  return pairs
}

function comparisonTokens(text: string) {
  return text.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]|[+−-]?\d+(?:[.,]\d+)*|[^\S\r\n]+|[^\p{Script=Han}\p{N}\p{P}\p{S}\s]+|[\s\S]/gu) ?? []
}

function textFragments(left: string, right: string): [Fragment[], Fragment[]] {
  const oldTokens = comparisonTokens(left)
  const newTokens = comparisonTokens(right)
  let start = 0
  const shared = Math.min(oldTokens.length, newTokens.length)
  while (start < shared && oldTokens[start] === newTokens[start]) start++
  let end = 0
  while (end < shared - start && oldTokens[oldTokens.length - 1 - end] === newTokens[newTokens.length - 1 - end]) end++
  const oldMiddle = oldTokens.slice(start, oldTokens.length - end)
  const newMiddle = newTokens.slice(start, newTokens.length - end)
  const pairs = oldMiddle.length * newMiddle.length <= 180_000 ? matchingPairs(oldMiddle, newMiddle) : []
  const marked = (tokens: string[], side: 0 | 1): Fragment[] => {
    const retained = new Set(pairs.map(pair => pair[side] + start))
    const fragments: Fragment[] = []
    tokens.forEach((text, index) => {
      const changed = index >= start && index < tokens.length - end && !retained.has(index)
      const previous = fragments.at(-1)
      if (previous?.changed === changed) previous.text += text
      else fragments.push({ text, changed })
    })
    return fragments
  }
  return [marked(oldTokens, 0), marked(newTokens, 1)]
}

function signature(text: string) {
  const letters = Array.from(text.replace(/[^\p{L}\p{N}]/gu, '').slice(0, 480))
  return new Set(letters.map((letter, index) => letters[index + 1] ? letter + letters[index + 1] : letter))
}

function modificationPairs(left: DocumentBlock[], right: DocumentBlock[]) {
  if (!left.length || !right.length || left.length * right.length > 90_000) return []
  const signatures = [left, right].map(blocks => blocks.map(block => signature(block.text)))
  const width = right.length + 1
  const scores = new Uint32Array((left.length + 1) * width)
  const paired = new Uint8Array(scores.length)
  for (let i = left.length - 1; i >= 0; i--) {
    for (let j = right.length - 1; j >= 0; j--) {
      const cell = i * width + j
      const a = signatures[0]![i]!, b = signatures[1]![j]!
      let intersection = 0
      for (const token of a) if (b.has(token)) intersection++
      const similarity = Math.floor(200 * intersection / Math.max(1, a.size + b.size))
      const matchingLabel = left[i]!.label && left[i]!.label === right[j]!.label
      const sameStyle = left[i]!.style === right[j]!.style
      const match = sameStyle && (matchingLabel || similarity >= 24)
        ? Math.max(matchingLabel ? 100 : 0, similarity) + scores[cell + width + 1]!
        : 0
      const skip = Math.max(scores[cell + width]!, scores[cell + 1]!)
      if (match > 0 && match >= skip) { paired[cell] = 1; scores[cell] = match }
      else scores[cell] = skip
    }
  }
  const pairs: Array<[number, number]> = []
  let i = 0, j = 0
  while (i < left.length && j < right.length) {
    const cell = i * width + j
    if (paired[cell]) pairs.push([i++, j++])
    else if (scores[cell + width]! >= scores[cell + 1]!) i++
    else j++
  }
  return pairs
}

export function compareDocuments(old: CompareDocument, updated: CompareDocument): CompareRow[] {
  const left = old.blocks, right = updated.blocks
  const keys = (blocks: DocumentBlock[]) => blocks.map(block => block.style + ':' + normalized(block.text))
  const anchors = matchingPairs(keys(left), keys(right))
  const rows: CompareRow[] = []
  let previousLeft = 0, previousRight = 0, changeId = 0
  const emit = (row: CompareRow) => rows.push(row.kind === 'equal' ? row : { ...row, changeId: ++changeId })
  for (const [nextLeft, nextRight] of [...anchors, [left.length, right.length] as [number, number]]) {
    const removed = left.slice(previousLeft, nextLeft), added = right.slice(previousRight, nextRight)
    let i = 0, j = 0
    for (const [matchLeft, matchRight] of [...modificationPairs(removed, added), [removed.length, added.length] as [number, number]]) {
      while (i < matchLeft) emit({ kind: 'removed', left: removed[i++] })
      while (j < matchRight) emit({ kind: 'added', right: added[j++] })
      const oldBlock = removed[i++], newBlock = added[j++]
      if (oldBlock && newBlock) {
        const [leftFragments, rightFragments] = textFragments(oldBlock.text, newBlock.text)
        emit({ kind: 'modified', left: oldBlock, right: newBlock, leftFragments, rightFragments })
      }
    }
    if (left[nextLeft] && right[nextRight]) emit({ kind: 'equal', left: left[nextLeft], right: right[nextRight] })
    previousLeft = nextLeft + 1
    previousRight = nextRight + 1
  }
  return rows
}
