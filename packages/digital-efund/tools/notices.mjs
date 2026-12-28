// Restrict fact checks to requested drafts, not to every task that mentions
// a notification. The task and the host's amendments are the trusted inputs.
// A participant's opinion or an earlier digest cannot confirm a venue.
export function wantsNotice(text) {
  return text
    .split(/[，,。；;！？!\n]/)
    .some(
      (clause) =>
        !/(?:不必|不需要|不用|无需|不要|取消|别|仅核对|只核对).{0,12}(?:通知|公告|邀请|文案|群消息)/.test(
          clause,
        ) &&
        /(?:拟|写|起草|撰|编|改写|润色|生成|准备|草拟|出一[则条封份段]|给一[则条封份段])[^，,。；;\n]{0,30}(?:通知|公告|邀请|群消息|请柬|提醒文案)|(?:通知|公告|邀请函|群消息)(?:正文|文案|草稿|请用|以.{1,12}开头)/.test(
          clause,
        ),
    )
}

export function priceAndNotice(text) {
  return (
    wantsNotice(text) &&
    /(?:[0-9]\s*元|[¥￥]\s*\d)/.test(text) &&
    /(?:核算|复算|算出?|计算|复核|列出|给出).{0,16}(?:总价|余额|经费|预算|总额|金额|费用|总成本|支出)|(?:总价|费用|成本)(?:和|与|及|、)(?:预算|余额|缺口)/.test(
      text,
    ) &&
    !/(?:不必|不需要|不用|无需|不要|取消|别).{0,10}(?:核算|算出|计算|算总价|费用|预算)/.test(text)
  )
}

function singlePrice(text) {
  // One explicit per-person price and budget only. Multi-item orders,
  // group sizes, exceptions or ambiguous units stay with the participants.
  if (
    !priceAndNotice(text) ||
    /优惠|折扣|免费|补贴|减免|部分|另加|另收|另计|不参加|不含|额外|运费|服务费|税费|预留|每组|每桌|最多\d+人|至少\d+人|约\d+人|改为|原价|分别|折后/.test(
      text,
    ) ||
    (text.match(/\d+人|\d+名/g) ?? []).length !== 1 ||
    (text.match(/\d+元/g) ?? []).length !== 2
  )
    return
  const qty = text.match(/(?<![.\d-])([1-9]\d{0,5})(?:人(?!次|民币)|名(?:成员|员工|同事|参加者|参会者))/)?.[1]
  const price = text.match(
    /每人(?:一[杯瓶份套盒件张支个]|1[杯瓶份套盒件张支个]|单价|费用|价格)?(?:为|是|:)?(\d{1,6}(?:\.\d{1,2})?)元/,
  )?.[1]
  const cap = text.match(/(?:总预算|预算)(?:上限|不超过)?(?:为|是|:)?(\d{1,8}(?:\.\d{1,2})?)元/)?.[1]
  if (!qty || !price || !cap) return
  const cents = Math.round(Number(price) * 100) * Number(qty)
  const cost = cents / 100,
    delta = (cents - Math.round(Number(cap) * 100)) / 100
  const gap = delta > 0 ? '缺口' + delta + '元' : '余额' + -delta + '元'
  const formula = delta > 0 ? cost + '−' + cap : cap + '−' + cost
  return {
    budget: Number(cap),
    cost,
    delta,
    calculation:
      qty + '×' + price + '=' + cost + '元，' + formula + '=' + Math.abs(delta) + '元，预算' + gap + '。',
  }
}

function numeral(token) {
  if (/^\d+$/.test(token)) return Number(token)
  const digit = (s) => (s === '两' ? 2 : '零一二三四五六七八九'.indexOf(s))
  const [tens, units] = token.split('十')
  return units === undefined ? digit(tens) : 10 * (tens ? digit(tens) : 1) + (units ? digit(units) : 0)
}
const compact = (s) =>
  s
    .normalize('NFKC')
    .replace(/[\s*]/g, '')
    .replaceAll('星期', '周')
    .replaceAll('礼拜', '周')
    .replaceAll('周天', '周日')
    .replaceAll('本周', '周')
    .replace(/(\d月\d{1,2})号/g, '$1日')
function specifics(s) {
  const when = new Set(
    s.match(/(?:本|上|下)?周[一二三四五六日]|[今明后]天|今晚|明晚|\d{1,2}月\d{1,2}[日号]/g),
  )
  const where = new Set(
    s.match(
      /茶水间|大堂|休息区|餐厅|培训室|阅览室|多功能厅|前台|工位区|[A-Z]?\d{2,5}(?:号?会议室|室)|[A-Z]区(?:会议室)?|[A-Z]座|会议室[A-Z]\d*|[A-Z]会议室|(?<=[楼层]的?)会议室/g,
    ),
  )
  for (const [, n] of s.matchAll(/(?<![\d.])(\d{1,2}|[一二两三四五六七八九十]{1,3})(?:楼(?!梯)|层(?!级))/g))
    where.add(numeral(n) + '楼')
  const time = (period, hour, minute) => {
    if (/^(?:下午|晚上|晚间|中午)$/.test(period) && hour < 12) hour += 12
    when.add(hour * 60 + minute + 'm')
  }
  for (const m of s.matchAll(
    /(?<![.\d])([上下]午|早上|晚上|中午|早晨|晚间)?([01]?\d|2[0-3]):([0-5]\d)(?!\d)/g,
  ))
    time(m[1], Number(m[2]), Number(m[3]))
  for (const m of s.matchAll(
    /(?<![.\d第])([上下]午|早上|晚上|中午|早晨|晚间)?([01]?\d|2[0-3]|[一二两三四五六七八九十]{1,3})点(?![点几建议要问题说明内容])(半|[0-5]?\d分)?/g,
  )) {
    if (
      !m[1] &&
      /(?:这|那|以下|上述|以上|下列|前|后|最后|还有|共|总结|提出|提|第)$/.test(s.slice(0, m.index))
    )
      continue
    time(m[1], numeral(m[2]), m[3] === '半' ? 30 : parseInt(m[3] || '0', 10))
  }
  return { when, where }
}

// Changes are applied chronologically. In particular, “删掉 14 点和三楼”
// withdraws details even though both literal values occur in the request.
export function noticeTurns(job) {
  const lines = [job.text, ...(job.interventions ?? []).map((i) => i.text ?? '')]
  if (!lines.some(wantsNotice)) return []
  let draft = false,
    bill
  const when = new Set(),
    where = new Set()
  let freeTime = false,
    freePlace = false
  return lines.map((raw) => {
    const text = compact(raw.replace(/[\r\n]+/g, '。'))
    draft ||= wantsNotice(raw)
    if (
      text &&
      (!bill ||
        /元|(?:人数|数量|单价|价格|总价|预算|成本|人均).{0,6}(?:改|调|增|减|变|换|有误)|\d+(?:人|名)|优惠|折扣|另加|另计|另收|改价|不参加|免费|补贴/.test(
          text,
        ))
    )
      bill = singlePrice(text)
    // "改到周五，删除原来的时间和地点" only withdraws prior facts.
    // Keep the new details for this turn, including a reconfirmed hour or floor.
    const confirmed = new Set()
    const clauses = text.split(/[,。;!?]|(?:并且?|同时|然后|再)(?=删[除掉去]|取消|去掉|撤回|改[为成到至在]|换[为成到])/)
    for (const clause of clauses) {
      const change = clause.split(/改[成为到在至]|更正为|换[成为到]|调整[为到]/)
      const value = change.at(-1)
      const facts = specifics(value)
      const remove =
        /删掉|删除|删去|取消|去掉|不写|别写|虚构|编造|不要写|不确定|未确定|未确认|未定|待定|尚未|没有确认|不提供|省略|撤回/.test(
          value,
        )
      const previousOnly =
        remove &&
        /(?:原[来先定有本]?|旧|之前|此前|先前|上次|上一[轮版])的?(?:时间|日期|时段|钟点|地点|位置|场地|会场)/.test(value)
      const choice =
        !remove &&
        /(?:建议|推荐|代拟|自拟|自行(?:安排|确定|选择|决定|设定|拟定)|自由(?:拟定|安排|选择))/.test(clause)
      const time = /时间|日期|时段|钟点/.test(clause)
      const place = /地点|位置|场地|会场/.test(clause)
      const replacing = !remove && change.length > 1
      if ((time && (choice || remove)) || ((time || replacing) && facts.when.size)) freeTime = choice
      if ((place && (choice || remove)) || ((place || replacing) && facts.where.size)) freePlace = choice
      if (replacing) {
        // A revised hour alone does not cancel a confirmed day.
        const kinds = new Set([...facts.when].map((item) => item.endsWith('m')))
        for (const prior of when) if (kinds.has(prior.endsWith('m'))) when.delete(prior)
        if (facts.where.size) where.clear()
      }
      for (const [given, set, named] of [
        [facts.when, when, time],
        [facts.where, where, place],
      ]) {
        if (remove) {
          for (const item of named ? set : given)
            if (!previousOnly || !confirmed.has(item)) set.delete(item)
        } else {
          for (const item of given) {
            set.add(item)
            confirmed.add(item)
          }
        }
      }
    }
    return draft
      ? { when: freeTime ? null : new Set(when), where: freePlace ? null : new Set(where), bill }
      : undefined
  })
}
export const currentNotice = (job) => noticeTurns(job).at(-1)

export function noticeIssue(context, raw) {
  if (!context || !raw) return
  const text = compact(raw)
  const { when, where, bill } = context
  const found = specifics(text)
  const time = when && [...found.when].some((t) => !when.has(t))
  const place = where && [...found.where].some((t) => !where.has(t))
  if (time || place)
    return (
      '通知中有发起人未确认的' +
      (time && place ? '时间和地点' : time ? '时间' : '地点') +
      '，请删去或标为待定。'
    )
  if (!bill || /假如|假设|如果|例如|折后|原方案|上轮|并非|不是|不代表/.test(text)) return
  for (const [, label, n] of text.matchAll(
    /(?<!不是|未|非|不含|并非|不超|超出|超)(总费用|总支出|总成本|总价|饮品费|餐费|费用合计|预算余额|余额|结余|缺口|超支|超出预算|总?预算)(?:为|是|共计|共|:|=)?([+-]?\d+(?:\.\d+)?)元/g,
  )) {
    const expected = /^(?:总)?预算$/.test(label)
      ? bill.budget
      : /余额|结余/.test(label)
        ? -bill.delta
        : /缺口|超/.test(label)
          ? Math.max(0, bill.delta)
          : bill.cost
    if (Number(n) !== expected) return '费用与题面不符，请核对。' + bill.calculation
  }
}
