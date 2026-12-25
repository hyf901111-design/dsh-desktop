// Compute only explicit two-column counts. Do not infer headers from prose,
// interpret dates as pairs or sum a mixture of totals and individual rows.
// A correction can change any cell, so callers pass only the current input.
export function pairedCounts(input) {
  const text = input.normalize('NFKC')
  if (!/转化|率|占比|合计|总数|总量/.test(text)) return
  const field =
    '(曝光|浏览|访问|到访|线索|投放|送达|邀请|点击|注册|参与|报名|到场|出席|下单|成交|支付|付费|领取|核销|申请|通过|提交|完成|成功|打开|回复|转化)(人数|用户数|次数|量|数)?'
  const header = new RegExp(
    '(' + field + ')\\s*/\\s*(' + field + ')\\s*(?:分别)?(?:如下|为|是)?\\s*:?\\s*',
    'g',
  )
  const matches = [...text.matchAll(header)]
  if (matches.length !== 1) return
  const [match] = matches
  const [, left, first, , right, second] = match
  if (first === second) return
  const list = text.slice(match.index + match[0].length).split(/[。！？!?；;\n]/)[0]
  const cells = list.split(/\s*[、,]\s*/)
  if (cells.length < 2 || cells.length > 20 || /合计|小计|总计|总数|全部|总体|整体/.test(list)) return
  const rows = [],
    ratios = [],
    labels = new Set()
  let total = 0,
    actual = 0
  const rate = (a, b) => (Math.round((b * 10000) / a) / 100).toFixed(2) + '%'
  for (const cell of cells) {
    const parsed = /^\s*([\p{L}][\p{L}\d_-]{0,10}?)\s*:?\s*(\d{1,9})\s*\/\s*(\d{1,9})\s*$/u.exec(cell)
    if (!parsed || labels.has(parsed[1])) return
    const [, name, x, y] = parsed
    const a = Number(x),
      b = Number(y)
    if (!a || b > a) return
    labels.add(name)
    ratios.push({ name, base: a, value: b })
    total += a
    actual += b
    rows.push(name + ' ' + b + '÷' + a + '=' + rate(a, b))
  }
  const calculation =
    left +
    '合计 ' +
    total +
    '，' +
    right +
    '合计 ' +
    actual +
    '。' +
    right +
    '÷' +
    left +
    '：' +
    rows.join('，') +
    '，总体 ' +
    actual +
    '÷' +
    total +
    '=' +
    rate(total, actual) +
    '。'
  return { left, right, metric: second, groups: [...labels], calculation, ratios, total, actual }
}

// A fixed price and maximum capacity for the same unit determine a lower
// bound. Require one unambiguous set of amounts, with matching units.
export function capacityPlan(text) {
  if (
    !/预算|成本|花费|费用/.test(text) ||
    /优惠|折扣|免费|补贴|另收|另加|阶梯|另计|分别|原价|折后|减免|可选|更改|调整|改为|必须满|必须坐满|要求满|不可空|不得空|不允许空|不得混|不能拼|不足\s*\d/.test(
      text,
    )
  )
    return
  const prices = [
    ...text.matchAll(
      /每([组桌车箱批套间辆包班])(?:固定|价格|单价|费用|成本|收费|需|花费|租金)?(?:为|是|[:：])?\s*([1-9]\d{0,6})\s*元/g,
    ),
  ]
  const sizes = [
    ...text.matchAll(
      /每([组桌车箱批套间辆包班])(?:至多|最多|上限|最大容量为|容量为)(?:可|能)?(?:容纳|接待|安排|装下|装|坐|载|乘坐)?\s*([1-9]\d{0,6})\s*([人件份名])/g,
    ),
  ]
  const needs = [
    ...text.matchAll(
      /(?:覆盖|共有|共计|总计|总共|一共|需要安排|总人数为|必须安排|共)\s*([1-9]\d{0,6})\s*([人件份名])/g,
    ),
  ]
  const budgets = [...text.matchAll(/预算(?:上限|最多|不超过)?(?:为|是|[:：])?\s*([1-9]\d{0,8})\s*元/g)]
  if (
    [prices, sizes, needs, budgets].some((list) => list.length !== 1) ||
    (text.match(/\d+\s*元/g) ?? []).length !== 2
  )
    return
  const [, unit, price] = prices[0],
    [, capacityUnit, size, kind] = sizes[0],
    [, need, target] = needs[0]
  if (unit !== capacityUnit || kind !== target) return
  const count = Math.ceil(Number(need) / Number(size)),
    cost = count * Number(price),
    delta = cost - Number(budgets[0][1])
  return { unit, need, target, count, cost, delta, price, size, capacity: count * Number(size) }
}

function capacityCheck(text) {
  const plan = capacityPlan(text)
  if (!plan) return
  const { unit, need, target, count, cost, delta, price, size, capacity } = plan
  return (
    '按指定单价和容量上限，' +
    need +
    target +
    '÷' +
    size +
    '向上取整至少 ' +
    count +
    unit +
    '，' +
    count +
    '×' +
    price +
    '=' +
    cost +
    '元。' +
    (delta > 0 ? '超出预算 ' + delta + '元。' : '预算余额 ' + -delta + '元。') +
    '实际需求 ' +
    need +
    target +
    '，总容量 ' +
    capacity +
    target +
    '，容量足够。上限不要求装满，余量不能算作超载。'
  )
}

// Express a fixed opening or closing segment in elapsed minutes. Avoid
// guessing start times, or silently fitting an impossible interval.
export function fixedSlot(text) {
  const totals = [
    ...text.matchAll(
      /(?:总共|共计|总时长|总时间|全程|整场|合计)(?:改为|调整为|缩短至|改成|为|是|至)?\s*([1-9]\d{0,2})\s*分钟/g,
    ),
  ]
  const edges = [
    ...text.matchAll(
      /(?:^|[\s,。;])(最后|开头|最初|前)\s*([1-9]\d{0,2})\s*分钟\s*(?:留给|预留给|用于|做|安排|进行)?\s*(问答|讨论|答疑|提问|演示|交流|总结|互动|开场|练习|复盘|介绍|休息)(?=[,。;!\s]|$)/g,
    ),
  ]
  if (totals.length !== 1 || edges.length !== 1) return
  const total = Number(totals[0][1]),
    duration = Number(edges[0][2])
  return { total, duration, name: edges[0][3], start: edges[0][1] === '最后' ? total - duration : 0 }
}
function timetable(text) {
  const slot = fixedSlot(text)
  if (!slot) return
  const { total, duration, name, start } = slot
  if (duration > total) return '指定时段超过总时长，两项要求冲突，不能按原条件排入。'
  return (
    '总时长 ' +
    total +
    ' 分钟，固定' +
    name +
    '时段为第 ' +
    start +
    '–' +
    (start + duration) +
    ' 分钟（' +
    duration +
    ' 分钟），其他环节共用 ' +
    (total - duration) +
    ' 分钟。'
  )
}

export function arithmetic(input) {
  const text = input.normalize('NFKC')
  return pairedCounts(text)?.calculation ?? capacityCheck(text) ?? timetable(text)
}
