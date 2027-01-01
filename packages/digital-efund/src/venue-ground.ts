import { plan, type MapView } from './community'
import type { flightBounds } from './venue-flight'
type FlightArea = ReturnType<typeof flightBounds>

// Keep an apron on each side so an ordinary pan or a fly-in needs no new
// pixels. Grow in blocks when zooming out, with no reallocations on zoom-in.
function extent(center: number, span: number, total: number, start: number, size: number) {
  const low = Math.max(0, center - span / 2 - 4)
  const high = Math.min(total, center + span / 2 + 4)
  if (size && low >= start && high <= start + size) return { start, size }
  const apron = 208 // native park pixels beyond each edge, including the office approach
  size = Math.min(total, Math.max(size, Math.ceil((span + 2 * apron) / 128) * 128))
  return { start: Math.max(0, Math.min(total - size, Math.round(center - size / 2))), size }
}

// At full resolution the park is 52 MiB before the compositor's upload
// buffers and mipmaps. Keep the decoded original off the GPU. A single
// software-backed, unscaled crop has no internal seams or async tile loads.
export function createVenueGround(map: HTMLElement, view: () => MapView) {
  const sheet = map.querySelector<HTMLCanvasElement>('.park-ground')!
  const brush = sheet.getContext('2d', { alpha: false, willReadFrequently: true })
  let active: ImageBitmap | undefined
  let source: string | Blob | undefined
  let revision = 0
  let original: HTMLImageElement | undefined
  let fallbackURL: string | undefined
  let left = 0, top = 0
  let flight: FlightArea | undefined
  function paint() {
    if (!brush || !active || map.hidden) return
    const { w, h, unit } = view()
    if (!w || !h || !unit) return
    // All cameras (including the residential and market flights) pan and
    // scale this same plane. Inline transforms avoid a layout read and the
    // parent computer's scale never changes these local coordinates.
    const matrix = new DOMMatrixReadOnly(map.style.transform)
    const width = active.width, height = active.height
    const sx = width / (plan.width * unit * matrix.a)
    const sy = height / (plan.height * unit * matrix.d)
    // A compositor animation does not mutate inline styles. Reserve its
    // whole path once, including when a new theme decodes mid-flight.
    const x = flight
      ? extent(width / 2 + (flight.left + flight.right) * width / (2 * plan.width),
          (flight.right - flight.left) * width / plan.width, width, left, sheet.hidden ? 0 : sheet.width)
      : extent(width / 2 - matrix.e * sx, w * sx, width, left, sheet.hidden ? 0 : sheet.width)
    const y = flight
      ? extent(height / 2 + (flight.top + flight.bottom) * height / (2 * plan.height),
          (flight.bottom - flight.top) * height / plan.height, height, top, sheet.hidden ? 0 : sheet.height)
      : extent(height / 2 - matrix.f * sy, h * sy, height, top, sheet.hidden ? 0 : sheet.height)
    if (!sheet.hidden && x.start === left && y.start === top && x.size === sheet.width && y.size === sheet.height) return
    left = x.start
    top = y.start
    if (sheet.width !== x.size) sheet.width = x.size
    if (sheet.height !== y.size) sheet.height = y.size
    brush.drawImage(active, left, top, x.size, y.size, 0, 0, x.size, y.size)
    sheet.style.left = (100 * left) / width + '%'
    sheet.style.top = (100 * top) / height + '%'
    sheet.style.width = (100 * x.size) / width + '%'
    sheet.style.height = (100 * y.size) / height + '%'
    sheet.hidden = false
  }
  const movement = new MutationObserver(paint)
  function clear() {
    movement.disconnect()
    active?.close()
    active = undefined
    sheet.hidden = true
    sheet.width = sheet.height = 1
    if (original) {
      if (fallbackURL) URL.revokeObjectURL(fallbackURL)
      fallbackURL = undefined
      original.remove()
      original = undefined
    }
  }
  async function fallback() {
    if (!source) return
    clear()
    original = new Image()
    original.alt = ''
    original.draggable = false
    original.src = typeof source === 'string' ? source : (fallbackURL = URL.createObjectURL(source))
    sheet.after(original)
    await original.decode().catch(() => {})
  }
  sheet.addEventListener('contextlost', fallback)
  return {
    resize: paint,
    cover(bounds?: FlightArea) {
      flight = bounds
      if (bounds) paint()
    },
    // Keep the original for unusual pans until the existing crop alone
    // covers every remaining frame. Never redraw or resample on departure.
    depart(bounds: FlightArea) {
      if (!active || sheet.hidden) return
      const sx = active.width / plan.width, sy = active.height / plan.height
      const x = active.width / 2 - left, y = active.height / 2 - top
      if (x + bounds.left * sx < 8 || x + bounds.right * sx > sheet.width - 8 ||
        y + bounds.top * sy < 8 || y + bounds.bottom * sy > sheet.height - 8) return
      movement.disconnect()
      active.close()
      active = undefined
    },
    async load(file: string | Blob) {
      const ticket = ++revision
      source = file
      if (!brush) return fallback()
      try {
        // The sandbox receives a Blob directly; only standalone maps use a
        // bundled data URL. Keep every source pixel available synchronously
        // for a sudden pan, but never enter the browser's decoded <img> cache.
        const blob = typeof file === 'string' ? await (await fetch(file)).blob() : file
        if (ticket !== revision) return
        const next = await createImageBitmap(blob)
        if (ticket !== revision) return next.close()
        // Keep drawing the previous theme until the new one is ready.
        clear()
        active = next
        paint()
        movement.observe(map, { attributes: true, attributeFilter: ['style', 'hidden'] })
      } catch {
        if (ticket === revision) return fallback()
      }
    },
    release() {
      revision++
      source = undefined
      clear()
    },
  }
}
