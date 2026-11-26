/** Keep a pointer-anchored menu inside the visible portion of either canvas. */
export function positionFigmaCanvasContextMenu(element, point, canvas) {
  if (!element || !canvas) return;
  const bounds = canvas.getBoundingClientRect();
  const view = canvas.ownerDocument.defaultView;
  const inset = 12;
  const width = Math.max(0, Math.min(bounds.width, view.innerWidth - bounds.left));
  const height = Math.max(0, Math.min(bounds.height, view.innerHeight - bounds.top));
  element.style.maxWidth = Math.max(0, width - inset * 2) + 'px';
  element.style.maxHeight = Math.max(0, height - inset * 2) + 'px';
  element.style.left = Math.max(inset, Math.min(point.left, width - element.offsetWidth - inset)) + 'px';
  element.style.top = Math.max(inset, Math.min(point.top, height - element.offsetHeight - inset)) + 'px';
}
