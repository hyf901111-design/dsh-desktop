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
export const approachMs = 425

export function recordFlight(ratio: number, screenScale = 1) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const scratch = document.createElement('canvas')
  const context = scratch.getContext('2d', { alpha: false })
  const frames: Promise<Blob | null>[] = []
  // The surrounding desk is composited into the previous monitor. Recording
  // more pixels at deeper levels does not add detail to that composite.
  const width = Math.max(480, Math.round(1024 * screenScale))
  let encoding = 0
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
      // Sample each 60 Hz frame of the shorter flight, without letting slow
      // encoders keep queuing uncompressed surfaces on the way into a desk.
      if (reduced.matches || now - last < 15 || encoding >= 2 || frames.length >= 32) return
      last = now
      encoding++
      frames.push(encode(canvas, width, 0.81).finally(() => { encoding-- }))
    },
    async finish(): Promise<ComputerFlight | undefined> {
      if (!source?.width || !source.height) {
        release()
        return
      }
      const aspect = source.width / source.height
      // toBlob snapshots synchronously. Only the encoders need to survive
      // while we wait for their compressed output.
      const pending = encode(source, width * 2, 0.93)
      const recorded = Promise.all(frames)
      release()
      const photo = await pending
      if (!photo) return
      const images = (await recorded).filter((b): b is Blob => !!b)
      return { photo, frames: images, aspect, ratio }
    },
  }
}
