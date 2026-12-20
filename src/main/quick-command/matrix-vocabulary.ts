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
  if (!label || label.length < 2 || label.length >= name.length || !name.endsWith(label) || name.length > 24)
    return false
  return Array.from(words.segment(name)).at(-1)?.segment === label
}
export function metricForms(name: string, category: string | undefined, readOnly: boolean) {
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
  if (!matches.size) return
  if (choices.size !== 1) return null
  const [i] = matches
  return names[axis][i!]
}
