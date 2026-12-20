import { countedQuestion } from './office-speech'
import { numberLimit, type Test } from './table-constraints'
import type { Inquiry } from './table-inquiry'

// A relational read has three independent parts: a population, a column,
// and an aggregate. No nouns from the workbook are known here. All names
// (including the category) are verified again against the live matrix.
const prefix =
  /^(?:[嗯哎,]|请你?|麻烦你?|帮忙|劳驾|帮我|给我|替我|现在|接下来|顺便|顺手|再|先|那就|那么|我想知道|告诉我|查一?查|看一?看|找一?找|比一?比|算一?算|核对|对比|比较|统计|计算|数一?数|数一?下|[比查找看算]|一下|下(?=这|那|所有|全部)|当前这张表[中里]?|表格?[中里]|把|将){0,12}/u
const refuse =
  /[;:：\n]|写入|填|筛选|选[区中]|格式|高亮|标[出注记]|新建|创建|生成|替换|改|设置|上一|其他|其它|除[了去]|加上|减[少掉去]|增加|然后|顺带|点击|打开|删除|清空|选择|保留|操作|换成|撤|(?<![分识类])别|不要|不想|暂停|等一|算了|如果|或者|还是|问我|刚才|告诉他|曾经|说|明天|昨天|今天|排序|前[一二三四五六七八九十\d]|公式|第.{1,4}[行列]|图表|百分[之点]|金额单位|换算|[a-z]\d/iu
const noun = /^[\p{L}\d_·.-]{1,32}$/u
const quantity = '[负零一二三四五六七八九十两百千点\\d.\\-]{1,17}'
const unit = '[个件家名次人本条份笔台张批辆箱吨天分秒元米克只册套座包间单趟封枚支块组]?'
// Prefix and postfix bounds stay distinct from strict inequalities.
const before = new RegExp(
  '^(.{1,30}?)(不低于|至少|不少于|达到|不满|满|不高于|不超过?|不多于|不小于|不大于|不够|最多|大于等于|小于等于|超过?|高于|大于|多于|低于|小于|少于|等于|是|为|不足|不到)(' +
    quantity +
    ')(' +
    unit +
    ')$',
  'u',
)
const after = new RegExp('^(.{1,30}?)(?:在|够|有)?(' + quantity + ')(' + unit + ')(以上|及以上|以下|及以下|以内)$', 'u')
function clause(raw: string): Test | undefined {
  const a = before.exec(raw),
    b = a ? null : after.exec(raw)
  if (!a && !b) return
  const label = (a || b)![1]!
  if (
    !noun.test(label) ||
    /低于|超|至少|以上|以下|但是|比较|不[到足]|小于|大于|高于|少于|等于|或|这个|该列/u.test(label)
  )
    return
  const limit = a
    ? numberLimit((['不到', '不够', '不满'].includes(a[2]!) ? '不足' : a[2] === '满' ? '至少' : /^[是为]$/u.test(a[2]!) ? '等于' : a[2]!) + a[3])
    : b
      ? numberLimit((b[4]!.endsWith('上') ? '至少' : '不超过') + b[2])
      : undefined
  const classifier = a ? a[4] : b ? b[3] : undefined
  // Never silently drop units. The resulting noun must be a real header.
  const field =
    classifier && classifier !== '个' && !label.endsWith(classifier + '数') && !label.endsWith(classifier)
      ? label + classifier + '数'
      : label
  if (limit) return { field, limit }
}
export function gridConditions(words: string) {
  // Retain each independent limit when punctuation or the conjunction
  // disappears. Split only after a complete bound, never between digits.
  const parts = words.split(/(?:并且|同时|而且|且|还(?:要)?|并|以及|和|、)/u).flatMap((term) => {
    if (clause(term)) return [term]
    const segments = term.split(
      /(?<=以上|以下|以内)|(?<=[一二三四五六七八九十两百千零\d])(?![一二三四五六七八九十两百千万亿零点负\d]|以[上下内])(?=[\p{Script=Han}])/u,
    )
    const result: string[] = []
    let fragment = ''
    for (const segment of segments) {
      fragment += segment
      if (clause(fragment)) {
        result.push(fragment)
        fragment = ''
      }
    }
    return fragment || result.length < 2 ? [term] : result
  })
  if (parts.length < 1 || parts.length > 4) return
  const conditions: Test[] = []
  for (const term of parts) {
    const t = clause(term)
    if (!t) return
    conditions.push(t)
  }
  return conditions
}
const counting = /(?:总共|一共|合计|共)?(?:有|是)?(?:几|多少)(?:个|条|笔|组|家|种|类|项|名|批|位|台|行|列)?$/u
const ratio =
  /(?:占(?:了|到|比)?(?:总数|全部|总体)?的?(?:比重|比例)?(?:为|是|有)?(?:多少|几成)(?:比例)?|(?:占比|比例|占几成))$/u
const maximum = /(?:哪个|哪一个|谁)(?:相对|要|最|更)?([大小高低多少])(?:一点|一些|些)?$/u
const total = '总和|加起来|合计|之和|一共|总计|总共|加在一起|加到一起'
const avg = '平均(?:值|数|下来)?|均值'
const suffix = new RegExp(
  '^(.+?)(?:的)?(' + avg + '|' + total + '|最高|最低|最大|最小)(?:一共)?(?:为|是|有)?(?:多少|几|谁|哪个)?$',
  'u',
)
const head = new RegExp('^(.*?)(' + avg + '|' + total + ')(.+?)(?:为|是|有)?(?:多少|几)?$', 'u')
function aggregate(raw: string) {
  // The interrogative may precede the projection. A trailing
  // interrogative with no projection still counts matching records.
  const leading = /^(.*?)(?:总共|合计|一共|总计)(?:有|是)?多少([\p{L}·_]{2,30})$/u.exec(raw)
  if (leading && !/平均|合计|总[计共和]|[高低大小最多]|[个家条种项]$/u.test(leading[2]!))
    return { op: 'sum', field: leading[2]!, label: leading[1] } as const
  raw = raw.replace(/加一?加(?=(?:的)?(?:总和|合计|一共|总计|总共|之和))/u, '')
  const end = suffix.exec(raw),
    start = !end && head.exec(raw)
  const expr = end || start
  if (!expr) return
  const verb = expr[2]!,
    field = start ? start[3]! : expr[1]!
  const op = /平均|均值/u.test(verb) ? 'mean' : /最[大高]/u.test(verb) ? 'max' : /最[小低]/u.test(verb) ? 'min' : 'sum'
  return { op, field, ...(start && { label: start[1] }) } as const
}
function category(label: string) {
  return label
    .replace(/^(?:这些|那些|几[个家项笔]|这几[个家项笔]|所有|全部)/u, '')
    .replace(/(?:当中|里面|[里中])?的?$/u, '')
}
function cohort(conditions: Test[], label: string, op: Inquiry['op'], field?: string): Inquiry | undefined {
  const scope = category(label)
  if ((scope && !noun.test(scope)) || (field !== undefined && (!noun.test(field) || field.includes('的')))) return
  return {
    kind: 'inquiry',
    selection: { by: 'predicate', conditions, ...(scope && { category: scope }) },
    op,
    measures: field ? [field] : [],
  }
}
export function spokenGrid(text: string): Inquiry | undefined {
  if (
    text.length > 116 ||
    refuse.test(text) ||
    !/(?:以上|以下|以内|至少|满|低于|不足|不够|超|高于|小于|大于|多于|少于|不到|达到|等于|[是为](?=[负零一二三四五六七八九十两百千\d])|不小于|不大于|平均|均值|加一?加|(?:哪个|哪一个|谁)[更要最]?[大小高低多少])/u.test(
      text,
    )
  )
    return
  const words = text
    .replace(/(?<!\d)[,。]|[,。](?!\d)/gu, '')
    .replace(/[。!?吧啊呀呢呗啦哦]+$/u, '')
    .replace(/(?:计算|统计|[比算查看找]|对比|比较)一下/u, (m) => m.slice(0, -2))
  const body = (countedQuestion(words) ?? words)
    .replace(/^(.*?(?:比较|对比|[查找看算比]))下/u, '$1')
    .replace(prefix, '')
  if (!body || /[,。]/u.test(body)) return
  const cmp = maximum.exec(body)
  if (cmp) {
    const terms = body
      .slice(0, cmp.index)
      .replace(/(?:比较(?:一下)?|([比拼])一?\1|对比(?:一下)?|到底|看看|看下|比一下|是)$/u, '')
      .split('的')
    const labels = terms[0]!.split(/和|与|跟|、|以及/u)
    if (
      terms.length === 2 &&
      labels.length > 1 &&
      labels.length <= 6 &&
      labels.every((s) => noun.test(s)) &&
      noun.test(terms[1]!)
    )
      return {
        kind: 'inquiry',
        selection: { by: 'names', labels },
        measures: [terms[1]!],
        op: /高|大|多/u.test(cmp[1]!) ? 'max' : 'min',
      }
    return
  }
  const population = /^(?:所有|全部)([\p{Script=Han}]{2,12}?)(?:里|中)(?:面)?(.{2,44}?)的(.{2,32})$/u.exec(body)
  if (population) {
    const [, dimension, predicate, projection] = population
    const tests = gridConditions(predicate!)
    const result = aggregate(projection!)
    if (!tests?.length) return
    if (result && !result.label) return cohort(tests, dimension!, result.op, result.field)
    // Keep the dimension and full filter when "total" modifies a field.
    const sum = /^总(?!计|共|和)([\p{Script=Han}]{2,18}?)(?:是多少|多少)?$/u.exec(projection!)
    if (sum) return cohort(tests, dimension!, 'sum', sum[1])
    return
  }
  const all = /^(?:这|那)?(?:所有|每个|全部|各个?)(.{1,14}?)的(.+)$/u.exec(body)
  if (all) {
    const a = aggregate(all[2]!)
    if (a && !a.label) return cohort([], all[1]!, a.op, a.field)
    return
  }
  const split = body.indexOf('的')
  if (split < 2) return
  const conditions = gridConditions(body.slice(0, split))
  if (!conditions) return
  const rest = body.slice(split + 1)
  const share = ratio.exec(rest)
  if (share) return cohort(conditions, rest.slice(0, share.index), 'share')
  const identified = counting.exec(rest)
  if (identified && /总共|共有|一共/u.test(identified[0]) && !/是多少$/u.test(identified[0]))
    return cohort(conditions, rest.slice(0, identified.index), 'count')
  const a = aggregate(rest)
  if (a) {
    const parts = a.field.split('的')
    if (parts.length > 2 || (parts.length > 1 && a.label)) return
    const field = parts.at(-1)!
    return cohort(conditions, a.label ?? (parts.length === 2 ? parts[0]! : ''), a.op, field)
  }
  const count = counting.exec(rest)
  if (count) return cohort(conditions, rest.slice(0, count.index), 'count')
  const beforeLabel = /^(?:有|是)?(?:哪些|哪几个|哪几项|哪几种)(.{1,16})$/u.exec(rest)
  if (beforeLabel) return cohort(conditions, beforeLabel[1]!, 'list')
  const names = rest.replace(/(?:有|是)?(?:哪几[个家种项条]|哪些|谁|名单|名称|啥|什么)$/u, '')
  if (names !== rest || /找|[看查]|列出|列一下|帮我/u.test(words)) return cohort(conditions, names, 'list')
}
