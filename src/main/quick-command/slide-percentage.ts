import { officeQuantity } from './office-numbers'

const spoken = '[零一二三四五六七八九十百两]{1,5}(?:点[零一二三四五六七八九]{1,4})?'
const literal = '\\d{1,3}(?:\\.\\d{1,4})?'
const percentage = '(?:百分之(?:' + spoken + '|' + literal + ')|' + literal + '[ \\t\\u00a0]*[%％])'
const change = new RegExp(
  '^(?:里面?|中)?的?(' +
    percentage +
    '),?(?:改[成为到]|调整[至为到]|调[至成到]|替换[为成]|换[成为]|写成)(' +
    percentage +
    ')(?:就行了?|就好[了啦]?|即可)?$',
  'u',
)
function value(token: string) {
  const n = officeQuantity(token.replace(/^百分之/u, '').replace(/\s*[%％]$/u, ''))
  if (n !== undefined && n >= 0 && n <= 100) return n
}

export function percentageChange(s: string) {
  const match = change.exec(s)
  if (!match) return
  const from = value(match[1]!)
  const to = value(match[2]!)
  if (from !== undefined && to !== undefined && from !== to) return { from, to }
}

// If the position, amount or unit was not understood, a model cannot
// turn the operation into a rewrite of the entire text box.
export function percentageFragment(s: string) {
  const compact = s.normalize('NFKC').replace(/\s+/gu, '')
  return /(?:%|百分之).{0,16}(?:改[成为到]|调[整至成到]|替换|换[成为]|写成)/u.test(compact)
}

const digits = '零一二三四五六七八九'
function han(value: number) {
  if (value === 100) return '一百'
  const whole = Math.trunc(value)
  const fraction = String(value).split('.')[1]
  const units = whole % 10
  const tens = Math.floor(whole / 10)
  return (
    (tens > 1 ? digits[tens]! : '') +
    (tens ? '十' : '') +
    (units || !tens ? digits[units]! : '') +
    (fraction ? '点' + Array.from(fraction, (x) => digits[Number(x)]!).join('') : '')
  )
}

export function percentages(text: string, from: number) {
  return Array.from(text.matchAll(new RegExp(percentage, 'gu'))).filter((m) => value(m[0]) === from)
}
export function replacePercentage(text: string, from: number, to: number) {
  const hits = percentages(text, from)
  if (hits.length !== 1) return
  const match = hits[0]!
  const left = text.slice(0, match.index)
  const right = text.slice(match.index! + match[0].length)
  if (
    /[a-zA-Z.点负零〇一二三四五六七八九十百千万亿\d%％+＋\-\/:−–—~～]\s*$/u.test(left) ||
    /[%％\d一二三四五六七八九十百零]\s*[至到]\s*$/u.test(left) ||
    /\d[,，]\s*$/u.test(left) ||
    /^\s*(?:个百分点|[.点\d%％+＋\-\/:−–—~～至到零一二三四五六七八九十百千万亿])/u.test(right)
  )
    return
  const word = match[0]
  const newToken = word.startsWith('百分之')
    ? '百分之' + (/\d/u.test(word) ? String(to) : han(to))
    : word.replace(/^\d+(?:\.\d+)?/u, String(to))
  return left + newToken + right
}
