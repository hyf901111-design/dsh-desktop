// Only the town's own WebGL canvas is sampled. No client UI, chat or user
// desktop is captured. Store compressed frames, never a live rendering surface.
export type ParkPhoto = { image: Blob; night: boolean }
// Casing size and centre relative to the glass, in glass widths and heights.
// Positive y points down in the photograph.
export type Bezel = { width: number; height: number; dx: number; dy: number }
export type ComputerFlight = {
  photo: Blob
  park?: ParkPhoto
  bezel?: Bezel
  frames: Blob[]
  aspect: number
  ratio: number
}

// Leave enough scenery to centre even the tallest casing inside the client.
export const glassFill = 0.70
// Camera travel leaves room for the handoff to the live desktop.
export const approachMs = 330

// The host continues moving through the glass. Keep some velocity at
// the end of the dolly so both parts feel like a single movement.
export function approachProgress(t: number) {
  return t * t * (1 + 1.8 * (1 - t))
}

export function recordFlight(ratio: number, screenScale = 1) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const scratch = document.createElement('canvas')
  const context = scratch.getContext('2d', { alpha: false })
  const frames: (Blob | null)[] = []
  const idle = new Map<number, ImageBitmap>()
  // The surrounding desk is composited into the previous monitor. Recording
  // more pixels at deeper levels does not add detail to that composite.
  const width = Math.max(480, Math.round(1024 * screenScale))
  let encoding = 0
  let queued = false
  let last = -Infinity
  let source: HTMLCanvasElement | undefined

  function reset() {
    source = undefined
    for (const [handle, bitmap] of idle) {
      cancelIdleCallback(handle)
      bitmap.close()
    }
    idle.clear()
    scratch.width = scratch.height = 1
  }

  function release() {
    frames.length = 0
    reset()
  }

  function size(canvas: HTMLCanvasElement, limit: number) {
    const scale = Math.min(1, limit / Math.max(canvas.width, canvas.height))
    return { w: Math.max(1, Math.round(scale * canvas.width)), h: Math.max(1, Math.round(scale * canvas.height)) }
  }

  function encode(canvas: HTMLCanvasElement | ImageBitmap, { w, h }: { w: number; h: number }, quality: number, done: BlobCallback) {
    if (scratch.width !== w || scratch.height !== h) {
      scratch.width = w
      scratch.height = h
    }
    try {
      if (context) {
        context.drawImage(canvas, 0, 0, w, h)
        return scratch.toBlob(done, 'image/jpeg', quality)
      }
    } catch { /* A lost context must not stop navigation. */ }
    done(null)
  }

  async function preview() {
    queued = false
    if (!source) return
    const dimensions = size(source, width)
    const index = frames.length
    frames.push(null)
    encoding++
    const done = (blob: Blob | null) => {
      encoding--
      if (index < frames.length) frames[index] = blob
    }
    if (typeof createImageBitmap !== 'function' || typeof requestIdleCallback !== 'function')
      return encode(source, dimensions, 0.81, done)
    // drawImage(WebGL) + toBlob can force a GPU readback before presentation.
    // Snapshot the current buffer now and use idle time for the reverse film.
    // Only the two bounded previews may own bitmaps, never a whole flight.
    try {
      const bitmap = await createImageBitmap(source, { resizeWidth: dimensions.w, resizeHeight: dimensions.h })
      if (!source) return bitmap.close()
      const handle = requestIdleCallback(() => {
        idle.delete(handle)
        encode(bitmap, dimensions, 0.81, done)
        bitmap.close()
      }, { timeout: 32 })
      idle.set(handle, bitmap)
    } catch {
      done(null)
    }
  }
  return {
    release,
    capture(canvas: HTMLCanvasElement) {
      source = canvas
      const now = performance.now()
      // Sample each 60 Hz frame of the shorter flight, without letting slow
      // encoders keep queuing uncompressed surfaces on the way into a desk.
      if (queued || reduced.matches || now - last < 15 || encoding >= 2 || frames.length >= 32) return
      last = now
      // Both cameras report arrival in this same render callback. Give
      // finish() priority while still sampling before WebGL presents.
      queued = true
      queueMicrotask(preview)
    },
    async finish(outline?: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>): Promise<ComputerFlight | undefined> {
      if (!source?.width || !source.height) {
        release()
        return
      }
      const canvas = source
      const aspect = canvas.width / canvas.height
      // toBlob snapshots synchronously. Only the encoders need to survive
      // while we wait for their compressed output.
      const pending = new Promise<Blob | null>(resolve => encode(canvas, size(canvas, width * 2), 0.93, resolve))
      reset()
      // Both render loops stop on arrival. Give Chromium one more idle
      // period for the large JPEG, without rendering or capturing again.
      requestAnimationFrame(() => {})
      const photo = await pending
      // A delayed preview must never hold up the live desktop. Keep the
      // completed samples in capture order and ignore any late callbacks.
      const images = frames.filter((b): b is Blob => !!b)
      frames.length = 0
      if (!photo) return
      const shot: ComputerFlight = { photo, frames: images, aspect, ratio }
      if (outline) {
        // The camera aims at the glass. Measure the projected casing in the
        // same unit viewport the host uses to place the final photograph.
        const w = glassFill * Math.min(1, ratio / aspect)
        const h = glassFill * Math.min(1, aspect / ratio)
        shot.bezel = {
          width: outline.width / w,
          height: outline.height / h,
          dx: (outline.left + outline.width / 2 - 0.5) / w,
          dy: (outline.top + outline.height / 2 - 0.5) / h,
        }
      }
      return shot
    },
  }
}
