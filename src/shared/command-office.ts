// Pointing at a document object is independent of selecting it. Keep the
// pointer inside its own renderer. Neither the language model nor the main
// process receives a coordinate, a selector, or a stream of pointer events.
export type OfficeTarget = { unit: string; key: string; token: string }
export type OfficeProbe = {
  source: 'point' | 'mark'
  heardAt: number
  expected?: OfficeTarget
  indicate?: boolean
}
export type OfficeHit = {
  unit: string
  key: string
  node: Element
  left: number
  top: number
  width: number
  height: number
}
type Resolve = (x: number, y: number) => OfficeHit | undefined
type Contact = { x: number; y: number; since: number; hit: OfficeHit; token: string }
const sameBox = (a: OfficeHit, b: OfficeHit) =>
  a.unit === b.unit &&
  a.key === b.key &&
  (['left', 'top', 'width', 'height'] as const).every((k) => Math.abs(a[k] - b[k]) < 0.5)
const same = (a: OfficeHit, b: OfficeHit) => a.node === b.node && sameBox(a, b)
export function sameOfficeTarget(a?: OfficeTarget, b?: OfficeTarget) {
  return !!a && !!b && a.token === b.token && a.key === b.key && a.unit === b.unit
}

// Used in the top-level grid and inside the trusted slide frame. No
// listeners outside a listening session. A mark is a short-lived proof
// of a previous observation, never an executable handle to an element.
export class OfficePointer {
  private contact?: Contact
  private marked?: Contact
  private version = 0
  private tracking?: AbortController
  private decoration?: HTMLElement
  private animation?: number
  private expiry?: number
  constructor(
    private doc: Document,
    private resolve: Resolve,
  ) {}
  private get win() {
    return this.doc.defaultView!
  }
  private removeRing() {
    if (this.animation !== undefined) this.win.cancelAnimationFrame(this.animation)
    this.animation = undefined
    this.decoration?.remove()
    this.decoration = undefined
  }
  clear = () => {
    this.version++
    this.win.clearTimeout(this.expiry)
    this.removeRing()
    this.contact = this.marked = undefined
  }
  // The native grid can be disposed between the hit test and the call
  // into its layout model. A missing hit is never a fallback to selection.
  private hit(x: number, y: number) {
    try {
      return this.resolve(x, y)
    } catch {
      return undefined
    }
  }
  // A small value refresh keeps the canvas. Reissue a point only if
  // the same visible cell is still under the pointer. No previous mark
  // or authorization handle may be carried across the revision.
  afterValuesChanged() {
    const old = this.contact
    this.clear()
    if (!this.tracking || !old || !this.current(old) || !old.hit.node.matches(':hover')) return
    this.contact = { ...old, since: Date.now(), token: this.win.crypto.randomUUID() }
  }
  // Saving rebuilds the canvas. Re-observe on the new canvas only if the
  // browser still reports hover at the same visible cell. No old request
  // (or flag to follow the previous mark) survives this revision boundary.
  beforeGridRebuild() {
    const old = this.contact
    this.clear()
    if (!old || !this.tracking || !this.current(old)) return
    const version = this.version
    return () => {
      if (!this.tracking || this.version !== version || this.contact || this.doc.hidden || old.hit.node.isConnected)
        return
      const { x, y } = old
      const hit = this.hit(x, y)
      if (!hit || !hit.node.matches(':hover') || !sameBox(hit, old.hit)) return
      this.contact = { x, y, hit, since: Date.now(), token: this.win.crypto.randomUUID() }
    }
  }
  private move = (event: PointerEvent) => {
    if (!event.isTrusted || event.pointerType !== 'mouse') return
    if (event.buttons) {
      this.clear()
      return
    }
    this.version++
    const { clientX: x, clientY: y } = event
    const old = this.contact
    this.contact = undefined
    const hit = this.hit(x, y)
    if (!hit) return
    this.contact =
      old && same(old.hit, hit)
        ? { ...old, x, y }
        : { hit, x, y, since: Date.now(), token: this.win.crypto.randomUUID() }
  }
  watch(active: boolean) {
    this.tracking?.abort()
    this.tracking = undefined
    this.clear()
    if (!active) return
    const win = this.win
    this.tracking = new win.AbortController()
    const opts = { capture: true, passive: true, signal: this.tracking.signal }
    this.doc.addEventListener('pointermove', this.move, opts)
    this.doc.addEventListener('pointerover', this.move, opts)
    this.doc.addEventListener(
      'pointerout',
      (e) => {
        if (e.isTrusted && !e.relatedTarget) {
          this.version++
          this.contact = undefined
        }
      },
      opts,
    )
    for (const key of ['pointerdown', 'pointercancel', 'beforeinput', 'keydown', 'wheel', 'scroll', 'visibilitychange'])
      this.doc.addEventListener(key, this.clear, opts)
    win.addEventListener('resize', this.clear, opts)
    win.addEventListener('blur', this.clear, opts)
  }
  private current(c: Contact) {
    if (!c.hit.node.isConnected || this.doc.hidden) return false
    const now = this.hit(c.x, c.y)
    return !!now && same(c.hit, now)
  }
  private ring(c: Contact) {
    this.removeRing()
    const el = this.doc.createElement('div')
    const { left, top, width, height } = c.hit
    el.inert = true
    el.setAttribute('aria-hidden', 'true')
    el.dataset.sirenPointer = 'office'
    el.style.cssText =
      'position:fixed;inset:auto;margin:0;padding:0;box-sizing:border-box;pointer-events:none!important;user-select:none;border:2px solid #3b82f6;border-radius:4px;background:transparent;box-shadow:0 0 0 1px #fff,0 0 0 2px #1451ac55,0 2px 7px #18325a44;z-index:2147483647;'
    Object.assign(el.style, {
      left: left - 2 + 'px',
      top: top - 2 + 'px',
      width: width + 4 + 'px',
      height: height + 4 + 'px',
    })
    el.popover = 'manual'
    this.doc.body.append(el)
    try {
      el.showPopover()
      if (!el.matches(':popover-open') || !this.tracking || !this.current(c)) {
        el.remove()
        return false
      }
    } catch {
      el.remove()
      return false
    }
    this.decoration = el
    const until = Date.now() + 5500
    const redraw = () => {
      if (this.decoration !== el) return
      if (!this.current(c)) {
        this.clear()
        return
      }
      if (Date.now() >= until) {
        this.removeRing()
        return
      }
      this.animation = this.win.requestAnimationFrame(redraw)
    }
    this.animation = this.win.requestAnimationFrame(redraw)
    return true
  }
  // The parent renderer must also hit-test the frame against its own
  // overlays. The local center never goes through the IPC result.
  center(source: OfficeProbe['source']) {
    const c = source === 'point' ? this.contact : this.marked
    if (!c) return
    return {
      x: (c.hit.left + c.hit.width / 2) / this.win.innerWidth,
      y: (c.hit.top + c.hit.height / 2) / this.win.innerHeight,
    }
  }
  probe(request: OfficeProbe) {
    const { source, heardAt, expected, indicate } = request
    const point = source === 'point'
    const c = point ? this.contact : source === 'mark' ? this.marked : undefined
    if (
      !this.tracking ||
      !c ||
      !Number.isSafeInteger(heardAt) ||
      heardAt < c.since ||
      heardAt > Date.now() + 100 ||
      (!point && (!expected || Date.now() - c.since >= 20000))
    )
      return
    if (!this.current(c)) {
      this.clear()
      return
    }
    const target = { unit: c.hit.unit, key: c.hit.key, token: c.token }
    if (expected && !sameOfficeTarget(expected, target)) return
    if (indicate) {
      if (!expected || !this.ring(c)) return
      if (c !== (point ? this.contact : this.marked)) {
        this.removeRing()
        return
      }
      this.marked = { ...c, since: Date.now() }
      this.win.clearTimeout(this.expiry)
      this.expiry = this.win.setTimeout(() => {
        this.marked = undefined
        this.removeRing()
      }, 20000)
    }
    return target
  }
}
