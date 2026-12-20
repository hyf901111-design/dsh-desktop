import { pinyin } from 'pinyin-pro'

// Compare only short, closed-vocabulary client labels. Never use this
// comparison as evidence for a free-form search term, name or message.
export const syllables = (text: string) =>
  pinyin(text, { toneType: 'none', type: 'array', nonZh: 'consecutive' }).join('.')

export function sameLabel(a: string, b: string) {
  return a === b || (a.length === b.length && /^\p{Script=Han}+$/u.test(a) && syllables(a) === syllables(b))
}

// Used only with a second, literal witness for a short, closed-vocabulary
// control. Permit a single vowel substitution or omitted medial. Different
// initials, consonants and syllable boundaries must never align.
export function adjacentLabel(literal: string, heard: string) {
  if (
    literal.length !== heard.length ||
    literal.length < 2 ||
    literal.length > 6 ||
    !/^\p{Script=Han}+$/u.test(literal + heard)
  )
    return false
  const a = syllables(literal).split('.'),
    b = syllables(heard).split('.')
  if (a.length !== literal.length || b.length !== a.length) return false
  let edits = 0
  return a.every((syllable, i) => {
    const other = b[i]!
    if (syllable === other) return true
    if (++edits > 1 || syllable[0] !== other[0]) return false
    let p = 0
    while (syllable[p] === other[p]) p++
    const tailA = syllable.slice(p),
      tailB = other.slice(p)
    const vowelA = /^[aeiouü]/u.test(tailA),
      vowelB = /^[aeiouü]/u.test(tailB)
    return (
      (vowelA && tailA.slice(1) === tailB) ||
      (vowelB && tailB.slice(1) === tailA) ||
      (vowelA && vowelB && tailA.slice(1) === tailB.slice(1))
    )
  })
}
