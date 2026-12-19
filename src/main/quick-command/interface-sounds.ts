import { pinyin } from 'pinyin-pro'

// Compare only short, closed-vocabulary client labels. Never use this
// comparison as evidence for a free-form search term, name or message.
export const syllables = (text: string) =>
  pinyin(text, { toneType: 'none', type: 'array', nonZh: 'consecutive' }).join('.')

export function sameLabel(a: string, b: string) {
  return a === b || (a.length === b.length && /^\p{Script=Han}+$/u.test(a) && syllables(a) === syllables(b))
}
