import { officeQuantity } from './office-numbers'

// Lists bind strictly in spoken order. Distinguish one amount per target
// from giving every target the same amount. Neither means "fill a range".
const split = /(?:、|,?(?:以及|还有|和|跟|与)|,)/u
const verb = /(改成|改到|改为|调到|调至|调整为|设为|设成|设置为|加上|增加|减去|减少|减掉)/u
const assign = new RegExp('^(.{3,84}?),?(分别|依次|各自|各|全都|都|统一)' + verb.source + '(.{1,64})$', 'u')
const unsafe =
  /改|增|减|选|公式|别|先不|不动|勿|所有|其它|其他|除外|除了|百分|日期|单元格|时间|格式|[行列][名宽高]|标题|第.{1,4}[行列页]|[a-z]\d/iu

export function distributiveEdit(input: string) {
  return /(?:分别|依次|各自|各|都|统一)(?:改|调|设|加|增|减).{0,5}[负零一二三四五六七八九十百千两\d]/u.test(input)
}

export function operation(word: string) {
  if (/调[大高]|加上|增加/u.test(word)) return 'add' as const
  if (/调[小低]|减[去少掉]/u.test(word)) return 'subtract' as const
  return 'set' as const
}

export function distribute(input: string) {
  const parts = assign.exec(input)
  if (!parts || unsafe.test(parts[1]!)) return
  const names = parts[1]!.split(split)
  if (names.length < 2 || names.length > 6 || names.some((n) => !/^[\p{L}\d·_.-]{1,38}$/u.test(n))) return
  const individual = /分别|依次/u.test(parts[2]!)
  const op = operation(parts[3]!)
  const amounts = parts[4]!.split(split).map(officeQuantity)
  if (
    amounts.length !== (individual ? names.length : 1) ||
    amounts.some((a) => a === undefined || (op !== 'set' && a <= 0))
  )
    return
  // Reconstruct only the two unambiguous ellipses: R1 & R2's M, or
  // R's M1 & M2. Fully qualified pairs can be interleaved only if every
  // cell is identified. The live resolver verifies each complete address.
  const clauses = names.map((n) => n.split('的'))
  if (clauses.some((c) => c.length > 2 || c.some((term) => !term))) return
  const anchors = clauses.filter((c) => c.length === 2)
  const pivot = anchors[0]
  if (
    !pivot ||
    (anchors.length !== names.length && (anchors.length !== 1 || (pivot !== clauses[0] && pivot !== clauses.at(-1))))
  )
    return
  const changes = clauses.map((c, i) => ({
    target: c.length === 2 ? names[i]! : pivot === clauses[0] ? pivot[0] + '的' + c[0] : c[0] + '的' + pivot[1],
    op,
    amount: amounts[individual ? i : 0]!,
  }))
  return { changes, distribution: individual ? ('individual' as const) : ('shared' as const) }
}
