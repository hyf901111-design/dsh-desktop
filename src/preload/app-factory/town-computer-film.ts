import { glassFill, type ComputerFlight } from '../../../packages/digital-efund/src/computer-flight'

// Only accept compressed pictures from the installed renderer. Keep a fixed
// history budget even when the user explores a long chain of computers.
const budget = 12 * 1024 * 1024
export function checkFlight(win: Window & typeof globalThis, shot?: ComputerFlight) {
  const valid = (b: Blob) => b instanceof win.Blob && b.type === 'image/jpeg' && b.size > 0 && b.size <= 2 * 1024 * 1024
  if (!shot || !valid(shot.photo) || !Array.isArray(shot.frames) || shot.frames.length > 36 ||
      !shot.frames.every(valid) || !Number.isFinite(shot.aspect) || !Number.isFinite(shot.ratio) ||
      shot.aspect < .1 || shot.aspect > 10 || shot.ratio < .5 || shot.ratio > 4) return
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
}

// Insets are a function of each monitor's own depth, never of the total
// stack size. Adding a level cannot move any previously visible bezel.
export function framing(win: Pick<Window, 'innerWidth' | 'innerHeight'>, shot?: ComputerFlight, depth = 1) {
  const w = win.innerWidth, h = win.innerHeight
  const rimX = Math.min(w * .086, Math.max(20, (w - 920) / 2))
  const rimY = Math.min(h * .10, Math.max(44, (h - 620) / 2))
  const scale = .64 + .36 * Math.pow(.6, Math.max(0, depth - 1))
  const width = depth ? (w - rimX * 2) * scale : w
  const height = depth ? (h - rimY * 2) * scale : h
  const x = (w - width) / 2, y = (h - height) / 2
  const ratio = shot?.ratio ?? 16 / 9
  const aspect = shot?.aspect ?? w / h
  const photoWidth = width / (glassFill * Math.min(1, ratio / aspect))
  const photoHeight = height / (glassFill * Math.min(1, aspect / ratio))
  return { x, y, width, height, photoWidth, photoHeight }
}

export function fromScene(win: Window, box: DOMRect, shot?: ComputerFlight, depth = 1) {
  const { photoWidth, photoHeight } = framing(win, shot, depth)
  return 'translate(' + (box.left + (box.width - win.innerWidth) / 2) + 'px,' +
    (box.top + (box.height - win.innerHeight) / 2) + 'px) scale(' +
    box.width / photoWidth + ',' + box.height / photoHeight + ')'
}

// Decode a small sliding window of the real approach in reverse. The town
// starts rebuilding at the same time, under the moving picture. No second
// WebGL context, timer or decoder runs while the computer is in use.
export function pullBack(doc: Document, shot: ComputerFlight | undefined, depth: number, reduced: MediaQueryList, done: () => void) {
  const win = doc.defaultView!
  const layer = doc.createElement('div')
  layer.id = 'town-computer-film'
  layer.setAttribute('aria-hidden', 'true')
  const canvas = doc.createElement('canvas')
  const paint = canvas.getContext('bitmaprenderer')
  const { photoWidth, photoHeight } = framing(win, shot, depth)
  Object.assign(canvas.style, { width: photoWidth + 'px', height: photoHeight + 'px' })
  const parent = framing(win, undefined, depth - 1)
  layer.style.clipPath = 'inset(' + parent.y + 'px ' + parent.x + 'px)'
  const still = new win.Image()
  if (shot) {
    still.src = win.URL.createObjectURL(shot.photo)
    layer.append(still)
  }
  still.style.cssText = canvas.style.cssText
  layer.append(canvas)
  doc.body.append(layer)
  doc.documentElement.toggleAttribute('data-town-pulling', true)
  const start = win.performance.now()
  let ended = false, ready = false, frame = 0
  let target: HTMLIFrameElement | undefined
  let landing: Animation | undefined
  let fading: Animation | undefined
  const frames = reduced.matches ? [] : shot?.frames ?? []
  const duration = reduced.matches ? 0 : 930
  const queue = new Map<number, ImageBitmap | null>()
  let shown = frames.length
  function decode(index: number) {
    if (index < 0 || queue.has(index) || index >= shown) return
    queue.set(index, null)
    win.createImageBitmap(frames[index]!).then(image => {
      if (ended || index >= shown) image.close()
      else queue.set(index, image)
    }).catch(() => {})
  }
  function finish() {
    if (ended) return
    ended = true
    win.cancelAnimationFrame(frame)
    queue.forEach(image => image?.close())
    queue.clear()
    landing?.cancel()
    fading?.cancel()
    if (still.src) win.URL.revokeObjectURL(still.src)
    layer.remove()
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
    const progress = !duration || reduced.matches ? 1 : Math.min(1, Math.max(0, (elapsed - 90) / duration))
    if (frames.length && !reduced.matches && paint) {
      const index = Math.round((1 - progress) * (frames.length - 1))
      for (const [i, image] of queue) {
        if (i > index + 2) {
          image?.close()
          queue.delete(i)
        }
      }
      for (let i = index; i >= index - 2; i--) decode(i)
      for (let i = index; i <= index + 2; i++) {
        const image = queue.get(i)
        if (!image || i >= shown) continue
        paint.transferFromImageBitmap(image)
        queue.delete(i)
        shown = i
        still.remove()
        break
      }
    }
    if (target && !landing && target.clientWidth && target.clientHeight) {
      const end = fromScene(win, target.getBoundingClientRect(), shot, depth)
      const options = { duration: reduced.matches ? 0 : 400, easing: 'cubic-bezier(.24,.68,.22,1)', fill: 'forwards' as const }
      landing = canvas.animate([{ transform: 'none' }, { transform: end }], options)
      still.animate([{ transform: 'none' }, { transform: end }], options)
    }
    if (ready && (reduced.matches || progress === 1 || !frames.length || !paint)) {
      if (reduced.matches) return finish()
      fading = layer.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 135, fill: 'forwards' })
      fading.onfinish = finish
    } else if (progress < 1 || !landing) frame = win.requestAnimationFrame(tick)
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
    mount(scene: HTMLIFrameElement) { target = scene },
    present(scene: HTMLIFrameElement) {
      target = scene
      ready = true
      if (!frame && !ended) frame = win.requestAnimationFrame(tick)
    },
    finish,
  }
}
