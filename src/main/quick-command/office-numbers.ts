// Only decode an isolated operand. Document labels, dictated text and cell
// coordinates may legitimately contain a numeral with different semantics.
const digits = '零一二三四五六七八九'
const units = ['千', '百', '十'] as const
const arabic = /^-?(?:0|[1-9]\d{0,10})(?:\.\d{1,5})?$/u

function integer(raw: string): number | undefined {
  if (raw === '零') return 0
  if (raw === '两') return 2
  let sum = 0
  let previous = 0
  let pending = 0
  let gap = false
  for (const token of raw) {
    if (token === '零') {
      if (!previous || gap || pending) return
      gap = true
      continue
    }
    const n = digits.indexOf(token)
    if (n > 0 || token === '两') {
      if (pending) return
      pending = n > 0 ? n : 2
      continue
    }
    const rank = units.findIndex((u) => u === token)
    if (rank < 0) return
    const scale = 10 ** (3 - rank)
    if (previous && (scale >= previous || gap !== scale * 10 < previous)) return
    if (!pending) {
      if (previous || scale !== 10) return
      pending = 1
    }
    sum += pending * scale
    previous = scale
    pending = 0
    gap = false
  }
  // Never infer the trailing magnitude of an abbreviated spoken number.
  if (!pending && gap) return
  if (pending && previous && gap !== previous > 10) return
  return sum + pending || undefined
}

export function officeQuantity(input: string) {
  const number = input.replace(/^负(?=\d)/u, '-')
  if (arabic.test(number)) return Number(number)
  const m = /^(负?)([零一二三四五六七八九十两百千]{1,8})(?:点([零一二三四五六七八九]{1,5}))?$/u.exec(input)
  if (!m || (/两(?![百千])/u.test(m[2]!) && m[2] !== '两')) return
  const whole = integer(m[2]!)
  if (whole === undefined) return
  const fraction = m[3] && Array.from(m[3], (t) => digits.indexOf(t)).join('')
  return (m[1] ? -1 : 1) * (fraction ? Number(whole + '.' + fraction) : whole)
}
