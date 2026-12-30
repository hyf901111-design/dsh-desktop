// DOMRects and pointer events are in window pixels. Values written back to
// the desktop layout must stay in its original (pre-transform) CSS pixels.
// Read the inline scale without a style/layout flush.
export function clientViewport(doc: Document) {
  const win = doc.defaultView!
  const style = doc.documentElement.style
  const scale = Number(style.getPropertyValue('--town-scale')) || 1
  const x = win.innerWidth * (1 - scale) / 2 + (parseFloat(style.getPropertyValue('--town-offset-x')) || 0)
  const y = win.innerHeight * (1 - scale) / 2 + (parseFloat(style.getPropertyValue('--town-offset-y')) || 0)
  return {
    scale,
    rect(element: Element) {
      const box = element.getBoundingClientRect()
      return scale === 1 ? box : new win.DOMRect((box.left - x) / scale, (box.top - y) / scale,
        box.width / scale, box.height / scale)
    },
    localX: (left: number) => (left - x) / scale,
    localY: (top: number) => (top - y) / scale,
    // Top-layer menus and tooltips are positioned outside the scaled root.
    left: (left: number) => (x + left * scale) + 'px',
    top: (top: number) => (y + top * scale) + 'px',
  }
}
