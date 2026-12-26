import { isKnowledgeDragSource, readKnowledgeDrag } from '../../shared/knowledge-drag'

const rowSelector = '#odyssey-right-workspace-panel [data-knowledge-panel-host] [draggable=true][data-knowledge-file-id]'
const dragDistance = 6

export function knowledgePointerRow(target: Element) {
  if (!target.closest('.knowledge-panel-action button')) return target.closest<HTMLElement>(rowSelector)
}

// Only the trusted press that created a live gesture can finish it across an
// embedded frame. A later press with the same mouse pointerId is unrelated.
type FrameRelease = (x: number, y: number, accepts: (target: Element) => boolean) => void
const frameReleases = new WeakMap<PointerEvent, FrameRelease>()
export function releaseKnowledgePointer(press: PointerEvent, ...point: Parameters<FrameRelease>) {
  frameReleases.get(press)?.(...point)
}

type Gesture = {
  row: HTMLElement
  pointerId: number
  x: number
  y: number
  session?: string
  transfer?: DataTransfer
  target?: Element
  preview?: { card: HTMLElement; offsetX: number; offsetY: number }
}

export function createKnowledgeFileDragCard(doc: Document, source: HTMLElement) {
  const card = doc.createElement('div')
  const row = source.cloneNode(true) as HTMLElement
  for (const attribute of ['data-home-guide-cue-target', 'data-home-guide-file-source',
    'data-knowledge-file-id', 'data-knowledge-file-context-menu', 'draggable'])
    row.removeAttribute(attribute)
  card.className = 'knowledge-panel'
  card.setAttribute('aria-hidden', 'true')
  card.inert = true
  card.append(row)
  doc.body.append(card)
  return { card, row }
}

/** Keep knowledge files inside the window, including drops over native editor surfaces. */
export function mountKnowledgePointerDrag(doc: Document) {
  const win = doc.defaultView!
  let gesture: Gesture | undefined
  let suppressClick = false
  const emit = (target: EventTarget, type: string, transfer: DataTransfer, point?: PointerEvent, relatedTarget?: Element) =>
    target.dispatchEvent(new win.DragEvent(type, {
      bubbles: true, cancelable: true, dataTransfer: transfer, relatedTarget,
      clientX: point?.clientX, clientY: point?.clientY, screenX: point?.screenX, screenY: point?.screenY
    }))
  const finish = (active: Gesture, point?: PointerEvent) => {
    gesture = undefined
    active.preview?.card.remove()
    if (!active.transfer) return
    suppressClick = true
    emit(active.row.isConnected ? active.row : doc, 'dragend', active.transfer, point)
  }
  const cancel = () => {
    if (!gesture) return
    // Escape before the drag threshold must not open the file on release.
    suppressClick = true
    finish(gesture)
  }
  const prepare = (event: PointerEvent) => {
    if (!event.isTrusted || !event.isPrimary || event.button !== 0 || gesture) return
    suppressClick = false
    const row = event.target instanceof win.Element && knowledgePointerRow(event.target)
    if (!row) return
    const session = row.closest<HTMLElement>('[data-knowledge-panel-host]')?.dataset.knowledgePanelSession
    const active = { row, pointerId: event.pointerId, x: event.clientX, y: event.clientY, session }
    gesture = active
    frameReleases.set(event, (clientX, clientY, accepts) => {
      if (active !== gesture) return
      // Use the normal hit-test and source checks, without dispatching a
      // pointer event or accepting a file supplied by the embedded document.
      releaseAt(active, new win.PointerEvent('pointerup', { pointerId: active.pointerId, clientX, clientY }), accepts)
    })
  }
  const route = (active: Gesture, point: PointerEvent) => {
    if (!active.transfer) {
      if (Math.hypot(point.clientX - active.x, point.clientY - active.y) < dragDistance) return
      const transfer = new win.DataTransfer()
      emit(active.row, 'dragstart', transfer, point)
      if (!readKnowledgeDrag(transfer)) { finish(active); return }
      active.transfer = transfer
      if (point.type === 'pointermove') active.row.setPointerCapture(point.pointerId)
    }
    const transfer = active.transfer
    const file = readKnowledgeDrag(transfer)
    const host = active.row.closest<HTMLElement>('[data-knowledge-panel-host]')
    if (!file || host?.dataset.knowledgePanelSession !== active.session ||
        !active.row.getClientRects().length || !isKnowledgeDragSource(active.row, file, active.session)) {
      finish(active, point)
      return
    }
    if (!active.preview) {
      const bounds = active.row.getBoundingClientRect()
      const { card } = createKnowledgeFileDragCard(doc, active.row)
      card.classList.add('knowledge-pointer-drag-preview')
      card.style.width = `${bounds.width}px`
      active.preview = { card, offsetX: active.x - bounds.left, offsetY: active.y - bounds.top }
    }
    const { card, offsetX, offsetY } = active.preview
    const x = Math.max(0, Math.min(point.clientX - offsetX, win.innerWidth - card.offsetWidth))
    const y = Math.max(0, Math.min(point.clientY - offsetY, win.innerHeight - card.offsetHeight))
    card.style.transform = `translate3d(${x}px, ${y}px, 0)`
    const target = doc.elementFromPoint(point.clientX, point.clientY) ?? undefined
    if (active.target !== target) {
      if (active.target) emit(active.target, 'dragleave', transfer, point, target)
      if (target) emit(target, 'dragenter', transfer, point, active.target)
      active.target = target
    }
    if (target && !emit(target, 'dragover', transfer, point)) return target
  }
  const move = (event: PointerEvent) => {
    if (!event.isTrusted || gesture?.pointerId !== event.pointerId) return
    route(gesture, event)
    if (gesture?.transfer) event.preventDefault()
  }
  const releaseAt = (active: Gesture, event: PointerEvent, accepts?: (target: Element) => boolean) => {
    const target = route(active, event)
    if (gesture !== active) return
    if (target && active.transfer && (!accepts || accepts(target))) emit(target, 'drop', active.transfer, event)
    finish(active, event)
  }
  const release = (event: PointerEvent) => {
    if (event.isTrusted && gesture?.pointerId === event.pointerId) releaseAt(gesture, event)
  }
  const nativeDrag = (event: DragEvent) => {
    if (!event.isTrusted || !gesture || !(event.target instanceof win.Node) || !gesture.row.contains(event.target)) return
    // The desktop drag may start without yielding any dragover/drop in this window.
    event.preventDefault()
    event.stopPropagation()
  }
  const click = (event: MouseEvent) => {
    if (!suppressClick || !event.isTrusted || event.detail === 0) return
    suppressClick = false
    event.preventDefault()
    event.stopPropagation()
  }
  const key = (event: KeyboardEvent) => { if (event.key === 'Escape') cancel() }
  doc.addEventListener('pointerdown', prepare, true)
  doc.addEventListener('pointermove', move, true)
  doc.addEventListener('pointerup', release, true)
  doc.addEventListener('pointercancel', cancel, true)
  doc.addEventListener('dragstart', nativeDrag, true)
  doc.addEventListener('click', click, true)
  doc.addEventListener('keydown', key, true)
  win.addEventListener('blur', cancel)
  return () => {
    cancel()
    doc.removeEventListener('pointerdown', prepare, true)
    doc.removeEventListener('pointermove', move, true)
    doc.removeEventListener('pointerup', release, true)
    doc.removeEventListener('pointercancel', cancel, true)
    doc.removeEventListener('dragstart', nativeDrag, true)
    doc.removeEventListener('click', click, true)
    doc.removeEventListener('keydown', key, true)
    win.removeEventListener('blur', cancel)
  }
}
