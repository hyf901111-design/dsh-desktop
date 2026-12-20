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
  /^(?:(?:这|那)?(?:所有|全部|每(?:一?[个条家项位名种单]?)|各个?)(.{1,18}?)(?:所?对应)?的|(?:整张表|全表|表格?|当前表格?)(?:里|中)?的?)(.+)$/u
const total = '(?:合计|合起来|合在一起|加起来|加在一起|之和|相加|总共|一共|总计|总量|总数|总和)'
const mean = '(?:平均(?:值|数|下来)?|均值)'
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
    !/(?:所有|每|全部|各|最|全表|整张|加起|总和|合计|均值|平均|总计|相加|总数)/u.test(text)
  )
    return
  const words = text
    .replace(/(?<!\d)[,。]|[,。](?!\d)/gu, '')
    .replace(/[。呀呢啊吧呗哦啦!?]+$/u, '')
    .replace(/(?:对不对|对吗|是否正确|是多少来着)$/u, '')
  if (reject.test(words)) return
  let s = words.replace(prefix, '')
  const lead = words.slice(0, words.length - s.length)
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
    selection: { by: 'predicate', conditions: [], ...(category && { category }) },
    measures,
    op,
    ...(project && { project }),
  }
}
