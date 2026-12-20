import { pinyin } from 'pinyin-pro'

// ASR punctuation lives outside document labels. Only a single scalar
// operand can consume grouping commas. Never collapse an enumeration.
export function scalarGrouping(input: string) {
  if (!input.includes(',') || /分别|依次|各自|、|[至到]\d+[,，]\d{3}[到至]/u.test(input)) return input
  return input.replace(
    /(?<![\d.,])([1-9]\d{0,2}(?:,\d{3}){1,3})(?=\.\d|[。!?啊吧呀哦哈]*$|以上|以下|以外|以内|的|且|并|还)/gu,
    (digits) => digits.replaceAll(',', ''),
  )
}
export function numericSubject(input: string) {
  const m =
    /^([\p{L}·_.，,。-]{2,57}的[\p{L}·_.，,。-]{1,35})(?=改[为成到]|设[为成]|调[整至到]|换成|增[加大]|减少|加上|减去|补到|凑成|降到|提到)/u.exec(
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
// Treat a spoken value qualifier as optional only while matching an
// existing metric. The live resolver must reject two possible headers.
export function numericLabel(s: string) {
  return s.replace(/^(.{2,30}?)(?:的)?(?:数值|数字|这个数|那个数|这一项)$/u, '$1')
}
export function measurementCue(requested: string, name: string) {
  if (!requested || requested.length > 200 || name.length < 2 || name.length > 24) return false
  const cues = requested.split(/\s+/u).flatMap((w) => [w, numericLabel(w)])
  if (cues.includes(name)) return true
  const sound = gridSound(name, false)
  return !!sound && cues.some((w) => w.length === name.length && gridSound(w, false) === sound)
}
