type Point = { x: number; y: number }

// The 34 × 24 px badge has a fixed size. Faces grow with camera zoom.
// Prefer the space just above the hair and keep the tail pointing at the same person.
export function placeSpeakerMark(
  face: Point,
  scale: number,
  others: Point[],
  width: number,
  height: number,
  previous?: Point,
) {
  const top = face.y - 0.51 * scale - 18
  const side = Math.min(26, 0.32 * scale)
  const radius = 0.295 * scale
  const near = others.filter(
    (p) => Math.abs(p.x - face.x) < 17 + side + radius && Math.abs(p.y - top) < 12 + 0.145 * scale + radius,
  )
  let best = Infinity
  let result: Point | undefined
  for (const dy of [0, Math.min(20, 0.145 * scale), -Math.min(12, 0.1 * scale)]) {
    for (const dx of [0, -side / 2, side / 2, -side, side]) {
      const x = face.x + dx,
        y = top + dy
      if (x < 19 || x > width - 19 || y < 14 || y > height - 17) continue
      let cost = dx * dx + dy * dy
      // Small nods should not flip a badge across two equally good gaps.
      if (previous) cost += 0.32 * ((previous.x - dx) ** 2 + (previous.y - dy) ** 2)
      for (const other of near) {
        const gap = Math.hypot(
          Math.max(0, Math.abs(x - other.x) - 17),
          Math.max(0, Math.abs(y - other.y) - 12),
        )
        cost += 70 * Math.max(0, radius - gap) ** 2
      }
      if (cost < best) {
        best = cost
        result = { x: dx, y: dy }
      }
      if (!cost) break
    }
  }
  if (!result) return
  return { x: Math.round(face.x + result.x), y: Math.round(top + result.y), offset: result }
}
