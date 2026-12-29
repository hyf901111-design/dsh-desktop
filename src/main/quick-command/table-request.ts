import { matrixQuery,numberLimit,quotedHeader,literalHeader,introducedHeader,spokenHeader,namedAxis,namingAxis,type Limit,type MatrixQuery } from './table-constraints'
import { gridExpression, subsetProjection } from './grid-expression'
import { tableInquiry, type Inquiry } from './table-inquiry'
import { distribute, groupedValues, operation } from './table-distribution'
import { cellStyle, type CellStyleRequest } from './table-appearance'
import { spokenGrid } from './spoken-grid'
import { numericAddress, numericSubject, scalarGrouping, scalarIntroduction } from './office-speech'
import { sameLabel } from './interface-sounds'
import { officeQuantity } from './office-numbers'

// This phase does not know any cell address or workbook contents. Keep
// the complete subject for the live resolver; never extract an arbitrary
// substring as a row/column. Do not ask a model to repair an unmatched edit.
type Change = { target: string; op: 'set' | 'add' | 'subtract'; amount: number; limit?:Limit; possibleSuffix?: '增' }
export type TableRequest =
  | CellStyleRequest
  | MatrixQuery
  | Inquiry
  | { kind: 'value' | 'history' | 'sum' | 'ascending' | 'descending'; target: string; population?: 'today' }
  | { kind: 'label'; target: string; value: string; axis?: 'row' | 'column'; qualifier?: string; prefix?: string; wording?: string; heard?: {target:string;prefix:string;place:string} }
  | { kind: 'numbers'; changes: Change[]; unit?: string; protect?: string; distribution?: 'individual'|'shared'
      locator?: string; groupAxis?: 'record'|'measure'; references?: string[]; measureLead?: string; recipient?: true; recordFirst?: true
      joinedMeasure?: {address:string; verb:string}
      measureFrame?: { intro: string; axis: string; link: string; connectors: string[] }
      locationCue?: {lead:string; link:string; ending:string; verb:string; alternate?:string}
      addressedDelta?: {intro: string; qualifier: string; counter?: string; counterBefore?:true; ending?:string}
      observed?: {record:string; measure:string; verb:string; pause:boolean}
      joined?: {intro: string; verb: string} }

const interrupt =
  /别了|先别|别再|说|让我|让你|建议|要求|叫我|同事|要不要|算了|取消|撤|停[下止一]|不是|不对|不必|不许|不想|不要了|等等|等会|如果|要是|可能|以后|未必|暂[停时]|不动了|选择|选中|选区|筛选|汇率|除外|粘贴|复制|删除|提交|发送|付款|转账|导出|保存|打开|切换|输入|插入|创建|新建|启动|图表|作图|做图|生成|折线图|柱状图|工作表|页签|标题|公式栏|当前行|鼠标|光标|刚才|上次|[a-z]{1,3}[1-9]\d*[:：]/iu
const preface = /^(?:最后再?(?=把|将|请|帮我)|顺带(?=把|将)|请你?|麻烦你?|帮我|给我|替我|先|再|那|顺便|另外|接下来|接着|现在|然后|把|将){0,7}/u
const inspect =
  /^(?:(?:我想|能不能)?(?:知道|问一下|查查?|看看?|检查|核对|读|念|确认|报|告诉我|算算?|计算|统计|列出)(?:一?下|出来|给我听)?){1,2}/u
const valid = /^[\p{L}\d·_+.-]{2,52}$/u
const reject =
  /别|不要|先不|不改|勿|按下|点击|调成|改[成到为]|换成|替换|变更|设置|调[整到小低高大]|设[成为]|加上|减掉|写入|执行|重置|清空|交给/u
// Inspect negation on whole words only inside a fully qualified scalar
// address. The resolver still sees both original labels. Never remove
// a stand-alone veto or let this qualify a distribution / second verb.
const segments = new Intl.Segmenter('zh-Hans', { granularity: 'word' })
function checkAddress(address: string) {
  if (!address.includes('别') || !/^[\p{L}\d·_.-]{2,34}的[\p{L}\d·_.-]{2,32}$/u.test(address))
    return address
  return Array.from(segments.segment(address), ({ segment }) =>
    /^(?:[组级种性鉴识差区类派品队部职]别|别[墅针名称院馆])$/u.test(segment) ? segment.replace('别', '〇') : segment,
  ).join('')
}
const readForm =
  /^(.*?)(?:(最近|最后|刚|之前|刚刚)(?:一?次)?(?:有没[有]?|是否)?(?:被|又)?(?:改动|修改|调过|改过)(?:过|了)?|(?:降序|从大到小|从高到低)(?:排(?:序|列)?)?(?:的?结果)?|(?:升序|从小到大|从低到高)(?:排(?:序|列)?)?(?:的?结果)?|(?:总和|合计|总计|加起来|一共)(?:是|有)?(?:多少|几)?|(?:具体)?(?:的?数字|数值|结果)?(?:是|有|等于)?多少|(?:(?:的?具体)?的?数值|是什么数|是多少钱))$/u
// 值 can be the last character of the real heading (净值, 产值,
// 入库数值). Only the live table may resolve a spoken value qualifier.
const numeric =
  /^([\p{L}\d·_+.-]{2,56}?)(改成|改到|改为|修改为|换成|设为|设成|设置为|调至|调到|调整为|改|调大|调高|补到|凑成|凑到|提到|降到|加上|增加|调小|调低|减去|减少|减掉)([负零一二三四五六七八九十两百千点\d.-]{1,17})$/u
const restriction =
  /(?:[,;]?(?:同时|其他的?|但是?|不过)?(?:请)?(?:别|不要)(?:改动?|修改|变动|碰|动)(?:这[一条列]的?)?([\p{L}\d·_.-]{0,36}?)(?:的)?公式)$/u
const rename =
  /^([\p{L}\d·_.-]{2,36}?)(?:的)(?<axis>行名|列名|表头|行标签|列标签|标签|名称)(?:改为|改成|换成|替换成)([「“‘"'])([\p{L}\d·_.-]{1,36})([」”’"'])$/u

// "Leave everything else alone" is a constraint on one closed write.
// Never strip it from an unparsed request, a formula reference, or an
// instruction to cancel. Keep the positive operation for both ASR gates.
function confinedChange(raw: string) {
  if (!raw || raw.length > 132) return
  const normalized = raw.normalize('NFKC')
  if (/[\n\r]|\d\s+\d/u.test(normalized)) return
  const words = normalized.replace(/\s+/gu, '')
  const tail =
    /,?(?:(?:别|不要|不用)(?:改动?|动|变动?|修改|碰)(?:别的|其[他它]|其余)|(?:其[他它]|其余|别的)(?:的|部分|数据|地方|内容)?(?:都)?(?:不|别|不要|不用)(?:改动?|动|变动?|修改|碰))(?:的|部分|数据|地方|内容)?[呀吧啊哦。!]*$/u.exec(
      words,
    )
  if (!tail) return
  const target = words.slice(0, tail.index)
  if (/[勿别不没]|撤销|取消|引用|如果|不要|[?;]|说|讨论|让|等下|算了/u.test(target)) return
  const query = parseTableRequest(target)
  const change = query?.kind === 'numbers' && query.changes.length === 1 && query.changes[0]
  if (change && !change.limit && /^[\p{L}\d·_.-]{2,28}的[\p{L}\d·_.-]{2,28}$/u.test(change.target))
    return { target, query }
}

// Pass only the positive part to generic veto checks. Never remove a
// negation from anything other than this complete typed assignment.
export function tableControl(raw: string) {
  const bounded = confinedChange(raw)
  if (bounded) return bounded.target
  if (!raw.includes('公式') && !raw.includes('不是') && !raw.includes('分别')) return
  const request = tableRequest(raw)
  if (request?.kind === 'value' && raw.includes('不是')) return '查一下当前表格的数值'
  if (request?.kind === 'numbers' && (request.distribution || request.protect !== undefined))
    return raw
      .normalize('NFKC')
      .replace(/\s+/gu, '')
      .replace(/[!。啊吧呀哈哦]+$/u, '')
      .replace(restriction, '')
      .replace(/分别(?=改|设|调|加|增|减)/u, '依次')
}

// A request for help can end at a comma before a fully specified
// rename. Accept 吧 in this boundary slot only with 把 in the other
// reading. Never complete a missing word inside either literal name.
export function courtesyTitle(heard: string, other?: TableRequest) {
  if (other?.kind !== 'label' || !other.wording || heard.length>88 || /[\r\n]/u.test(heard)) return
  const spoken=heard.normalize('NFKC').replace(/ /gu,'').replace(/[!。]$/u,'')
  // Only a parsed, explicit column role can confirm its homophone.
  // Rebuild both full sentences so no name, verb or urgency can differ.
  if (other.axis==='column' && !other.qualifier && other.prefix?.endsWith('列名')) {
    const pointing=/^我?看着(?:这张?|这个)表格?[把将]列名$/u.test(other.prefix)
    const scope=/^(?:请你?|麻烦你?|帮我|给我|替我){0,2}[把将](?:当前|这张?|这个)?表格?[里中]的?列名$/u
    if (pointing || scope.test(other.prefix)) {
      // Only the pause after the table can be omitted. Keep punctuation
      // inside either literal name, and require the same final particle.
      const reading=pointing ? spoken.replace(/^(我?看着(?:这张?|这个)表格?),/u,'$1') : spoken
      for (const verb of ['改成','改为','换成']) {
        const rest=other.target+verb+other.value
        const full=other.prefix+rest
        if (!other.wording.startsWith(full)) continue
        const end=other.wording.slice(full.length)
        if ((!end || (pointing && /^[嘛啊哦呀哈呗吧]$/u.test(end))) &&
            reading===other.prefix.slice(0,-1)+'明'+rest+end) return other
      }
    }
  }
  const corrected=spoken.replace(/^((?:麻烦你?|请你?)?(?:帮我|帮忙))吧,(?=表格[里中])/u,'$1把')
  if (corrected!==spoken && corrected===other.wording && namingAxis.test(corrected)) return other
}

// Only a full second reading of a spoken header rename can witness the
// first. Preserve both literal names, the action, the axis marker and
// every modifier for the live sheet's collision checks.
export function headerWitness(local: string, hosted?: TableRequest) {
  if (hosted?.kind !== 'label' || hosted.axis !== 'column' || !hosted.wording ||
      local.length > 88 || /[\r\n]/u.test(local) || interrupt.test(local)) return
  const match = /^((?:请你?|麻烦你?|帮我|给我|替我){0,2})[把发](表格[里中]的?(\p{Script=Han}{2,26})[这那]一)[列例](的(?:名字|名称)(?:改为|改成|换成)(\p{Script=Han}{2,28}))$/u
    .exec(local.normalize('NFKC').replace(/ /gu,'').replace(/[。!]$/u,''))
  if (match && match[3] === hosted.target && match[5] === hosted.value &&
      match[1] + '把' + match[2] + '列' + match[4] === hosted.wording) return hosted
}

// An interrogative can sound like a demonstrative or a verb. Use a
// closed grammatical slot only to confirm a complete cloud question.
export function rankWitness(input: string) {
  if (!input || input.length > 80) return
  const body = input.normalize('NFKC').replace(/\s+/gu, '')
  const revised = body.replace(/^((?:(?:当前)?表格?[里中上]面?)?)[那拿](?=[一1几些])/u, '$1哪')
  if (revised === body) return
  const candidate = matrixQuery(revised)
  return candidate?.kind === 'which' || candidate?.kind === 'whichMatch' ? candidate : undefined
}

// A table preface can be followed by an instruction or a question.
// Keep the full introducer, both coordinates, any physical axis and
// all qualifiers for independent comparison and live label checks.
function framedDelta(raw:string) {
  if (raw.length>92 || !/表|那就|快|赶紧|[帮替给]我/u.test(raw) || !/[加减+−＋－-]/u.test(raw)) return
  const words=raw.normalize('NFKC')
  if (/[\r\n]|\d\s+\d/u.test(words) || interrupt.test(words)) return
  const text=words.replace(/ /gu,'')
  // An interjection followed by an explicit imperative can carry the
  // same full address as a table preface. Preserve every name boundary.
  const urgent=/^[哎唉诶哦嘿喂啊嗯],?(?:快点?|赶紧|[帮替给]我)[把将]/u.exec(text)?.[0]
  // A courtesy verb before 把 can make 给我把…直接加… look
  // like a longer heading in a generic recipient request. Keep the
  // modifier separate so the live sheet can rule out both readings.
  const directed=/^(?:麻烦你?|请你?)?[帮替给]我[把将]/u.exec(text)?.[0]
  const lead=urgent??directed??/^(?:看(?:这张)?表格?,?[把将]|(?:在?这张?表格?[里中]|我(?:正|在)看(?:这张)?表格?呢),?[把将]?|那就[把将])/u.exec(text)?.[0]
  if (!lead) return
  const match=/^(\p{Script=Han}{2,16}?)([这那](?:一|1)?(?:行|列|条记录|条|项|块))?的(\p{Script=Han}{2,16}?)(再|直接|就)?(加[上个]?|减[去掉个]?|[+−-])([零一二三四五六七八九十两百千\d]{1,9})(个?)(就好|就行|即可)?[吧呀啊呗嘛]?[。!]?$/u.exec(text.slice(lead.length))
  if (!match) return
  const [,row,qualifier='',metric,ending='',verb,digits,counter,finish]=match
  if (directed && ending !== '直接') return
  if ((urgent && !qualifier && !ending) || (verb!.endsWith('个') && (counter || !qualifier))) return
  // Without 把/将 an unaffirmed observation or an arithmetic expression
  // is not an instruction. A marker like 行 names a physical axis.
  if (!/[把将]$/u.test(lead) && !(!lead.startsWith('我') && ending && finish && /减掉|减去|加上/u.test(verb!))) return
  const target=row+'的'+metric, labels=row!+metric!
  if (reject.test(labels)||layoutTarget(target)||
      /[的这那我你他她给替帮请把将想先再就仅只要看查说算加减增行列不未没别已或和吗呢好条项块]|(?<!访)问|之前|刚才|如果|假如|应该|所有|每个|全部|确认|建议|可以|直接|已经|需要|条件|公式|比较|结果|格式|百分|时间|单元格|像素|标题/u.test(labels)) return
  const sign=/^[+−-]$/u.test(verb!)?verb:undefined
  const amount=officeQuantity(digits!)
  if (amount===undefined || amount<=0 || (sign && !/^\d+$/u.test(digits!))) return
  const op=verb==='+'||verb!.startsWith('加')?'add':'subtract'
  const intro=lead.replace(',','')
  const request:TableRequest={kind:'numbers',changes:[{target,amount,op}],
    ...(/[行列]$/u.test(qualifier)&&{locator:qualifier}),
    addressedDelta:{intro,qualifier,ending,...(verb!.endsWith('个') ? {counterBefore:true as const} : counter && {counter})}}
  return {request,sign}
}

// 给 names the recipient of a change. A courtesy phrase before 把
// or an explicit record qualifier can also make the instruction complete.
// Preserve both boundaries for comparison with the actual sheet. Do
// not expand a bare arithmetic expression or a sign into permission.
function recipientDelta(input: string, confirm = false) {
  if (!/[给把将]/u.test(input) || input.length > 80) return
  const normalized = input.normalize('NFKC')
  if (/\d\s+\d|[\r\n]/u.test(normalized)) return
  // Keep the table preface as part of the verified address. The
  // following 把/将 and an explicit verb in one reading are mandatory.
  const text = normalized.replace(/ /gu,'')
    .replace(/^(我(?:看一?下|在看|正看)表格?),(?=[把将])/u,'$1')
  const intro = /^我(?:看一?下|在看|正看)表格?[把将]/u.exec(text)?.[0]
    ?? /^(?:麻烦你?|请你?)?(?:帮忙|赶紧|快点?|马上|立刻)?[把将]/u.exec(text)?.[0]
    ?? (confirm ? /^(?:麻烦你?|请你?)?(?:帮我|替我|给我)[把将]/u.exec(text)?.[0] : undefined)
  const given = /^(?:请你?|麻烦你?|帮我)?给/u.exec(text)?.[0]
  if (!intro && !given) return
  const match=/^(?![你我他她])(\p{Script=Han}{2,18}?)([这那](?:一|1)?(?:项|条记录|行|列))?的(\p{Script=Han}{2,18}?)(加上?|增|减[去掉]?|[+−-])([零一二三四五六七八九十两百千\d]{1,9})(个?)(就好|就行|即可)?[吧啊呀]?[。!]?$/u
    .exec(text.slice((intro ?? given)!.length))
  if (!match) return
  const [,row,qualifier = "",metric,op,digits,counter,ending] = match
  // Only signedAdjustment can reconcile a physical locator with a
  // sign. Ordinary wording keeps its existing path. Preserve the axis
  // and both label boundaries until the current sheet verifies them.
  const physical = /[行列]$/u.test(qualifier)
  if (op === '增' && (!given || intro || qualifier || ending || counter || !/^\d+$/u.test(digits!))) return
  if ((physical || counter) && !(confirm && intro)) return
  if (intro ? !confirm && !qualifier && !/帮忙|赶紧|快|马上|立刻|^我.*表/u.test(intro) : qualifier || ending) return
  // 直接 modifies an explicit 给…加/减 request. Retain it in the
  // address until the live sheet can exclude a longer literal heading.
  const labels = row! + (given ? metric!.replace(/^(.{2,})直接$/u,'$1') : metric!)
  if (intro && (row!.includes('项') || /项(?!目)/u.test(metric!) ||
      /把|将|帮|赶紧|马上|[这那]|条|请|为|求|[行列]|负|直接|分别|或者|改|指令|然后|先|就|若/u.test(labels))) return
  if (interrupt.test(labels) || reject.test(labels) || row!.includes('算') || /(?<![预结])算/u.test(metric!) ||
      /的|再|也|每|都|和|或|第|直接|统计|总和|求和|查|看|读取|加|减|增|公式|如果|不|想|是否|行列|这[行列]|那[行列]|[吗呢]/u.test(labels)) return
  const sign = /[+−-]/u.test(op!) ? op : undefined
  if (sign && !/^\d+$/u.test(digits!)) return
  if (sign && !(confirm && intro)) return { sign }
  const amount = officeQuantity(digits!)
  if (amount === undefined || amount <= 0) return
  const change: Change = { target: row + '的' + metric, op: op === '+' || op === '增' || op!.startsWith('加') ? 'add' : 'subtract', amount,
    ...(op === '增' && {possibleSuffix:'增' as const}) }
  const scope = intro ? {
    ...(physical && { locator: qualifier }),
    addressedDelta: { intro, qualifier, ...(physical && {ending:''}), ...(counter && {counter}) },
  } : {recipient:true as const}
  return { sign, request: { kind: 'numbers', ...scope, changes: [change] } satisfies TableRequest }
}

// The local recognizer may render a spoken verb as punctuation. Keep
// ordinary “把…加/减…” edits on their usual path unless exactly one
// reading is signed. Both must name the complete request independently.
// The table resolver compares the two instructions and the live labels.
export function signedAdjustment(text: string, local?: string): readonly [TableRequest, TableRequest] | undefined {
  if (!local || Math.max(text.length, local.length) > 96 || !/[+−＋－-]/u.test(text + local)) return
  const read = (s: string) => framedDelta(s) ?? recipientDelta(spokenAmount(s) ?? s, true)
  const first = read(text), second = read(local)
  if (!first?.request || !second?.request || !!first.sign === !!second.sign ||
      !('addressedDelta' in first.request) || !('addressedDelta' in second.request)) return
  return [first.request, second.request] as const
}

const compactDigits = (s: string) => s.normalize('NFKC').replace(/ /gu,'').replace(/[!。]$/u,'')
const digitMarker = /[幺壹]/u

// Reconstruct one operand for comparison only. A spoken digit sequence
// never supplies an amount on its own, even when both readers spell it.
function spelledBatch(raw: string) {
  if (raw.length > 132 || !digitMarker.test(raw)) return
  if (/\d\s+\d|[零幺壹一二三四五六七八九]\s+[零幺壹一二三四五六七八九]|[\r\n]/u.test(raw.normalize('NFKC'))) return
  const words = compactDigits(raw)
  const sequence = /(?<=改成|改为|设成|设为|改到|调到)[幺壹一二三四五六七八九][零幺壹一二三四五六七八九]{2,4}(?=$|[,、]?\p{Script=Han})/gu
  const matches = [...words.matchAll(sequence)].filter(m => digitMarker.test(m[0]))
  if (matches.length !== 1) return
  const run = matches[0]!
  const value = [...run[0]].map(c => digitMarker.test(c) ? 1 : '零一二三四五六七八九'.indexOf(c)).join('')
  const expanded = words.slice(0,run.index) + value + words.slice(run.index + run[0].length)
  if (digitMarker.test(expanded)) return
  const plan = tableRequest(expanded)
  if (plan?.kind === 'numbers' && plan.groupAxis === 'measure' && plan.locator && plan.changes.length >= 2)
    return { expanded, plan }
}

export function reviewBatchDigits(text: string) {
  return !!spelledBatch(text)
}

export function digitSequencePair(text: string, local?: string): readonly [TableRequest, TableRequest] | undefined {
  if (!local || Math.max(text.length,local.length) > 132) return
  const first = digitMarker.test(text)
  if (first === digitMarker.test(local)) return
  const spelled = spelledBatch(first ? text : local)
  if (!spelled) return
  const other = first ? local : text
  const joined = (s: string) => s.replace(/[,、](?=\p{Script=Han})/gu,'')
  if (joined(spelled.expanded) !== joined(compactDigits(other))) return
  const ordinary = tableRequest(other)
  if (ordinary?.kind !== 'numbers' || ordinary.groupAxis !== 'measure' || !ordinary.locator) return
  return first ? [spelled.plan,ordinary] : [ordinary,spelled.plan]
}

// The long reading still has to pass the ordinary group resolver.
// The other reader can corroborate a full list of assignments with
// just the measure and first record joined. Retain the exact boundary
// for a second check against the active sheet; never infer an operand.
export function measureWitness(short:string,full:string,plan?:TableRequest): TableRequest | undefined {
  if(plan?.kind!=='numbers'||plan.groupAxis!=='measure'||!plan.measureLead||!/[把将]$/u.test(plan.measureLead)||
     !plan.locator||!/^[行列]$/u.test(plan.locator)||plan.changes.length<2||
     Math.max(short.length,full.length)>132||/[\r\n？?]|\d\s+\d/u.test(short+full))return
  const [place,field]=plan.changes[0]!.target.split('的')
  const match=place&&/^(里面?|中)(\p{Script=Han}{2,18})$/u.exec(place)
  if(!match||!field||!match[2]||/^[里中面]|[行列]/u.test(match[2]))return
  const joint=field+match[2]
  const lead=plan.measureLead+field+plan.locator+place
  const plain=(s:string)=>compactDigits(s).replace(/[,、](?=\p{Script=Han})/gu,'')
  const words=plain(full)
  if(!words.startsWith(lead))return
  const assignments=words.slice(lead.length)
  const verb=/^(?:改[成为到]|设[为成]|调到)/u.exec(assignments)?.[0]
  if(!verb||plain(short)!==plan.measureLead+joint+assignments)return
  return {...plan,joinedMeasure:{address:joint,verb}}
}

export function addressedAccountingMetric(input: string) {
  return /[预结]算/u.test(input) && !!recipientDelta(spokenAmount(input) ?? input)
}

// “看…那行，…加…” needs a separate clause and two readings.
// Other forms need a possessive plus an instruction, not just arithmetic.
// Keep both label seams so that a longer name can veto a change.
function rowDelta(raw: string) {
  if (raw.length > 84 || (!raw.includes('直接') && !raw.startsWith('看')) || !/[行列]/u.test(raw)) return
  const normalized = raw.normalize('NFKC')
  if (/\d\s+\d|[\r\n]/u.test(normalized)) return
  const text = normalized.replace(/ /gu, '')
  const hit = /^(?:[诶哎嗯啊哦],?)?(看(?:下|一下)?|请你?|给我|帮我|替我)?(\p{Script=Han}{2,16}?)([这那](?:一|1)?[行列])(,?)(的?)(\p{Script=Han}{2,16}?)(直接)?(加|减|[+−-])([零一二三四五六七八九十两百千\d]{1,9})(个?)([吧呀啊呗]?)[。!]?$/u.exec(text)
  if (!hit || interrupt.test(text)) return
  const [, lead = '', record, locator, pause, link, measure, emphasis = '', word, quantity, unit, end] = hit
  const topic = lead.startsWith('看')
  // Without 直接 only the exact topic + field + verb + amount is eligible.
  // inquiryOnly still requires a pause and matching plans on both channels.
  if (!emphasis && (lead !== '看' || unit || end)) return
  if (topic ? !!link : !link || (!lead && end !== '吧' && end !== '呗')) return
  const labels = record! + measure!, target = record + '的' + measure
  if (reject.test(labels) || layoutTarget(target) ||
      /[的这那我你他她给替帮请把将想先再就仅只要看查说算加减增行列不未没别已或和吗呢好]|(?<!访)问|之前|刚才|如果|假如|应该|所有|每个|全部|确认|建议|可以|直接|已经|需要|条件|公式|比较|结果|格式|百分|时间|单元格|像素|标题/u.test(labels)) return
  const amount = officeQuantity(quantity!)
  const sign = /^[+−-]$/u.test(word!) ? word : undefined
  if (amount === undefined || amount <= 0 || (sign && !/^\d+$/u.test(quantity!))) return
  const op = word === '+' || word === '加' ? 'add' : 'subtract'
  const plan: TableRequest = {
    kind: 'numbers', locator: locator!, changes: [{ target, op, amount }],
    locationCue: { lead, link: link!, ending: emphasis, verb: (op === 'add' ? '加' : '减') + unit },
  }
  return { plan, pause: !!pause, topic, sign }
}

// A signed quantity can request a second recognition, never a write.
// Keep all operand boundaries intact, including spaces inside digits.
export function directSign(input: string) {
  if (!input || input.length > 110 || !/[+\-−＋－]/u.test(input)) return
  const given = framedDelta(input)?.sign ?? rowDelta(input)?.sign ?? recipientDelta(spokenAmount(input) ?? input,true)?.sign
  if (given) return given
  return /^(?:[嗯啊哎哦],?)?(?:请你?|帮我|替我|给我|麻烦你?)?[把将]\p{Script=Han}{2,36}的\p{Script=Han}{2,30}直接 *([+−-]) *\d{1,9}[吧呀啊]?[。!]?$/u.exec(input.normalize('NFKC').trim())?.[1]
}
export function deltaWitness(input: string, trusted?: TableRequest) {
  if (trusted?.kind !== 'numbers' || trusted.changes.length !== 1 || input.length > 110 ||
      trusted.unit || trusted.protect !== undefined || trusted.distribution) return
  const change = trusted.changes[0]!
  const sign = directSign(input)
  const rowTopic = trusted.locationCue?.lead === '看' && trusted.locator && rowDelta(input)?.topic
  if (!sign || change.op !== (sign === '+' ? 'add' : 'subtract') || change.limit ||
      (!rowTopic && !trusted.recipient && !trusted.addressedDelta && !change.target.endsWith('直接') && trusted.locationCue?.ending !== '直接')) return
  const candidate = tableRequest(input.normalize('NFKC').replace(sign,sign === '+' ? '加' : '减'))
  if (candidate?.kind !== 'numbers' || candidate.recipient !== trusted.recipient || candidate.changes.length !== 1 ||
      candidate.addressedDelta?.intro !== trusted.addressedDelta?.intro ||
      candidate.addressedDelta?.qualifier !== trusted.addressedDelta?.qualifier) return
  const other = candidate.changes[0]!
  if (other.target === change.target && other.op === change.op && other.amount === change.amount)
    return candidate
}

// A second transcript may corroborate an unstressed possessive, never
// supply a number, insert a missing word or override an actual name.
export function possessiveWitness(input: string, trusted?: TableRequest) {
  if (trusted?.kind !== 'numbers' || !input || input.length > 120) return
  const words = input.normalize('NFKC').replace(/\s+/gu, '')
  if (words.includes('的') || words.match(/[地得]/gu)?.length !== 1) return
  const candidate = tableRequest(words.replace(/[地得]/u, '的'))
  if (
    candidate?.kind === 'numbers' &&
    candidate.changes.length === trusted.changes.length &&
    candidate.changes.every((c, i) => c.target === trusted.changes[i]!.target)
  )
    return candidate
}

// Punctuation may disappear on one side of a live stream. A numeric
// value ends a clause only in front of another complete subject, verb
// and quantity. Never split a decimal, a list or an ordinal into cells.
// Both transcripts still need to agree on *every* parsed assignment.
const assignmentEnd =
  /(?:改成|改为|改到|调到|调至|调整为|设为|设成|设置为|增加|加上|减去|减少|减掉)[负零一二三四五六七八九十两百千点\d.-]{1,17}(?=[^\d零一二三四五六七八九十两百千万亿点负.,%-])/gu
function assignments(input: string) {
  const boundary = /,(?:并且|然后|另外|同时|接着|再)?(?:把|将)?/u
  return input
    .replace(/[;、]/gu, ',')
    .split(boundary)
    .flatMap((part) => {
      if (!part.includes('的')) return [part]
      const joined = part.replace(assignmentEnd, '$&,')
      if (joined === part) return [part]
      const pieces = joined.split(boundary)
      // Voice punctuation between two complete assignments is optional.
      // Only the first clause may establish the record. A later bare
      // measure must still resolve to a unique header with that prior
      // record inside the same live sheet. Keep both actions and operands.
      if (
        !pieces.every((s, i) => {
          const match = numeric.exec(s)
          if (!match) return false
          const target = match[1]!
          if (target.includes('的')) return target.split('的').length === 2
          return (
            i > 0 &&
            /^[\p{Script=Han}]{2,20}$/u.test(target) &&
            !/^(?:另一个|但|先|或|第|其他|只|同样|这里|那里|还有|原来|将|把|所有|[那这]一)/u.test(target)
          )
        })
      )
        return [part]
      return pieces
    })
}

// "Read the west aisle's stock" names a single intersection, even
// without a trailing question word. Strip only grammar at the boundary
// between the two slots; never search a sheet for a loose phrase.
function cellReading(compact: string) {
  const start =
    /^(?:查一下|查一查|查查|查下|查|看一下|看一看|看下|看看|核对一下|核对下|确认一下|确认下|报一下|念一下|读一下|读一读|念一念|读下|念下|读|念|告诉我|我想知道)/u
  const end =
    /,?(?:读给我听|念给我听|报给我听|告诉我|报一下|读一下|念一下|查一下|查下|看一眼|看一下|确认一下|报出来|查出来|读出来|念出来|读一读|念一念|报个数)(?:吧|嘛)?[?]?$/u
  if (!start.test(compact) && !end.test(compact)) return
  const target = compact
    .replace(start, '')
    .replace(end, '')
    .replace(/^(?:把|将)/u, '')
  if (
    reject.test(target) ||
    /我|你|他|谁|什么|哪里|多少|哪|怎么|不|没|最[近多少大小高低]|第|刚|明天|今天|昨天|前[后一天]|之前|上次|原来|[这那]些|和|且|以及|或|有无|情况|问题|是否|能否|隐私|账号|口令|密码|变化|改|填|增[长加]|减|相加|加[上个一]|删|求|算|比较|对比|平均|均值|合计|合并|总[和计共]|分别|所有|全部|排序|分析|统计|公式|条件|大于|小于|[高低]于|[读念报]给|是多少|有多少|几[个件家张份]|通过|点击/u.test(
      target,
    )
  )
    return
  const address =
    /^([\p{L}\d·_.-]{2,30}?)的,?(?:现在|目前|当前|眼下)?(?:的)?([\p{L}\d·_.-]{2,28}?)(?:的)?(?:数值|数字)?$/u.exec(
      target,
    )
  if (!address || address[1]!.includes('的') || address[2]!.includes('的')) return
  return address[1] + '的' + address[2]
}
// A short read verb can be lost to a homophone. Only the other path
// having already parsed a cell read can supply that verb. Reparse the
// whole address and leave every noun, qualifier and numeral untouched.
export function readWitness(raw: string, other?: TableRequest) {
  if (other?.kind !== 'value' || !other.target.includes('的') || raw.length > 132) return
  const words = raw.normalize('NFKC').replace(/[ \t]/gu, '')
  const at = preface.exec(words)?.[0].length ?? 0
  const verb = ['读', '念', '查'].find((v) => sameLabel(v, words[at] ?? ''))
  if (!verb || verb === words[at]) return
  const request = tableRequest(words.slice(0, at) + verb + words.slice(at + 1))
  if (request?.kind === 'value' && request.target.includes('的')) return request
}
// Only trim an interjection or a request ending outside a single
// imperative with a scalar. Preserve the verb, the quantity (including
// spaces between digits as a veto), the full address and all qualifiers.
function spokenAmount(input: string) {
  if (!/[把将给]/u.test(input) || input.length > 96) return
  const normalized = input.normalize('NFKC')
  if (/[\r\n]|\d\s+\d/u.test(normalized)) return
  const original = normalized.replace(/ /gu,'')
  const words = original
    .replace(/^((?:请你?|麻烦你?)?帮忙)[。!,](?=[把将])/u,'$1')
  const match = /^(?:[嗯啊哎诶唉嘿哦],?)?((?:请你?|麻烦你?)?(?:帮我|替我|给我|帮忙|赶紧|快点?|马上|立刻|劳驾)?[把将给]\p{Script=Han}{4,48}?(?:改[成为到]|设[成为]|调到|换成|增加|减少|加上?|减去?|减掉|[+−-])[零一二三四五六七八九十两百千\d]{1,9})(?:就好|就行|即可)?[嘛呗啦啊呀吧哦]?[。!]?$/u.exec(words)
  if (!match || match[1] === original.replace(/[。!啊呀吧哦]+$/u,'')) return
  return match[1]
}

// “看 … 那行，把 … 改成 …” names a row before issuing a command.
// The introduction is part of the address, not a generic permission
// to edit on “看”. Keep every word until the second reading agrees and
// the live sheet excludes longer names and the opposite orientation.
export function topicAssignment(raw: string) {
  const change = rowDelta(raw)
  if (change?.topic) return change
  return topicSet(raw)
}

function topicSet(raw: string) {
  if (raw.length > 84 || !raw.includes('看') || (!/(?:行|列|格子)/u.test(raw) && !raw.startsWith('我看一下')) ||
      /[\r\n]|\d\s+\d/u.test(raw.normalize('NFKC'))) return
  const s = raw.normalize('NFKC').replace(/\s+/gu, '').replace(/[。!]$/u, '')
  if (interrupt.test(s)) return
  // An introduction can scope several assignments. "看表格" alone
  // is never a write. The first row must name the measure and every
  // later row must repeat the same physical axis and its own amount.
  // 看表呢 + 把 can also introduce a scoped possessive. Keep the
  // particle, qualifier and all later references in both readings.
  const batch=/^(看(?:这张)?表格?呢?|我看一下(?:这张)?表格?)(,?)([把将])(?=\p{Script=Han})/u.exec(s)
  if(batch){
    const text=s.slice(batch[1]!.length+batch[2]!.length)
    const framed=batch[1]!.endsWith('呢')
    // A first-person aside can precede an explicit batch of edits.
    // Keep the possessive and a locator or 的 for each following row.
    // Unlike the 呢 frame it must have an audible clause break on at
    // least one transcript. inquiryOnly checks that before any edit.
    const aside=batch[1]!.startsWith('我看一下')
    const grouped=groupedValues(text,!framed&&!aside)
    if(grouped?.groupAxis==='record'){
      if (aside && (!grouped.references?.every(Boolean) || !/[行列]$/u.test(grouped.locator))) return
      const plan:TableRequest={kind:'numbers',...grouped,
        locationCue:{lead:batch[1]!+batch[3]!,link:framed||aside?'的':'',ending:'',verb:''}}
      return {plan,pause:!!batch[2],framed}
    }
  }
  const end = /(改成|改为|设为|调到)([零一二三四五六七八九十两百千\d]{1,9})$/u.exec(s)
  if (!end) return
  const amount = officeQuantity(end[2]!)
  if (amount === undefined) return
  const verb = end[1]!
  const start = s.slice(0,end.index)
  const safe = (label: string) => !reject.test(label) &&
    !/[看查读说想我你他她让把将哪谁吗呢没别勿不的这那改加减调给和或与各第再]|(?<!访)问|如果|已经|是否|时候|之前|之后|以前|准备|怎么|应该|多少|确认|建议|然后|需要|全部|所有|表格|单元格|条件|格式|公式|标题|行高|列宽|字号|日期|时间|百分|像素|还是|可能/u.test(label)
  // A completed 看表呢 + 把/将 can address one intersection, too.
  // Preserve each seam, including a missing 的. The final device plan
  // must still match both the last partial and the hosted plan. The
  // sheet resolver checks orientation, exact labels and longer names.
  if (batch?.[1]?.endsWith('呢')) {
    const address = /^(\p{Script=Han}{2,16}?)([这那](?:一|1)?[行列])(的?)(\p{Script=Han}{2,16})$/u.exec(start.slice(batch[0].length))
    if (!address) return
    const [, record, locator, link, measure] = address
    const target = record + '的' + measure
    if (!safe(record!) || !safe(measure!) || layoutTarget(target) ||
        /[行列请要先只未已]|核对|核实|确认|检查|是不是|原来|后面|假如|其他|每个|一起|本来|同时|合计|总计|保留/u.test(target)) return
    const plan:TableRequest = {kind:'numbers',locator,
      locationCue:{lead:batch[1]+batch[3]!,link:link!,ending:'',verb},
      changes:[{target,op:'set',amount}]}
    return {plan,pause:!!batch[2],framed:true}
  }
  // When 的 is swallowed after the name, preserve the whole address.
  // Only joinedCell can split it against the current row and column labels.
  const joined = /^(我看一下)(\p{Script=Han}{4,28})(,?)$/u.exec(start)
  if (joined && safe(joined[2]!) && !/行|列|宽|高|上次|刚才|原来|前面|好像|究竟|到底|真的|预计|计划|核对|核实|后面/u.test(joined[2]!)) {
    const plan: TableRequest = {kind:'numbers',joined:{intro:joined[1]!,verb},
      changes:[{target:joined[2]!,op:'set',amount}]}
    return {plan,pause:!!joined[3]}
  }
  const row = /^((?:我)?看(?:看|下|一下)?(?:(?:这张)?表格?[里中])?)(\p{Script=Han}{2,16}?)([这那](?:一|1)?[行列])(,?)((?:请你?|麻烦你?|给我|帮我|替我)?[把将])(\p{Script=Han}{2,16})$/u.exec(start)
  if (row) {
    const [,lead,record,locator,pause,link,measure] = row
    const target = record + '的' + measure
    if (!safe(record!) || !safe(measure!) || layoutTarget(target)) return
    const plan: TableRequest = {kind:'numbers',locator:locator!,
      locationCue:{lead:lead!,link:link!,ending:'',verb},changes:[{target,op:'set',amount}]}
    return {plan, pause:!!pause}
  }
  // A single cell, explicitly named in the sheet. Never guess how a
  // concatenated label splits: joinedCell checks both live dimensions.
  const cell = /^(看(?:看|一下|下)?(?:这张)?表格?[里中])(\p{Script=Han}{4,30}?)([这那]一?个格子)(,?)$/u.exec(start)
  if (!cell || !safe(cell[2]!) || /[行列宽高]/u.test(cell[2]!)) return
  const plan: TableRequest = {kind:'numbers',joined:{intro:cell[1]!,verb:cell[3]! + verb},
    changes:[{target:cell[2]!,op:'set',amount}]}
  return {plan, pause:!!cell[4]}
}

export function tableRequest(input: string): TableRequest | undefined {
  if (!input || input.length > 132) return
  // The pause can follow the speaker's aside, not only the field name.
  // Accept one clause boundary here and no punctuation inside a coordinate
  // or a number. An observation still needs both complete recordings and
  // two exact, unambiguous names on the active sheet in alignTableNames.
  if (/^我看一下[，,。]/u.test(input)) {
    const phrase=input.normalize('NFKC').trim()
    if (/^我看一下[,。]\s*\p{Script=Han}{2,14}的\p{Script=Han}{2,14}?(?:改[成为到]|调到|设为)\s*[零一二三四五六七八九十两百千\d]{1,9}[!。]?$/u.test(phrase)&&
        !/[\r\n]|已经|上次|刚才|原来|前面|好像|究竟|到底|真的|应该|是否|是不是|有没有|之前|预计|计划|说|帮忙|核对|查|检查|想|建议|看看|后面|然后/u.test(phrase)) {
      const plan=parseTableRequest(phrase.replace(/^我看一下[,。]/u,'我看一下'))
      if(plan?.kind==='numbers'&&plan.observed&&!plan.observed.pause)
        return {...plan,observed:{...plan.observed,pause:true}}
    }
  }
  const framed=framedDelta(input)
  if(framed)return framed.sign ? undefined : framed.request
  const direct = rowDelta(input)
  if (direct) return direct.sign ? undefined : direct.plan
  const topic = topicSet(input)
  if (topic) return topic.plan
  const spoken = spokenAmount(input)
  if (spoken) {
    // A fully addressed invocation can carry an interjection in the
    // record prefix. Prefer that evidence to the shortened form.
    if (/^[嗯啊哎诶唉嘿哦喂]/u.test(input) && /[这那](?:一|1)?[行列个条项]/u.test(input)) {
      const full = parseTableRequest(input)
      if (full?.kind === 'numbers' && full.locationCue) return full
    }
    const plan = parseTableRequest(spoken)
    if (plan?.kind === 'numbers' && plan.changes.length === 1 &&
        !plan.distribution && !plan.changes[0]!.limit && numericAddress(plan.changes[0]!.target)) return plan
  }
  // Segmentation can insert full stops between spoken words. A recovered
  // utterance can only become a typed lookup, never an assignment. Keep
  // numeric boundaries, alternatives, interrupted and reported speech out.
  if (
    /(?:多少|几个|哪[个些]|总和|合计|平均|各自|分别)/u.test(input) &&
    !/[\n\r“”「」"]|改|写|按下|执行|说|撤|取消|发给|删|打开|算了|别动|[零一二三四五六七八九十两百千万\d]\s*。\s*[零一二三四五六七八九十两百千万\d]/u.test(
      input,
    )
  ) {
    const joined = input
      .replace(/(?<=[\p{Script=Han}\d])。\s*(?=[\p{Script=Han}\d])/gu, '')
      .replace(/^(?:那|先|帮我)?现在[,，]?(?=(?:算|统计|查|核对|看看))/u, '')
    if (joined !== input) {
      const question = parseTableRequest(joined)
      if (question && (question.kind === 'inquiry' || question.kind === 'value' || question.kind === 'sum'))
        return question
    }
  }
  return confinedChange(input)?.query ?? parseTableRequest(input)
}

// Both recognizers must supply one explicit replacement, including its
// entire compact subject. Only the active matrix can supply the boundary
// between two literal names. Never infer it from a number or a bare label.
function joinedAssignment(words: string): TableRequest | undefined {
  // Acknowledgements can sound like part of a row name. Preserve all
  // words, including 把/将 and the explicit possessive, until both readings
  // agree and the current sheet can exclude a longer literal label.
  const acknowledged = /^((?:好[的嘞呀啊]?|行吧|来吧),?(?:请你?|帮我|给我|替我|麻烦你?)?[把将])(\p{Script=Han}{2,17}的\p{Script=Han}{2,17}?)(改成|改为|改到|调到|设置为|设为|设成|换成)([零一二三四五六七八九十两百千\d]{1,9})(?:吧|呀|啊|呗)?[!。]?$/u.exec(words)
  // A leading edit verb can be separated from 为/成/到 by the whole
  // address. Keep the connector and optional value suffix as evidence:
  // joinedCell must exclude literal headers that include the suffix.
  const fronted = /^((?:请你?|麻烦你?|帮我|替我|给我)?(?:改|修改|调整)(?:一下|下)?,?)(\p{Script=Han}{4,36}?)((?:的(?:数值|数字|值))?[为成到])([零一二三四五六七八九十两百千\d]{1,9})[吧呀啊呗嘛]?[!。]?$/u.exec(words)
  const match = acknowledged ?? fronted ?? /^((?:请你?|麻烦你?|帮我|给我|替我)?[把将])(\p{Script=Han}{4,36}?)(改成|改为|改到|调到|设为|换成)([零一二三四五六七八九十两百千\d]{1,9})(?:吧|呀|啊|呗)?[!。]?$/u.exec(words)
  if (!match) return
  const [,lead,spoken,verb,digits] = match
  const intro = lead!.replace(',','')
  if (fronted && (spoken!.split('的').some(name => name.length < 2) ||
      /还是|同时|公式|比例|已经/u.test(spoken!))) return
  const target = acknowledged || fronted ? spoken!.replace('的','') : spoken!
  if (reject.test(target)) return
  // Explicit locators such as 那条记录中 belong to the existing
  // addressed parser, even when the speaker omitted the possessive.
  if (/[的不别哪这那我你他她看查算先再都每各和或把将改为给行列加减宽高]|(?<!阅)读|如何|怎么|是否|假如|可能|之前|全[部体]|所有|另外|以及|需要|能否|可否|条件|字号|格式/u.test(target!)) return
  // A literal name can start with a numeral. Only accept this boundary
  // with an explicit possessive, never a position or a second amount.
  if (/[零一二三四五六七八九十两百千]/u.test(target!) &&
      !(fronted && /^[一二三四五六七八九十](?![个年月日号条项张批次零一二三四五六七八九十两百千])[^的]+的[^的]+$/u.test(spoken!) &&
        !/[零一二三四五六七八九十两百千]/u.test(spoken!.slice(1)))) return
  const amount = officeQuantity(digits!)
  if (amount === undefined) return
  return {kind:'numbers', joined:{intro,verb:verb!}, changes:[{target:spoken!,op:'set',amount}]}
}

// Width or height inside a value field is ambiguous with formatting.
// A single 高/宽 inside a fully addressed record (高新、宽城) is not.
function layoutTarget(target: string) {
  if (!/[宽高]/u.test(target)) return false
  const cell = numericAddress(target)
  return !cell || /[宽高]/u.test(cell[1]) || /[宽高]度|列宽|行高|字号|像素|卡片|图层/u.test(cell[0])
}

// In “把…那行库存改为…” the missing 的 has to be inferred. Keep the
// demonstrative through both readings and defer all name resolution to
// the current sheet. Only a single explicit assignment can use this form.
function locatedAssignment(words: string): TableRequest | undefined {
  // In a record-first assignment the final 吧 addresses the listener.
  // Preserve the interjection and 就/直接, which can belong to a longer
  // record or heading. Physical 行/列 still has to fit the live grid.
  const polite=/^([嗯啊哎哦唉],?)?(\p{Script=Han}{2,18}?)([这那](?:一|1)?[行列条项])的(\p{Script=Han}{2,18}?)(就|直接)(改成|改到|改为|设为|调到)([零一二三四五六七八九十两百千\d]{1,9})吧[!。]?$/u.exec(words)
  if(polite){
    const [,lead,row,locator,field,modifier,verb,digits]=polite
    const target=row+'的'+field
    const amount=officeQuantity(digits!)
    if(amount===undefined||reject.test(target)||layoutTarget(target)||
       /[不别没只未再先我你他她查这那把将让哪谁看加减改或与和就给第想要请]|(?<!访)问|应该|直接|以前|建议|所有|每个|其他|是不是|表格|一起|原来|数据|刚刚|之前|以后|另外|然后|假如|怎么|已|条件|日期|时间|格式|标题|行高|列宽/u.test(row!+field!)||
       (row!+field!).includes('的'))return
    return {kind:'numbers',recordFirst:true,locator,
      locationCue:{lead:(lead??'').replace(',',''),link:'的',ending:'',verb:modifier!+verb!},
      changes:[{target,op:'set',amount}]}
  }

  // A description of the speaker's current view is different from an
  // instruction to inspect. Keep it through both readings and require
  // an explicit 把/将, a demonstrative and one named intersection.
  const frame = /^(?:我(?:正在|正)?看着表格?呢?|看着表格?呢|我正在?看表格?呢|我?(?:正在?|在)(?:改|修改|填|编辑)表格?呢?),?/u.exec(words)?.[0] ?? ''
  const request = words.slice(frame.length)
  const command = /^(?:[嗯啊哎唉哦嘿喂],?|[啊哦哎嗯]对[!,]?)?(?:请(?:你|帮忙|帮我)?|帮我|帮忙|替我|给我|麻烦(?:你|帮忙|帮我)?)?(?:赶紧|马上|快点?|现在)?[把将]/u.exec(request)
  const front = !command && /^(?:请你?|麻烦你?|帮我|给我|替我)?(?:修改|改|调整)(?:一下|下)?/u.exec(request)
  const action = command || front || undefined
  if (frame && !command) return
  // A record-first instruction must end with a request and retain the
  // same construction in both readings. Never strip a conversational
  // prefix to invent a record or interpret a bare statement as an edit.
  const body = request.slice(action?.[0].length ?? 0)
  const match = /^(\p{Script=Han}{2,24}?)([这那](?:一|1)?(?:[个行列项]|条(?:记录)?)|的[这那](?:一|1)?个|[这那]边)(,?)(条目(?:(?:里面?|中)的?|的)|的?)(\p{Script=Han}{2,24}?)(的(?:数值|数字|值))?((?:直接|我想要?|我要|请你|帮我|给我)?(?:改[成为到]|设[成为]|调到|换成)|[为成到])([负零一二三四五六七八九十两百千点\d.-]{1,17})[!。啊吧呀哈哦]{0,3}$/u.exec(body.replace(/吧,?快点儿?([!。]?)$/u,'吧$1'))
  if (!match) return
  const [,record,locator,pause,link,measure,ending='',verb,value] = match
  // “西区那行，库存我想改成…” has an explicit request at the
  // intersection. Preserve it as part of the verb in BOTH readings.
  // No inferred intent from a bare number or a wish to inspect a row.
  const spoken = /^(?:我想要?|我要|请你|帮我|给我)/u.test(verb!)
  if (spoken) {
    if (action || !/[行列]$/u.test(locator!) || (pause && link) || ending ||
        /本来|原本|打算|希望|只是|能不能|明天|一会|等下|万一|考虑|[让若拟]/u.test(body)) return
  } else if (pause || (!action && !/吧(?:,?快点儿?)?[!。]?$/u.test(body))) return
  if (!action && /我|你|他|她|谁|想|问|看|检查|确认|应该|需要|是不是|会不会|能否|可以|查|计划|建议|假如|听|据|似乎|大概|要不|怎么|之前|已经|原来|听说/u.test(record! + measure!)) return
  // Keep the entire introduction and the second half of a split
  // verb until the resolver has ruled out a longer literal name.
  const direct = verb!.startsWith('直接')
  const affirm = /^[啊哦哎嗯]对/u.test(request)
  if (affirm && (!command || !/[行列]$/u.test(locator!) || frame)) return
  if (Boolean(front) !== (verb!.length === 1) || (direct || ending) && !action) return
  // Keep both sides of a conversational locator in the evidence.
  // The active sheet must exclude longer names on either boundary.
  const entry = link!.startsWith('条目')
  const determiner = locator!.startsWith('的')
  if ((entry && !locator!.endsWith('个')) || (determiner && link) || ((entry || determiner) && !action)) return
  // In “那条记录里 / 中” the preposition belongs to the record,
  // even without 的. Let numericAddress preserve both possible labels
  // for comparison instead of attaching 里 to the column name.
  if (locator!.endsWith('条记录') && !link && /^[里中]/u.test(measure!)) return
  // A colloquial place marker is allowed only inside a single,
  // explicitly directed row/field assignment. Keep a framed possessive
  // in the cue so the workbook checks both the lead and the full name.
  // Plain possessives still use the ordinary literal name resolver.
  const place = locator!.endsWith('边')
  if (place && (!action || pause || (frame ? link!=='的' : !!link) ||
      /这|那|边$|附近|地区|同事|大家|部门|所有/u.test(record!))) return
  const extended = place || affirm || spoken || frame || ending || direct || front || entry || determiner ||
    /^(?:喂|嘿)|帮忙|请帮我|麻烦帮我/u.test(action?.[0] ?? '')
  // A generic record qualifier carries no physical orientation. Leave
  // plain possessives and possible literal names to their usual path.
  if (/(?:项|条|条记录)$/u.test(locator!) && (!command || !(direct || frame || ending))) return
  // Ordinary possessives retain their existing literal resolution.
  if (link && !extended) return
  const subject = record! + locator!.replace(/^的/u,'') + measure!
  if (extended && /看|查|核对|确认|读出|告诉|建议|他说|想要|会不会|是否|怎么|只要|先别|不做|[这那]样|上次|如果|或者|直接|应该|已经|[把将改想给让我你他她谁没要]|别人|每个|所有|再说|之前|还是|然后/u.test(subject))
    return
  // In a two-character record like 和田 or 仁和, 和 cannot join
  // two names. The locator still requires a single exact live label,
  // agreement on both readings and no homophones in the table.
  if (record!.includes('和') && (!command || !/^(?:和[^和]|[^和]和)$/u.test(record!))) return
  if (reject.test(subject) || layoutTarget(record+'的'+measure) || measure!.includes('和') ||
      /的|别|不|勿|第|[这那](?:一|1)?[个行列].*[这那](?:一|1)?[个行列]|[加减]|公式|单元格|字号|像素|百分|时间|日期|保留|列[名宽]|行[名高]|格式|条件|再把|然后|同时|分别|或者/u.test(subject)) return
  const amount = officeQuantity(value!)
  if (amount === undefined) return
  const locationCue = spoken || (action && extended)
    ? {lead:(frame + (action?.[0] ?? '')).replace(/[!,]/gu,''),link:link!,ending,verb:verb!} : undefined
  return {kind:'numbers',locator,...(locationCue && {locationCue}),...(!action && {recordFirst:true as const}),
    changes:[{target:record+'的'+measure,op:'set',amount}]}
}

// A single imperative can contain a preamble, a polite request and an
// urgency cue in either order. Retain the full lead, separator and verb
// through both recognizers and check them against the live matrix. A
// plain arithmetic expression or an invitation to inspect is never enough.
function directedCell(words: string): TableRequest | undefined {
  if (words.length > 88 || !/(?:[把将]|^帮我)/u.test(words) || /条记录[里中]|直接(?:加|减|改|调整|设)/u.test(words)) return
  const context = /^(?:我看(?:下|看|一下)表格,?(?=[把将])|(?:我看着(?:这张)?表格?呢?|我刚核实了|我对过了|在?(?:这张)?表格?里),?)/u.exec(words)?.[0] ?? ''
  const rest = words.slice(context.length)
  const opening = /^(?:啊,?对[了啦]?|哎呀|那个|[嗯啊哎唉哦喂嘿呃嗨好])[,。!]?/u.exec(rest)?.[0] ?? ''
  const prefix = rest.slice(opening.length)
  const polite = /^(?:麻烦(?:你|帮忙|帮我)?|请(?:你|帮我|帮忙)?|帮我|帮忙|给我|替我|劳驾)/u
  const before = polite.exec(prefix)?.[0] ?? ''
  const speed = /^(?:现在就?|赶紧|赶快|快点?|马上|立刻|直接)/u.exec(prefix.slice(before.length))?.[0] ?? ''
  const after = !before && speed ? polite.exec(prefix.slice(speed.length))?.[0] ?? '' : ''
  const body = prefix.slice(before.length + speed.length + after.length)
  const imperative = /^[把将]/u.test(body)
  if (!imperative && !words.startsWith('帮我')) return
  const lead = words.slice(0, words.length - body.length + Number(imperative)).replace(/[,。!]/gu, '')
  const command = /^(\p{Script=Han}{4,44}?)(改成|改到|改为|换成|设成|设为|调到|调整为|设置为|增加|加上?|减少|减[去掉]?)([零一二三四五六七八九十两百千\d]{1,9})([吧呀啊哈哦呗嘛]?)[!。]?$/u.exec(body.slice(Number(imperative)))
  if (!command) return
  const [, address, verb, value, particle] = command
  const mark = /[这那](?:一|1)?(?:行|列|项|份|条(?:记录)?)/u.exec(address!)
  const unsafe = /[看查说想我你他她让把将哪谁吗呢没别勿不改加减给和或与各第再算]|(?<!阅)读|调(?![入拨出])|(?<!访)问|如果|已经|是否|时候|之前|之后|以前|准备|怎么|应该|多少|确认|建议|然后|需要|全部|所有|表格|单元格|条件|格式|公式|标题|行高|列宽|字号|日期|时间|百分|像素|还是|可能/u
  const target = mark ? address!.replace(mark[0], '的').replace('的的', '的') : address!
  const parts = target.split('的')
  if (parts.length > 2 || parts.some(s => s.length < 2 || s.length > 22 || /[这那行列]/u.test(s)) ||
      unsafe.test(target) || reject.test(target) || layoutTarget(target)) return
  const amount = officeQuantity(value!)
  const op = /^[加增]/u.test(verb!) ? 'add' : /^减/u.test(verb!) ? 'subtract' : 'set'
  if (amount === undefined || (op !== 'set' && amount <= 0)) return
  // Keep ordinary constructions on their existing path (including
  // reciprocal pronunciation checks and exact names containing 的).
  if (!imperative && (op === 'set' || !mark && verb!.length === 1)) return
  const extended = context || opening || speed || /帮忙|劳驾|请帮我/u.test(lead) || !imperative || /[呗嘛]/u.test(particle!)
  // “这份余量” and “那一项领用量” can omit 的. Only an explicit
  // single-cell imperative may supply the link. Keep the whole marker
  // and introduction in both readings for the live name check.
  const item = mark && /[份项]$/u.test(mark[0]) && imperative && op === 'set'
  if (mark?.[0].endsWith('份') && (!item || /文件|文档|表单|报表|资料|材料|记录|合同|附件|副本|全部|一起|所有|其余|[两多每]/u.test(target))) return
  if (!extended && !item && !mark?.[0].includes('条') && !(op !== 'set' && (mark || parts.length === 1))) return
  if (mark && (mark.index < 2 || parts.length !== 2 || parts[0]!.length !== mark.index)) return
  const changes = [{target, op, amount, ...(verb === '增加' && { possibleSuffix: '增' as const })}] satisfies Change[]
  if (mark) {
    const link = address![mark.index + mark[0].length] === '的' ? '的' : ''
    if (parts[0] + mark[0] + link + parts[1] !== address) return
    return { kind:'numbers', changes, locator:mark[0], locationCue:{lead,link,ending:'',verb:verb!} }
  }
  if (/[宽高]/u.test(target)) return
  return { kind:'numbers', changes, joined:{intro:lead,verb:verb!} }
}

function parseTableRequest(input: string): TableRequest | undefined {
  if (!input || input.length > 132) return
  const raw = input.normalize('NFKC').trim()
  if (/[\r\n]|\d\s+\d/u.test(raw)) return
  const words = scalarGrouping(raw.replace(/\s+/gu, ''))
    .replace(/^[嗯啊哎哦],?(?=(?:请你?|帮我|替我|给我|麻烦你?)?[把将].{2,36}的.{2,32}(?:加|减|改[成为]|设[成为])[\d零一二三四五六七八九十两百千])/u,'')
  // Resolve a corrected lookup only. An interrupted action or anything
  // qualified with a second verb remains subject to the normal stop gate.
  const correction =
    /^(?:等下,?)?(?:(?:刚才|刚刚)?(?:要|想|我想)?(?:查|核对|读)(?:一下)?的是)([\p{L}\d·_.]{2,26}的[\p{L}\d·_.]{2,26}),?不是([\p{L}\d·_.]{2,26}?)的?[。!]?$/u.exec(
      words,
    )
  if (correction) {
    const subjects = correction[1]! + correction[2]!
    if (
      interrupt.test(subjects) ||
      reject.test(subjects) ||
      /不|改|动|然后|换|确认|就|再|抄|才|让|写|要|算|做|叫|退回|查|等|帮|给|停|加上|调整|减|增|按|调|填|拉/u.test(
        subjects,
      ) ||
      correction[1]!.includes(correction[2]!)
    )
      return
    return { kind: 'value', target: correction[1]! }
  }
  // A rejected rename followed by formatting or a number cannot be
  // reinterpreted as an edit with a longer, fictitious address.
  const framedTitle=spokenHeader(words)
  if (framedTitle) return interrupt.test(words) ? undefined : framedTitle
  if (namingAxis.test(words)) return interrupt.test(words) ? undefined : namedAxis(words)
  const formatting=cellStyle(words)
  if(formatting)return formatting
  const filtered=subsetProjection(words)
  if(filtered)return filtered
  const reduced=tableInquiry(words)
  const expression=gridExpression(words)
  if(expression)return expression
  const inquiry = reduced?.selection.by==='predicate'&&reduced.selection.category ? reduced : spokenGrid(words) ?? reduced
  if (inquiry) return inquiry
  const readMatrix=matrixQuery(words)
  if(readMatrix)return readMatrix
  if (interrupt.test(words)) return
  const joined = joinedAssignment(words)
  if (joined) return joined
  const delta = recipientDelta(words)
  if (delta) return delta.request
  const located=locatedAssignment(words)
  if(located)return located
  const directed = directedCell(scalarGrouping(raw.replace(/\s+/gu, '')))
  if (directed) return directed
  const header=quotedHeader(input)
  if(header)return header
  const whole = words.replace(/,?(?:[!。啊吧呀哈哦]+)$/u, '')
  const introduction = scalarIntroduction(whole)
  const compact = introduction ? whole : whole.replace(preface, '')
  // "…现在的用量" and "…的用量现在是多少" both address the
  // present snapshot. Limit tense markers to a single read intersection.
  const readingText = compact
    .replace(/^([^的,]{2,42}?)(?:目前|现在|眼下)的(?=[^的,]{2,38}$)/u, '$1的')
    .replace(/^([^的,]{2,40}的[^的,]{2,30}?)(?:目前|现在|眼下)(?=(?:是|有)?多少)/u, '$1')
  const query = readingText
    .replace(inspect, '')
    .replace(/[?]+$/u, '')
    .replace(/(?<=多少|几|数值|数字)(?:了|啦|呀|啊|哈|哇|嘛|来着)$/u,'')
    .replace(/(?:有吗|了吗|来着|吗|呢|呗)$/u, '')
  const reading = readForm.exec(query)
  if (!reading) {
    const intersection = cellReading(readingText)
    if (intersection) return { kind: 'value', target: intersection }
  }
  if (reading) {
    const end = query.slice(reading[1]!.length)
    const target = reading[1]!.replace(/的$/u, '')
    if (reject.test(checkAddress(target)) || !valid.test(target)) return
    if (reading[2]) return { kind: 'history', target }
    if (/降序|升序|从[高低大小]到/u.test(end)) {
      // A request to sort the sheet itself is not a question about rank.
      if (!/结果|告诉我|看|查|列出|读|报|吗|\?/u.test(compact)) return
      return { kind: /降序|从[高大]到/u.test(end) ? 'descending' : 'ascending', target }
    }
    if (/总和|合计|总计|加起来|一共/u.test(end))
      return { kind: 'sum', target, ...(target.startsWith('今天') && { population: 'today' as const }) }
    if (
      !target.includes('的') ||
      target.length < 5 ||
      /现在|我[们的]|是不是|你的|谁的|觉得|天气|温度|明天|昨天/u.test(target)
    )
      return
    return { kind: 'value', target }
  }
  // A first-person aside can introduce one explicit, fully named edit.
  // Never drop 看 from an instruction to inspect or from a general edit.
  const aside = /^我(?:看看|看下|看一下|正?看着)(?:这张)?表格?,?/u
  const pointed = words.replace(aside, '')
  const asking = /[?？吗么]|试试|可以|如何|会不会|想要|想把|看下|打算|先不|我想|不做|能否|只读|想问|看看|多少|什么|是否|能不能|会吗|怎么|问一下/u
  // Only a direct request to the listener can end with “可以吗”.
  // Compare that ending and the table scope in both full readings. A
  // question about the suitability of a name is not such a request.
  const polite = pointed === words && /^(?:麻烦你?|请你?|帮我|替我){1,2}[把将]/u.test(words) &&
    /,?可以吗[?。!]?$/u.test(words)
  const instruction = polite ? pointed.replace(/,?可以吗[?。!]?$/u,'') : pointed
  const label = /^(?:麻烦你?|请你?|帮我|给我|替我){0,3}[把将]((?:当前|这张?|这个)?表格?[里中]的?)?([\p{L}\d·_.-]{2,36}?)([这那]个)(行名|列名|表头|列标签|行标签)(改成|改为|换成|重命名为|替换成)(\p{L}[\p{L}\d·_.-]{1,35})[!。]?$/u.exec(instruction)
  if (label && !asking.test(instruction)) {
    const [,scope,old,marker,role,action,value] = label
    const names = old! + value!
    if (reject.test(names) || /看|问|查|读|核对|检查|建议|怎么样|怎样|合适|行不行|没|先|会有|可否|考虑|想要|预览|同时|这样|那样/u.test(names)) return
    if (polite && /[。!]$/u.test(instruction)) return
    if ((polite || scope) &&
        /[我你他她这那不勿]|已经|想|商量|确认|对比|之类|试|一遍|的事|事情|比较|等等|稍等|过会|等一等|并且|或者|也要|跟着|还要|另外|立刻|马上|请|谢谢|就[行好]|做完|刚才|顺便|觉得|应该|听起来|大概|可能|的话|称呼|似乎|要是|担心|或许|也行|算了/u.test(names)) return
    const parsed = literalHeader(role! + old! + action! + value!)
    if (parsed && parsed.target === old && parsed.value === value)
      return { ...parsed, qualifier: marker! + role!, ...(scope && {prefix:scope}),
        ...((polite || scope) && {wording: instruction.replace(/[。!]$/u,'') + (polite ? '可以吗' : '')}) }
    return
  }
  if (asking.test(introduction ? compact.slice(introduction.length) : compact)) return
  const axisName=introducedHeader(words) ?? literalHeader(words.replace(/[!。]+$/u,'').replace(preface,''))
  if(axisName&&!reject.test(axisName.target+axisName.value))return axisName
  const grouped=groupedValues(words)
  if(grouped)return {kind:'numbers',...grouped}
  const name = rename.exec(compact)
  if (
    name &&
    '「“‘"\''.indexOf(name[3]!) === '」”’"\''.indexOf(name[5]!) &&
    raw.includes(name[4]!) &&
    !reject.test(name[1]! + name[4]!)
  )
    return {
      kind: 'label',
      target: name[1]!,
      value: name[4]!,
      axis: name[2]!.startsWith('行') ? 'row' : name[2]!.startsWith('列') ? 'column' : undefined,
    }
  // A request to adjust the value often precedes the precise instruction.
  // Only collapse that marker between one named intersection and a
  // fully specified verb. Preserve every number and any target check.
  const subject = numericSubject(compact)
  const urgent = subject.replace(/,?吧,?快点儿?$/u, '')
  const assignment = (urgent !== subject && numericAddress(numeric.exec(urgent)?.[1] ?? '') ? urgent : subject).replace(
    /^([\p{Script=Han}\d]{2,24}的[\p{Script=Han}]{2,20}?)(?:调|改|修改|调整)(?:一下|下),?(?=(?:调到|改到|改为|改成|设为|加上?|减去?|增加|减少)[负零一二三四五六七八九十两百千点\d.-])/u,
    '$1',
  )
  // A redundant destination is a postcondition, never a second assignment.
  if (/增减(?=[零一二三四五六七八九十两百千点\d])/u.test(assignment)) return
  const checked =
    /^([\p{L}\d·_.-]{2,36}的[\p{L}\d·_.-]{2,32}?)(加上?|增加|减去?|减少|减掉)([零一二三四五六七八九十两百千点\d.]+),?(?:刚好|正好)?(补到|凑成|凑到|提到|涨到|降到|减到|变成|达到|调整到|改为|改成|改到|到)([负零一二三四五六七八九十两百千点\d.-]+)$/u.exec(
      assignment,
    )
  if (checked) {
    const [, target, verb, delta, end, goal] = checked
    if (
      reject.test(target!) ||
      /别|不|第.{1,4}[行列页]|单元格|公式|百分|[宽高]度?|日期|时间|行名|列名|条件/u.test(target!)
    )
      return
    const op = /^加|^增/u.test(verb!) ? 'add' : 'subtract'
    const amount = officeQuantity(delta!),
      value = officeQuantity(goal!)
    if (!amount || amount <= 0 || value === undefined || (op === 'add' ? /降到|减到/u : /补到|涨到|提到/u).test(end!))
      return
    return { kind: 'numbers', changes: [{ target: target!, op, amount, limit: { op: 'eq', value },
      ...(verb === '增加' && { possibleSuffix: '增' as const }) }] }
  }
  const guard = restriction.exec(compact)
  const boundary=!guard&&/^([^,;]+)[,;](?:只要|但|不过|要求)?(.+?)(?:就(?:可以|行|好))?$/u.exec(compact)
  const limit=boundary?numberLimit(boundary[2]!):undefined
  const original = guard ? compact.slice(0, guard.index) : limit&&boundary?boundary[1]!:assignment
  const spokenUnit = !limit && !guard && !/分别|依次|然后|再把|同时|第二|另一个|换算|等于/u.test(original)
    ? /(?<=[零一二三四五六七八九十百千两\d])(?:个人|名|位|人|件|台|份|张|套|箱|单|辆|本|次|席|户|间|批|包|组|册|条|座|所|家|场|趟|桌|队|小时|分钟|秒钟?|天|千元|万元|元|克|公斤|千克|吨|米|厘米|千米|公里|平方米|升|毫升)$/u.exec(original)?.[0]
    : undefined
  const unit = spokenUnit === '个人' ? '人' : spokenUnit
  const content = spokenUnit ? original.slice(0, -spokenUnit.length) : original
  const noun = content.includes('别') && !guard && !limit && numeric.exec(content)?.[1]
  const screened = noun ? checkAddress(noun) + content.slice(noun.length) : content
  if (reject.test(guard?.[1] ?? '') || /(?<!分)别|不|勿|公式/u.test(screened)) return
  // Keep arithmetic ("X 加三") separate from commands to change X.
  // Only a spoken imperative, a named intersection, a scalar operand
  // and no question / expression can supply an elided second syllable.
  const imperative = /^(?:请你?|帮我|替我|给我|麻烦你?|先|再|那|现在|然后|另外|接着|最后)*[把将]/u.test(words)
  const bare =
    imperative &&
    !limit &&
    !guard &&
    !/算|统计|等于|比较|结果|合计|总和|[=+*%]|求和|差值/u.test(content) &&
    /^[\p{L}·_.、\d]{2,36}的[\p{L}·_.\d]{2,32}?(?<!增)[加减][零一二三四五六七八九十两百千点\d.]{1,17}个?$/u.test(content)
  // A clipped second verb may follow a complete reset in the same row.
  // Restore only the verb, leaving both clauses to the normal paired
  // parser and the all-or-nothing check against the actual cells.
  const paired =
    imperative && !unit && !limit && !guard && !/算|公式|比较|结果|总和|差值|求和|等于/.test(content)
      ? content.replace(
          /^([\p{Script=Han}\d]{2,26}的\p{Script=Han}{2,20}?(?:改成|改为|调到|设为)[零一二三四五六七八九十两百千\d]{1,15}),?(?:同时|然后|再)?((?![零一二三四五六七八九十两百千万亿负点]|不要|别|不|其中|或者|如果)\p{Script=Han}{2,20}?)(?<!增)([加减])([零一二三四五六七八九十两百千\d]{1,15})$/u,
          (_, first: string, next: string, op: string, value: string) =>
            first + ',' + next + (op === '加' ? '加上' : '减去') + value,
        )
      : content
  const values = bare
    ? content.replace(
        /([加减])([零一二三四五六七八九十两百千点\d.]{1,17})个?$/u,
        (_m, op: string, n: string) => (op === '加' ? '加上' : '减去') + n,
      )
    : paired
  // "个" can follow a fully articulated delta as well as a short one.
  // Require a whole named intersection. Preserve actual units and scales.
  const counted = !unit && !guard && !limit &&
    /^[\p{L}·_.\d]{2,36}的[\p{L}·_.\d]{2,32}?(?:增加|加上|减去|减少|减掉)[零一二三四五六七八九十两百千\d]{1,16}个$/u.test(values)
  const group = !limit && distribute(values)
  if (group) return {kind:'numbers', ...group, ...(unit && {unit}), ...(guard && {protect:guard[1]})}
  if(screened.includes('别'))return
  const parts = assignments(counted ? values.slice(0, -1) : values)
  if (!parts.length || parts.length > 6 || (limit||unit)&&parts.length!==1) return
  const changes: Change[] = []
  for (const part of parts) {
    const m = numeric.exec(part)
    if (
      !m ||
      reject.test(noun === m[1] && parts.length === 1 ? checkAddress(m[1]!) : m[1]!) ||
      layoutTarget(m[1]!) ||
      /第.{1,4}[行列页]|单元格|字号|像素|[A-Za-z]+\d+$|百分[比之]|时间|日期|保留|列[名宽]|行[名高]|格式|条件/u.test(
        m[1]!,
      )
    )
      return
    const op = operation(m[2]!)
    const amount = officeQuantity(m[3]!)
    if (amount === undefined || (op !== 'set' && amount <= 0)) return
    // “库存增加三” can also be the header “库存增” followed by “加三”.
    // Retain that boundary until the actual worksheet is available.
    changes.push({ target: m[1]!, op, amount, ...limit&&{limit},
      ...(m[2] === '增加' && { possibleSuffix: '增' as const }) })
  }
  if (!guard && changes.length === 1 && !changes[0]!.target.includes('的') && !numericAddress(changes[0]!.target)) return
  // Keep the whole phrase in target until a second reading, an explicit
  // command boundary and the current sheet have all been verified.
  if (changes.length===1 && changes[0]!.op==='set' && !guard && !limit && !unit && !counted && whole.startsWith('我')) {
    const cue = /^(我(?:看一下|正?在看|正?看着|刚看到))(\p{Script=Han}{2,14})的(\p{Script=Han}{2,14}?)(,?)(马上|立刻|现在|帮我|给我)?(改[成为到]|调到|设为)[负零一二三四五六七八九十两百千点\d.-]+$/u.exec(whole)
    // A literal metric such as 访问量 is not a question. Test each
    // name independently, so the possessive cannot join two syllables.
    const unsafe = /[的看查说我你他她让想需会把将别不没谁哪改加减调给]|(?<!访)问|如何|是否|可能|多少|已经|上次|仍然|准备|刚才|如果|怎么|还是|可以|然后|确认/u
    if (cue && (cue[1]!=='我刚看到' || cue[5]) &&
        !unsafe.test(cue[2]!) && !unsafe.test(cue[3]!)) {
      return {kind:'numbers',changes,observed:{record:cue[2]!,measure:cue[3]!,verb:cue[6]!,pause:!!cue[4]}}
    }
  }
  return { kind: 'numbers', changes, ...(counted ? {unit: '个'} : unit && {unit}), ...(guard && { protect: guard[1] }) }
}
