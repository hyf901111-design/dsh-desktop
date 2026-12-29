// Only the town's own WebGL canvas is sampled. No client UI, chat or user
// desktop is captured. Store compressed frames, never a live rendering surface.
export type ComputerFlight = {
  photo: Blob
  frames: Blob[]
  aspect: number
  ratio: number
}

// Share the exact glass extents between the projection and the client bezel.
export const glassFill = 0.79

export function recordFlight(ratio: number) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const scratch = document.createElement('canvas')
  const context = scratch.getContext('2d', { alpha: false })
  const frames: Promise<Blob | null>[] = []
  let last = -Infinity
  let source: HTMLCanvasElement | undefined

  function release() {
    source = undefined
    frames.length = 0
    scratch.width = scratch.height = 1
  }

  function encode(canvas: HTMLCanvasElement, width: number, quality: number) {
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
        return new Promise<Blob | null>(resolve => scratch.toBlob(resolve, 'image/jpeg', quality)).catch(() => null)
      }
    } catch { /* A lost context must not stop navigation. */ }
    return Promise.resolve(null)
  }
  return {
    release,
    capture(canvas: HTMLCanvasElement) {
      source = canvas
      const now = performance.now()
      if (reduced.matches || now - last < 29 || frames.length >= 36) return
      last = now
      frames.push(encode(canvas, 1024, 0.81))
    },
    async finish(): Promise<ComputerFlight | undefined> {
      if (!source?.width || !source.height) {
        release()
        return
      }
      const aspect = source.width / source.height
      // toBlob snapshots synchronously. Only the encoders need to survive
      // while we wait for their compressed output.
      const pending = encode(source, 2048, 0.93)
      const recorded = Promise.all(frames)
      release()
      const photo = await pending
      if (!photo) return
      const images = (await recorded).filter((b): b is Blob => !!b)
      return { photo, frames: images, aspect, ratio }
    },
  }
}
