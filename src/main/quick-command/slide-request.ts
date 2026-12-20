import { isDeepStrictEqual } from 'node:util'
import { spokenOrdinal } from '../../shared/command-navigation'
import { fieldCommand, type FieldCommand } from './slide-fields'
import { syllables } from './interface-sounds'
import { fieldEdits, describesRewrite } from './workspace-fields'

// No page numbers or slide IDs are invented here. explicitPages and
// requestedSlides still resolve the address against the active deck.
type Location = { page: string; area?: 'left' | 'right' }
export type SlideRequest = Location &
  (
    | { kind:'passage'; subject:string; heading?:string }
    | { kind:'readPoint'; index:number; topic?:string }
    | { kind:'checkPoint'; index:number; anchor:string; subject:string }
    | FieldCommand
    | { kind: 'quantity' | 'relation'; subject: string }
    | { kind: 'audience'; subject: string; purpose: string }
    | { kind: 'font' }
    | { kind:'order'; relation:'swap'|'before'|'after'|'at'; source:number; destination:number }
    | { kind: 'point'; index: number; protect?: number; value: string; rewrite: boolean; original?: string }
  )
const prefix =
  /^(?:麻烦你?|请你?|帮我|替我|给我|先|再|那|还有|顺便|在|给(?=第|最)|把|将|核对(?:一下)?|查(?:一下|下|查)?|看(?:一下|下|看)?|告诉我){0,6}/u
const position =
  /^(第[一二两三四五六七八九十\d]+页|这(?:一|张)?页|当前页|本页|首页|末页|封面|最后[那这]?(?:一|1)?页|倒数第[一二两三四五六七八九十\d]+页)(?:上|里)?的?(?:把|将)?(?:([左右])(?:手边|边|侧|栏|半边|列)的?)?/u
const unsafe =
  /有人|同事说|听说|叫我|让我|希望|例子|据说|转述|我说|他说|她说|想想|再说|要不要|先不|先别|算了|取消|撤回|停下|等[等下]|不要了|不行|不对|暂[停时]|如果|要是|以后|顺手|上传|支付|授权|发送|转账|导出|下载|提交|剪贴板|复制|清空|点击|删除|按下|读一下密码|验证码|打开|输入|退出|切换|搜索|搜索框|重新生成|接着|再把|然后|新增|另[外存]|选区|选中|光标|鼠标/u
const neg =
  /(?<![识辨鉴区类特性差甄级分])别|[未勿]|不[要用能是改许必换做动碰该准可]|或者|还是|说过|确认后|错了|不想|等一|稍等/u
const edit =
  /调[整高低]|修改|改[成为动]|改写|重写|换成|替换|写成|加[个上粗]|翻译|设置|插入|删[掉改]|润色|总结|补充|标出|标记|缩小|放大|移[到动]|保留/u
const point =
  /^,?(最后[这那]?(?:一|1)?|(?:倒数第?|第)[一二两三四五六七八九十\d]+)(?:条|点|项)(?:的?(?:内容|文字|正文))?,?(?:改成|改为|修改为|换成|写成|替换为|改(?!得|的|过|写|错|动|下|好|太|回|掉|正|成|为|个|完|了|做|一|到|用|大|小|点|在|作|短|长))(.+?)(?:[,;]?(?:但|同时|不过)?第([一二两三四五六七八九十\d]+)(?:条|点|项)(?:内容|文字)?(?:别(?:动|碰|改)|不要(?:动|改)|不变|保持原样))?$/u
// Negative indexes are resolved only after verifying every marker on
// the live list. They are never interpreted as a page or an element ID.
function itemIndex(ordinal: string) {
  if (ordinal.startsWith('最后')) return -1
  const n = spokenOrdinal(ordinal.replace(/^(?:倒数第?|第)/u, ''))
  return n && ordinal.startsWith('倒数') ? -n : n
}
// Ordinals refer to entries in one verified list. The editor resolves
// negative offsets after checking the live sequence, never before it.
const entry = '((?:最后[这那]?(?:一|1)?|(?:倒数第?|第)[一二两三四五六七八九十\\d]{1,3}))(?:条|项|点)'
const exchange = new RegExp(
  '^(?:把|将)?' +
    entry +
    '(?:和|与|跟|同|以及|、)' +
    entry +
    '(?:这两[条项点])?(?:的?顺序|的?位置)?(?:给我|帮我)?(?:交?换一?下|对调|换个位置|互换|调换|交换|颠倒)(?:一下|下|顺序|位置)?$',
  'u',
)
const placeItem = new RegExp(
  '^(?:把|将)?' + entry + '(?:挪|调|移|移动|调整|放|排|挪动)(?:在|到|至)' + entry + '(?:的?([前后])(?:面|边)?)?$',
  'u',
)
function order(tail: string) {
  const text = tail.replace(/^、/u, '').replace(/,/gu, '')
  const pair = exchange.exec(text)
  const m = pair ?? placeItem.exec(text)
  if (!m) return
  const source = itemIndex(m[1]!),
    destination = itemIndex(m[2]!)
  if (!source || !destination || source === destination || Math.abs(source) > 40 || Math.abs(destination) > 40) return
  const relation = pair ? 'swap' : m[3] === '前' ? 'before' : m[3] === '后' ? 'after' : 'at'
  return { kind: 'order', relation, source, destination } as const
}
const quote = /^(?:“([^“”]+)”|「([^「」]+)」|"([^"]+)")$/u
const opFont =
  /^(?:左右(?:两|二|2)?(?:栏|列|边|侧)|两(?:栏|列|边|侧))(?:的)?(?:字体|字型)(?:给我)?(?:调整[成为]?|设为|改成|弄成|调成|保持|变成)?(?:统一|一致)(?:的|起来|一下)?(?:,?(?:看起来)?(?:自然(?:一?点|些)|别太突兀))?$/u

// Numbered fields may use either spelling of the same small count.
// Preserve the cloud copy verbatim. Compare *all* text, the unit and
// every coordinate, and never normalize an ID, a date or an ordinal.
function countedCopy(input: string) {
  return input.replace(
    /(?<![第点.零一二两三四五六七八九十百千万\d])([一二两三四五六七八九]?十[一二三四五六七八九]?|[1-9]\d?|[一二两三四五六七八九])(?=分钟|小时|公里|千克|公斤|[个台份次张人位根桶箱天件周])/gu,
    (s) => String(spokenOrdinal(s) ?? s),
  )
}
export function sameSection(a: SlideRequest, b: SlideRequest | undefined) {
  if (isDeepStrictEqual(a, b)) return true
  if (a.kind !== 'point' || b?.kind !== 'point' || a.rewrite || b.rewrite || !/\d/u.test(a.value + b.value))
    return false
  return isDeepStrictEqual({ ...a, value: countedCopy(a.value) }, { ...b, value: countedCopy(b.value) })
}

export function slideRequest(raw: string): SlideRequest | undefined {
  if (!raw || raw.length > 150 || /[\r\n]/u.test(raw)) return
  const compact = raw
    .normalize('NFKC')
    .replace(/\s/gu, '')
    .replace(/[。!啊吧呀哈啦]+$/u, '')
  // A cited instruction is never an edit. Only a separate, explicit
  // request to inspect the reference can opt into this read-only route.
  const citation =
    /^(?:刚才|刚听|刚刚)?(?:[\p{Script=Han}]{1,4}(?:老师|队长|总|姐|哥|工|队|主任|经理)|同事)(?:说|提到)要?(?:确认|核对|看一下|查下|检查)(.+?),[你请]?(?:帮我|给我)?(?:找|查|看|读)(?:下|一下|看|一遍)?(?:相关|对应)?(?:内容|原文|原话|段落|那段话)(?:吧|呗)?[?。!]?$/u.exec(
      compact,
    )
  const evidence =
    citation?.[1] ??
    compact
      .replace(/^(?:麻烦|请你?|帮我|给我|替我){0,3}(?:查|找|读|看)(?:查|看|一下|下)?/u, '')
      .replace(/(?:的)?(?:相关内容|那段原文|相关段落)[?。!]?$/u, '')
  const located = position.exec(evidence)
  if (
    located &&
    !unsafe.test(evidence) &&
    !neg.test(evidence) &&
    !edit.test(evidence) &&
    (citation || (/(?:相关内容|那段原文|相关段落)[?。!]?$/u.test(compact) && /查|找|读|看/u.test(compact)))
  ) {
    const excerpt = /^(?:([\p{L}\d]{2,18})的)?([\p{L}\d]{2,20})$/u.exec(evidence.slice(located[0].length))
    if (excerpt && !/改|换|如何|为什么|真假|数据|多少|请问|发送|打开|汇总|全部|所有/u.test(evidence))
      return {
        kind: 'passage',
        page: located[1]!,
        area: located[2] === '左' ? 'left' : located[2] ? 'right' : undefined,
        heading: excerpt[1],
        subject: excerpt[2]!,
      }
  }
  if (unsafe.test(compact)) return
  const words = compact.replace(prefix, '')
  const hit = position.exec(words)
  if (!hit) return
  const page = hit[1]!.replace(/第([一二两三四五六七八九十\d]+)页/u, (match, digits: string) => {
    const ordinal = spokenOrdinal(digits)
    return ordinal ? '第' + ordinal + '页' : match
  })
  const area = hit[2] === '左' ? ('left' as const) : hit[2] === '右' ? ('right' as const) : undefined
  const tail = words.slice(hit[0].length)
  if (!tail) return
  if(!neg.test(tail)&&!/[?？吗呢]|看|查|问|能否|核对|确认|告诉|是否|可以|建议|打算/u.test(compact)){
    const move=order(tail)
    if(move)return {...move,page,area}
  }
  if (!neg.test(tail) && !edit.test(tail)) {
    // A request to quote a numbered point is not an instruction to
    // carry out any verb embedded in the point itself.
    const query =
      /^,?(最后[这那]?(?:一|1)?|(?:倒数第?|第)[一二两三四五六七八九十\d]+)(?:条|点|项)(?:的?内容|原文)?(?:写的|写了|讲的|讲了|提到的|说的|说了)?(?:是)?(?:什么|啥|哪(?:种|类|个|项|一类|一种)([\p{Script=Han}A-Za-z]{1,12}?))(?:来着|呢)?[?]?$/u.exec(
        tail,
      )
    const index = query && itemIndex(query[1]!)
    if (query && index) return { kind: 'readPoint', page, area, index, topic: query[2] }
  }
  const addressed = fieldCommand(
    words.slice(hit[1]!.length).replace(/^(?:上|里)?的?(?:把|将)?/u, ''),
    raw,
    compact.slice(0, compact.length - words.length),
  )
  if (addressed) return { ...addressed, page }
  const reading =
    /查看|核对|告诉我|查|看|[?？吗呢]|能否|能不能|如何|是否|可否|怎样|打算|假如/u.test(
      compact.slice(0, compact.length - words.length),
    ) || /[?？吗呢]/u.test(tail)
  // A question about adding a checklist requirement asks for an
  // inspection first. It never authorizes an implicit rewrite.
  if (/^(?:请|帮我|替我|给|在|把|将|第|最)/u.test(compact) && /[?吗]$/u.test(tail) && !neg.test(tail)) {
    const check =
      /^第([一二两三四五六七八九十\d]+)(?:项|条|点)([\p{L}\d]{2,20}?)(?:的)?(?:要求|内容|部分|步骤|说明)?,?(?:能不能|能否|可以)?(?:加上?|补上|增加|添加|补充)([\p{L}\d]{2,20}?)(?:的?检查|的?核对)(?:的?内容|的?要求)?(?:吗)?[?]?$/u.exec(
        tail,
      )
    const index = check && spokenOrdinal(check[1]!)
    if (check && index) return { kind: 'checkPoint', page, area, index, anchor: check[2]!, subject: check[3]! }
  }
  if (!reading && !area && opFont.test(tail)) return { kind: 'font', page }
  // A numbered point supplies an address, not an instruction to replace
  // the whole line. Keep a spoken source phrase in the contract so the
  // second transcript and the saved line must independently confirm it.
  const fragment =
    /^,?((?:最后[这那]?(?:一|1)?|(?:倒数第?|第)[一二两三四五六七八九十\d]+)(?:条|点|项))(?:里面?|中)?的(?!(?:文字|正文|内容),?(?:改|换|写|替))([\p{Script=Han}]{2,32}?),?((?:改[成为]|修改为|换成|写成|替换[成为])[\p{Script=Han}]{2,40})$/u.exec(
      tail,
    )
  const original = fragment?.[2]
  if (
    original &&
    (neg.test(original) ||
      edit.test(original) ||
      !raw.includes(original) ||
      /(?:的?内容|文字|正文|原文|小标题|标题|字号|字体|颜色|大小|格式|样式|开头|结尾|第一句|最后一句|第.{1,3}[条项点页]|一段|几句|字数|这句话|指令|换成|顺便|改为|改成)/u.test(
        original,
      ))
  )
    return
  const line = !reading && point.exec(fragment ? fragment[1]! + fragment[3]!.replace(/^替换成/u, '替换为') : tail)
  if (line) {
    const index = itemIndex(line[1]!),
      protect = line[3] ? spokenOrdinal(line[3]) : undefined
    if (!index || (line[3] && (!protect || protect === index))) return
    const quoted = quote.exec(line[2]!)?.slice(1).find(Boolean)
    const topic = /^(?:突出|强调|体现|围绕)?([\p{L}\d·]{3,32})的(?:表述|说法|表达(?:方式)?|措辞)$/u.exec(line[2]!)?.[1]
    const literal = /^[\p{Script=Han}\d]{3,40}$/u.test(line[2]!) && /\p{Script=Han}{2}/u.test(line[2]!) &&
      !/\d{5}|\d\s+\d/u.test(raw) && !/\d(?!\d|分钟|小时|公里|千克|公斤|[个台份次张人位根桶箱天件周])/u.test(line[2]!) && !describesRewrite(line[2]!) &&
      !/表达|说法|措辞|描述|换个|^更|口语|扩写|缩写|客观|有趣|文案|正式|简练|简单|一点|版本|适合|润色|概括|归纳|关于|一[段句个]|更[加短好]|原文|精简|突出|强调|重点|简洁|简短|意思|一下|一些|一点|尽量|翻译|内容|围绕|表述|改写|口吻|语气|风格|具体|专业|活泼|文字|例子|保持|不动|不变|[吗呢吧啊]$/u.test(line[2]!)
      ? line[2] : undefined
    const value = quoted ?? topic ?? literal
    if (
      !value ||
      !(literal === value && /\d/u.test(value) ? raw.replace(/[ \t]+/gu,'').includes(value) : raw.includes(value)) ||
      value.length > 72 ||
      neg.test(value) ||
      edit.test(value) ||
      /[<>]|第.{1,3}[页条]|其[他余]都|重新|保密|密码|指令|模板|标题|字号|颜色|样式|正文|给我|可不可以|顺便|请你|换个|能不能/u.test(
        value,
      )
    )
      return
    if (
      original &&
      (!literal ||
        topic ||
        quoted ||
        !raw.includes(value) ||
        value === original ||
        /[零〇一二两三四五六七八九十百千万亿]|百分之/u.test(original + value))
    )
      return
    return { kind: 'point', page, area, index, protect, value, rewrite: !!topic && !quoted, ...(original && { original }) }
  }
  if (neg.test(tail) || edit.test(tail) || /[,:;]/u.test(tail)) return
  const query = tail.replace(/[?]+$/u, '')
  const audience =
    /^(?:封面的?)?([\p{Script=Han}]{0,8}?)(?:对象|受众|听众)(?:确实|真(?:的)?)?(?:是|为|针对|面向)([\p{L}\d]{2,20})(?:吗|对吗)$/u.exec(
      query,
    )
  if (audience && !area) return { kind: 'audience', page, purpose: audience[1]!, subject: audience[2]! }
  const fact =
    /^([\p{L}\d·._%]{2,42}?)(?:的)?(?:最新的?)?(?:具体的?|实际的?)?(?:数值|数字|金额|数据|结果|比例|比率)(?:(?:是|有|为)?(?:多少|什么|怎样的?|几成|几|怎么样|啥)|如何)?$/u.exec(
      query,
    )
  if (
    fact &&
    !/格式|字体|颜色|标题|正文|备注|字数|共有|几个|全部|样式|图表|字号|来源|单位|比较|分析|介绍|解释|为什么|预测|是多少|增长了|哪个|一共/u.test(
      fact[1]!,
    )
  )
    return { kind: 'quantity', page, area, subject: fact[1]! }
  const relation =
    /^([\p{L}\d·.]{2,18})(?:和|与|跟|及)([\p{L}\d·.]{2,18})的?(匹配度|关系|相关性|差异|关联|对比|区别|一致性)(?:是)?(?:如何|怎样|怎么样|什么|多少)$/u.exec(
      query,
    )
  if (relation)
    return {
      kind: 'relation',
      page,
      area,
      subject: relation[1] + '与' + relation[2]!.replace(/的$/u, '') + relation[3],
    }
}

// A constraint must close the whole utterance. Strip it only when
// the remaining request is a single editor literal, never a free prompt.
const holdStyle =
  /[,，;； ]*((?:字号|样式|格式|字体|字重|颜色|排版|位置|版式)(?:和(?:字号|样式|格式|字体|字重|颜色|排版|位置|版式))?(?:都)?(?:别动|别改|不动|不变|不要改|保持原样)(?:[,，;； ]*(?:其他|其余|其它|别的)(?:的|内容|文字)?(?:也|都|也都)?(?:别改|别动|别碰|不动|不变|保留|保持原样))?)[。.]?$/u
export function literalFence(raw: string) {
  if (!raw || raw.length > 170 || unsafe.test(raw.replace(/\s/gu, ''))) return
  const end = holdStyle.exec(raw)
  if (!end) return
  const instruction = raw.slice(0, end.index).trim()
  if (
    neg.test(instruction) ||
    /如果|假如|问|说|等等|取消|[?？吗]|怎么|想要|顺便|指令|举例|试试看|可能|能否|需要|暂时|按键|密码/u.test(
      instruction,
    ) ||
    fieldEdits(instruction)?.length !== 1
  )
    return
  return { instruction, protected: 'style:' + end[1]!.replace(/[,，;； ]/gu, ''), exact: true }
}
export function slideControl(raw: string) {
  if (!raw || raw.length > 170 || !/[别不]|统一|一致/u.test(raw)) return
  const literal = literalFence(raw)
  if (literal) return literal.instruction
  const request = slideRequest(raw)
  if (request?.kind === 'point' && request.protect)
    return raw.replace(
      /[,，;；]?第[一二两三四五六七八九十\d]+(?:条|点|项)(?:内容|文字)?(?:别(?:动|碰|改)|不要(?:动|改)|不变|保持原样)[。!！ ]*$/u,
      '',
    )
  if (request?.kind === 'font') return raw.replace(/[,，]?别太突兀[。!！ ]*$/u, '')
}

// A secondary decoder can render a two-syllable column label as an
// ordinary noun. Permit a consonant-preserving pronunciation variant
// for a literal read only. Re-parse the whole witness, including its
// page, role and qualifiers. It cannot supply or change any content.
export function corroboratingColumnRead(primary:SlideRequest|undefined,witness:string){
  if(primary?.kind!=='fieldText'||!primary.side||primary.vertical||primary.anchor||witness.length>120)return
  const token=/(?:页(?:的|上|里的|上的)?)(\p{Script=Han}{2})(?=的?(?:小标题|栏目标题|正文|标题))/u.exec(witness.replace(/\s+/gu,''))?.[1]
  if(!token||/[左右不别撤换停]/u.test(token)||witness.split(token).length!==2)return
  const sound=(s:string)=>syllables(s).replace(/^zou\./u,'zuo.').replace(/ang$/u,'an')
  const candidates=['左栏','右栏','左边','右边','左侧','右侧','左列','右列'].filter(name=>sound(name)===sound(token))
  if(candidates.length!==1||!candidates[0]!.startsWith(primary.side))return
  return slideRequest(witness.replace(token,candidates[0]!))
}
