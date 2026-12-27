import { isKnowledgeDragSource, readKnowledgeDrag, type KnowledgeDragFile } from '../../shared/knowledge-drag'
import { knowledgePointerRow, releaseKnowledgePointer } from '../knowledge/pointer-drag'

// The knowledge panel routes pointer drags in the host document. An iframe
// cannot see that DataTransfer. Clip a temporary drop zone to the four live
// projected corners so crossing a seat, the chat or the stage is not a drop.
export function mountScreenDrop(
  frame: HTMLIFrameElement,
  active: () => boolean,
  deliver: (file: KnowledgeDragFile) => void,
  audience: () => boolean = () => false,
) {
  const doc = frame.ownerDocument,
    win = doc.defaultView!
  let corners: number[] = []
  let surface: HTMLElement | undefined, zone: HTMLElement | undefined
  let priorPointerEvents: string | undefined
  let press: PointerEvent | undefined
  function clear() {
    press = undefined
    if (priorPointerEvents !== undefined) {
      frame.style.pointerEvents = priorPointerEvents
      priorPointerEvents = undefined
    }
    surface?.remove()
    surface = zone = undefined
  }
  const visible = () =>
    active() &&
    frame.isConnected &&
    !!frame.getClientRects().length &&
    !frame.closest('[hidden],[inert],[aria-hidden=true]')
  function layout() {
    if (!surface || !zone) return
    if (!visible()) {
      clear()
      return
    }
    const { x, y, width, height } = frame.getBoundingClientRect()
    // Chromium can transfer pointer events to a cross-process iframe even
    // during pointer capture. Keep the entire crossing in the source document.
    // Only the inner polygon accepts a drop.
    surface.style.cssText =
      'position:fixed;z-index:2690;pointer-events:auto;left:' +
      x +
      'px;top:' +
      y +
      'px;width:' +
      width +
      'px;height:' +
      height +
      'px;overflow:hidden;-webkit-app-region:no-drag'
    if (corners.length !== 8) {
      zone.hidden = true
      return
    }
    const points: string[] = []
    let centerX = 0,
      centerY = 0
    for (let i = 0; i < 8; i += 2) {
      const left = corners[i]! * width,
        top = corners[i + 1]! * height
      points.push(left + 'px ' + top + 'px')
      centerX += left / 4
      centerY += top / 4
    }
    zone.hidden = false
    zone.style.cssText = 'position:absolute;inset:0;clip-path:polygon(' + points.join(',') + ');'
    const label = zone.firstElementChild as HTMLElement
    label.style.left = Math.max(65, Math.min(width - 65, centerX)) + 'px'
    label.style.top = Math.max(24, Math.min(height - 24, centerY)) + 'px'
  }
  // A single coalesced move can already be over the sandbox before dragstart.
  // Keep the entire gesture in the host starting with the file press. A plain
  // click never creates the overlay, and no file is read before a valid drop.
  function prepare(event: PointerEvent) {
    if (!event.isTrusted || !event.isPrimary || event.button !== 0 || !corners.length) return
    const target = event.target
    if (!(target instanceof win.Element) || !knowledgePointerRow(target) || !visible()) return
    // A fast press and release can both precede the compositor's next frame.
    // Capture on the exact hit element so an ordinary file click still works.
    press = event
    target.setPointerCapture(event.pointerId)
    priorPointerEvents ??= frame.style.pointerEvents
    frame.style.pointerEvents = 'none'
  }
  function start(event: DragEvent) {
    if (surface) clear()
    if (!visible()) return clear()
    const file = readKnowledgeDrag(event.dataTransfer)
    const row = event.target instanceof win.Element ? event.target.closest('[data-knowledge-file-id]') : null
    if (!file || !row || !isKnowledgeDragSource(row, file)) return
    const currentSession = () =>
      row.closest<HTMLElement>('[data-knowledge-panel-host]')?.dataset.knowledgePanelSession
    const session = currentSession()
    const current = () => visible() && currentSession() === session && isKnowledgeDragSource(row, file, session)
    const shield = (surface = doc.createElement('div'))
    const area = (zone = doc.createElement('div'))
    shield.append(area)
    area.dataset.theaterDrop = ''
    area.setAttribute('role', 'status')
    const label = doc.createElement('span')
    const hint = (over: boolean) => audience() ? '请先申请上台' : over ? '松开放映' : '拖到银幕放映'
    label.textContent = hint(false)
    area.append(label)
    area.ondragover = (e) => {
      if (!e.dataTransfer || !current()) return
      e.preventDefault()
      e.dataTransfer.dropEffect = 'copy'
      area.dataset.over = ''
      label.textContent = hint(true)
    }
    area.ondragleave = () => {
      delete area.dataset.over
      label.textContent = hint(false)
    }
    area.ondrop = (e) => {
      const received = readKnowledgeDrag(e.dataTransfer)
      const valid = current() && !!corners.length && received?.id === file.id && received.label === file.label
      clear()
      if (!valid) return
      e.preventDefault()
      e.stopPropagation()
      // Finish the host gesture before focus moves into the sandbox. An
      // immediate window blur here would end the same file drag twice.
      win.queueMicrotask(() => {
        if (visible()) frame.focus({ preventScroll: true })
      })
      deliver(file)
    }
    doc.body.append(shield)
    layout()
  }
  const signal = new win.AbortController()
  const opts = { signal: signal.signal }
  doc.addEventListener('pointerdown', prepare, { ...opts, capture: true })
  doc.addEventListener('pointerup', clear, opts)
  doc.addEventListener('pointercancel', clear, opts)
  doc.addEventListener('keydown', (event) => { if (event.key === 'Escape') clear() }, opts)
  doc.addEventListener('dragstart', start, opts)
  doc.addEventListener('dragend', clear, { ...opts, capture: true })
  doc.addEventListener('drop', clear, opts)
  doc.addEventListener('sherlock:workspace-surface-change', clear, opts)
  win.addEventListener('resize', layout, opts)
  win.addEventListener('blur', clear, opts)
  return {
    release(point: { id: number; x: number; y: number; at: number }) {
      if (!press || !visible() || point.id !== press.pointerId) return
      if (!Number.isFinite(point.at) || point.at < win.performance.timeOrigin + press.timeStamp) return
      if (![point.x, point.y].every(n => Number.isFinite(n) && n >= 0 && n <= 1)) return
      const bounds = frame.getBoundingClientRect()
      releaseKnowledgePointer(
        press,
        bounds.left + point.x * bounds.width,
        bounds.top + point.y * bounds.height,
        target => target === zone,
      )
      clear()
    },
    update(points: unknown) {
      corners =
        Array.isArray(points) && points.length === 8 && points.every((n) => Number.isFinite(n) && Math.abs(n) < 20)
          ? points
          : []
      layout()
    },
    clear,
    dispose() {
      signal.abort()
      clear()
    },
  }
}
