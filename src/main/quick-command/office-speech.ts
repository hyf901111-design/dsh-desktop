import { pinyin } from 'pinyin-pro'
import { officeQuantity } from './office-numbers'

// ASR punctuation lives outside document labels. Only a single scalar
// operand can consume grouping commas. Never collapse an enumeration.
export function scalarGrouping(input: string) {
  if (!input.includes(',') || /分别|依次|各自|、|[至到]\d+[,，]\d{3}[到至]/u.test(input)) return input
  return input.replace(
    /(?<![\d.,])([1-9]\d{0,2}(?:,\d{3}){1,3})(?=\.\d|[。!?啊吧呀哦哈]*$|以上|以下|以外|以内|的|且|并|还)/gu,
    (digits) => digits.replaceAll(',', ''),
  )
}

// A failed named-cell parse may reach the general planner. Compare the
// operands *in speech order* before asking it to interpret any targets.
// Numbers in labels, dates and cell coordinates aren't edit operands.
export function spokenSheetAmounts(raw: string) {
  const words = scalarGrouping(raw.normalize('NFKC').replace(/\s+/gu,'').replace(/−/gu,'-'))
  const operand = /(改[为成到至]|设(?:置)?[为成到]|调(?:整)?[为成到至]|换[成为]|替换[成为]|写[入成上为]|填(?:写|入|上|成|为)?|输入|增加|加上?|减少|减[去掉]?)(?:[:,])?(百分之)?([负+-]?(?:\d+(?:\.\d+)?|[零〇一二三四五六七八九十两百千]+(?:点[零〇一二三四五六七八九]+)?))([十百千万亿]*)([%‰倍]?)/gu
  return [...words.matchAll(operand)].map(match => {
    const [,verb,percent,amount,scale,suffix] = match
    const action = /^(?:加|增加)/u.test(verb!) ? 'add' : /^减/u.test(verb!) ? 'subtract' : 'set'
    const input = amount!.replace(/〇/gu,'零').replace(/^\+/u,'')
    const number = officeQuantity(input)
    // Compare units explicitly. Never drop 亿, the percent sign, or
    // an unparsed quantity, even when the leading digits agree.
    const unit = scale! + (percent ? '%' : '') + suffix!
    // “写入两倍的公式” and “改成一月” are not literal numeric
    // assignments. A planner may format a value but not invent one.
    const tail = words.slice(match.index + match[0].length)
    const literal = action === 'set' && /^(?:$|[。!?,;、吧呀啊哦呢呗哈元个条件笔]|然后|接着|并且|再把|就行|谢谢)/u.test(tail)
    return { action, number, token: number === undefined ? input : String(number), unit, literal }
  })
}

const scalePowers = new Map<string, number>([
  ['', 0], ['%', -2], ['‰', -3], ['十', 1], ['百', 2], ['千', 3], ['万', 4],
  ['十万', 5], ['百万', 6], ['千万', 7], ['亿', 8], ['万亿', 12],
])

// Bind unstructured numeric replacements to the write payload as well
// as to each other. This check can only reject a plan. It never supplies
// an address, fills a missing cell or rescales the planner's answer.
export function checkSpokenSheetValues(readings: string[], cells: unknown[]) {
  if (readings.length !== 2) return
  const operands = spokenSheetAmounts(readings[0]!)
  if (!operands.some(o => o.literal)) return
  const fail = () => { throw Error('拟写入的数值与口述不一致，原表未改。请确认数值和单位') }
  if (operands.some(o => !o.literal)) return fail()
  const repeat = operands.length === 1 && readings.every(s => /全部|统一|都(?:改|设|填|写)|每[一个]?[行列格]|填满/u.test(s))
  if (!cells.length || (cells.length !== operands.length && !repeat)) return fail()
  for (const [i,cell] of cells.entries()) {
    const { number, unit } = operands[repeat ? 0 : i]!
    const power = scalePowers.get(unit)
    if (number === undefined || power === undefined) return fail()
    // Shift the decimal point once. Repeated floating point arithmetic
    // can reject a correctly supplied percent such as 3.14%.
    const expected = Number(String(number) + 'e' + power)
    if (!Number.isFinite(expected) || Math.abs(expected) > Number.MAX_SAFE_INTEGER || expected !== cell) return fail()
  }
}

// Keep the introduction attached to the row until the two transcripts
// can be checked against the actual records in the active sheet.
const tableContext = /^((?:我(?:正|正在)?看着(?:这张)?表格?|在(?:当前|这张|现在这张)?表格?[里中上]|麻烦你?[一以]下|我想好了|啊对))[,。!]?((?:麻烦你?|帮我|请你?|给我)?[把将])/u
const rowAssignment = /[这那](?:一|1)?[行列]的[\p{L}\d·_.-]{1,32}?(?:改[成到为]|设[成为]|设置为|调整为|调到)[负零一二三四五六七八九十两百千点\d.-]{1,17}/u
export function addressedAssignment(input: string) {
  const words = input.normalize('NFKC').replace(/\s+/gu, '')
  // A bare arithmetic expression addressed to one cell can be a
  // calculation, not an instruction to change it. If ordinary parsing
  // fails, do not let a planner guess. Explicit questions stay readable.
  return rowAssignment.test(words) ||
    // A doubled or misplaced counter on a named delta must not be
    // reinterpreted by the planner after the paired parser declines it.
    /[这那](?:一|1)?[行列]的?\p{Script=Han}{2,24}?[加减]个[零一二三四五六七八九十两百千\d]{1,9}/u.test(words) ||
    // Keep an unresolved spoken cell out of the write planner, even
    // when 的 is missing or a count is disputed. This broader form can
    // veto an edit only. It never authorizes a change.
    /[这那](?:(?:一|1)?[行列]|[零一二两三四五六七八九十几多0-9]{0,3}(?:[项份]|条记录)),?[\p{L}\d·_.-]{1,32}?(?:改[成到为]|设[成为]|设置为|调整为|调到|换成)[负零一二三四五六七八九十两百千点\d.-]{1,17}/u.test(words) ||
    /^\p{Script=Han}{2,24}的\p{Script=Han}{2,24}(?:[+−-]|加上?|减去?)[零一二三四五六七八九十两百千\d]{1,9}个?[。!]?$/u.test(words)
}
// Only a complete, singular assignment can qualify an introductory
// “我想好了”. Keep its exact wording until matching both live dimensions.
export function scalarIntroduction(words: string) {
  const lead = tableContext.exec(words)?.[0]
  if (!lead || !/^(?:我想好了|麻烦你?[一以]下|啊对)/u.test(lead)) return
  const cell = rowAssignment.exec(words)
  if (cell && cell.index + cell[0].length === words.length &&
      /^[\p{L}\d·_.-]{2,28}$/u.test(words.slice(lead.length, cell.index))) return lead
}
export function contextualRecord(record: string) {
  return record.replace(/^(?:帮忙|快点?|赶紧|马上|劳驾)[把将]/u, '').replace(tableContext, '')
}
export function numericSubject(input: string) {
  input = input.replace(tableContext, '$1$2')
  const m =
    /^([\p{L}·_.，,。-]{2,57}的[\p{L}·_.，,。-]{1,35})(?=改[为成到]|设[为成]|调[整至到]|换成|增[加大]|减少|加上|减去|[加减](?=[零一二三四五六七八九十两百千\d])|补到|凑成|降到|提到)/u.exec(
      input,
    )
  if (
    !m ||
    /[,。](?:并|然后|再|另|还有|接着|改|把|将|和|与)|[;、]|[。,.]{2}|(?:改|设|换|填|加|调|减|写|打开|查|读|看|比较|另一个|接下来|放|别|撤|请先).{0,3}[,。]/u.test(
      m[1]!,
    )
  )
    return input
  return m[1]!.replaceAll(/[,。]/gu, '') + input.slice(m[1]!.length)
}
export function gridSound(name: string, tonal = true) {
  return name.length >= 2 && name.length <= 24 && /^\p{Script=Han}+$/u.test(name)
    ? pinyin(name, { toneType: tonal ? 'num' : 'none' })
    : undefined
}
// Both the orientation check and the two readings must see the same
// complete field, including any qualifier after a second possessive.
export function numericAddress(target: string): [string, string] | undefined {
  const locative = /^([^的]{2,30}[那这](?:一|1)?条记录[里中])([^的]{2,30}(?:的(?:数值|数字|值))?)$/u.exec(target)
  const cell = locative ?? /^([^的]+)的([^的]+(?:的(?:数值|数字|值))?)$/u.exec(target)
  if (cell) return [cell[1]!, cell[2]!]
}
// Treat a spoken value qualifier as optional only while matching an
// existing metric. The live resolver must reject two possible headers.
export function numericLabel(s: string) {
  return s.replace(/^(.{2,30}?)(?:的值|的?(?:数值|数字|这个数|那个数|这一项))$/u, '$1')
}
export function measurementCue(requested: string, name: string) {
  if (!requested || requested.length > 200 || name.length < 2 || name.length > 24) return false
  const cues = requested.split(/\s+/u).flatMap((w) => [w, numericLabel(w)])
  if (cues.includes(name)) return true
  const sound = gridSound(name, false)
  return !!sound && cues.some((w) => w.length === name.length && gridSound(w, false) === sound)
}

// A leading two-syllable request can run into the first field name.
// This is a read cue, not authority to edit or to choose a field.
// The aggregate question must stand on its own without that cue.
const countHeads = ['数下', '数数', '算下', '算算', '统计', '查下', '看看', '看下', '找下', '查查', '核对'].map((s) =>
  gridSound(s, false),
)
export function countedQuestion(input: string) {
  if (
    input.length < 9 ||
    input.length > 105 ||
    !/(?:几|多少)[个条笔组家种项名批位台行列][?？。!！呀呢啊]*$/u.test(input)
  )
    return
  if (!/(?:以上|以下|于|超过?|不足|至少|达到|不到|以内)/u.test(input)) return
  const head = gridSound(input.slice(0, 2), false)
  return head && countHeads.includes(head) ? input.slice(2) : undefined
}
