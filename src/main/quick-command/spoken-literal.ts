// Keep the contents apart from grammar. Nothing outside a matched
// pair belongs in a cell, a slide field or a search box by default.
const pairs = new Map([
  ['“', '”'],
  ['‘', '’'],
  ['「', '」'],
  ['『', '』'],
  ['"', '"'],
  ["'", "'"],
])
const punctuation = /[“”‘’「」『』"']/gu
export type Literal = { before: string; value: string; after: string }

export function enclosed(raw: string): Literal[] | undefined {
  if (raw.length > 512 || /[\r\n\u0000-\u001f]/u.test(raw)) return
  const delimiters = Array.from(raw.matchAll(punctuation))
  if (!delimiters.length || delimiters.length % 2 || delimiters.length > 12) return
  const parts: Literal[] = []
  let end = 0
  for (let i = 0; i < delimiters.length; i += 2) {
    const left = delimiters[i]!,
      right = delimiters[i + 1]!
    if (pairs.get(left[0]) !== right[0]) return
    const value = raw.slice(left.index! + 1, right.index)
    if (!value || value !== value.trim() || value.length > 96) return
    const before = raw.slice(end, left.index)
    if (parts.length) parts.at(-1)!.after = before
    end = right.index! + 1
    parts.push({ before, value, after: raw.slice(end) })
  }
  return parts
}

export function onlyCourtesy(tail: string) {
  return /^[\s，,]*(?:就(?:可以|好|行)(?:了)?|一下|麻烦了|谢谢)?[呗呀啊哈啦哟吧哦呢]{0,2}[。！!.]?\s*$/u.test(tail)
}
