import { pinyin } from 'pinyin-pro'
import { gridSound } from './office-speech'
import type { TableRequest } from './table-request'

export type MatrixVocabulary = { records: string[]; measures: string[]; category?: string }
export function dimensions(name: string) {
  const stem = /^(\p{Script=Han}{2,16})(?:名称|类别|品类|分类|名字|类型)$/u.exec(name)?.[1] ?? name
  // Chinese dimension labels often expand a classifier into a disyllable.
  // Do not shorten arbitrary proper names, users or descriptions.
  const classifier = /^(?:[班车场航]次|[岗座床]位|[站网]点|[组队]别|批次)$/u.test(stem) ? stem.slice(0, 1) : undefined
  return [...new Set([name, stem, ...(classifier ? [classifier] : [])])]
}
const words = new Intl.Segmenter('zh-Hans', { granularity: 'word' })
// A query may use the head noun of a compound dimension. This is
// separate from record addressing and cannot disambiguate an edit.
export function queryDimension(name: string, label: string) {
  if (/^(?:分类|类别|品类|种类|类型|组别|名称)$/u.test(label) && name === label + '项') return true
  if (!label || label.length < 2 || label.length >= name.length || !name.endsWith(label) || name.length > 24)
    return false
  // Classifier suffixes can cross a word boundary in a longer compound.
  return /^(?:类别|分类|品类|类型|名称|种类|组别)$/u.test(label) || Array.from(words.segment(name)).at(-1)?.segment === label
}
// A generic "quantity" may refer to the remaining stock of one
// item, never to an arbitrary amount, movement, cost or capacity.
function stockItem(header: string) {
  const stem = /^(\p{Script=Han}{2,16}?)(?:库存量?|剩余量|结存量|存量|余量)$/u.exec(header)?.[1]
  if (stem && !/(?:总|净|可用|额定|预估|预计|历史|期初|期末|上期|本期|当期|计划|冻结|安全|最高|最低|平均)$/u.test(stem)) return stem
}
export function metricForms(name: string, category: string | undefined, readOnly: boolean) {
  const item = stockItem(name)
  if (item) return [name, item + '数量', item + '数', item + '数目', ...(readOnly ? [item] : [])]
  // Count nouns with no written classifier are common column names.
  // Only allow the optional classifier for a read, retaining the full
  // suffix in the ambiguity check if a second column spells it out.
  if(readOnly && /^[\p{Script=Han}]{1,17}(?:品|件|单|册|人|票|货|项|艇|座|台|辆|箱|设备|名额|订单|工单|人员|访客|观众|志愿者)$/u.test(name))
    return [name,name+'数',name+'数量',name+'数目']
  if (readOnly && /^\p{Script=Han}{2,17}(?:度|率|比例)$/u.test(name)) return [name, name + '数']
  if (name.length < 3 || name.length > 24 || !/数(?:量|目)?$/u.test(name)) return [name]
  const pieces = Array.from(words.segment(name))
  const suffix = pieces.at(-1)
  if (!suffix || suffix.index < 2 || !['数', '数量', '数目'].includes(suffix.segment)) return [name]
  const stem = name.slice(0, suffix.index)
  const forms = ['数', '数量', '数目'].map((ending) => stem + ending)
  if (readOnly) forms.push(stem)
  // A head count is not an order or item count. Add the spoken
  // classifier only when the measure and dimension share a human role.
  if (
    category &&
    /人|岗位|成员|员工|学员|会员|学生|教师|队员|选手|乘客|顾客|患者|嘉宾/u.test(category) &&
    /(?:岗|勤|班|职|席|场|课|训|读|校|会|队|休|聘|到|退|假|报名|注册|参与|入选)$/u.test(stem)
  )
    forms.push(stem + '人数')
  return forms
}

// Expand an ellipsis only inside one coordinated group of record names,
// e.g. "南郊和北郊配送处". The group must supply the full ending and
// each shortened name must match exactly one record on the same axis.
export function restoreGroup(input: TableRequest, names: MatrixVocabulary) {
  const expand = (labels: string[]) =>
    labels.map((label, i) => {
      if (label.length < 2) return label
      const full = labels.slice(i + 1).filter((n) => names.records.includes(n))
      const candidates = names.records.filter((n) => n.startsWith(label))
      if (
        candidates.includes(label) &&
        candidates.some(
          (word) =>
            word.length >= label.length + 2 &&
            full.some((next) => next.length === word.length && next.endsWith(word.slice(label.length))),
        )
      ) {
        throw Error('表里有同名的简称，请分开说完整名称')
      }
      const word = candidates[0]
      if (!word || candidates.length !== 1 || !full.length) return label
      const end = word.slice(label.length)
      if (end.length < 2 || !full.every((n) => n.length === word.length && n.endsWith(end))) return label
      return word
    })
  if (input.kind === 'inquiry' && input.selection.by === 'names')
    return { ...input, selection: { ...input.selection, labels: expand(input.selection.labels) } }
  if (input.kind === 'numbers' && input.distribution) {
    const clauses = input.changes.map((c) => c.target.split('的'))
    if (!clauses.every((t) => t.length === 2 && t[1] === clauses[0]![1])) return input
    const labels = expand(clauses.map((t) => t[0]!))
    return { ...input, changes: input.changes.map((c, i) => ({ ...c, target: labels[i] + '的' + clauses[i]![1] })) }
  }
  return input
}

export function namedTerm(
  axis: 'records' | 'measures',
  left: string,
  right: string,
  names: MatrixVocabulary,
  editing: boolean,
  anchored: boolean,
) {
  const matches = new Set<number>()
  const choices = new Set<number>()
  const tone = gridSound(left, false)
  const sameSound = !!tone && tone === gridSound(right, false)
  for (const [i, word] of names[axis].entries()) {
    if (!word || word.length > 32) continue
    const variants =
      axis === 'measures'
        ? metricForms(word, names.category, !editing)
        : [word, ...(names.category ? dimensions(names.category).map((d) => word + d) : [])]
    for (const literal of variants) {
      const written = left === literal || right === literal
      const sounds = sameSound && left.length === literal.length && gridSound(literal, false) === tone
      if (written || sounds) choices.add(i)
      if (literal === word) continue
      const item = axis === 'measures' && (written || sounds) && stockItem(word)
      if (item) {
        if (names.measures.some((other) => other !== word && other.startsWith(item))) return null
        if (editing && (!anchored || left !== literal || right !== literal)) return null
      }
      if (
        (written && (left === right || sounds)) ||
        (sounds &&
          axis === 'measures' &&
          (!editing ||
            (anchored &&
              word.length >= 3 &&
              [left, right].every((x) => x.at(0) === word.at(0)) &&
              gridSound(literal) === gridSound(left) &&
              gridSound(left) === gridSound(right))))
      )
        matches.add(i)
    }
  }
  if (!matches.size && !choices.size && !editing && axis === 'measures' && left === right && left.length >= 2) {
    // A missing current-period modifier is only recoverable on a read
    // when there is no competing period, subtotal or similarly named field.
    const terms = names.measures.filter((s) => s.endsWith(left))
    const only = terms[0]
    if (
      terms.length === 1 &&
      only &&
      /^(?:当日|本期|当天|本次|当班|当月|当周|本周|本月|当前)$/u.test(only.slice(0, -left.length))
    )
      return only
  }
  if (!matches.size) return
  if (choices.size !== 1) return null
  const [i] = matches
  return names[axis][i!]
}

// Units remain part of the agreement right up to the live cell. A
// number in hours must never be written to a minutes column, even if
// that is the only duration column. Bare headers are not evidence of
// a scale. Do not infer units from magnitude or perform conversions.
export function bindUnit(input: TableRequest, headers: string[]): TableRequest {
  if (input.kind !== 'numbers' || !input.unit) return input
  const unit = input.unit
  const integral = /^(个|人|件|台|份|张|套|箱|单|辆|名|本|次|位|席|户|间|批|包|组|册|条|座|所|家|场|趟|桌|队)$/u.test(unit)
  const token = (u: string) => (u === '名' || u === '位' ? '人' : u)
  const changes = input.changes.map((change) => {
    const [record, measure, ...more] = change.target.split('的')
    const fail = () => {
      throw Error('请核对单位「' + unit + '」和表头，整组未修改')
    }
    if (!record || !measure || more.length || (integral && !Number.isSafeInteger(change.amount))) return fail()
    const candidates = headers.filter((raw) => {
      const name = raw.normalize('NFKC').trim().toLowerCase()
      const tagged = /^(.{2,30}?)\s*(?:\(([^()]{1,6})\)|[\/／]([^()\/]{1,6}))$/u.exec(name)
      if (tagged) return token(tagged[2] ?? tagged[3]!) === token(unit) && (tagged[1] === measure || name === measure)
      if (measure !== name) return false
      if (token(unit) === '人') return /(?:人数|队员数|员工数|学员数|成员数|学生数|顾客数|乘客数|报名者数)$/u.test(name)
      if (unit === '个')
        return /(?:数量|数目|件数|个数|单数|人数|座位数|台数|份数|箱数|笔数|辆数|册数|订单数)$/u.test(name) || !!stockItem(name)
      if (unit === '次' && /(?:人|车|班|航|台|场|架|频)次$/u.test(name)) return true
      if (integral && name.endsWith(unit + '数')) return true
      return false
    })
    if (candidates.length !== 1) return fail()
    return { ...change, target: record + '的' + candidates[0]! }
  })
  return { ...input, changes }
}

// A spoken read has an additional source of evidence: the exact label
// on the leased sheet. Match a mixed-script code literally, and tolerate
// at most one Mandarin nasal-final variation in the remaining syllables.
// This never authorizes a write, a range, an operator or a heading change.
function readKey(text: string) {
  if (!/^[a-z\p{Script=Han}]{3,24}$/iu.test(text) || !/\p{Script=Han}/u.test(text)) return
  return (text.toLowerCase().match(/[a-z]+|\p{Script=Han}+/gu) ?? []).flatMap((part) =>
    /^[a-z]/u.test(part) ? ['#' + part + '#'] : pinyin(part, { toneType: 'none', type: 'array' }),
  )
}
export function spokenRecordRead(left: string, right: string, records?: string[]) {
  if (left === right || left.length !== right.length) return
  if (
    Array.from(left).some(
      (c, i) =>
        c !== right[i] && /[零一二三四五六七八九十百千万两亿东西南北上下左右前后大小高低甲乙丙丁]/u.test(c + right[i]!),
    )
  )
    return
  const a = readKey(left),
    b = readKey(right)
  const near = (x: string[], y: string[]) => {
    let count = 0
    return (
      x.length === y.length &&
      x.every((v, i) => v === y[i] || (++count === 1 && v.replace(/ng$/u, 'n') === y[i]!.replace(/ng$/u, 'n')))
    )
  }
  if (!a || !b || !near(a, b)) return
  if (!records) return left
  const choices = records.filter((r) => {
    if (r.length !== left.length) return false
    const k = readKey(r)
    return !!k && (near(k, a) || near(k, b))
  })
  if (choices.length > 1) return null
  if (choices.length === 1 && [left.toLowerCase(), right.toLowerCase()].includes(choices[0]!)) return choices[0]
  // Existing homophone checks can still use a corroborating column.
  if (a.join('.') !== b.join('.')) return null
}

// A row can be spoken as an ordinal identifier or with an explicit
// axis suffix. Compare the entire label, never a bag of matching words.
// Do not let the measurement corroborate itself: a contested change
// needs independent, exact evidence for the column, verb and operand.
// Normalize only one ordinal in a Chinese name. Codes with padding,
// decimals, dates, ranges and different ordinals stay distinct.
function spokenIndex(s: string) {
  const group = /^(\p{Script=Han}+)([1-9]\d?)(\p{Script=Han}*)$/u.exec(s)
  if (!group || /[零一二三四五六七八九十百千两]$/u.test(group[1]!) ||
      /^[零一二三四五六七八九十百千两点年月日]/u.test(group[3]!)) return s
  const num = Number(group[2])
  const digits = '零一二三四五六七八九'
  const rank = num < 10 ? '' : (num < 20 ? '' : digits[Math.floor(num / 10)]!) + '十'
  return group[1]! + rank + (num % 10 ? digits[num % 10]! : '') + group[3]!
}
export function sameIndex(left: string, right: string) {
  return left !== right && spokenIndex(left) === spokenIndex(right)
}
export function recordKey(s: string) {
  if (!s || s.length > 26) return
  return gridSound(spokenIndex(s), false)
}
export function recordAgreement(left: string, right: string, records: string[], write: boolean, anchored: boolean) {
  if (!records.length || records.length > 256 || left.length < 3 || left.length > 26 || right.length > 26) return
  const endings = (s: string) => s.match(/([\p{Script=Han}]{2})$/u)?.[1]
  const key = recordKey(left),
    other = recordKey(right)
  const exact = (word: string) => word === left || word === right
  if (!key || key !== other) return
  // Include alternative spoken locators in the collision check. A real
  // label ending in an axis word is never shortened unconditionally.
  const tail = endings(left)
  const axis = !write && tail && ['那行', '这行', '这列', '那列'].find((s) => recordKey(s) === recordKey(tail))
  const short = axis ? recordKey(left.slice(0, -2)) : undefined
  const names = records.filter((s) => {
    if (exact(s)) return true
    const k = recordKey(s)
    return !!k && (k === key || k === short)
  })
  if (names.length > 1) return null
  const name = names[0]
  if (!name) return
  if (
    (!write || (anchored && exact(name))) &&
    spokenIndex(name) === spokenIndex(left) &&
    spokenIndex(name) === spokenIndex(right)
  ) return name
  if (exact(name)) return
  const suffix = axis && short && recordKey(name) === short ? axis : ''
  if ([left, right].some((s) => s.length !== name.length + suffix.length)) return
  // A single lost character in a compound name can be confirmed
  // against its shared written stem and a different, literal field.
  // Short personal names, directional pairs and numbers stay literal.
  const risky =
    /[不非無无未没是否勿零一二两三四五六七八九十百千万亿\d东西南北左右上下前后新旧大小高低甲乙丙丁男女正反首尾]/u
  const witness = (s: string) => {
    const term = s.slice(0, name.length)
    const diff = Array.from(name).flatMap((v, i) => (v === term[i] ? [] : [i]))
    if (write)
      return anchored && name.length >= 4 && diff.length === 1 && !risky.test(name[diff[0]!]! + term[diff[0]!]!)
    return (
      name.length >= 3 &&
      (diff.length <= Math.floor(name.length / 2) ||
        (anchored && gridSound(name) === gridSound(term))) &&
      diff.every((i) => !risky.test(name[i]! + term[i]!) || (i === name.length - 1 && /[1-9]/u.test(name[i]!)))
    )
  }
  if (witness(left) && witness(right)) return name + suffix
  // In an inspection the two renderings can preserve different parts of
  // the same proper noun. Require a unique full sound match above, a
  // literal majority across the pair and no contested direction or number.
  if (!write && left !== right && !suffix && name.length >= 3) {
    const lost = [...name].filter((v,i) => v !== left[i] && v !== right[i])
    if (lost.length <= 1 && [...name].every((v,i) => (v===left[i] && v===right[i]) ||
        !risky.test(v+left[i]!+right[i]!))) return name
  }
}

// An uninterrupted predicate can join the record dimension to the
// projection, while another reading has a comma between them. Split
// only at an attested dimension boundary. Check both interpretations
// against live headers; never prefer one if both actually exist.
type Projection = Extract<TableRequest, { kind: 'inquiry' }>
export function splitProjection(query: Projection, peer: Projection, names?: MatrixVocabulary): Projection | undefined {
  if (
    query.selection.by !== 'predicate' ||
    peer.selection.by !== 'predicate' ||
    !query.selection.conditions.length ||
    query.selection.category ||
    query.measures.length !== 1 ||
    query.project ||
    peer.measures.length !== 1
  )
    return query
  const other = peer.selection.category
  const phrase = query.measures[0]!
  const possible = other ? [other] : names?.category ? dimensions(names.category) : []
  const candidates = possible.filter(
    (name) => name.length >= 2 && phrase.startsWith(name) && phrase.length >= name.length + 2,
  )
  if (!candidates.length) return query
  const metric = (term: string) => names?.measures.some((s) => metricForms(s, names.category, true).includes(term))
  const choices = candidates.flatMap((category) => {
    const raw = phrase.slice(category.length)
    const forms = new Set([raw, raw.replace(/^(?:当中|里面|里|中)/u, '')])
    return Array.from(forms)
      .filter((field) => field && (names ? metric(field) : other && peer.measures[0] === field))
      .map((field) => ({ field, category }))
  })
  if (!choices.length) return query
  if (choices.length !== 1 || metric(phrase)) return
  const { category, field } = choices[0]!
  return { ...query, selection: { ...query.selection, category }, measures: [field] }
}
