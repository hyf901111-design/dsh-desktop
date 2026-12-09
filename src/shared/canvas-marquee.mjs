// Snap both edges in screen space, including fractional panel offsets. Otherwise
// a thin border can land between device pixels and fade on only one or two sides.
export function marqueeScreenStyle(rect, root) {
  const origin = root?.getBoundingClientRect() ?? { left: 0, top: 0 }
  const dpr = root?.ownerDocument?.defaultView?.devicePixelRatio || 1
  const snap = value => Math.round(value * dpr) / dpr
  const left = snap(origin.left + rect.left), top = snap(origin.top + rect.top)
  const right = snap(origin.left + rect.left + rect.width), bottom = snap(origin.top + rect.top + rect.height)
  return { left: left - origin.left, top: top - origin.top,
    width: Math.max(0, right - left), height: Math.max(0, bottom - top),
    // Chromium quantizes CSS borders before rasterizing fractional display scales.
    // Give those scales an opaque inner pixel instead of an entirely blended line.
    '--odyssey-marquee-stroke': Number.isInteger(dpr) ? `${1 / dpr}px` : '2px' }
}
