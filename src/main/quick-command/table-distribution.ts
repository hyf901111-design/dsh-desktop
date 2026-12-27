import { officeQuantity } from './office-numbers'

// Lists bind strictly in spoken order. Distinguish one amount per target
// from giving every target the same amount. Neither means "fill a range".
const split = /(?:、|,?(?:以及|还有|和|跟|与)|,)/u
const verb = /(改成|改到|改为|调到|调至|调整为|设为|设成|设置为|加上|增加|减去|减少|减掉)/u
const assign = new RegExp('^(.{3,84}?),?(分别|依次|各自|各|全都|都|统一)' + verb.source + '(.{1,64})$', 'u')
const unsafe =
  /改|增|减|选|公式|别|先不|不动|勿|所有|其它|其他|除外|除了|百分|日期|单元格|时间|格式|[行列][名宽高]|标题|第.{1,4}[行列页]|[a-z]\d/iu

// The speaker can announce ONE measure before an explicit 把/将 clause.
// Keep the intervening words. Both transcripts and the live sheet must
// exclude a longer literal field or record spanning that boundary.
const unsafeTopic = /[把将我你他她看查读念说想别不勿只哪谁先再记算需请听要给让改调的这那令]|^问|赶紧|等等|马上|麻烦|订正|检查|核对|确认|取消/u
const fieldTopic = /^(\p{Script=Han}{2,16}?),?((?:请你?|麻烦你?|帮我|给我|赶紧|马上|快点?|先){0,2}[把将])(?=\p{Script=Han})/u
function announcedField(s:string){
  if(!/[把将]/u.test(s))return
  const m=fieldTopic.exec(s)
  if (!m || unsafeTopic.test(m[1]!) || m[1]!.includes('问')) return
  return m
}

// Keep a spoken physical axis even without a demonstrative. This rule
// is limited to an explicit instruction and two or more full assignments.
const namedAxisLead = /^((?:[嗯哦哎嘿啊],?)?(?:请你?|麻烦你?|帮我|替我|给我|帮忙){0,2}(?:(?:马上|赶紧|现在|快点?)(?=[把将]))?(?:改一下|修改一下|调整一下|改下|修改|改|把|将|给))(\p{Script=Han}{2,20}?)([行列])(?=,?\p{Script=Han})/u
function shortAxis(input:string) {
  if (input.length>132 || !/[行列]/u.test(input)) return
  const lead=namedAxisLead.exec(input)
  if (!lead || /[这那行列]|[把将我你他她看查读念说想别不勿只哪谁先再记算需请听要给让改调的]|核对|确认|假如/u.test(lead[2]!)) return
  if (!/(?:改[成为到]|设[为成]|调到).{1,50}(?:改[成为到]|设[为成]|调到)/u.test(input.slice(lead[0].length))) return
  // 给 may also be part of a longer heading. Require a spoken
  // locative, then keep 给 for the literal check on the live sheet.
  if (lead[1]!.endsWith('给') && !/^,?(?:里面?|中)/u.test(input.slice(lead[0].length))) return
  const field = lead[2]!, axis = lead[3]!
  return {intro: lead[1]!, header: [field + axis, field, axis] as const}
}

export function distributiveEdit(input: string) {
  if (shortAxis(input) || measureFrame(input)) return true
  // A fronted measure may fuse with the first record in speech.
  // Without the other reading's explicit axis, a planner would have
  // to guess the split. This guard alone cannot supply a header.
  if (input.length<=132 && /[把将]\p{Script=Han}{4,38}?(?:改[成为到]|设[为成]|调到)[负零一二三四五六七八九十两百千点\d.-]{1,17}[,、]?\p{Script=Han}{2,20}?(?:改[成为到]|设[为成]|调到)/u
    .test(input.normalize('NFKC').replace(/\s+/gu,'')))return true
  if(input.length<=132&&announcedField(input)&&/(?:改[成为到]|设[为成]|调到).{1,42}(?:改[成为到]|设[为成]|调到)/u.test(input))return true
  return /(?:分别|依次|各自|各|都|统一)(?:改|调|设|加|增|减).{0,5}[负零一二三四五六七八九十百千两\d]/u.test(input) ||
    /(?:[这那](?:一|1)?[行列栏]|[把将]\p{Script=Han}{2,20}(?:里面?|中)).{0,42}(?:改[成为到]|设[为成]|调到).{1,42}(?:改[成为到]|设[为成]|调到)/u.test(input)
}

// A named row with a metric followed by “乙地的改为…” or a metric
// followed by “这一列，甲地改为…，乙地改为…”. Require an explicit scope,
// an action for each amount and complete consumption of the utterance.
// Preserve the qualifier for physical direction and literal-name checks.
const setWord = '(?:改[成为到]|设[为成]|调到)'
const operand = '([负零一二三四五六七八九十两百千点\\d.-]{1,17})'
const label = '(\\p{Script=Han}{2,20}?)'
const setAddress = new RegExp('^' + label + '([这那](?:一|1)?[行列栏])', 'u')
const namedScope = new RegExp('^' + label + '(里面?|中)', 'u')
const firstValue = new RegExp('^的' + label + setWord + operand, 'u')
const spokenField = new RegExp('^' + label + setWord + operand, 'u')
const anotherValue = new RegExp('^' + label + '([这那](?:一|1)?[行列])?(的?)' + setWord + operand, 'u')
const unsafeName = (name: string) => unsafe.test(name) ||
  /的|别|不|勿|还是|或者|取消|再把|接着|然后|再将|同时|其余|改|替换|设置|调到|加上|还有|[这那]一?[行列]|[和与跟]|只[读看查]|核对|读出|看一下|先看|告诉|检查|验证|确认|查询|算了/u.test(name)

// Some speakers announce a field, then give a complete assignment for
// each record. Keep the full wording around the label and each locator:
// contractions and a repeated “那行” can also be part of a literal name.
const topicWithAxis = /^((?:[啊哎嗯]?(?:对了)?|请你?|麻烦你?|帮我)),?(\p{Script=Han}{2,18}?)([这那](?:1|一)?[行列栏块])?([啊呀呢]?),?((?:请你?|麻烦你?|帮我|给我|赶紧|马上|快点?|先){0,2}[把将])(?=\p{Script=Han})/u
// 外销量这一列里的甲地 introduces the field, then the first
// record. Keep 里的/中的 as part of the frame: a longer row or header
// spanning this boundary must still veto the entire edit on the sheet.
const locatedTopic = /^((?:请你?|麻烦你?|帮我|给我|替我)?[把将])(\p{Script=Han}{2,18}?)([这那](?:一|1)?[行列栏])(里面?的|中的)(?=\p{Script=Han})/u
const directTopic = /^((?:请你?|麻烦你?|帮我)?(?:改一下|修改一下|调整一下|修改下|改下))((?:\p{Script=Han}{1,17}?(?:量|数|额|率|价|值|费|款|时长)|库存))(?=,?\p{Script=Han})/u
function measureFrame(input: string) {
  if (input.length > 132 || !/(?:改[成为到]|设[为成]|调到).{1,48}(?:改[成为到]|设[为成]|调到)/u.test(input)) return
  const direct = directTopic.exec(input)
  // A bare measure can also prefix a physical row/column. Keep the
  // spoken axis when the remaining utterance has full assignments.
  if (direct && /^[行列]/u.test(input.slice(direct[0].length)) && shortAxis(input)) return
  const m = direct ?? locatedTopic.exec(input) ?? topicWithAxis.exec(input)
  if (!m || (!direct && !m[3] && !m[4]) || unsafeName(m[2]!) || unsafeTopic.test(m[2]!)) return
  const intro = m[1]!
  const axis = (m[3] ?? '').replace('1','一')
  const link = (m[4] ?? '') + (m[5] ?? '')
  return { head: [m[0],m[2]!,axis || link || intro] as const, frame: { intro, axis, link } }
}

const locatedValue = new RegExp('^' + label + '([这那](?:一|1)?[行列项格])?(的(?:数?值)?)?' + setWord + operand, 'u')

export function groupedValues(words: string, repeatedAxis=false) {
  if (!distributiveEdit(words)) return
  const framed = repeatedAxis ? undefined : measureFrame(words)
  const compact = repeatedAxis || framed ? undefined : shortAxis(words)
  const trimmed = words.replace(framed ? /[!。啊吧呀哈哦嘛]{1,3}$/u : /[!。啊吧呀哈哦]{1,3}$/u,'')
  // A trailing acknowledgement follows the final amount, outside the
  // address. Every clause must still contain a verb, a full amount and
  // a unique record. Never consume a question or the start of a unit.
  const sentence = trimmed.replace(/(?:就好|就行|即可|,?就现在)$/u,'')
  // A recognizer can omit the initial interjection. Consume it only
  // outside an explicit 把/将 clause, never inside a target or amount.
  // A table introducer remains part of the address until the sheet has
  // excluded a longer literal record. A homophone cannot authorize it.
  const lead = !compact && !repeatedAxis && /^(?:请你?|帮我|麻烦你?)?[给把将](?:这张|当前)?表格[里李]/u.exec(sentence)?.[0]
  const body = framed ? sentence : compact ? sentence.slice(compact.intro.length) : lead ? sentence.slice(lead.length) : sentence.replace(/^(?:(?:[嗯啊哎诶哦嘿](?:,?对了?)?|对了)[,。!]?)?(?:(?:我(?:正在|正)?看着表格?呢?|看着表格?呢),?)?(?:请你?|帮我|替我|给我|麻烦你?|帮忙){0,3}(?:赶紧|马上|快点?)?[把将]/u,'')
  const announced = framed?.head ?? (repeatedAxis || body !== sentence ? undefined : announcedField(sentence))
  if (!announced && body === sentence) return
  const axis = announced ? null : compact?.header ?? setAddress.exec(body)
  const header = announced ?? axis ?? namedScope.exec(body)
  if (!header || unsafeName(header[1]!)) return
  const locator = header[2]!.replace('1','一')
  let rest = body.slice(header[0].length)
  const first = axis && !compact ? (repeatedAxis ? spokenField : firstValue).exec(rest) : null
  if (lead && !first) return
  if(repeatedAxis && (!first || first[1]!.startsWith('的')))return
  // Keep the locative attached to the first record until the sheet
  // can disambiguate 中港湾 from 中 + 港湾. A comma here may come
  // from either recognizer and cannot by itself resolve the name.
  if (!first && axis) rest = rest.replace(/^(里面|里|中),(?=\p{Script=Han})/u, '$1')
  if (!axis && !/^,?\p{Script=Han}/u.test(rest)) return
  const groupAxis = first ? 'record' as const : 'measure' as const
  const field = first?.[1] ?? header[1]!
  if (unsafeName(field)) return
  const changes: {target:string;op:'set';amount:number}[] = []
  const references: string[] = []
  const connectors: string[] = []
  function add(record:string, value:string) {
    const amount = officeQuantity(value)
    const target = record + '的' + field
    if (unsafeName(record) || amount === undefined || changes.some(c=>c.target===target)) return false
    changes.push({target,op:'set',amount})
    return true
  }
  if (first) {
    if (!add(header[1]!,first[2]!)) return
    rest = rest.slice(first[0].length)
  }
  while (rest && changes.length < 6) {
    const separator = /^[,、]?((?:然后|接着|再)?[把将]?)/u.exec(rest)!
    if (framed) connectors.push(separator[1]!)
    rest = rest.slice(separator[0].length)
    const item = (framed ? locatedValue : anotherValue).exec(rest)
    if (!item) return
    // A later record may repeat the same axis, keep only 的 or
    // omit both. Keep the actual form for two-reader agreement.
    const suffix = item[2]?.replace('1','一') ?? ''
    if (!framed && ((repeatedAxis && !suffix) || (suffix && (!first || suffix.at(-1) !== locator.at(-1))))) return
    if (first || framed) references.push(suffix + (item[3] ?? ''))
    if (!add(item[1]!,item[4]!)) return
    rest = rest.slice(item[0].length)
  }
  if (!rest && changes.length >= 2) return {changes, locator, groupAxis, ...(compact && {measureLead:compact.intro.replace(/,/gu,'')}),
    ...((first || framed) && {references}), ...(framed && { measureFrame: { ...framed.frame, connectors } }),
    ...(lead && {locationCue:{lead,link:'的',ending:'',verb:''}})}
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
