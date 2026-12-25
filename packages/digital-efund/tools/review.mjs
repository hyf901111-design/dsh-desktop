import { fixedSlot } from './checks.mjs'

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
    .split(/\n[ \t]*\(?(?:说明|备注|核算过程|核对说明)\s*:/)[0]
}

export function scheduleReview(job, answer) {
  const sources = instructions(job)
  const text = sources.join('\n')
  const warnings = new Set()
  const slot = fixedSlot(sources.find((v) => v.trim()) ?? '')
  answer = scheduleText(answer)

  if (
    !/议程|环节|时间表|日程|分段|排期|时段/.test(text) ||
    /同时进行|并行|多套|多场|两套方案|第二天|次日/.test(text)
  )
    return []
  const intervals = []
  const pattern =
    /(?<![\d.])(?<!\d:)(\d{1,3})(?::([0-5]\d))?\s*(?:分钟|分)?\s*(?:–|—|‐|-|~|至|到)\s*(\d{1,3})(?::([0-5]\d)|\s*分钟)(?!\d)\s*(?:\(\s*(?:共|时长)?\s*(\d{1,3})\s*分钟\s*\))?/g
  for (const match of answer.matchAll(pattern)) {
    const [raw, from, m1, to, m2, n] = match
    if (!!m1 !== !!m2) continue
    const start = m1 ? Number(from) * 60 + Number(m1) : Number(from)
    const end = m2 ? Number(to) * 60 + Number(m2) : Number(to)
    if (end <= start || (m2 && (Number(from) > 23 || Number(to) > 24))) continue
    const interval = raw.trim().split('(')[0].trim()
    if (n && Number(n) !== end - start)
      warnings.add(interval + ' 实际为 ' + (end - start) + ' 分钟，与标注的 ' + n + ' 分钟不符。')
    const prior = answer.slice(Math.max(0, match.index - 16), match.index)
    if (/(?:总时段|全程|总时长|合计|总计)[:\s]*$/.test(prior)) continue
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
    intervals.push({ start, end, kind: !!m1, interval })
  }
  for (let i = 1; i < intervals.length; i++) {
    const before = intervals[i - 1],
      current = intervals[i]
    if (before.kind !== current.kind) continue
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
    const overlap = Math.min(before.end, current.end) - Math.max(before.start, current.start)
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
  // Keep each proposed start when the only problem is an unexplained gap.
  if (
    rows.length > 1 &&
    rows[0].start === 0 &&
    rows.at(-1).end === slot.total &&
    fixed?.line.includes(slot.name) &&
    fixed.start === slot.start &&
    fixed.end === slot.start + slot.duration &&
    rows.every((row, i) => row.end > row.start && (!i || row.start >= rows[i - 1].end))
  ) {
    for (let i = 0; i < rows.length - 1; i++) rows[i].duration = rows[i + 1].start - rows[i].start
  }
  if (
    rows.length < 2 ||
    !fixed?.line.includes(slot.name) ||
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

export function review(job, raw, editing = false) {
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
  for (const issue of scheduleReview(job, plain)) warnings.add(issue)
  return { summary, warnings: [...warnings].slice(0, 3) }
}
