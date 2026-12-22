import { knownGuide, type ControlLookup } from '../shared/command-guide'
import type { InterfaceSnapshot } from '../shared/command-interface'
import type { ClientControl } from '../shared/command-navigation'
import type { commandGuide } from './command-guide'
import { actionFor, type commandNumbers } from './command-numbers'
import { controlSetting } from './command-bound-control'
import type { Anchor } from './command-referent'

type Handles = Parameters<typeof controlSetting>[1]
type Numbers = ReturnType<typeof commandNumbers>
type Entry = NonNullable<ReturnType<Numbers['takeEntry']>>
type Control = Extract<ClientControl, { kind: 'numbers' | 'visible' }>

function allowed(entry: Pick<Entry, 'node' | 'action'>, handles: Handles) {
  const { node, action } = entry
  if (typeof action === 'string' || action.kind !== 'choice') return true
  const { field, value } = action.change
  const name = field + '.' + value
  return knownGuide(name) && !!controlSetting({ node, slot: { name, area: 'center' } }, handles, action.change)
}

// A guide's read token never authorizes an activation. Bind a new, one-use
// receipt to the visible node, owner, state and hit test in this renderer.
export function commandActivation(doc: Document, guide: ReturnType<typeof commandGuide>, numbers: Numbers) {
  let pending: { token: string; take: () => Entry | undefined } | undefined
  function reset() { pending = undefined }

  function resolve(lookup: ControlLookup, state: Pick<InterfaceSnapshot, 'surface'> & { handles: Handles },
                   valid: () => boolean): InterfaceSnapshot | undefined {
    numbers.clear()
    const all = guide.inspect()
    let matches: Anchor[]
    let current: () => boolean
    if ('reference' in lookup) {
      const link = guide.references.bind(lookup.reference, all)
      const anchor = link && all[link.index]
      const wanted = lookup.expected
      if (!link || !anchor || (wanted && (anchor.slot.name !== wanted.name || anchor.slot.area !== wanted.area))) return
      matches = [anchor]
      current = () => valid() && link.valid() && guide.inspect().some(({slot, node}) => node === anchor.node &&
        slot.area === anchor.slot.area && slot.name === anchor.slot.name)
    } else {
      if (!Array.isArray(lookup.names) || !lookup.names.length || !lookup.names.every(knownGuide)) return
      const accepts = ({slot}: Anchor) => (!lookup.area || lookup.area === slot.area) && lookup.names.includes(slot.name)
      matches = all.filter(accepts)
      current = () => {
        if (!valid()) return false
        const live = guide.inspect().filter(accepts)
        return live.length === matches.length && live.every(({node, slot}, i) =>
          node === matches[i]!.node && slot.name === matches[i]!.slot.name && slot.area === matches[i]!.slot.area)
      }
    }
    const token = doc.defaultView!.crypto.randomUUID()
    const view = { token, surface: state.surface, facts: {}, fields: {} }
    if (!matches.length) return { ...view, matches: [] }
    // A label also present on a manual-only control cannot silently narrow
    // to its actionable neighbour. Require a more specific request.
    if (!valid() || !matches.every(({node}) => {
      const action = actionFor(node)
      return action && allowed({ node, action }, state.handles)
    })) return
    if (matches.length > 1) {
      guide.clear()
      if (!numbers.show(matches.map(({node}) => node), current)) return
    } else {
      const original = matches[0]!
      const hold = numbers.hold(original.node)
      if (!hold) return
      pending = { token, take: () => current() ? hold() : undefined }
    }
    return { ...view, matches: matches.map(({slot}) => slot) }
  }

  function take(action: Control, handles: Handles, valid: () => boolean) {
    const bound = pending
    reset()
    let entry: Entry | undefined
    if (action.kind === 'numbers') {
      if (action.value === 'hide') { numbers.clear(); return true }
      if (action.value === 'show') return numbers.show(undefined, valid, item => allowed(item, handles))
      entry = numbers.takeEntry(action.value)
    } else if (bound?.token === action.token) entry = bound.take()
    if (!entry || !allowed(entry, handles)) return false
    return entry.action
  }

  return { resolve, take, reset }
}
