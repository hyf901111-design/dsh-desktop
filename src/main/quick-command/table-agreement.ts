import { isDeepStrictEqual } from 'node:util'
import { pinyin } from 'pinyin-pro'
import type { TableRequest } from './table-request'

type Axis = 'records' | 'measures'
type Names = Record<Axis, string[]>
type Visitor = (axis: Axis, value: string) => string

// This is an allowlist of names already present in the sheet. Do not
// visit any new label, literal, quantity, unit, condition operator or verb.
function transform(input: TableRequest, visit: Visitor): TableRequest {
  const measure = (name: string) => visit('measures', name)
  const record = (name: string) => visit('records', name)
  const cell = (name: string) => {
    const terms = name.split('的')
    return terms.length === 2 ? record(terms[0]!) + '的' + measure(terms[1]!) : name
  }
  switch (input.kind) {
    case 'value':
    case 'history':
      return { ...input, target: cell(input.target) }
    case 'numbers':
      return { ...input, changes: input.changes.map((c) => ({ ...c, target: cell(c.target) })) }
    case 'lookup':
      return { ...input, label: record(input.label) }
    case 'countedSum':
      return { ...input, target: measure(input.target) }
    case 'match':
    case 'whichMatch':
      return { ...input, conditions: input.conditions.map((c) => ({ ...c, field: measure(c.field) })) }
    case 'inquiry': {
      const selection = input.selection
      return {
        ...input,
        measures: input.measures.map(measure),
        selection:
          selection.by === 'names'
            ? { ...selection, labels: selection.labels.map(record) }
            : selection.by === 'predicate'
              ? { ...selection, conditions: selection.conditions.map((c) => ({ ...c, field: measure(c.field) })) }
              : selection,
      }
    }
    default:
      return input
  }
}

const sound = (s: string) =>
  s.length >= 2 && s.length <= 24 && /^\p{Script=Han}+$/u.test(s) ? pinyin(s, { toneType: 'num' }) : undefined

// Before the lease we can check only that a difference is confined to a
// same-sounding reference. A complete literal witness and a unique match
// on the current sheet are both mandatory before computing anything.
export function alignTableNames(first: TableRequest, second: TableRequest, names?: Names) {
  const slots: { axis: Axis; name: string }[] = []
  const a = transform(first, (axis, name) => {
    slots.push({ axis, name })
    return '#'
  })
  const chosen: string[] = []
  let valid = true
  const b = transform(second, (axis, name) => {
    const slot = slots[chosen.length]
    if (!slot || slot.axis !== axis) valid = false
    else if (slot.name !== name) {
      const token = sound(name)
      if (!token || token !== sound(slot.name)) valid = false
      else if (names) {
        const options = names[axis].filter((s) => sound(s) === token)
        if (options.length !== 1 || !options.some((n) => n === name || n === slot.name)) valid = false
        else name = options[0]!
      }
    }
    chosen.push(name)
    return '#'
  })
  if (!valid || !isDeepStrictEqual(a, b) || slots.length !== chosen.length) return
  let i = 0
  return transform(first, () => chosen[i++]!)
}
