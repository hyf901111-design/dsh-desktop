import type { GuideReference, GuideSlot } from '../shared/command-guide'

export type Anchor = { node: HTMLElement; slot: GuideSlot }
type Trace = Anchor & { since: number; page: unknown; state: string | null }
// Track only the fixed choice state; never inspect an input or its text.
function choiceState(anchor: Anchor) {
  const node = anchor.node
  if (anchor.slot.name === 'type' && node.tagName === 'SELECT') {
    const select = node as HTMLSelectElement
    return JSON.stringify([select.value, ...Array.from(select.options, (o) => [o.value, o.disabled])])
  }
  return JSON.stringify(['selected', 'current', 'pressed', 'expanded'].map(key => node.getAttribute('aria-' + key)))
}
const same = (a: Anchor, b: Anchor) => a.node === b.node && a.slot.area === b.slot.area && a.slot.name === b.slot.name
const expires = 20_000

// Keep at most two local anchors and the last hit point within a control.
// No coordinates, movement history, user labels or DOM references
// leave this renderer. Production tracking
// exists only while the speaker is using Siren.
export function guideReferences(doc: Document, owner: () => unknown, at: (node: Element) => Anchor | undefined) {
  const win = doc.defaultView!
  let hover: Trace | undefined
  let recent: Trace | undefined
  let timer: number | undefined
  let hit: { x: number; y: number } | undefined

  function point(target: EventTarget | null) {
    const next = target instanceof win.Element ? at(target) : undefined
    if (next && hover && same(next, hover) && hover.page === owner() && hover.state === choiceState(next)) return
    hover = next && { ...next, since: Date.now(), page: owner(), state: choiceState(next) }
  }
  function stillOver(anchor: Anchor) {
    // Chromium may not maintain :hover for elements without hover CSS.
    // Resolve the last trusted hit point in this document only.
    if (!hit) return anchor.node.matches(':hover')
    const el = doc.elementFromPoint(hit.x, hit.y)
    return !!el && anchor.node.contains(el)
  }
  function move(event: PointerEvent) {
    if (!event.isTrusted || event.pointerType === 'touch') return
    if (event.type !== 'pointermove') point(event.type === 'pointerout' ? event.relatedTarget : event.target)
    hit = hover ? { x: event.clientX, y: event.clientY } : undefined
  }
  // An option can change while the physical pointer stays still. The
  // previous explanation no longer binds, even after A -> B -> A.
  function changed(event: Event) {
    if (recent && event.target === recent.node && recent.state !== choiceState(recent)) recent = undefined
    if (hover && event.target === hover.node && hover.state !== choiceState(hover)) point(hover.node)
  }
  function leave() {
    hover = hit = undefined
  }
  function listen() {
    point(Array.from(doc.querySelectorAll(':hover')).at(-1) ?? null)
    doc.addEventListener('pointerover', move, true)
    doc.addEventListener('pointermove', move, true)
    doc.addEventListener('pointerout', move, true)
    doc.addEventListener('change', changed, true)
    win.addEventListener('blur', leave)
    return () => {
      doc.removeEventListener('pointerover', move, true)
      doc.removeEventListener('pointermove', move, true)
      doc.removeEventListener('pointerout', move, true)
      doc.removeEventListener('change', changed, true)
      win.removeEventListener('blur', leave)
      // The capture session can end between two typed commands. A mark
      // stays local until expiry, manual input, cancellation or panel close.
      leave()
    }
  }
  function mark(anchor: Anchor) {
    forget()
    timer = win.setTimeout(forget, expires)
    recent = { ...anchor, since: Date.now(), page: owner(), state: choiceState(anchor) }
  }
  function forget() {
    win.clearTimeout(timer)
    recent = undefined
  }

  // Revalidate on both sides of the read/indicate round trip. A switch
  // between saying "this" and receiving a delayed final is not a match.
  function bind(ref: GuideReference, anchors: Anchor[]) {
    const found = ref.kind === 'hover' ? hover : ref.kind === 'highlight' ? recent : undefined
    if (!found) return
    const target = found
    const at = ref.heardAt ?? Date.now()
    function valid() {
      const now = Date.now()
      return (
        Number.isSafeInteger(at) &&
        target.since <= at &&
        at <= now &&
        now - at < expires &&
        target.node.isConnected &&
        target.state === choiceState(target) &&
        target.page === owner() &&
        (ref.kind === 'hover'
          ? hover === target && stillOver(target)
          : recent === target && now - target.since < expires)
      )
    }
    const index = anchors.findIndex((entry) => same(entry, target))
    if (index < 0 || !valid()) return
    return { index, valid }
  }
  return { listen, mark, forget, bind }
}
