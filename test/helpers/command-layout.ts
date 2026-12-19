// happy-dom has no layout or hit testing. Give these navigation fixtures a
// deterministic row per control. Browser tests also exercise real occlusion.
export function mockControlLayout(doc: Document) {
  const win = doc.defaultView!
  const controls = () => Array.from(doc.querySelectorAll('button,[data-odyssey-resident-files-tab]'))
  win.HTMLElement.prototype.getBoundingClientRect = function() {
    const i = controls().indexOf(this)
    return i < 0 ? new win.DOMRect() : new win.DOMRect(10,20 + i*40,100,34)
  }
  doc.elementFromPoint = (x, y) => controls().find(node => {
    const r = node.getBoundingClientRect()
    return r.left <= x && x < r.right && r.top <= y && y < r.bottom
  }) ?? null
}
