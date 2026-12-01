// TextElement's ResizeObserver can update slide geometry when an existing slide is shown.
const measured = new Map()

export function recordMeasuredTextSize(slideId, elementId, axis, previous, next) {
  if (!slideId) return
  let slide = measured.get(slideId)
  if (!slide) measured.set(slideId, slide = new Map())
  let dimensions = slide.get(elementId)
  if (!dimensions) slide.set(elementId, dimensions = {})
  const earlier = dimensions[axis]
  dimensions[axis] = {previous: earlier && earlier.next === previous ? earlier.previous : previous, next}
}

export function resetMeasuredTextSizes() { measured.clear() }

export function authoredDeckChange(deck, baseline) {
  if (!measured.size) return true
  // Roll reported measurements back on the outgoing copy only for the comparison.
  // Manual changes in the same Vue update still count, including explicit resizing.
  const restore = []
  for (const slide of deck.slides) {
    const sizes = measured.get(slide.id)
    if (!sizes) continue
    for (const element of slide.elements) {
      const dimensions = sizes.get(element.id)
      if (!dimensions) continue
      for (const [axis, {previous,next}] of Object.entries(dimensions)) {
        if (element[axis] !== next) continue
        restore.push({element,axis,next})
        element[axis] = previous
      }
    }
  }
  try { return !restore.length || JSON.stringify(deck) !== baseline }
  finally { for (const {element,axis,next} of restore) element[axis] = next }
}
