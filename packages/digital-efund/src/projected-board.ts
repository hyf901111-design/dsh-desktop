import type { BoardGesture, BoardPosition, ProjectionLink } from './projection-link'

// The projected quadrilateral changes as the camera moves. Only the wheel
// inside the silver screen belongs to the board. Keep camera zoom elsewhere.
function inside(canvas: HTMLCanvasElement, points: number[], e: WheelEvent) {
  if (points.length !== 8 || e.target !== canvas) return false
  const box = canvas.getBoundingClientRect()
  const x = (e.clientX - box.left) / box.width, y = (e.clientY - box.top) / box.height
  let side = 0
  for (let i = 0; i < 8; i += 2) {
    const j = (i + 2) % 8
    const cross = (points[j]! - points[i]!) * (y - points[i+1]!) - (points[j+1]! - points[i+1]!) * (x - points[i]!)
    if (side * cross < 0) return false
    if (cross) side = cross
  }
  return side !== 0
}

export function projectedBoard(
  link: ProjectionLink,
  book: string,
  canvas: HTMLCanvasElement,
  reader: HTMLElement,
  corners: () => number[],
  update: (position: BoardPosition, page: Blob | undefined, pendingJump: boolean) => Promise<void>,
  fail: (error: unknown) => void,
) {
  const events = new AbortController()
  const { signal } = events
  let timer = 0, busy = false, activeUntil = performance.now() + 1000
  let due = 0
  const queue: BoardGesture[] = []
  // One outstanding request/decoder. Wheel events accumulate; pointer
  // motion and rapid jumps can supersede each other but never a click.
  function schedule() {
    if (signal.aborted || busy) return
    window.clearTimeout(timer)
    const now = performance.now()
    const quiet = !queue.length && now >= activeUntil
    timer = window.setTimeout(run, quiet ? 240 : Math.max(0, due - now))
  }
  async function run() {
    if (signal.aborted) return
    busy = true
    const gesture = queue.shift() ?? {type:'watch'}
    due = performance.now() + 67
    try {
      const result = await link.project({op:'board', book, gesture})
      if (signal.aborted) return
      if (result.kind !== 'board') throw Error('暂时无法更新看板。')
      if (result.page) activeUntil = performance.now() + 600
      await update(result.position, result.page, queue.some(item => item.type === 'jump'))
    } catch (error) {
      if (!signal.aborted) fail(error)
    } finally {
      busy = false
      schedule()
    }
  }
  function send(action: BoardGesture) {
    if (signal.aborted) return
    const prev = queue.at(-1)
    if (action.type === 'scroll' && prev?.type === 'scroll')
      prev.delta = Math.min(4, Math.max(-4, prev.delta + action.delta))
    else {
      if (prev?.type === 'move' || (prev?.type === 'jump' && action.type === 'jump')) queue.pop()
      if (queue.length < 12) queue.push(action)
    }
    activeUntil = performance.now() + 850
    schedule()
  }
  const scroll = (delta:number) => send({type:'scroll',delta})
  window.addEventListener('wheel', event => {
    const el = event.target as HTMLElement
    if (event.ctrlKey || !event.deltaY || !el.closest || document.querySelector('dialog[open]')) return
    const monitor = el.closest('#monitor-preview')
    const expanded = reader.contains(el)
    if (!expanded && !monitor && (!reader.hidden || !inside(canvas, corners(), event))) return
    event.preventDefault()
    event.stopImmediatePropagation()
    const height = expanded ? reader.clientHeight : monitor ? monitor.clientHeight : canvas.clientHeight
    const step = event.deltaMode === 2 ? 1 : (event.deltaMode ? 30 : 1) / Math.max(300, height)
    scroll(event.deltaY * step)
  }, {signal, capture:true, passive:false})
  let hovering = false
  function leave() {
    if (hovering) send({type:'leave'})
    hovering = false
  }
  function point(event: MouseEvent, left: number, top: number, width: number, height: number) {
    // Both previews use object-fit: contain, including the letterbox bars.
    const w = Math.min(width, height * 16/9), h = w * 9/16
    const x = (left - (width-w)/2) / w, y = (top - (height-h)/2) / h
    if (!w || !h || x < 0 || y < 0 || x > 1 || y > 1) return leave()
    hovering = true
    send({type:event.type === 'click' ? 'click' : 'move', x, y})
  }
  function onReader(event: MouseEvent) {
    const rect = reader.querySelector('img')?.getBoundingClientRect()
    if (rect) point(event,event.clientX-rect.left,event.clientY-rect.top,rect.width,rect.height)
  }
  // A hover repaint can replace the image between press and release.
  reader.addEventListener('pointerdown', e => reader.setPointerCapture(e.pointerId), {signal})
  reader.addEventListener('click', onReader, {signal})
  reader.addEventListener('pointermove', onReader, {signal})
  reader.addEventListener('pointerleave', leave, {signal})
  schedule()
  return {
    jump: (index:number) => send({type:'jump',index}),
    dismiss: () => send({type:'dismiss'}),
    scroll,
    leave,
    monitor(event: MouseEvent) {
      // offsetX/Y are local to the glass, already inverse-transformed by
      // Chromium. A screen-aligned bounding box would miss the upper rows.
      const target = event.target as HTMLElement
      point(event,event.offsetX,event.offsetY,target.clientWidth,target.clientHeight)
    },
    close() {
      events.abort()
      window.clearTimeout(timer)
      queue.length = 0
    },
  }
}
