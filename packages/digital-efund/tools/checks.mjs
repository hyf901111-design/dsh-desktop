import { noticeTurns } from './notices.mjs'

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
  return pricedCapacity({ unit, need, target, price, size, budget: Number(budgets[0][1]) })
}

function pricedCapacity({ unit, need, target, price, size, budget }) {
  const count = Math.ceil(Number(need) / Number(size))
  const cost = count * Number(price)
  return {
    unit,
    need,
    target,
    count,
    cost,
    delta: cost - budget,
    price,
    size,
    budget,
    capacity: count * Number(size),
  }
}

// Only a literal replacement of identified fields can inherit terms. If a
// qualification is not understood, suspend the calculation until a complete
// specification is supplied again. Do not look through that gap into old terms.
function amendCapacity(prev, text) {
  if (!text) return prev
  const request = text.normalize('NFKC').trim()
  const full = capacityPlan(request)
  if (full || !prev) return full
  const { unit, target } = prev
  const replace =
    '(?:改为|改成|改到|调整为|调整到|更正为|变为|换成|仍为|还是|仍是|保持在|现在为|定为|为|是|:)'
  const labels = {
    人: '人数|总人数|参加人数|参会人数|乘车人数|参与人数',
    件: '件数|总件数',
    份: '份数|总份数',
    名: '人数|总人数|参加人数|参会人数|参与人数',
  }
  const fields = [
    ['size', '每' + unit + '(?:最多(?:可)?(?:容纳|载|坐|装|装下)?|容量|上限|最大容量)', target],
    ['price', '(?:每' + unit + '(?:的)?(?:成本|单价|费用|租金|价格)?|单价)', '元'],
    ['budget', '(?:预算|预算上限|总预算)', '元'],
    [
      'need',
      '(?:' +
        labels[target] +
        '|数量|总量|总需求|需求量|总数量|(?!(?:每|单|预留|剩余|额外|新增|备用))[\\u4e00-\\u9fff]{1,6}(?:总)?数量)',
      target,
    ],
  ]
  const updates = {}
  for (let clause of request
    .replace(/[ \t]/g, '')
    .split(/[,，;。!\n、]/)
    .filter(Boolean)) {
    clause = clause.replace(/^(?:请)?(?:只|仅)?(?:把|将)?/, '')
    if (
      /^(?:其余|其他|其它|其余的|其他的)(?:条件|要求|条件和输出要求|条件和要求|内容|参数|均|都)?(?:均|都)?(?:保持不变|不变|同上|照旧|沿用上一轮|不改)$/.test(
        clause,
      )
    )
      continue
    const field = fields.find(([, label, suffix]) =>
      new RegExp('^' + label + replace + '[1-9]\\d{0,6}' + suffix + '$').test(clause),
    )
    if (!field || field[0] in updates) return
    updates[field[0]] = Number(clause.match(/\d+/)[0])
  }
  if (Object.keys(updates).length) return pricedCapacity({ ...prev, ...updates })
}

export function capacityTurns(job) {
  const plans = [capacityPlan(job.text.normalize('NFKC'))]
  for (const change of job.interventions ?? []) plans.push(amendCapacity(plans.at(-1), change.text?.trim()))
  return plans
}

export const currentCapacity = (job) => capacityTurns(job).at(-1)

// Personal answers stay under their original instructions. A reassignment
// without new instructions leaves the existing clock range intact.
export function contributionTurns(job) {
  const notices = noticeTurns(job)
  const agendas = agendaTurns(job)
  let window
  return capacityTurns(job).map((capacity, index) => {
    const text = index ? job.interventions[index - 1].text?.trim() : job.text
    if (text) window = eventWindow({ text })
    const end = job.source && job.mode === 'same' && !job.context && job.intent !== 'delegate' && text
      ? meetingEnd(text) : undefined
    return { capacity, window, agenda: agendas[index], notice: notices[index], end }
  })
}

function capacityCheck(plan) {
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
const clock = (n) =>
  String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0')
const clockRange = (start, end) => ({ start, end, display: clock(start) + '–' + clock(end) })

function startFor(text) {
  const starts = [...text.matchAll(
    /(?<![\d:])(?:(上午|早上|下午|晚上)\s*)?([01]?\d|2[0-3]|十一|十二|[一二两三四五六七八九十])(?::([0-5]\d)|点(半|整)?)(?!\d)/g,
  )]
  if (starts.length !== 1) return
  const [hit] = starts
  if (!/^\s*(?:开始|开场|开会)/.test(text.slice(hit.index + hit[0].length))) return
  const [, period, h, m, suffix] = hit
  if (!period && !m) return
  const spoken = '零 一 二 三 四 五 六 七 八 九 十 十一 十二'.split(' ')
  let hour = /^\d+$/.test(h) ? Number(h) : spoken.indexOf(h.replace('两', '二'))
  if (period && (hour < 1 || hour >= 12)) return
  if (period === '下午' || period === '晚上') hour += 12
  return hour * 60 + (suffix === '半' ? 30 : Number(m ?? 0))
}

// Answer a single, unambiguous clock question. If the duration is
// approximate, multi-part, or crosses midnight, leave it to the responder.
export function meetingEnd(input) {
  const text = input.normalize('NFKC')
  if (!/开会|会议|例会|周会|晨会/.test(text) || !/结束|散会|几点开完/.test(text) ||
      /约|左右|至少|最多|不超过|以内|另加|不到|推迟|变更|加时|延长|提前|预计|跨天|小时|次日|或/.test(text) ||
      text.split('分钟').length !== 2) return
  const start = startFor(text)
  if (start === undefined) return
  const found = text.match(/(?:时长|持续|历时|总长|全程)(?:为|是|:)?\s*([1-9]\d{0,2}|[一二两三四五六七八九]?十[一二三四五六七八九]?|[一二两三四五六七八九])\s*分钟/)
  if (!found) return
  const digits = '零一二三四五六七八九'
  const [tens, units] = found[1].replace('两','二').split('十')
  const duration = Number(found[1]) || (units === undefined ? digits.indexOf(tens)
    : (tens ? digits.indexOf(tens) : 1) * 10 + digits.indexOf(units))
  if (!duration || start + duration >= 1440) return
  const end = clock(start + duration)
  return { end, calculation: clock(start) + ' 开始，持续 ' + duration + ' 分钟，' + end + ' 结束。' }
}

// Compute only fully allocated, sequential agendas. A day part disambiguates
// a spoken hour. Never invent missing slots or carry old times into edits.
export function specifiedAgenda(input) {
  const text = input.normalize('NFKC')
  if (
    !/议程|例会|周会|晨会|会议|起止|时间表|日程/.test(text) ||
    /并行|同时进行|多场|次日|跨天|大约|左右|至少|最多|不超过|以内|另加|备选|顺序不限|自行排序|或/.test(text)
  ) return
  const start = startFor(text)
  if (start === undefined) return
  const total = text.match(/(?:总长|总时长|总共|共计|全程)(?:仍为|为|是|:)?\s*([1-9]\d{0,2})\s*分钟/)
  if (!total && /合计|总共|总计|共计|总长|时长|全程|小时|其余|剩余|另有|待定|机动|预留|中途|间隔|每[段个]\s*\d/.test(text)) return
  const slots = text.split(/[、,。;:\n]/).map(line =>
    line.trim().match(/^([\p{L}]{1,12}?)\s*([1-9]\d{0,2})\s*分钟$/u),
  ).filter(match => match && !/总长|总时长|总共|共计|全程|约|其余|剩余|合计|预留|开头|最后|取消|改为/.test(match[1]))
  if (slots.length < 2 || slots.length > 12 || slots.length + (total ? 1 : 0) !== (text.match(/\d\s*分钟/g) ?? []).length ||
    new Set(slots.map(s => s[1])).size !== slots.length) return
  let end = start
  const parts = slots.map(([, name, duration]) => {
    const from = end
    end += Number(duration)
    return { name, ...clockRange(from, end) }
  })
  if (end > 1440 || (total && end - start !== Number(total[1]))) return
  const span = clockRange(start, end)
  const calculation = '整场时间 ' + span.display + '。' +
    parts.map(p => p.name + ' ' + p.display).join('，') +
    '。合计 ' + (end - start) + ' 分钟。仅用这些时段，不能额外分配时间。'
  return { ...span, parts, calculation }
}

// A change of assignments alone preserves the plan. For duration edits
// require an explicit start and a full replacement of the same ordered list.
// A partial update must never turn the previous timings into current facts.
function agendaTurns(job) {
  const plans = [specifiedAgenda(job.text)]
  for (const change of job.interventions ?? []) {
    const text = change.text?.trim().normalize('NFKC')
    const previous = plans.at(-1)
    if (!text) {
      plans.push(previous)
      continue
    }
    if (!/(?:改为|改成|调整为)\s*\d{1,3}\s*分钟/.test(text)) {
      plans.push(specifiedAgenda(text))
      continue
    }
    const restated = text
      .replace(/(?:也)?(?:改为|改成|调整为)(?=\s*[1-9]\d{0,2}\s*分钟)/g, '')
      .replace(/按(?:照)?新时长/g, '')
    const edited = previous && specifiedAgenda(restated)
    plans.push(edited && edited.parts.length === previous.parts.length &&
      edited.parts.every((part, i) => part.name === previous.parts[i].name) ? edited : undefined)
  }
  return plans
}
export const currentAgenda = (job) => agendaTurns(job).at(-1)

// A clock range for the whole event contains the reserved segment. Do not
// infer a start time from a deadline or carry old times past an amendment.
export function eventWindow(job) {
  const text = (job.interventions?.findLast((v) => v.text?.trim())?.text ?? job.text).normalize('NFKC')
  if (
    !/(?:活动|会议|培训|分享会|整场|全程|讲座)(?:的)?(?:起止)?(?:时间|时段|起止)/.test(text) ||
    /并行|同时进行|多场|多套|次日|第二天|不含|不包括|不计入|另加|额外|以内|最多|不超过|大约|可提前/.test(text)
  )
    return
  const times = [...text.matchAll(/(?<!\d)([01]?\d|2[0-3]):([0-5]\d)(?!\d)/g)]
  if (times.length !== 1) return
  const [hit] = times
  const before = text.slice(0, hit.index)
  if (
    !/^\s*(?:开始|开场|开会|起[，,。\s])/.test(text.slice(hit.index + hit[0].length)) &&
    !/(?:开始|开场|起始)时间(?:为|是|定为|:)?\s*$/.test(before)
  )
    return
  if (/下午|晚上|晚间|傍晚/.test(before.slice(-5)) && Number(hit[1]) < 12) return
  const fixed = fixedSlot(text.replace(/(^|[\s,。;])时长/g, '$1总时长'))
  if (!fixed || fixed.duration > fixed.total) return
  const start = Number(hit[1]) * 60 + Number(hit[2])
  const end = start + fixed.total
  if (end > 24 * 60) return
  const event = clockRange(start, end)
  const portion = clockRange(start + fixed.start, start + fixed.start + fixed.duration)
  const label =
    text.match(/(?:活动|会议|培训|分享会|讲座)(?:的)?(?:起止)?(?:时间段?|时段|起止)/)?.[0] ?? '整场时间段'
  return {
    event,
    portion,
    name: fixed.name,
    calculation:
      `${label}：${event.display}（整场${fixed.total}分钟，含${fixed.name}）。` +
      `${fixed.name}时间段：${portion.display}（其中${fixed.duration}分钟）。` +
      '两个时段是包含关系。保留整场的起止时刻。',
  }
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

// Explicit flat unit price, one matching quantity and one budget. Use
// integer cents, and decline rather than guess at discounts or extra lines.
export function unitBudget(input) {
  const text = input.normalize('NFKC')
  if (!/预算/.test(text) || !/费用|单价|总[价额]|总(?:成本|餐费|费用)|余额|结余|还剩|剩余|超支|余款|花费/.test(text) ||
      /约|预计|近似|或|折|优惠|免费|含税|另|补贴|阶梯|减免|满减|改为|调整|涨|降|单独计|每天|每日|每周|每月|每次|每晚|每小时|多次|预留|至少|至多|最多|不超过|退款|加收|税费|服务费|运费|额外|原价|附加|分摊|[+\-%~]/.test(text) ||
      (text.match(/\d+(?:\.\d+)?/g) ?? []).length !== 3 || (text.match(/元/g) ?? []).length !== 2) return
  const price = text.match(/每([人件份个张套本桌])(?:固定)?(?:餐费|票价|价格|单价|费用|成本|收费|需|花费|租金)?(?:为|是|:)?\s*(\d{1,6}(?:\.\d{1,2})?)\s*元/)
  const quantity = text.match(/(?<![\d.])([1-9]\d{0,5})\s*([人件份个张套本桌])/)
  const budget = text.match(/(?:总)?预算(?:为|是|:)?\s*(\d{1,8}(?:\.\d{1,2})?)\s*元/)
  if (!price || !quantity || !budget || price[1] !== quantity[2]) return
  const cents = amount => Math.round(Number(amount) * 100)
  const cost = cents(price[2]) * Number(quantity[1])
  const remainder = cents(budget[1]) - cost
  const calculation = '总费用 ' + cost / 100 + ' 元，' +
    (remainder >= 0 ? '预算余额 ' + remainder / 100 : '超出预算 ' + -remainder / 100) + ' 元。'
  return { cost: cost / 100, remainder: remainder / 100, calculation }
}

export function arithmetic(input, plan) {
  const text = input.normalize('NFKC')
  return pairedCounts(text)?.calculation ?? capacityCheck(plan ?? capacityPlan(text)) ?? unitBudget(text)?.calculation ?? timetable(text)
}
