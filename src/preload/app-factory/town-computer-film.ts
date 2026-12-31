import { glassFill, type ComputerFlight } from '../../../packages/digital-efund/src/computer-flight'

// Only accept compressed pictures from the installed renderer. Keep a fixed
// history budget even when the user explores a long chain of computers.
const budget = 12 * 1024 * 1024
export function checkFlight(win: Window & typeof globalThis, shot?: ComputerFlight) {
  const valid = (b: Blob) => b instanceof win.Blob && b.type === 'image/jpeg' && b.size > 0 && b.size <= 2 * 1024 * 1024
  if (!shot || !valid(shot.photo) || !Array.isArray(shot.frames) || shot.frames.length > 36 ||
      !shot.frames.every(valid) || !Number.isFinite(shot.aspect) || !Number.isFinite(shot.ratio) ||
      shot.aspect < .1 || shot.aspect > 10 || shot.ratio < .5 || shot.ratio > 4) return
  if (shot.bezel) {
    const { width, height, dx, dy } = shot.bezel
    // The projected glass must fit inside its casing. Never apply arbitrary
    // renderer offsets to the real interactive desktop.
    if (![width, height, dx, dy].every(Number.isFinite) ||
        width > 1.3 || height > 1.3 || width < 1 + 2 * Math.abs(dx) || height < 1 + 2 * Math.abs(dy))
      delete shot.bezel
    else shot.bezel = { width, height, dx, dy }
  }
  if (shot.park && (!(shot.park.image instanceof win.Blob) || shot.park.image.type !== 'image/png' ||
      !shot.park.image.size || shot.park.image.size > 2 * 1024 * 1024 || typeof shot.park.night !== 'boolean'))
    delete shot.park
  return shot
}

export function trimFlights(levels: { shot?: ComputerFlight }[]) {
  let left = budget
  // Prefer retaining the actual desk around the active display, even for
  // levels where the reverse flight no longer fits.
  for (let i = levels.length - 1; i >= 0; --i) {
    const level = levels[i]!
    if (!level.shot) continue
    if (level.shot.photo.size > left) level.shot = undefined
    else left -= level.shot.photo.size
  }
  for (let i = levels.length - 1; i >= 0; --i) {
    const shot = levels[i]!.shot
    if (!shot) continue
    let bytes = shot.frames.reduce((n, frame) => n + frame.size, 0)
    // Sample older flights more sparsely before dropping the movement.
    // Keep both ends so the last frame still matches the live camera.
    while (bytes > left && shot.frames.length > 8) {
      shot.frames = shot.frames.filter((_, i, frames) => i % 2 === 0 || i === frames.length - 1)
      bytes = shot.frames.reduce((n, frame) => n + frame.size, 0)
    }
    if (bytes <= left) left -= bytes
    else shot.frames = []
  }
  // Give the visible rings and camera motion priority over the park cache.
  for (let i = levels.length - 1; i >= 0; --i) {
    const shot = levels[i]!.shot
    if (!shot?.park) continue
    if (shot.park.image.size > left) delete shot.park
    else left -= shot.park.image.size
  }
}

export type DeskPhoto = Pick<ComputerFlight, 'aspect' | 'ratio' | 'bezel'>
export type Glass = {
  cx: number; cy: number; width: number; height: number; scale: number
  photoWidth: number; photoHeight: number; radius: number
}

// All coordinates are local to the window-sized space centered under the
// Town bar. The camera aims at the glass, not the center of the casing.
export function framing(win: Pick<Window, 'innerWidth' | 'innerHeight'>, shot?: DeskPhoto,
  parent?: Glass, stage?: Pick<DOMRect, 'width' | 'height'>): Glass {
  const w = win.innerWidth, h = win.innerHeight
  const bezel = shot?.bezel ?? { width: 1.08, height: 1.14, dx: 0, dy: 0 }
  const available = parent ?? stage ?? { width: w, height: h }
  const gap = parent ? Math.min(parent.width, parent.height) * .024 :
    Math.min(32, Math.min(available.width, available.height) * .034)
  const scale = Math.min(parent ? parent.scale * .828 : .79,
    (available.width - 2 * gap) / (w * bezel.width),
    (available.height - 2 * gap) / (h * bezel.height))
  const width = w * scale, height = h * scale
  const cx = (parent?.cx ?? w / 2) - width * bezel.dx
  const cy = (parent?.cy ?? h / 2) - height * bezel.dy
  const ratio = shot?.ratio ?? 16 / 9
  const aspect = shot?.aspect ?? w / h
  const photoWidth = width / (glassFill * Math.min(1, ratio / aspect))
  const photoHeight = height / (glassFill * Math.min(1, aspect / ratio))
  return { cx, cy, width, height, scale, photoWidth, photoHeight, radius: 15 * scale }
}

export function placeFlight(layer: HTMLElement, canvas: HTMLCanvasElement, glass: Glass, parent?: Glass) {
  Object.assign(canvas.style, { width: glass.photoWidth + 'px', height: glass.photoHeight + 'px',
    left: glass.cx + 'px', top: glass.cy + 'px' })
  if (parent) layer.style.clipPath = 'xywh(' + (parent.cx - parent.width / 2) + 'px ' +
    (parent.cy - parent.height / 2) + 'px ' + parent.width + 'px ' + parent.height + 'px round ' + parent.radius + 'px)'
}

type ScreenBox = Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>
export function rememberFrame(win: Pick<Window, 'innerWidth' | 'innerHeight'>, box: ScreenBox) {
  const { innerWidth: w, innerHeight: h } = win
  if (!w || !h || !box.width || !box.height) return
  return { left: box.left / w, top: box.top / h, width: box.width / w, height: box.height / h }
}
export function fromScene(space: HTMLElement, box: ScreenBox, glass: Glass) {
  const origin = space.getBoundingClientRect()
  return 'translate(' + (box.left - origin.left + box.width / 2 - glass.cx) + 'px,' +
    (box.top - origin.top + box.height / 2 - glass.cy) + 'px) scale(' +
    box.width / glass.photoWidth + ',' + box.height / glass.photoHeight + ')'
}

// A blob URL in an <img> can leave a new full-resolution decode in the
// browser cache on every visit, even after the URL has been revoked.
// Transfer the photo directly and explicitly release copies that arrive late.
export async function showDeskPhoto(canvas: HTMLCanvasElement, photo: Blob, current: () => boolean) {
  const win = canvas.ownerDocument.defaultView!
  try {
    const bitmap = await win.createImageBitmap(photo)
    try {
      if (!current()) return false
      const paint = canvas.getContext('bitmaprenderer')
      canvas.width = bitmap.width
      canvas.height = bitmap.height
      if (paint) paint.transferFromImageBitmap(bitmap)
      else {
        const ctx = canvas.getContext('2d')
        if (!ctx) return false
        ctx.drawImage(bitmap, 0, 0)
      }
      return true
    } finally {
      bitmap.close()
    }
  } catch {
    // A corrupt photo or a torn-down document must not block navigation.
    return false
  }
}

export function releaseDeskPhoto(canvas: HTMLCanvasElement) {
  canvas.getContext('bitmaprenderer')?.transferFromImageBitmap(null)
  canvas.width = canvas.height = 1
}

// Decode a small sliding window of the real approach in reverse. The town
// starts rebuilding at the same time, under the moving picture. No second
// WebGL context, timer or decoder runs while the computer is in use.
export function pullBack(space: HTMLElement, shot: ComputerFlight | undefined, glass: Glass, parent: Glass | undefined, reduced: MediaQueryList, done: () => void, previous?: ScreenBox) {
  const doc = space.ownerDocument
  const win = doc.defaultView!
  const layer = doc.createElement('div')
  layer.id = 'town-computer-film'
  layer.setAttribute('aria-hidden', 'true')
  const canvas = doc.createElement('canvas')
  const paint = canvas.getContext('bitmaprenderer')
  placeFlight(layer, canvas, glass, parent)
  const frames = reduced.matches || !paint ? [] : shot?.frames ?? []
  layer.append(canvas)
  space.append(layer)
  doc.documentElement.toggleAttribute('data-town-pulling', true)
  const start = win.performance.now()
  let ended = false, ready = false, frame = 0, fallback = 0
  let target: HTMLIFrameElement | undefined
  let landing: Animation | undefined
  let fading: Animation | undefined
  const duration = reduced.matches ? 0 : 630
  const queue = new Map<number, ImageBitmap | null>()
  let shown = frames.length, decoding = 0
  // Share the motion canvas with its endpoint. Never replace a running
  // pullback with a late full-size photo, including after cancellation.
  if (shot) void showDeskPhoto(canvas, shot.photo, () => !ended && shown === frames.length)
  let aligned = false
  let destination: string | undefined
  function land(box: ScreenBox) {
    const end = fromScene(space, box, glass)
    if (destination === end) return
    destination = end
    // Commit the first transform to the compositor before workspace
    // navigation. Reconcile a resized window / changed sidebar in flight.
    const startAt = landing ? win.getComputedStyle(canvas).transform : 'none'
    // Keep the compositor moving through the whole pullback, including
    // the tail where the room is being rebuilt and the next decoded frame
    // may be late. The fast initial ease still uncovers the desk promptly.
    const remaining = landing ? Math.max(80, duration - (win.performance.now() - start)) : duration
    landing?.cancel()
    const frames = [{ transform: startAt }, { transform: end }]
    const options = { duration: reduced.matches ? 0 : remaining, easing: 'cubic-bezier(.15,.72,.18,1)', fill: 'forwards' as const }
    landing = canvas.animate(frames, options)
  }
  if (previous && shot && !reduced.matches) land({
    left: previous.left * win.innerWidth, top: previous.top * win.innerHeight,
    width: previous.width * win.innerWidth, height: previous.height * win.innerHeight,
  })
  function decode(index: number) {
    if (index < 0 || queue.has(index) || index >= shown || decoding >= 3) return
    decoding++
    queue.set(index, null)
    win.createImageBitmap(frames[index]!).then(image => {
      if (ended || index >= shown || !queue.has(index)) image.close()
      else queue.set(index, image)
    }).catch(() => {}).finally(() => { decoding-- })
  }
  function finish() {
    if (ended) return
    ended = true
    win.cancelAnimationFrame(frame)
    win.clearTimeout(fallback)
    queue.forEach(image => image?.close())
    queue.clear()
    landing?.cancel()
    if (fading) {
      fading.onfinish = fading.oncancel = null
      fading.cancel()
    }
    target = undefined
    layer.remove()
    // The displayed bitmap is no longer in the queue. Release its backing
    // store even if a pending decoder or navigation still holds this closure.
    releaseDeskPhoto(canvas)
    doc.documentElement.removeAttribute('data-town-pulling')
    reduced.removeEventListener('change', skip)
    done()
  }
  function skip() {
    if (reduced.matches && ready) finish()
  }
  function tick() {
    if (ended) return
    const elapsed = win.performance.now() - start
    const progress = !duration || reduced.matches ? 1 : Math.min(1, elapsed / duration)
    if (frames.length && !reduced.matches && paint) {
      const index = Math.round((1 - progress) * frames.length)
      for (const [i, image] of queue) {
        if (i > index + 1) {
          image?.close()
          queue.delete(i)
        }
      }
      for (let i = index; i >= index - 2; i--) decode(i)
      for (let i = index; i <= index + 1; i++) {
        const image = queue.get(i)
        if (!image || i >= shown) continue
        paint.transferFromImageBitmap(image)
        queue.delete(i)
        shown = i
        break
      }
    }
    if (target && !aligned && target.clientWidth && target.clientHeight) {
      land(target.getBoundingClientRect())
      aligned = true
    }
    if (ready && (reduced.matches || progress === 1 || !frames.length || !paint)) {
      if (reduced.matches) return finish()
      // The live scene may have missed the end of the flight under load.
      // Fade as soon as it is painted, keeping at least two 60 Hz frames.
      const fade = Math.max(34, Math.min(72, 900 - elapsed))
      fading = layer.animate([{ opacity: 1 }, { opacity: 0 }], { duration: fade, fill: 'forwards' })
      fading.onfinish = fading.oncancel = finish
    } else if (progress < 1 || !aligned) frame = win.requestAnimationFrame(tick)
    else frame = 0
  }
  // Start decoding before app navigation begins work on the main thread.
  if (paint && frames.length) {
    decode(frames.length - 1)
    decode(frames.length - 2)
  }
  reduced.addEventListener('change', skip)
  frame = win.requestAnimationFrame(tick)
  return {
    // Let the browser submit the cover and transform before starting the
    // potentially expensive navigation. A suspended window must not block it.
    firstPaint: !landing || doc.hidden ? undefined : firstPaint(win),
    mount(scene: HTMLIFrameElement) { target = scene },
    present(scene: HTMLIFrameElement) {
      if (ended || ready) return
      target = scene
      ready = true
      // A backgrounded window can suspend rAF after the scene is ready.
      fallback = win.setTimeout(finish, 1800)
      if (!frame) frame = win.requestAnimationFrame(tick)
    },
    finish,
  }
}

// Give the compositor a frame without blocking a suspended window.
export function firstPaint(win: Window) {
  return new Promise<void>(resolve => {
    let task = 0
    const raf = win.requestAnimationFrame(() => { task = win.setTimeout(next, 0) })
    const deadline = win.setTimeout(next, 32)
    function next() {
      win.cancelAnimationFrame(raf)
      win.clearTimeout(task)
      win.clearTimeout(deadline)
      resolve()
    }
  })
}
