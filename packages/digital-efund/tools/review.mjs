import { fixedSlot, pairedCounts, currentCapacity, eventWindow, currentAgenda } from './checks.mjs'
import { currentNotice, noticeIssue } from './notices.mjs'
import { acceptancePlan, missingData, recordCount, wantsAdvice } from './briefs.mjs'

// Offline checks for unambiguous, mechanically testable output constraints.
// These are warnings, not a factual endorsement or a reason to call the model.
const instructions = (job) =>
  [...(job.interventions ?? []).map((c) => c.text).reverse(), job.text].map((t) => t.normalize('NFKC'))
export function lastLimit(job) {
  for (const text of instructions(job)) {
    if (/不限字数|取消字数|不限制字数|字数不限/.test(text)) return
    const limits = [
      ...text.matchAll(
        /(?:不超过|最多|限|控制在|少于|上限为?)\s*([1-9]\d{0,4})\s*(?:个)?字|([1-9]\d{0,4})\s*(?:个)?字以?内/g,
      ),
    ]
    const limit = limits.at(-1)
    if (limit) return Number(limit[1] ?? limit[2]) - (limit[0].startsWith('少于') ? 1 : 0)
  }
}

function scheduleText(text) {
  return text
    .normalize('NFKC')
    .replace(/\*\*/g, '')
    .split(/\n[ \t]*\(?(?:说明|备注|核算过程|核对说明|核对|验算|核算|校验)\s*:/)[0]
}

export function requestedSegments(job) {
  for (const line of instructions(job)) {
    const hit = line.match(
      /(?:^|[^\d])([二两三四五六七八九十]|[2-9]|1\d)\s*(?:个)?(?:环节|阶段|段)(?![文话落])/,
    )
    if (hit) return Number(hit[1]) || (hit[1] === '两' ? 2 : '零一二三四五六七八九十'.indexOf(hit[1]))
    if (/新增|再加|取消|去掉|移除|合并/.test(line)) return
  }
}

// Use explicit lists only. If the user changes a phase, the old title
// must not be imposed on the new plan or on a time-only deliverable.
export function segmentNames(job) {
  const text = instructions(job).find((s) => s.trim()) ?? ''
  const n = requestedSegments(job)
  if (!n || /只[写列要给]时间|不(?:写|要|列|含|用写).{0,5}(?:名称|标题)|举例|例如|自行命名/.test(text)) return
  const hit = text.match(
    /(?:^|[,。:;\n]|分为|分成|包括|包含|有)\s*([\p{L}、和与及]{3,60}?)\s*[二两三四五六七八九十2-9]\s*(?:个)?(?:环节|阶段|段)(?![文话落])/u,
  )
  if (!hit) return
  const names = hit[1].split('、')
  names[0] = names[0].replace(/^.*(?:分为|分成|包括|包含|依次是|依次为|安排|设为|.+有)/, '')
  if (/请|计划|需要|要求|拟定|举行|给出|建议/.test(names[0])) return
  if (names.length === n - 1) names.push(...names.pop().split(/和|与|及/))
  if (names.length === n && names.every((s) => s && s.length <= 10) && new Set(names).size === n) return names
}

const minuteDelta = (end, start) => Math.round((end - start) * 1000) / 1000

// A speaker can give the whole clock span without naming it. Accept only
// a first or last line with no segment name and the same outer boundaries
// as its subintervals. Keep individual slots for duration and overlap checks.
function separateOverview(intervals, warnings, window) {
  if (intervals.length < 3) return
  for (const index of [0, intervals.length - 1]) {
    const span = intervals[index]
    if (!span.unlabelled) continue
    const parts = index === 0 ? intervals.slice(1) : intervals.slice(0, -1)
    if (
      parts[0].start !== span.start || parts.at(-1).end !== span.end ||
      !parts.every(p => p.kind && p.start >= span.start && p.end <= span.end && p.end - p.start < span.end - span.start)
    ) continue
    if (span.total !== undefined && span.end - span.start !== span.total)
      warnings.add(span.interval + ' 实际为 ' + (span.end - span.start) + ' 分钟，与标注的 ' + span.total + ' 分钟不符。')
    if (window && (span.start !== window.event.start || span.end !== window.event.end))
      warnings.add('整场时间应为 ' + window.event.display + '，已包含' + window.name + '。')
    intervals.splice(index, 1)
    return span
  }
}

// Personal contributions may omit the rest of the agenda. Check only
// explicit ranges and durations here. Completeness belongs to the final draft.
function intervalFacts(answer, window, slot, agenda) {
  const warnings = new Set()
  if (window) {
    const total = window.event.end - window.event.start
    const totals = /(?:^|[\s,。;:(|])(?:全程|整场|总时长)(?:共计|共|为|是|:)?\s*(\d{1,3})\s*分钟/g
    for (const hit of answer.matchAll(totals))
      if (Number(hit[1]) !== total) warnings.add('整场应为 ' + total + ' 分钟，已包含' + window.name + '。')
  }
  const intervals = []
  const pattern =
    /(?<![\d.])(?<!\d:)(\d{1,3}(?:\.\d{1,3})?)(?::([0-5]\d))?\s*(?:分钟|分)?\s*(?:–|—|‐|-|~|至|到)\s*(\d{1,3}(?:\.\d{1,3})?)(?::([0-5]\d)|\s*分钟)(?!\d)\s*(?:\(\s*(?:共|时长)?\s*(\d{1,3}(?:\.\d{1,3})?)\s*分钟\s*\))?/g
  for (const match of answer.matchAll(pattern)) {
    const [raw, from, m1, to, m2, n] = match
    if (!!m1 !== !!m2 || (m1 && (from.includes('.') || to.includes('.')))) continue
    const start = m1 ? Number(from) * 60 + Number(m1) : Number(from)
    const end = m2 ? Number(to) * 60 + Number(m2) : Number(to)
    const interval = raw.trim().split('(')[0].trim()
    if (m2 && (Number(from) > 23 || end > 24 * 60)) {
      // An unlabelled timecode may describe media rather than a clock.
      if (window || n) warnings.add(interval + ' 包含无效的钟点，请核对起止时间。')
      continue
    }
    if (end <= start) continue
    if (n && Number(n) !== minuteDelta(end, start))
      warnings.add(interval + ' 实际为 ' + minuteDelta(end, start) + ' 分钟，与标注的 ' + n + ' 分钟不符。')
    const prior = answer.slice(Math.max(0, match.index - 36), match.index)
    // A weekday or day part can separate the whole-event label from its
    // range. Require that label so overlaps between real items still fail.
    const heading = prior.replace(
      /(?:(?:周|星期|礼拜)[一二三四五六日天])?\s*(?:上午|下午|中午|晚上|早上)?\s*$/, '',
    )
    const overall =
      /(?:总时段|整场|全程|总时长|总长|合计|总计|整体时段|时序完整)(?:时间段?|时段)?(?:为|是)?[:\s]*$/.test(heading) ||
      /(?:活动|会议|例会|周会|晨会|培训|分享会|讲座)(?:的)?(?:起止)?(?:时间段?|时段|起止)(?:为|是)?[:\s|]*$/.test(heading) ||
      (m1 && /^(?:符合|满足)\s*\d{1,3}\s*分钟(?:总长|总时长)/.test(answer.slice(match.index + raw.length)))
    if (overall) {
      if (window && m1 && (start !== window.event.start || end !== window.event.end))
        warnings.add('整场时间应为 ' + window.event.display + '，已包含' + window.name + '。')
      continue
    }
    const label =
      prior.split(/[\n,。;]/).at(-1) +
      answer.slice(match.index + raw.trimEnd().length, match.index + raw.length + 16).split(/[\n,。;]/)[0]
    if (
      slot &&
      !m1 &&
      label.includes(slot.name) &&
      (start !== slot.start || end !== slot.start + slot.duration)
    ) {
      warnings.add(slot.name + '应安排在第 ' + slot.start + '–' + (slot.start + slot.duration) + ' 分钟。')
    }
    if (
      window &&
      m1 &&
      label.includes(window.name) &&
      (start !== window.portion.start || end !== window.portion.end)
    )
      warnings.add(window.name + '应安排在 ' + window.portion.display + '。')
    const after = answer.slice(match.index + raw.trimEnd().length, match.index + raw.length + 28)
    const unlabelled = !!m1 &&
      /(?:^|[。;\n])\s*(?:会议要点|会议纪要|议程安排|议程|时间安排|时间表|例会|会议)?[ \t:]*$/.test(heading) &&
      /^[ \t]*(?:[,。;:\n]|$|\((?:总时长|全程|总长)|(?:进行|举行|召开|安排)?[\p{L}]{0,10}(?:例会|周会|会议|培训|活动|分享会)(?:[,。;\n]|$))/u.test(after)
    const total = unlabelled && after.match(/^[ \t]*[,;(]\s*(?:共|总长|总时长|全程|合计)(?:为|是|:)?\s*(\d{1,3})\s*分钟/)
    intervals.push({ start, end, kind: !!m1, interval, unlabelled, total: total ? Number(total[1]) : undefined })
  }
  const overview = separateOverview(intervals, warnings, window)
  if (agenda && intervals.length >= agenda.parts.length && intervals.every(i => i.kind) && !/并行|备选|可选|方案[一二]/.test(answer)) {
    // An afternoon reply may use a 12-hour shorthand. Check it only if
    // it can be aligned to the requested afternoon on the same day.
    const offset = agenda.start >= 13 * 60 && intervals.every(i => i.end < 12 * 60) ? 12 * 60 : 0
    const outside = intervals.some(i => i.start + offset < agenda.start || i.end + offset > agenda.end)
    if (intervals.length === agenda.parts.length && (!offset || !outside)) {
      const incorrect = agenda.parts.find((p, i) =>
        p.start !== intervals[i].start + offset || p.end !== intervals[i].end + offset)
      if (incorrect) warnings.add(incorrect.name + '应安排在 ' + incorrect.display + '。请按本轮起点和各段时长重新核对。')
    } else if (outside && !offset) {
      warnings.add('整场应为 ' + agenda.display + '，合计 ' + (agenda.end - agenda.start) + ' 分钟。请勿额外安排时间。')
    }
  }
  // A per-segment claim must agree with each actual interval. Do not treat
  // an average, limit, alternative, or rejected suggestion as a fixed length.
  if (intervals.length >= 2 && !/并行|同时进行|备选|可选|方案[一二]/.test(answer)) {
    const each = /(?:^|[。;,:!?\n])\s*(?:每|各)(?:个)?(?:段|环节|阶段)(?:的)?(?:时长|持续时间|用时)?(?:均|都|各)?(?:为|是|:)?\s*(\d{1,3}(?:\.\d{1,3})?)\s*分钟/g
    for (const [, value] of answer.matchAll(each)) {
      // Rounding the final boundary to hundredths can move it by 0.01 min.
      const conflict = intervals.find(({ end, start }) => Math.abs(minuteDelta(end - start, Number(value))) > 0.01)
      if (conflict) warnings.add('每段 ' + value + ' 分钟与 ' + conflict.interval + ' 的实际时长 ' +
        minuteDelta(conflict.end, conflict.start) + ' 分钟不符。')
    }
  }
  return { warnings, intervals, overview }
}

export function scheduleReview(job, answer) {
  const sources = instructions(job)
  const text = sources.join('\n')
  const window = eventWindow(job)
  const source = sources.find((v) => v.trim()) ?? ''
  const slot = fixedSlot(source)
  const agenda = currentAgenda(job)
  answer = scheduleText(answer)

  if (
    (!window && !slot && !agenda && !/议程|环节|时间表|日程|分段|排期|时段|起止分钟|相对时间|每段起止/.test(text)) ||
    /同时进行|并行|多套|多场|两套方案|第二天|次日|只(?:列|给|写|要)(?:前|后|第|其中)/.test(text)
  )
    return []
  const { warnings, intervals, overview } = intervalFacts(answer, window, slot, agenda)
  const requested = requestedSegments(job)
  if (
    requested &&
    intervals.length >= 2 &&
    intervals.length !== requested &&
    !/并行|备选|可选|方案[一二]/.test(answer)
  )
    warnings.add(
      '题面指定 ' +
        requested +
        ' 个环节，当前有 ' +
        intervals.length +
        ' 个时段。请保留原有环节，将首尾要求安排在对应环节内。',
    )
  if (requested && intervals.length === requested && !/并行|备选|可选|方案[一二]/.test(answer)) {
    if (
      slot &&
      intervals.every((i) => !i.kind) &&
      intervals[0].start === 0 &&
      intervals.at(-1).end !== slot.total &&
      !/不超过|最多|上限|可提前|以内/.test(text)
    ) {
      warnings.add(
        '当前排到第 ' +
          intervals.at(-1).end +
          ' 分钟，指定总时长为 ' +
          slot.total +
          ' 分钟。请保留固定时段并补齐首尾。',
      )
    }
    const names = segmentNames(job)
    const missing = names?.filter((s) => !answer.includes(s))
    if (missing?.length)
      warnings.add(
        '时间表中未找到指定环节“' +
          missing.join('、') +
          '”。按“' +
          names.join('、') +
          '”保留各段名称，固定时段可在相应环节内注明。',
      )
  }
  for (let i = 1; i < intervals.length; i++) {
    const before = intervals[i - 1],
      current = intervals[i]
    if (before.kind !== current.kind) continue
    if (overview && current.start > before.end && !/休息|留白|间隔|缓冲|空档/.test(text + answer))
      warnings.add(before.interval + ' 和 ' + current.interval + ' 之间有 ' + (current.start - before.end) + ' 分钟空档。')
    if (
      slot &&
      !current.kind &&
      intervals[0].start === 0 &&
      intervals.at(-1).end === slot.total &&
      current.start > before.end &&
      !/休息|留白|间隔|缓冲|空档/.test(text + answer)
    ) {
      warnings.add('第 ' + before.end + '–' + current.start + ' 分钟有空档，请核对各段衔接。')
    }
    const overlap = minuteDelta(Math.min(before.end, current.end), Math.max(before.start, current.start))
    if (
      overlap > 0 &&
      current.start >= before.start &&
      (current.end !== before.end || before.start !== current.start)
    ) {
      warnings.add(before.interval + ' 和 ' + current.interval + ' 重叠 ' + overlap + ' 分钟。')
      break
    }
  }
  return [...warnings]
}

// Reconstruct the endpoints for the editor when the draft's explicit
// durations already fit the user's total and reserved opening/closing slot.
export function endpoints(job) {
  const slot = fixedSlot(instructions(job).find((t) => t.trim()) ?? '')
  if (!slot || !job.summary) return
  const rows = scheduleText(job.summary)
    .split('\n')
    .flatMap((line) => {
      const match = line.match(
        /(\d{1,3})\s*[-–—至~]\s*(\d{1,3})\s*分钟(?:\s*\(\s*(?:共|时长)?\s*(\d{1,3})\s*分钟\s*\))?/,
      )
      if (!match) return []
      const start = Number(match[1]),
        end = Number(match[2])
      return [{ line, start, end, duration: match[3] ? Number(match[3]) : end - start }]
    })
  const fixed = slot.start === 0 ? rows[0] : rows.at(-1)
  // A complete set of named phases can stop exactly where the reserved
  // closing slot should start. Offer aligned boundaries to the editor only
  // when that last phase has precisely the reserved length.
  const names = segmentNames(job)
  if (
    slot.start > 0 &&
    names?.length === rows.length &&
    rows[0]?.start === 0 &&
    fixed?.end === slot.start &&
    fixed.duration === slot.duration &&
    rows.every(
      (row, i) => row.line.includes(names[i]) && row.start < row.end && (!i || row.start === rows[i - 1].end),
    )
  ) {
    fixed.start = slot.start
    fixed.end = slot.total
  }
  const anchored =
    fixed &&
    (fixed.line.includes(slot.name) ||
      (requestedSegments(job) === rows.length &&
        fixed.start === slot.start &&
        fixed.end === slot.start + slot.duration))
  // Keep each proposed start when the only problem is an unexplained gap.
  if (
    rows.length > 1 &&
    rows[0].start === 0 &&
    rows.at(-1).end === slot.total &&
    anchored &&
    fixed.start === slot.start &&
    fixed.end === slot.start + slot.duration &&
    rows.every((row, i) => row.end > row.start && (!i || row.start >= rows[i - 1].end))
  ) {
    for (let i = 0; i < rows.length - 1; i++) rows[i].duration = rows[i + 1].start - rows[i].start
  }
  if (
    rows.length < 2 ||
    !anchored ||
    fixed.duration !== slot.duration ||
    rows.some((r) => !r.duration) ||
    rows.reduce((n, r) => n + r.duration, 0) !== slot.total
  )
    return
  let pos = 0
  return rows.map(({ duration }) => pos + '–' + (pos += duration) + ' 分钟（' + duration + ' 分钟）')
}

// Retain literal user-provided fields when editing a table. The editor
// gets their original row keys; it never receives another task's records.
export function tableFacts(job) {
  if (!job.summary?.includes('|') || !job.warnings?.length) return
  const source = instructions(job).join('\n')
  const rows = job.summary
    .split('\n')
    .filter((line) => line.trim().startsWith('|'))
    .slice(2)
  const facts = rows.flatMap((line) => {
    const values = line
      .split('|')
      .map((s) => s.trim())
      .filter((s) => s && s.length < 80)
    const fields = values
      .slice(1)
      .filter((s) => source.includes(s) && !/^(待确认|未知|未提供|未指定|待补充|未明确)$/.test(s))
    return fields.length ? [{ row: values[0], keep: fields }] : []
  })
  return facts.length && facts.length <= 40 ? facts : undefined
}

// Keep editorial instructions out of notices. "Omit the equipment
// description" is not evidence that equipment is unnecessary.
export function omittedTopics(job) {
  if (!/通知|公告|邀请|文案|邮件|成稿/.test(job.text)) return []
  const text = instructions(job).find((s) => s.trim()) ?? ''
  const result = []
  for (const m of text.matchAll(
    /(?:不需要|不要|无需|不用|省略|去掉|删去|删除)([\p{L}]{2,8}?)的?(?:说明|描述|介绍|相关内容)(?=[\s,。;!]|$)/gu,
  )) {
    const topic = m[1]
    if (
      /准备|提供|添加|另附|额外|补充|再次|任何|做出|提前|过多/.test(topic) ||
      text.split(topic).length !== 2
    )
      continue
    result.push(topic)
  }
  return result.slice(0, 4)
}

export function omissionReview(job, answer) {
  const topics = omittedTopics(job)
  if (!topics.length) return []
  const found = topics.find((s) => answer.includes(s))
  if (found)
    return ['发起人要求省略“' + found + '”相关说明，不能推断为不需要“' + found + '”。请从正文删去对应表述。']
  // A request to omit a topic can also turn a prior instruction into a
  // new, unsupported negative. Match only its literal original object.
  const source = instructions(job).join('\n')
  for (const [, item] of source.matchAll(
    /(?:携带|带上|准备|出示|提交|提供|上传)([\p{L}]{2,10})(?=[,。;\s!]|$)/gu,
  )) {
    const cancelled = new RegExp(
      '(?:无需|不用|不必|不需要)(?:再)?(?:携带|带上?|准备|出示|提交|提供|上传)?' + item,
      'u',
    )
    if (cancelled.test(answer) && !cancelled.test(source))
      return ['省略说明不能视为取消“' + item + '”的要求。请去掉未经确认的否定表述。']
  }
  return []
}

// Keep the user's incident log distinct from proposed explanations. Do
// not compare multiple attempts, examples or hypotheticals as one event.
export function observations(job) {
  const source = instructions(job).find((t) => t.trim()) ?? ''
  if (!/排障|排查|复现|故障|根因|告警|报错|incident\b/i.test(source)) return
  const log = source
    .split(/[。!?\n]/)
    .map((t) => t.trim())
    .filter(
      (t) =>
        t.length <= 260 &&
        /返回|提示|显示|成功|失败|报错|超时/.test(t) &&
        /\d{1,2}:\d\d|返回\s*[45]\d{2}|报错|提示|显示/.test(t) &&
        !/假设|如果|例如|示例|请|是否|不要/.test(t),
    )
  return log.length && log.length <= 5 ? log : undefined
}

export function incidentReview(job, answer) {
  const log = observations(job)
  if (!log) return []
  const source = log.join('，').replace(/\s/g, '')
  const words = answer.normalize('NFKC').replace(/\s|\*/g, '')
  const stated = source.match(
    /(客户端|网页端?|页面|手机端|浏览器|应用|界面|系统)(?:只|仅|只是|仅仅)?(提示|显示|弹出)([^,，。;；]{1,24})/,
  )
  if (!stated || /(?:无|未|没)(?:有|显示|任何|错误|异常)*(?:提示|弹窗|报错)/.test(source)) return []
  // A normal status display is not necessarily an alert, and an inline
  // error message does not imply a pop-up. Skip ambiguous retries.
  if (!/失败|错误|异常|超时|报错|出错|[45]\d{2}/.test(stated[3]) || source.split(stated[1]).length > 2)
    return []
  const kind = stated[2] === '弹出' ? '(?:提示|报错|弹窗)' : '(?:提示|报错)'
  const absent = new RegExp(
    stated[1] + '(?:无|未|没有|未见|未显示|未收到)(?:任何)?(?:错误|异常)?' + kind,
  ).exec(words)
  if (
    !absent ||
    /不是|并非|无法确认|不能确认|不能说|不能认为|若|如果|不代表/.test(
      words.slice(Math.max(0, absent.index - 6), absent.index),
    )
  )
    return []
  return ['原始记录为“' + stated[0] + '”，不能写成“' + absent[0] + '”。请逐字保留原始现象。']
}

// Warnings are attached to the original turn without rewriting its text.
export function contributionIssue(context, raw) {
  if (!context || !raw) return
  if (context.end) {
    const times = [...raw.normalize('NFKC').matchAll(/(?<!\d)([01]?\d|2[0-3]):([0-5]\d)(?!\d)/g)]
    if (times.length === 1 && times[0][1].padStart(2,'0') + ':' + times[0][2] !== context.end.end)
      return '按本次给出的时间，' + context.end.calculation
  }
  const problem = noticeIssue(context.notice, raw) ?? capacityReview(context.capacity, raw)[0]
  const claimsTimes =
    context.window || context.agenda ||
    (raw.includes('分钟') && /(?:每|各)(?:个)?(?:段|阶段|环节)|\d[:：]\d{2}\s*[–—‐~至到-]/.test(raw))
  if (problem || !claimsTimes || /如果|假设|若|原定|原方案|上轮|上一轮|改为|备选|并非|不是/.test(raw))
    return problem
  return intervalFacts(scheduleText(raw), context.window, undefined, context.agenda).warnings.values().next().value
}

// A maximum is not a requirement to fill every seat. Check only direct
// claims about the minimum, never alternatives with a changed group size.
export function capacityReview(plan, raw) {
  if (!plan || !raw) return []
  const { unit, need, target, count, capacity, cost, delta } = plan
  const text = raw.normalize('NFKC').replace(/\s|\*/g, '').replaceAll('−', '-')
  if (
    /如果|假如|若|假设|调价|优惠|折后|另一方案|改为|除非|原方案|旧方案|上轮|上一轮|之前|原先|原本|原价|原来/.test(
      text,
    )
  )
    return []
  // Check *all* explicit claims, including a contradiction in one speech.
  // Never read the first operand of an unfinished calculation as a result.
  const amounts = (label, suffix) => {
    const pattern = new RegExp(
      '(?<!并非|不是|没有|未|不|原|非|不含|无需)(?:' +
        label +
        ')(?:应为|为|是|约为|约|[:=])?([+-]?\\d+(?:\\.\\d+)?)' +
        suffix,
      'g',
    )
    return [...text.matchAll(pattern)].map((m) => Number(m[1]))
  }
  const quantities = amounts('(?:至少|最少|最低)(?:需要?|要|租用?|安排)?', unit)
  const labelled = amounts('(?:最少|最低)' + unit + '数', '(?:' + unit + '|(?=[,。;、()!]|$))')
  if ([...quantities, ...labelled].some((n) => n !== count))
    return ['按容量上限，覆盖' + need + target + '至少需要' + count + unit + '，请核对取整。']
  const costClaims = amounts(
    '(?:最低|最小|总)(?:费用|成本|支出|花费|价款|价|金额)|(?:费用|成本|花费)合计',
    '元',
  )
  const deficit = amounts('(?:预算)?(?:缺口|超支)|超(?:出|过)?预算|预算(?:还差|不足)', '元')
  const balance = amounts('预算(?:余额|结余|剩余|余款)|剩余预算|(?:^|[,。;、])余额', '元')
  const saysAffordable =
    /(?<!不|未|无法|不能|未能|没能|难以|不一定|能否|是否)(?:(?:符合|满足)(?:全部|所有|全部的)?(?:预算|硬约束)|(?:全部|所有)要求均?满足|硬约束(?:均|全部)?满足|原要求全部满足|预算(?:充足|足够|够用)|在预算内可行)(?!吗|么|[?？])/.test(
      text,
    )
  const saysShort =
    /(?<!并非|未|不|没|无|避免|为防止)(?:预算不足|预算不够|超(?:出|过)?预算|有预算缺口)(?=[,。;!]|$)/.test(
      text,
    )
  if (
    (delta > 0 ? saysAffordable : saysShort) ||
    costClaims.some((n) => n !== cost) ||
    deficit.some((n) => n !== Math.max(0, delta)) ||
    balance.some((n) => n !== -delta)
  ) {
    const difference = delta > 0 ? '缺口' + delta + '元' : '余额' + -delta + '元'
    return [count + unit + '最低费用为' + cost + '元，预算' + plan.budget + '元，' + difference + '。']
  }
  // “余 6 座” is a total only when it stands on its own. Exclude per-car
  // figures, hypothetical alternatives, and other classifiers such as 座大楼.
  const free = amounts('剩余容量|空余容量|余量|可用余量', target)
  if (/[车辆桌]/.test(unit) && /[人名]/.test(target)) {
    const edge = '(?=[,。;、()!]|$)'
    const prefix = '(?:^|[,。;、(])(?:共|共计|合计)?'
    free.push(
      ...amounts(prefix + '(?:剩余|空余|还剩|余|剩)', '(?:个?座位|座|个?空位)' + edge),
      ...amounts(prefix + '(?:剩余|空余|空)座位', '(?:个|人|名)?' + edge),
    )
  }
  if (
    amounts('总容量|合计可容纳', target).some((n) => n !== capacity) ||
    free.some((n) => n !== capacity - Number(need))
  )
    return [
      '按' +
        count +
        unit +
        '计算，总容量' +
        capacity +
        target +
        '，剩余容量' +
        (capacity - Number(need)) +
        target +
        '。',
    ]
  if (
    (quantities.length || labelled.length) &&
    !/(?:不|未|不会|并非|没|没有|不应)(?:违反|仍|会|必然|导致|造成)/.test(text) &&
    /违反[^。,;]{0,14}(?:不超载|不得超员|不超员)|(?:仍然?|必然|会|造成|导致)超(?:员|载)/.test(text)
  )
    return [
      count +
        unit +
        '可容纳' +
        capacity +
        target +
        '，实际需求' +
        need +
        target +
        '。请区分容量与需求，空余容量不构成超载。',
    ]
  return []
}

// A correct percentage can coexist with a wrong count. Check labelled
// aggregates only. An individual row, a target or arithmetic inside a
// sentence does not constitute a total for the whole table.
function aggregateReview(counts, text) {
  const fields = [
    [counts.left, counts.total],
    [counts.right, counts.actual],
  ].map(([label, expected]) => {
    const key = label.replace(/(?:人数|用户数|次数|量|数)$/, '')
    const match = new RegExp(
      '^(?:全体|整体|总体|总计|合计|共计|共|总)?\\s*' +
        key +
        '(?:总)?(?:人数|用户数|次数|量|数)?\\s*(?:总计|合计|共计|共)?\\s*(?:是|为|:|=)?\\s*(\\d{1,11})\\s*(?:人|次|份|笔|单|件|个)?$',
    )
    return { label, expected, match }
  })
  for (const sentence of text.split(/[。;\n!?]/)) {
    if (/目标|预计|假设|更正|有误|纠正|应为|错误|若|计划|拟定|原为|建议|例如/.test(sentence)) continue
    const [first, second, overall = ''] = sentence
      .trim()
      .replace(/\s+/g, ' ')
      .split(/ ?[,、] ?/, 3)
    const claims = [first, second].map((part) => {
      if (!part) return
      for (const field of fields) {
        const found = field.match.exec(part)
        if (found) return { ...field, amount: Number(found[1]), explicit: /总|合计|共|全体|整体/.test(part) }
      }
    })
    const paired = claims[0] && claims[1] && claims[0].label !== claims[1].label
    const aggregate = paired && (/^(?:整体|总体|综合)/.test(overall) || claims.some((c) => c?.explicit))
    for (const [i, claim] of claims.entries()) {
      if (!claim || !(aggregate || (i === 0 && claim.explicit))) continue
      if (claim.amount !== claim.expected)
        return [
          claim.label + '合计写成了 ' + claim.amount + '，按题面逐组相加为 ' + claim.expected + '，请核对。',
        ]
    }
  }
  return []
}

// Only check claims grounded in the current task, never an earlier version.
export function numberReview(job, raw) {
  const original = job.interventions?.findLast((v) => v.text?.trim())?.text ?? job.text
  const current = original.normalize('NFKC')
  const count = recordCount(original)
  if (count) {
    const breakdown = raw.split(/\n[ \t]*[（(]?(?:归类说明|说明|备注|核对|合计|总计)\s*[:：]/)[0]
    const figures = [
      ...breakdown
        .normalize('NFKC')
        .matchAll(/(?<![\d.])(\d{1,3})\s*(?:次|条)(?![日周月数级])|(?:次数|频次|条数)\s*[:=]\s*(\d{1,3})/g),
    ].map((m) => Number(m[1] ?? m[2]))
    if (figures.length > 1 && !/合计|总计|共计|一共/.test(breakdown)) {
      const sum = figures.reduce((a, b) => a + b, 0)
      if (sum !== count)
        return [
          '原始记录共 ' + count + ' 条，各类加起来却有 ' + sum + ' 条。请按编号重新归类，每个编号只计一次。',
        ]
    }
  }
  // When no records were supplied, a confident roll-up must not create
  // its own source of truth and pass it to every participant.
  if (missingData(current)) {
    const units = /(?<![\d.])\d+(?:\.\d+)?\s*(?:%|元|单|人|件|笔|份|万元|条工单|条记录|次)/g
    const values = (s) => (s.normalize('NFKC').match(units) ?? []).map((v) => v.replace(/\s/g, ''))
    const source = new Set(values(current))
    if (values(raw).some((v) => !source.has(v)))
      return ['缺少原始资料，出现了题面未提供的统计数字。请去掉推算结果，只列需要补充的字段。']
  }
  // A share of the total, a target, or a corrected old rate has a
  // different meaning. Only compare the labelled source pair.
  const counts = pairedCounts(current)
  if (!counts) {
    const plan = currentCapacity(job)
    return plan ? capacityReview(plan, raw) : []
  }
  const plain = raw.normalize('NFKC').replace(/\*\*/g, '')
  const rows = [
    ...counts.ratios,
    ...['总体', '整体', '综合'].map((name) => ({ name, base: counts.total, value: counts.actual })),
  ]
  const issues = aggregateReview(counts, plain)
  if (
    wantsAdvice(current) &&
    /只用这些数据|仅(?:限|用|使用|根据)(?:现有|已给|上述|这些|已知|原始)数据|不(?:要|得|能|应)?(?:给出?|设定?|写|添加|增加)(?:新)?(?:数字|目标)/.test(
      current,
    )
  ) {
    const target =
      /(?:目标(?:值)?(?:为|是|定为|:)?|(?:提升|提高|增加|上调|降低|下调|调整)(?:到|至))\s*(\d{1,3}(?:\.\d+)?)\s*%/g
    const provided = new Set([...current.matchAll(/(\d+(?:\.\d+)?)\s*%/g)].map((m) => Number(m[1])))
    for (const match of plain.matchAll(target)) {
      const value = Number(match[1])
      if (rows.some((row) => Math.abs((100 * row.value) / row.base - value) < 0.005)) continue
      if (provided.has(value)) continue
      issues.push('建议中出现了未给出的目标百分比。请删除该目标值，说明可以尝试的改动和如何与原比率对比。')
      break
    }
  }
  for (const { name, base, value } of rows) {
    // Field names and group keys come exclusively from the narrow parser
    // for letter/digit labels in pairedCounts, never arbitrary expressions.
    const phrase = new RegExp(
      '(?:^|[\\s,、。;:(])' +
        name +
        '(?:的)?\\s*(?:' +
        counts.metric +
        '率|转化率|比率)?\\s*(?:为|是|:|=)?\\s*(\\d{1,3}(?:\\.\\d{1,4})?)\\s*%',
      'gu',
    )
    const expected = (value * 100) / base
    for (const hit of plain.matchAll(phrase)) {
      const tail = plain.slice(hit.index + hit[0].length, hit.index + hit[0].length + 15)
      if (/目标|更正为|应为|有误|不准确|不对/.test(tail)) continue
      const scale = 10 ** (hit[1].split('.')[1]?.length ?? 0)
      if (Math.abs(Number(hit[1]) - expected) * scale <= 0.500001) continue
      issues.push(
        name +
          '标为 ' +
          hit[1] +
          '%。按题面核算为 ' +
          value +
          '÷' +
          base +
          '≈' +
          expected.toFixed(2) +
          '%，请核对。',
      )
      break
    }
  }
  return issues
}

// A meeting digest can be selective. Only the final comparison needs all
// the requested groups, even if the follow-up action targets just one.
function comparisonReview(job, raw) {
  const [text] = instructions(job)
  if (
    !/(?:比较|对比|列出|展示)(?:这|每|各|[二两三四五六七八九\d])个?[^，,。；;\n]{0,10}率|各[^，,。；;\n]{0,8}排名|从高到低的?排名/.test(
      text,
    )
  )
    return []
  if (
    /无需(?:比较|对比|列出|分组)|仅限|(?:只|仅)(?:要|列|给出|写|保留|显示|输出)|省略|匿名|不要(?:写|提|列|比较)|前[一二三四五六七八九\d]+(?:名|位|个)/.test(
      text,
    )
  )
    return []
  const counts = pairedCounts(text)
  if (!counts || counts.groups.length > 8) return []
  const rates = counts.ratios.map(({ base, value }) => value / base)
  if (rates.every((r) => r === rates[0]) && /持平|均为|相同|一样/.test(raw)) return []
  const missing = counts.groups.filter((g) => !raw.includes(g))
  if (!missing.length) return []
  const names = missing.map((g) => '「' + g + '」').join('、')
  return ['比较结果未列出' + names + '。请保留各组名称及对应比率，建议范围仍按题面限定。']
}

function coverageReview(job, text) {
  const plan = acceptancePlan(instructions(job).find((s) => s.trim()) ?? '')
  if (!plan) return []
  const cases = text.split(/^[ \t]*(?:用例\s*)?\d{1,2}\s*[.)、:]\s*/gm).slice(1)
  if (cases.length < 2 || !cases.every((row) => /预期|期望|应当|→/.test(row))) return []
  if (cases.length !== plan.length)
    return ['要求 ' + plan.length + ' 条用例，识别到 ' + cases.length + ' 条，请逐项核对。']
  if (
    plan.some((v) => /首尾相接|首尾衔接|相邻/.test(v.rule) && /允许|可以/.test(v.rule)) &&
    plan.some((v) => v.reject && /重叠/.test(v.rule))
  ) {
    for (const [i, row] of cases.entries()) {
      const [input, outcome] = row.split(/预期|期望|应当|→/)
      if (!/重叠|时段冲突|时间冲突/.test(outcome) || !/失败|拒绝|不允许|冲突|驳回/.test(outcome)) continue
      const slots = [...input.matchAll(/(\d{1,2}):([0-5]\d)\s*[-–—~至到]\s*(\d{1,2}):([0-5]\d)/g)].map(
        ([, h, m, hh, mm]) => [Number(h) * 60 + Number(m), Number(hh) * 60 + Number(mm)],
      )
      if (slots.length !== 2 || slots.some(([start, end]) => start >= end || end > 1440)) continue
      if (Math.max(slots[0][0], slots[1][0]) >= Math.min(slots[0][1], slots[1][1]))
        return [
          '第 ' + (i + 1) + ' 条的时段没有重叠。规则允许首尾相接，请把第二段起点放在第一段内部，再验证拒绝。',
        ]
    }
  }
  const negative = plan.filter((rule) => rule.reject)
  const actual = cases.filter((row) =>
    /失败|拒绝|禁止|无效|无法|不允许|不通过|不予|不成功|不可|报错|拦截|错误|阻止|驳回/.test(
      row.split(/预期|期望|应当|→/).at(-1),
    ),
  ).length
  if (actual < negative.length)
    return [
      '仅识别出 ' +
        actual +
        ' 条明确拒绝的预期。请分别验证' +
        negative.map(({ rule }) => '“' + rule + '”').join('和') +
        '，避免重复正例。',
    ]
  return []
}

// Reflow a list only when explicitly requested and all its lines have
// a known shape. Preserve every item, condition, count and qualification.
function groupedLines(source, raw) {
  if (/(?:名字|名称|取名|命名)/.test(source) && /每行一个|每(?:个|项|条)(?:名字|名称)?一行/.test(source)) {
    const lines = raw
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean)
    const names = lines.filter((_, i) => i % 2 === 0)
    if (
      lines.length >= 4 &&
      !(lines.length % 2) &&
      names.every(
        (name, i) =>
          /^(?:\d+[.、] *)?(?:\*\*)?[\p{Script=Han}]{2,8}(?:\*\*)?$/u.test(name) &&
          lines[i * 2 + 1].length > 8,
      )
    )
      return names.map((name, i) => name + '　' + lines[i * 2 + 1]).join('\n')
  }
  if (!/每[组类](?:各|占|写)?一行/.test(source) || !recordCount(source)) return raw
  const rows = []
  for (const line of raw
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean)) {
    if (!rows.length && /^(?:问题|反馈)?(?:归类|分类)(?:结果)?(?:如下)?[：:]$/.test(line)) continue
    if (/^(?:\d+[.、)]|[-•*])\s*.+\d+\s*(?:次|条)/.test(line)) rows.push(line)
    else if (rows.length && /^(?:验收条件|验收标准|验收依据|通过条件|预期结果)[：:]/.test(line))
      rows[rows.length - 1] += '　' + line
    else return raw
  }
  return rows.length ? rows.join('\n') : raw
}

// Only flag an explicit request for open-ended prompts. "你如何判断是否…"
// asks about a process; a direct "有没有…？" only asks for a yes or no.
export function questionReview(job, answer) {
  const ask = instructions(job).find((s) => /开放(?:式)?(?:问题|提问)|封闭(?:式)?(?:问题|提问)/.test(s))
  if (!ask || !/开放(?:式)?(?:问题|提问)/.test(ask) || /封闭|判断题|不要开放|不用开放|不需要开放/.test(ask))
    return []
  const leading = answer.match(
    /(?:决定|选择|坚持|一直|当时|怎么|为何|为什么|最后)(?:了|都|却|会|还是|直接|一直|选择)?(?:不|没有|未)(?:再|继续|去|尝试)?(?:选用|使用|尝试|打开|考虑|采用|参与|启用)[^，。？?\n]{0,24}[?？]/,
  )
  if (
    leading &&
    !/从未使用|没有用过|从没用过|明确拒绝|已经决定不|针对未使用|仅针对没|不使用的用户/.test(
      instructions(job).join(''),
    )
  )
    return [
      '问题预设了对方没有采用某种做法。请从“最近一次具体任务是怎样完成的”开始，再中立追问步骤、选择依据和结果。',
    ]
  for (const [, question] of answer.matchAll(/([^？?。\n]{1,180})[?？]/g)) {
    const end = question
      .split(/[，,。；;：:]/)
      .at(-1)
      .trim()
      .replace(/^[\d一二三四五六七八九十.、)）\s-]+/, '')
    if (
      /^(?:(?:当时|后来|那时|你们|您|你|大家|在此之前|最后)\s*){0,3}(?:有没有|是否|会不会|能不能|是不是|可不可以)/.test(
        end,
      ) ||
      (/吗$/.test(end) && !/说说|聊聊|描述|举例|谈谈|分享/.test(end))
    )
      return [
        '要求开放提问。“' +
          end.slice(0, 32) +
          '”可用是或否回答。请直接问具体经过、如何选择或结果怎样，去掉预设与选项。',
      ]
  }
  return []
}

export function review(job, raw, editing = false) {
  const latest = job.interventions?.findLast((v) => v.text?.trim())?.text ?? job.text
  raw = groupedLines(latest, raw)
  const text = instructions(job).join('\n')
  const warnings = new Set()
  // Normalize a placeholder only in an otherwise empty table cell when
  // the user has explicitly selected one. Never invent a missing value.
  const missing = text.match(
    /(?:统一|不明|缺失|不详|不清|缺项)(?:请|统一|都)?(?:标为|填为|填|写成|写为|写|用)\s*[「“"']?(待确认|待补充|未提供|未知|未明确)/,
  )?.[1]
  const summary = missing
    ? raw.replace(
        /(^\s*\||\|)[ \t]*(?:未知|不详|待确认|待补充|未提供|未明确|未指定|未说明|未给出|不明确|暂缺)[ \t]*(?=\|)/gm,
        '$1 ' + missing + ' ',
      )
    : raw
  const limit = lastLimit(job)
  const plain = summary.normalize('NFKC').replace(/\*\*|__|^#{1,6}\s/gm, '')
  const unsupported = noticeIssue(currentNotice(job), plain)
  if (unsupported) warnings.add(unsupported)
  if (limit !== undefined) {
    const length = [...plain.replace(/\s/g, '')].length
    if (length > limit) warnings.add('按非空字符计约 ' + length + ' 字，超过 ' + limit + ' 字的要求。')
  }
  if (missing && /截止时间|截止日期|期限/.test(text)) {
    const rows = plain
      .split('\n')
      .filter((line) => line.trim().startsWith('|'))
      .map((line) => line.split('|').map((v) => v.trim()))
    const column = rows[0]?.findIndex((c) => /^(?:截止时间|截止日期|期限)$/.test(c))
    const row =
      column > 0 &&
      rows
        .slice(2)
        .find(
          (row) =>
            /^以.{1,42}为准$/.test(row[column]) &&
            !/时|日|周|月|期限/.test(row[column]) &&
            row[1]?.length <= 64,
        )
    const target = rows[0]?.find((c) => /验收|依据|标准/.test(c) && c.length <= 24)
    if (row && target) {
      warnings.add(
        '“' +
          row[1] +
          '”这一行的“' +
          rows[0][column] +
          '”应填“' +
          missing +
          '”。“' +
          row[column] +
          '”是判断依据，请放入“' +
          target +
          '”。其他行不要改动。',
      )
    }
  }
  if (editing) {
    for (const record of tableFacts(job) ?? []) {
      const missing = record.keep.filter((s) => !summary.includes(s))
      if (missing.length) {
        warnings.add('修订后缺少原文已给出的内容“' + missing[0] + '”，请核对。')
        break
      }
    }
  }
  for (const issue of [
    ...scheduleReview(job, plain),
    ...numberReview(job, plain),
    ...incidentReview(job, plain),
    ...omissionReview(job, plain),
    ...coverageReview(job, plain),
    ...comparisonReview(job, plain),
    ...questionReview(job, plain),
  ])
    warnings.add(issue)
  // An explicit results-only request may be followed by model-written
  // commentary. Preserve the text and offer the usual user-initiated edit.
  if (
    /(?:只|仅)(?:列|给|写|输出|返回|保留)/.test(latest) &&
    (eventWindow(job) || currentCapacity(job)) &&
    !/(?:附|补|包含|需|提供|给出|注明|写明)[^，。；\n]{0,10}(?:解释|说明|依据|备注|过程|算式)/.test(
      latest.replace(
        /(?:无需|不需要|不要|不必|勿)(?:附上?|补充|提供|给出)?(?:解释|说明|依据|备注|过程|算式)/g,
        '',
      ),
    ) &&
    /\n[ \t]*\((?:注|说明|核算说明|核对说明):[^\n]+[)]\s*$/.test(plain) &&
    !/待确认|待核实|尚不确定|缺少依据|资料不足|无法确认/.test(plain)
  )
    warnings.add('只需列出指定结果。请保留各项数值和单位，去掉末尾的附加说明。')
  return { summary, warnings: [...warnings].slice(0, 3) }
}
