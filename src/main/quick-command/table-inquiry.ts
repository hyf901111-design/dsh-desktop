import { predicates, satisfies, type Test } from './table-constraints'
import { queryDimension } from './matrix-vocabulary'
import { matchesDimensionLabel, matchesLabel, type LiveFilter } from './table-filter'
import { categories } from './table-question'

type Reduction = 'sum' | 'mean' | 'gap' | 'values' | 'min' | 'max' | 'count' | 'list' | 'share'
type Selection =
  | { by: 'names'; labels: string[] }
  | { by: 'predicate'; conditions: Test[]; category?: string; expected?: number; filter?: LiveFilter }
  | { by: 'previous' }

export type Inquiry = {
  kind: 'inquiry'
  selection: Selection
  measures: string[]
  op: Reduction
  perMeasure?: true
  project?: 'minus' | 'plus' | 'product' | 'quotient'
}
// Opaque ordinals only. A receipt is usable only in the same editor,
// worksheet, orientation, selection and revision as the observed read.
export type ReadSet = { seriesBy: 'columns' | 'rows'; indices: number[] }

const invalid =
  /刚才改|改[到动成为]|调[高低整]|发送|删|添加|加[一上个]|写|插入|生成|放到|替换|复制|设置|填|创建|选[中取区]|筛选|排序|保留|日期|昨天|今天|上周|刚改|画图|公式|如果|不要|先别|停下|说|等一下|取消|行号|高亮|标[记出]|底色|图表|百分|单位|粘贴|新建|点击|打开|按下/u
const preamble =
  /^(?:嗯,?|那(?=[,这请帮麻])|请你?|麻烦你?|劳驾|给我|替我|帮我|咱们|顺便|再|先|那就|帮忙|接下来|接着|查一?查|看一?看|我想知道|告诉我|对比|比较|核对|算一?算|计算|算|查|看|只看|统计|一下|(?<=[看算查比对找])下|当前这张表[中里]?|表格?[中里]|把|将|,){0,9}/u
const term = /^[\p{L}\d_.·-]{1,36}$/u
const separator = /、|以及|还有|和|与|跟|,/u
const operators = [
  ['sum', /加(?:起|在一[起块])来?|合起来|合计|总计|总和|一共|总共/u],
  ['mean', /平均(?:数|值|下来)?/u],
  ['gap', /相差|差[了额]?|差距(?:是|有)?|差值/u],
  ['values', /分别|各自/u],
  ['min', /最[小少低]/u],
  ['max', /最[大多高]/u],
] as const
const endings = operators.map(([op, word]) => ({
  op,
  pattern: new RegExp(
    '^(.{2,98}?)(?:的)?(?:' + word.source + ')(?:的是|是|有)?(?:多少|几|哪个|哪一个|谁|哪[个家]最[高低])?$',
    'u',
  ),
}))

function subjects(input: string) {
  const parts = input.split(separator)
  if (!parts.length || parts.length > 6 || parts.some((w) => !term.test(w)) || new Set(parts).size !== parts.length)
    return
  return parts
}

// Parse the relation, cohort and reduction separately. This pass cannot
// name an address or send document contents to a planner.
export function tableInquiry(text: string): Inquiry | undefined {
  if (text.length > 132 || invalid.test(text)) return
  const words = text.replace(preamble, '').replace(/[。!?呗了呀呢啊吧哦]+$/u, '')
  for (const { op, pattern } of endings) {
    const body = pattern.exec(words)?.[1]
    if (!body) continue
    const prior =
      /^(?:(?:刚才|刚刚)(?:查到|提到|找到|筛出来)?的?)?[这那](?:些|几[个条位家项组笔座])(?:记录|条目)?的?(.+)$/u.exec(
        body,
      )
    if (prior) {
      const measures = subjects(prior[1]!)
      if (measures) return { kind: 'inquiry', selection: { by: 'previous' }, measures, op }
      return
    }
    const cut = body.split('的')
    if (cut.length !== 2 || !cut[0] || !cut[1]) return
    const conditions = predicates(cut[0])
    if (conditions) {
      // A locative inside a continuous utterance may actually begin
      // the field name. Defer that boundary to the live sheet.
      const pieces = cut[1].split(/(?:[里中],|,)/u)
      const measures = subjects(pieces.at(-1)!)
      const category = pieces.length === 2 ? pieces[0] : undefined
      if (!measures || pieces.length > 2 || (category !== undefined && !term.test(category))) return
      return {
        kind: 'inquiry',
        selection: { by: 'predicate', conditions, ...(category && { category }) },
        measures,
        op,
      }
    }
    const labels = subjects(cut[0]),
      measures = subjects(cut[1])
    if (!labels || !measures || labels.length > 1 === measures.length > 1) return
    return { kind: 'inquiry', selection: { by: 'names', labels }, measures, op }
  }
}

type Member = { index: number; name: string; key: string }
type Matrix = {
  rows: Member[]
  category: string
  seriesBy: ReadSet['seriesBy']
  column: (name: string) => { name: string; values: number[] }
}
const normalized = (s: string) => s.normalize('NFKC').toLowerCase().trim()
const bad = '没有唯一匹配这些记录和数值字段，请说出完整名称'
function number(value: number) {
  if (!Number.isFinite(value) || Math.abs(value) > Number.MAX_SAFE_INTEGER) throw Error('数值超出可核对范围')
  return Number(value.toPrecision(15))
}
export function evaluateInquiry(request: Inquiry, matrix: Matrix, previous?: ReadSet) {
  const { selection, op } = request
  const { rows, seriesBy, category, column } = matrix
  const numeric = (name: string) => {
    const data = column(name)
    if (data.values.length !== rows.length || rows.some((r) => !Number.isFinite(data.values[r.index - 1])))
      throw Error(bad)
    return data
  }
  let columns = request.measures.map(numeric)
  if (new Set(columns.map((c) => c.name)).size !== columns.length) throw Error(bad)
  if (request.project) {
    if (columns.length !== 2) throw Error(bad)
    const [a, b] = columns as [(typeof columns)[number], (typeof columns)[number]]
    const operator = request.project
    const sign = { minus: '−', plus: '+', product: '×', quotient: '÷' }[operator]
    columns = [
      {
        name: a.name + sign + b.name,
        values: a.values.map((x, i) => {
          const y = b.values[i]!
          if (operator === 'quotient' && y === 0) throw Error('有记录的分母为零，无法比较')
          return number(
            operator === 'minus' ? x - y : operator === 'plus' ? x + y : operator === 'product' ? x * y : x / y,
          )
        }),
      },
    ]
  }
  let hits: Member[]
  let basis = ''
  if (selection.by === 'previous') {
    if (!previous || previous.seriesBy !== seriesBy || !previous.indices.length)
      throw Error('刚才的结果范围已失效，请重新说出条件')
    hits = rows.filter((r) => previous.indices.includes(r.index))
    if (hits.length !== previous.indices.length) throw Error(bad)
  } else if (selection.by === 'predicate') {
    if (
      selection.category &&
      !(selection.filter && (selection.category === (seriesBy === 'columns' ? '行' : '列') || selection.category === '记录')) &&
      !categories(category).includes(normalized(selection.category)) &&
      !queryDimension(category, normalized(selection.category))
    )
      throw Error(bad)
    const tests = selection.conditions.map((c) => ({ data: numeric(c.field), limit: c.limit }))
    // Evaluate relative limits against the whole original population,
    // including records that a second condition will later exclude.
    const { filter } = selection
    let include = (_: Member) => true
    if (filter?.by === 'mean') {
      const data = numeric(filter.field)
      const threshold = number(data.values.reduce((sum, x) => sum + x, 0) / rows.length)
      tests.push({ data, limit: { op: filter.op, value: threshold } })
      basis = data.name + '全表平均 ' + threshold + '，'
    } else if (filter?.by === 'label') {
      if (!matchesDimensionLabel(category, normalized(filter.dimension)) || rows.some((r) => !r.key))
        throw Error(bad)
      include = (row) => matchesLabel(filter, row.key)
    }
    hits = rows.filter((r) => include(r) && tests.every((t) => satisfies(t.data.values[r.index - 1]!, t.limit)))
    if (selection.expected !== undefined && selection.expected !== hits.length)
      throw Error('当前范围有 ' + hits.length + ' 项，与所说的 ' + selection.expected + ' 项不符，请指定记录')
  } else {
    hits = selection.labels.map((name, i) => {
      const token = normalized(name)
      // The beginning of a coordinated question can be a lead-in or
      // part of a proper name. Resolve against both spellings, read-only.
      const spoken = i === 0 && selection.labels.length > 1
        ? token.replace(/^(?:那现在|那再|那|现在|再)(?=.{2,})/u, '') : token
      const exact = rows.filter((r) => r.key === token || r.key === spoken)
      // Abbreviations are read-only and may omit only the actual common
      // category suffix, never an arbitrary substring of a person's name.
      const shortened =
        token.length >= 2 && rows.every((r) => r.key.endsWith(category))
          ? rows.filter((r) => r.key === token + category)
          : []
      const row = exact.length + shortened.length === 1 ? (exact[0] ?? shortened[0]) : undefined
      if (!row) throw Error(bad)
      return row
    })
    if (new Set(hits).size !== hits.length) throw Error(bad)
  }
  if (op === 'list' || op === 'count' || op === 'share') {
    if (selection.by !== 'predicate' || (!selection.conditions.length && !selection.filter) || columns.length || !rows.length) throw Error(bad)
    const result = basis + '符合条件的' + category + '共 ' + hits.length + ' 项'
    const details =
      hits.length === 1 && op === 'list' && selection.conditions.length > 0
        ? '（' +
          selection.conditions
            .map((test) => {
              const field = numeric(test.field)
              return field.name + ' ' + field.values[hits[0]!.index - 1]
            })
            .join('，') +
          '）'
        : ''
    const summary =
      op === 'share'
        ? '（' +
          hits.length +
          '/' +
          rows.length +
          '），占 ' +
          Number(((100 * hits.length) / rows.length).toFixed(2)) +
          '%'
        : op === 'list' && hits.length
          ? '，' +
            hits
              .slice(0, 8)
              .map((t) => t.name)
              .join('、') +
            (hits.length > 8 ? '等' : '')
          : ''
    return {
      answer: result + summary + details,
      ...(hits.length && { subset: { seriesBy, indices: hits.map((h) => h.index) } }),
    }
  }
  if (!hits.length) return { answer: '没有符合筛选条件的记录' }
  if (request.perMeasure) {
    if (selection.by !== 'predicate' || request.project || !columns.length || columns.length > 3) throw Error(bad)
    const subset = { seriesBy, indices: hits.map((h) => h.index) }
    if (op === 'values') {
      if (hits.length * columns.length > 18) throw Error('结果太长，请减少字段或收窄范围')
      const header = columns.map((c) => c.name).join('、')
      const items = hits.map((row) => row.name + ' ' + columns.map((c) => number(c.values[row.index - 1]!)).join('、'))
      return { answer: header + '，' + items.join('；'), subset }
    }
    if (op !== 'sum' && op !== 'mean') throw Error(bad)
    const items = columns.map((c) => {
      const sum = hits.reduce((n, row) => n + c.values[row.index - 1]!, 0)
      return c.name + ' ' + number(op === 'sum' ? sum : sum / hits.length)
    })
    return {
      answer: hits.length + ' 项，' + (op === 'sum' ? '分别合计' : '分别平均') + '，' + items.join('，'),
      subset,
    }
  }
  const oneColumn = columns.length === 1
  if (!oneColumn && op !== 'values' && op !== 'gap') throw Error('请指定同一个数值字段进行比较')
  const entries = hits.flatMap((r) =>
    columns.map((c) => ({ row: r, label: oneColumn ? r.name : c.name, value: c.values[r.index - 1]! })),
  )
  const title = oneColumn ? columns[0]!.name : hits[0]!.name
  const prefix = selection.by === 'names' ? '' : hits.length + ' 项，'
  const answer = (summary: string, chosen = hits) => ({
    answer: prefix + title + summary,
    subset: { seriesBy, indices: chosen.map((r) => r.index) },
  })
  if (op === 'gap' || op === 'values') {
    if ((op === 'gap' && entries.length !== 2) || entries.length > 8 || (!oneColumn && hits.length > 1))
      throw Error('请明确要比较的两项或缩小范围')
    const gap = op === 'gap' ? '相差 ' + number(Math.abs(entries[0]!.value - entries[1]!.value)) : ''
    return answer(gap + '，' + entries.map((x) => x.label + ' ' + x.value).join('、'))
  }
  const values = entries.map((e) => e.value)
  if (op === 'min' || op === 'max') {
    const n = op === 'min' ? Math.min(...values) : Math.max(...values)
    const ties = entries.filter((e) => e.value === n).map((e) => e.row)
    return answer(
      (op === 'min' ? '最低 ' : '最高 ') +
        n +
        '，' +
        ties
          .slice(0, 8)
          .map((t) => t.name)
          .join('、') +
        (ties.length > 8 ? '等 ' + ties.length + ' 项' : ''),
      ties,
    )
  }
  const sum = values.reduce((total, value) => total + value, 0)
  return answer(op === 'sum' ? '合计 ' + number(sum) : '平均 ' + number(sum / values.length))
}
