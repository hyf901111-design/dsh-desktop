// Only the town's own WebGL canvas is sampled. No client UI, chat or user
// desktop is captured. Store compressed frames, never a live rendering surface.
export type ParkPhoto = { image: Blob; night: boolean }
export type ComputerFlight = {
  photo: Blob
  park?: ParkPhoto
  frames: Blob[]
  aspect: number
  ratio: number
}

// Share the exact glass extents between the projection and the client bezel.
export const glassFill = 0.79
// Camera travel leaves room for the handoff to the live desktop.
export const approachMs = 330

export function recordFlight(ratio: number, screenScale = 1) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const scratch = document.createElement('canvas')
  const context = scratch.getContext('2d', { alpha: false })
  const frames: (Blob | null)[] = []
  // The surrounding desk is composited into the previous monitor. Recording
  // more pixels at deeper levels does not add detail to that composite.
  const width = Math.max(480, Math.round(1024 * screenScale))
  let encoding = 0
  let queued = false
  let last = -Infinity
  let source: HTMLCanvasElement | undefined

  function reset() {
    source = undefined
    scratch.width = scratch.height = 1
  }

  function release() {
    frames.length = 0
    reset()
  }

  function encode(canvas: HTMLCanvasElement, width: number, quality: number, done: BlobCallback) {
    const scale = Math.min(1, width / Math.max(canvas.width, canvas.height))
    const w = Math.max(1, Math.round(scale * canvas.width))
    const h = Math.max(1, Math.round(scale * canvas.height))
    if (scratch.width !== w || scratch.height !== h) {
      scratch.width = w
      scratch.height = h
    }
    // Snapshot inside the renderer's frame, before WebGL discards the buffer.
    // toBlob encodes asynchronously, so no synchronous data URLs on the flight.
    try {
      if (context) {
        context.drawImage(canvas, 0, 0, w, h)
        return scratch.toBlob(done, 'image/jpeg', quality)
      }
    } catch { /* A lost context must not stop navigation. */ }
    done(null)
  }

  function preview() {
    queued = false
    if (!source) return
    const index = frames.length
    frames.push(null)
    encoding++
    encode(source, width, 0.81, blob => {
      encoding--
      if (index < frames.length) frames[index] = blob
    })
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
    async finish(): Promise<ComputerFlight | undefined> {
      if (!source?.width || !source.height) {
        release()
        return
      }
      const aspect = source.width / source.height
      // toBlob snapshots synchronously. Only the encoders need to survive
      // while we wait for their compressed output.
      const pending = new Promise<Blob | null>(resolve => encode(source!, width * 2, 0.93, resolve))
      reset()
      const photo = await pending
      // A delayed preview must never hold up the live desktop. Keep the
      // completed samples in capture order and ignore any late callbacks.
      const images = frames.filter((b): b is Blob => !!b)
      frames.length = 0
      if (!photo) return
      return { photo, frames: images, aspect, ratio }
    },
  }
}
