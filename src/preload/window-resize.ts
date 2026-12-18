export const sessionWindowMoveHeader = '.pI_x6G_centerCol .wSkVaW_root[data-odyssey-page]:not([data-odyssey-page=home]) .wSkVaW_header[data-srb-session-header]:not([aria-hidden=true],[data-odyssey-subagent-panel] *)'
const windowMoveArea = `[data-odyssey-window-move],${sessionWindowMoveHeader}`
const headerInteraction = 'button,input,select,textarea,a,summary,[role=button],[role=tab],[role=menu],[role=listbox],[contenteditable]:not([contenteditable=false]),[draggable=true],[aria-haspopup],[tabindex]:not([tabindex="-1"])'

/** Use internal resize handles. X11 keeps native title-bar dragging. */
export function mountWindowResize(
  doc: Document,
  send: (gesture: string | { dx: number; dy: number } | null) => void,
  mode: 'move-and-resize' | 'edges-only' = 'move-and-resize'
): () => void {
  const win = doc.defaultView
  if (!win) return () => {}
  const host = doc.createElement('div')
  host.setAttribute('aria-hidden', 'true')
  host.dataset.odysseyWindowResize = ''
  const shadow = host.attachShadow({ mode: 'closed' })
  const style = doc.createElement('style')
  const size = mode === 'edges-only' ? 5 : 10
  const inset = 24 - size
  style.textContent = `
    :host{position:fixed;inset:0;z-index:2147483647;pointer-events:none}
    div{position:absolute;pointer-events:auto;-webkit-app-region:no-drag;touch-action:none}
    [data-edge=n],[data-edge=s]{left:24px;right:24px;height:${size}px;cursor:ns-resize}
    [data-edge=n]{top:0}
    [data-edge=s]{bottom:0}
    [data-edge=e],[data-edge=w]{top:24px;bottom:24px;width:${size}px;cursor:ew-resize}
    [data-edge=e]{right:0}
    [data-edge=w]{left:0}
    [data-edge=ne],[data-edge=nw],[data-edge=se],[data-edge=sw]{width:24px;height:24px}
    [data-edge=ne],[data-edge=nw]{top:0}
    [data-edge=se],[data-edge=sw]{bottom:0}
    [data-edge=ne],[data-edge=se]{right:0}
    [data-edge=nw],[data-edge=sw]{left:0}
    [data-edge=nw]{clip-path:polygon(0 0,100% 0,100% ${size}px,${size}px ${size}px,${size}px 100%,0 100%)}
    [data-edge=ne]{clip-path:polygon(0 0,100% 0,100% 100%,${inset}px 100%,${inset}px ${size}px,0 ${size}px)}
    [data-edge=sw]{clip-path:polygon(0 0,${size}px 0,${size}px ${inset}px,100% ${inset}px,100% 100%,0 100%)}
    [data-edge=se]{clip-path:polygon(${inset}px 0,100% 0,100% 100%,0 100%,0 ${inset}px,${inset}px ${inset}px)}
    [data-edge=nw],[data-edge=se]{cursor:nwse-resize}
    [data-edge=ne],[data-edge=sw]{cursor:nesw-resize}
  `
  shadow.append(style)
  let active = false
  let origin: { pointerId: number; operation: string; x: number; y: number; dx: number; dy: number } | undefined
  const stop = () => { if (active) { active = false; origin = undefined; send(null) } }
  const start = (target: HTMLElement, operation: string, event: PointerEvent) => {
    if (active || !event.isTrusted || event.button !== 0) return
    event.preventDefault()
    event.stopPropagation()
    active = true
    target.setPointerCapture(event.pointerId)
    target.addEventListener('lostpointercapture', stop, { once: true })
    origin = { pointerId: event.pointerId, operation, x: event.screenX, y: event.screenY, dx: 0, dy: 0 }
    send(operation)
  }
  for (const edge of ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw']) {
    const handle = doc.createElement('div')
    handle.dataset.edge = edge
    handle.addEventListener('pointerdown', event => start(handle, edge, event))
    shadow.append(handle)
  }
  const moveWindow = (event: PointerEvent) => {
    if (!event.isTrusted || origin?.pointerId !== event.pointerId || origin.operation !== 'move' && event.type !== 'pointerup') return
    const dx = event.screenX - origin.x, dy = event.screenY - origin.y
    if (dx === origin.dx && dy === origin.dy) return
    origin.dx = dx
    origin.dy = dy
    send({ dx, dy })
  }
  const finish = (event: PointerEvent) => {
    if (!event.isTrusted || origin?.pointerId !== event.pointerId) return
    moveWindow(event)
    stop()
  }
  win.addEventListener('pointermove', moveWindow, true)
  win.addEventListener('pointerup', finish, true)
  win.addEventListener('pointercancel', stop, true)
  win.addEventListener('blur', stop)
  const move = (event: PointerEvent) => {
    if (!(event.target instanceof win.Element)) return
    const target = event.target.closest<HTMLElement>(windowMoveArea)
    if (!target || win.getComputedStyle(target).getPropertyValue('--odyssey-popup-window-drag').trim() === 'no-drag') return
    if (target.contains(event.target.closest(headerInteraction))) return
    start(target, 'move', event)
  }
  if (mode === 'move-and-resize') {
    doc.documentElement.setAttribute('data-odyssey-native-window-move', '')
    doc.addEventListener('pointerdown', move)
  }
  // The application can replace body children during its initial React mount.
  doc.documentElement.append(host)
  return () => {
    stop()
    host.remove()
    if (mode === 'move-and-resize') {
      doc.documentElement.removeAttribute('data-odyssey-native-window-move')
      doc.removeEventListener('pointerdown', move)
    }
    win.removeEventListener('pointermove', moveWindow, true)
    win.removeEventListener('pointerup', finish, true)
    win.removeEventListener('pointercancel', stop, true)
    win.removeEventListener('blur', stop)
  }
}
