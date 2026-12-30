// Keep one native-resolution software surface per independently faded
// layer. Only CSS scales the map. Pans and camera flights never repaint it.
export function createVenueLayer(onReady?: (image: HTMLCanvasElement | HTMLImageElement) => void) {
  const node = document.createElement('span')
  node.className = 'venue-layer'
  node.setAttribute('aria-hidden', 'true')
  let revision = 0
  let current: HTMLCanvasElement | HTMLImageElement | undefined
  let url: string | undefined

  function clear() {
    if (current instanceof HTMLCanvasElement) current.width = current.height = 1
    if (url) URL.revokeObjectURL(url)
    url = undefined
    current?.remove()
    current = undefined
  }
  function publish(image: HTMLCanvasElement | HTMLImageElement, objectURL?: string) {
    clear()
    current = image
    url = objectURL
    node.append(image)
    onReady?.(image)
  }
  async function load(file: string | Blob) {
    const ticket = ++revision
    // If decoding, allocation or a 2D context fails, a regular image can
    // occupy the very same slot without interrupting a roof transition.
    async function fallback() {
      if (ticket !== revision) return
      const image = new Image()
      image.alt = ''
      image.draggable = false
      const backup = typeof file === 'string' ? undefined : URL.createObjectURL(file)
      try {
        image.src = backup ?? String(file)
        await image.decode()
        if (ticket === revision) publish(image, backup)
      } catch {
        // A bad asset must not erase the last successfully painted theme.
      } finally {
        if (backup && current !== image) URL.revokeObjectURL(backup)
      }
    }
    try {
      const blob = typeof file === 'string' ? await (await fetch(file)).blob() : file
      if (ticket !== revision) return
      const bitmap = await createImageBitmap(blob)
      try {
        if (ticket !== revision) return
        const canvas = document.createElement('canvas')
        canvas.width = bitmap.width
        canvas.height = bitmap.height
        const brush = canvas.getContext('2d', { willReadFrequently: true })
        if (!brush) return fallback()
        brush.drawImage(bitmap, 0, 0)
        if (brush.isContextLost?.()) return fallback()
        canvas.addEventListener('contextlost', () => {
          if (current === canvas) void fallback()
        }, { once: true })
        publish(canvas)
      } finally {
        bitmap.close()
      }
    } catch {
      return fallback()
    }
  }
  return {
    node,
    load,
    release() {
      revision++
      clear()
    },
  }
}
