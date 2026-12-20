import { spokenOrdinal } from '../../shared/command-navigation'
import { filterPrompt } from './table-filter'
import { gridConditions } from './spoken-grid'
import type { Inquiry } from './table-inquiry'

// A closed projection over all records, with at most one pointwise binary
// operation before reduction. These are descriptions of numbers, never
// workbook formulas. Names must be resolved against the current table.
const prefix =
  /^(?:嗯|哎|那(?=现在|再|帮|接)|先|再|然后|现在|顺便|接着|请你?|麻烦你?|帮忙|给我|替我|帮我|能否|我想知道|我想要?|我要|告诉我|把|将|表格?[中里]|当前这张表[中里]?|(?:看|读|报|念|查|找|列|求|核对|核实|确认|算|统计|计算|比较|对比|看看|找找|算算)(?:一?下|出|出来|一?遍)?){0,12}/u
const reject =
  /其他|总计行|合计行|只有|只算|不含|剔除|扣除|包括|忽略|除外|除了|去掉|排除|条件|符合|[这那上]些|刚才|之前|前[几一二三四五六七八九十\d]|第|[偏高低大小]于|至少|至多|以上|以下|以内|[过足够]|不|没|(?<![分识类])别|删除|添加|[改填写插撤选]|设[为成置]|编辑|输入|发送|提交|打开|显示|执行|点击|如果|的话|才算|[他她我你]说|有人|觉得|知道吗|要不要|换成|复制|行列|单元格|图表|按钮|页签|网址|密码|记录里|怎么|排序|比重|占比|[;:!?]|单位|百分|公式|颜色|样式/u
const noun = /^[\p{L}\d_.·-]{1,28}$/u
const ask = /^(?:哪(?:一?个|一?家|一?项)?|谁是?)(.{0,16}?)的(.+?)$/u
const all =
  /^(?:(?:这|那)?(?:所有|全部|每(?:一?[个条家项位名种单]?)|各个?)(.{1,18}?)(?:所?对应)?(?:的|[里中]的?)|(?:整张表|全表|表格?|当前表格?)(?:里|中)?的?)(.+)$/u
const total = '(?:合计|合起来|合在一起|加起来|加在一起|之和|相加|总共|一共|总计|总量|总数|总和)'
const mean = '(?:平均(?:值|数|下来|一下|下)?|均值)'
const rank = '最[大小高低多少]'
const qualifier = '(?:的?数字|的?数值)?'
const reduction = new RegExp(
  '^(.{1,66}?)' +
    qualifier +
    '(?:的)?(' +
    total +
    '|' +
    mean +
    '|' +
    rank +
    ')(?:的)?(?:' +
    total +
    ')?(?:是|有|为)?(?:多少|几|多少个|哪个|谁)?$',
  'u',
)
const extreme = new RegExp(
  '^(.{1,66}?)' + qualifier + '(?:的)?(' + rank + ')(?:的)?(.{0,16}?)(?:是|有)?(?:哪(?:一?个|一?家|一?项)?|谁|哪些)$',
  'u',
)
const binary = /^(.{1,28}?)(减去?|加上?|乘以?|除以)(.{1,28}?)(?:后|之后)?(?:的)?(?:得数|的数|结果|差值|数值)?$/u
const invalidField =
  /的|和(?=.{2,})|还有|跟|并|且|或|同时|再|另|哪|谁|什么|以上|总计|合计|[加减乘除]|各[个自]|所有|全部|最高|最低|[比超]过|已有|超过|某个|一下|然后|平均|相对|差距|大于|少于|小于|等于|之间|不到|分别|多少|逐[项条个]/u
const valid = (s: string) => noun.test(s) && !invalidField.test(s)
export function gridExpression(text: string): Inquiry | undefined {
  if (
    !text ||
    text.length > 98 ||
    !/(?:所有|每|全部|各|最|全表|整张|加起|总和|合计|均值|平均|总计|相加|总数|一共|总共|之和)/u.test(text)
  )
    return
  const words = text
    .replace(/(?<!\d)[,。]|[,。](?!\d)/gu, '')
    .replace(/[。呀呢啊吧呗哦啦哈!?]+$/u, '')
    .replace(/(?:对不对|对吗|是否正确|是多少来着)$/u, '')
  if (reject.test(words)) return
  let s = words.replace(prefix, '')
  const lead = words.slice(0, words.length - s.length)
  // A spoken count is a constraint, never permission to take a prefix
  // of a sheet. Defer both the dimension and size checks to the lease.
  const cohort =
    /^(?:这|那|共|一共)([一二三四五六七八九十两\d]{1,2})(?:个|座|支|家|类|条|组|种|位|批|所|笔|件|名|处|份|台|项)(.{1,16}?)的(.+)$/u.exec(
      s,
    )
  const expected = cohort ? spokenOrdinal(cohort[1]!) : undefined
  if (cohort) {
    if (
      !expected ||
      expected < 2 ||
      expected > 99 ||
      !valid(cohort[2]!) ||
      /[行列]|刚|前|其中|剩余|符合|选择|上次|和|及|或/u.test(cohort[2]!)
    )
      return
    s = '所有' + cohort[2] + '的' + cohort[3]
  }
  // A quantifier can modify the measure directly, without an
  // intervening category. Never steal the noun of "all X's Y".
  if (/^(?:全部|所有)(?=.{2,24}?(?:的)?(?:总[和值数计共量]|平均|均值|合计|加起来|最高|最低))/u.test(s) &&
      !/^(?:全部|所有).{1,24}?(?:的|里|中)(?!总[和值数计共量]|平均|均值|合计|加起来|最高|最低)/u.test(s))s='全表'+s.slice(2)
  const whole = all.exec(s),
    which = !whole && ask.exec(s)
  let category = whole?.[1] || (which ? which[1] : '')
  s = whole?.[2] || (which ? which[2]! : s)
  let op: Inquiry['op']
  const ranked = extreme.exec(s),
    match = ranked ?? reduction.exec(s)
  if (match) {
    const verb = match[2]!
    op = /均/u.test(verb) ? 'mean' : /最[大高多]/u.test(verb) ? 'max' : /最[小低少]/u.test(verb) ? 'min' : 'sum'
    if (!ranked && op !== 'sum' && new RegExp(total, 'u').test(s.slice(s.indexOf(verb) + verb.length))) return
    if (which && op !== 'min' && op !== 'max') return
    if (ranked?.[3]) {
      if (category && category !== ranked[3]) return
      category = ranked[3]
    }
    s = match[1]!
  } else if (whole && /[读念报列查]/u.test(lead)) {
    s = s.replace(/(?:分别|各自)?(?:的?数字|的?数值|是多少|有哪些|报一下|给我听)$/u, '')
    op = 'values'
  } else return
  if (
    !whole &&
    !which &&
    !ranked &&
    !/(?:核对|核实|确认|计算|统计|[看查算]|告诉我|我想知道)/u.test(lead) &&
    !/(?:多少|[谁几])$/u.test(words)
  )
    return
  if (category && (!valid(category) || /[行列]$/u.test(category))) return
  const expr = binary.exec(s)
  const measures = expr ? [expr[1]!, expr[3]!] : [s]
  if (!measures.every(valid) || new Set(measures).size !== measures.length) return
  const project = expr
    ? ({ 减: 'minus', 加: 'plus', 乘: 'product', 除: 'quotient' } as const)[expr[2]![0] as '减' | '加' | '乘' | '除']
    : undefined
  return {
    kind: 'inquiry',
    selection: { by: 'predicate', conditions: [], ...(category && { category }), ...(expected && { expected }) },
    measures,
    op,
    ...(project && { project }),
  }
}

// A filter followed by a reduction is one pure query. Parse the two
// clauses separately so "filter by X, then sum Y" never operates the
// filter toolbar or accidentally reduces the whole sheet.
export function subsetProjection(raw: string): Inquiry | undefined {
  const contextual = filterPrompt(raw)
  if (contextual) {
    const { selection, projection, op } = contextual
    if (!projection) return { kind: 'inquiry', selection, op, measures: [] }
    const q = gridExpression('计算' + projection)
    if (q?.selection.by === 'predicate' && !q.selection.category && !q.selection.conditions.length &&
        !q.selection.expected && !q.selection.filter && !q.project && q.measures.length === 1)
      return { ...q, selection }
    return
  }
  const projected=matrixProjection(raw)
  if(projected)return projected
  if (
    raw.length > 112 ||
    !/[筛找挑]|选出/u.test(raw) ||
    /[;:\n]|清空|写入|改[成为到]|填入|保存|显示|隐藏|排序|只看|选中|其他|排除|不含|剔除|除了|不要|取消|算了|假如|如果|说|点击|先别|操作|画图|打开|按钮|工具|图表|复制|删除|切换|全部|所有/u.test(
      raw,
    )
  )
    return
  const words = raw.replace(/(?<!\d)[,。]|[,。](?!\d)/gu, '').replace(/[?。!呀呢啊吧呗哦啦哈]+$/u, '')
  const frame =
    /^(?:那|然后|现在|再|先|顺便|请你?|麻烦你?|帮忙|给我|帮我|替我){0,7}(?:把|将)?(?:筛选出?|筛出|筛一下|找出|选出|挑出)(.{3,64}?)的(?:那(?:些|批)|这(?:些|批))?([\p{L}·_]{1,14}?)(?:再|然后|之后|以后|后|接着|顺便|帮我){0,3}(计算|统计|算一算|算算|算|求|看看?|查)(?:一?下)?(?:(?:它们|他们|这些|这一批|这部分|其中)(?:的)?)?(.{2,50})$/u.exec(
      words,
    )
  if (!frame || !valid(frame[2]!) || /[行列]$|但|及|且|符合|另|不|或|再|然后|先|等/u.test(frame[2]!)) return
  const conditions = gridConditions(frame[1]!)
  if (!conditions?.length) return
  const projection = frame[4]!.replace(
    /(?:能有|共有|共计|一共是|一共有|总共有)?多少(?:个|笔|条|项|家|种|名|组)?$/u,
    '多少',
  )
  const selection = { by: 'predicate' as const, category: frame[2]!, conditions }
  if (/^(?:一共|总共|合计)?(?:多少|有几[个条项家名组]|几[个条项家名组])$/u.test(projection))
    return { kind: 'inquiry', selection, measures: [], op: 'count' }
  // An explicit unit constrains both operands, never discard it from
  // one side or silently compare quantities in different units.
  const unit = /^(.+?)的?总([人件册台份箱笔辆张天次])数(?:是多少|多少)?$/u.exec(projection)
  const q = gridExpression('计算' + (unit ? unit[1] + '总和' : projection))
  if (
    !q ||
    q.selection.by !== 'predicate' ||
    q.selection.category ||
    q.selection.conditions.length ||
    !['min', 'max', 'sum', 'mean'].includes(q.op)
  )
    return
  if (unit && q.project && q.project !== 'plus' && q.project !== 'minus') return
  const measures = unit
    ? q.measures.map((name) =>
        name.endsWith(unit[2] + '数') ? name : name.endsWith(unit[2]!) ? name + '数' : name + unit[2] + '数',
      )
    : q.measures
  return { ...q, measures, selection }
}

// A projection is a second axis, not arithmetic on the named fields.
// Require a concrete population plus an explicit reading or separate
// aggregate request. Keep both axes in the approved utterance and resolve
// each field against the live document before producing any result.
function matrixProjection(raw: string): Inquiry | undefined {
  if (
    !raw ||
    raw.length > 120 ||
    !/所有|全部|每[一\d个条家项种笔]|各|(?:不[超足到低高]|[高低大少小多]于|[够超]|至少|至多|以上|以内|以下|等于)/u.test(
      raw,
    )
  )
    return
  if (
    /[\r\n;:：]|(?:改[成为动]|生成|插入|调[整到]|复制|[删除填写撤换]|公式|设[为置]|标[记红出]|编辑|不要|算了|取消|别[动改]|排[除序]|合并|如果|或者|分组|之前|上次|导出|[他她]说|有人|密码|点击|切换|上传|发送|对比|比较|(?<!分)别的|之差|最[低高大小]|差[距额多少]|加起来|相加|相减|相乘|乘以|除以|一共|总共)/u.test(
      raw,
    )
  )
    return
  const words = raw
    .replace(/[?。!呀呢啊吧呗哦啦哈]+$/u, '')
    .replace(/^(?:嗯|那|现在|先|然后|再|接着|顺便|请你?|麻烦你?|帮我|替我|帮忙|给我|我想知道|我想要?|,){0,8}/u, '')
  const read = '(?:查|看|读|念|报|列|说|告诉我|算|统计|计算|核对)(?:一?下|出(?:来)?|一?遍|一?读|一?看|一?查|一?算)?'
  const scope =
    /^(?:(?:把|将)?(?:筛选出?|筛出|筛一下|找一?找|找出?|查找|选出|挑出))?(.{3,56}?)的(?:那(?:些|批)|这(?:些|批))?([\p{L}·_]{1,16}?)(?:,|然后|接着|后|把|将|,?再|的)(.+)$/u.exec(
      words,
    )
  const start = new RegExp(
    '^(' + read + ')?,?(?:把|将)?(?:全部|所有|每(?:一)?[个条家项种笔]|各(?:个)?)([\\p{L}·_]{1,16}?)(?:的|,)(.+)$',
    'u',
  ).exec(words)
  let category: string, rest: string
  let conditions: NonNullable<ReturnType<typeof gridConditions>> = []
  if (start) {
    category = start[2]!
    rest = start[3]!
  } else if (scope) {
    const tests = gridConditions(scope[1]!.replace(/[,](?=[^\d])/gu, ''))
    if (!tests?.length) return
    conditions = tests
    category = scope[2]!
    rest = scope[3]!
  } else return
  if (!valid(category) || /行列|^[行列]$|和|各|全部|所有|不|除|它|另一|中间|最近|前[几十\d]/u.test(category)) return
  const head = new RegExp(
    '^(?:,|之后|后|然后|接着|再|顺便|帮我|把|将|给我|逐条|逐项|依次|分别|都){0,6}(' +
      read +
      ')?(?:(?:它们|他们|这些|这一批|其中)(?:的)?)?(?:都|分别|依次|逐[项条])?',
    'u',
  ).exec(rest)!
  const tail =
    /(?:的)?(?:各自|分别|各|都)?(总和|总数|合计|均值|平均值)?(?:各自|分别|各|都|依次|给我|逐[项条]){0,3}(是多少|有多少|多少|(?:[念读报说列查]|核对)(?:一?遍|一?下|出来|给我听听?|一下给我听)|告诉我)?$/u.exec(
      rest.slice(head[0].length),
    )!
  const terms = rest
    .slice(head[0].length)
    .slice(0, tail.index)
    .split(/、|,|和|以及|还有|跟|与/u)
  if (
    terms.length > 3 ||
    terms.length < 1 ||
    terms.some(
      (s) =>
        s.length < 2 || !valid(s) || /它|给我|帮我|告诉|念|查下|读给|报一下|算一|总和|均值|都|别|序号|条件/u.test(s),
    )
  )
    return
  if (!tail[1] && !tail[2] && !head[1] && !start?.[1]) return
  // A single unfiltered field belongs to gridExpression, including its units and aliases.
  if (terms.length === 1 && (start || tail[1] || !/(?:报|读|念|列|告诉我|多少)/u.test(words))) return
  const op = tail[1] ? (/均/u.test(tail[1]) ? 'mean' : 'sum') : 'values'
  if (op !== 'values' && !/(?:各自|各列|各[有是]|分别|逐列)/u.test(words)) return
  if (op === 'values' && /统计|计算|算一?算|合计|平均|总和|总数|均值/u.test(words)) return
  return {
    kind: 'inquiry',
    selection: { by: 'predicate', conditions, category },
    op,
    measures: terms,
    perMeasure: true,
  }
}
