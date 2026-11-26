// Directed marching-squares segments. Edges are top, right, bottom, left.
// The ink stays on the right, including around counters and detached pieces.
const segments = [
  [], [[0, 3]], [[1, 0]], [[1, 3]], [[2, 1]], [[0, 3], [2, 1]], [[2, 0]], [[2, 3]],
  [[3, 2]], [[0, 2]], [[1, 0], [3, 2]], [[1, 2]], [[3, 1]], [[0, 1]], [[3, 0]], []
]
const unclear = () => Error('生成的图片中没有清晰的图标轮廓，请重新生成。')
const threshold = 127.5

function findContours(coverage, width, height) {
  const stride = width + 2
  const padded = new Uint8Array(stride * (height + 2))
  for (let y = 0; y < height; y++)
    padded.set(coverage.subarray(y * width, (y + 1) * width), (y + 1) * stride + 1)
  const field = new Uint8Array(padded.length)
  for (let y = 1; y <= height; y++) for (let x = 1; x <= width; x++) {
    const i = y * stride + x
    field[i] = Math.round((6 * padded[i] + padded[i - 1] + padded[i + 1] + padded[i - stride] + padded[i + stride]) / 10)
  }
  const next = new Int32Array(field.length * 2).fill(-1)
  for (let y = 0; y <= height; y++) for (let x = 0; x <= width; x++) {
    const i = y * stride + x
    const a = field[i], b = field[i + 1], c = field[i + stride + 1], d = field[i + stride]
    const mask = (a > threshold ? 1 : 0) | (b > threshold ? 2 : 0) | (c > threshold ? 4 : 0) | (d > threshold ? 8 : 0)
    if (!mask || mask === 15) continue
    const edges = [2 * i, 2 * i + 3, 2 * (i + stride), 2 * i + 1]
    let pairs = segments[mask]
    if ((mask === 5 || mask === 10) && a + b + c + d >= 4 * threshold)
      pairs = mask === 5 ? [[0, 1], [2, 3]] : [[1, 2], [3, 0]]
    for (const [from, to] of pairs) next[edges[from]] = edges[to]
  }
  const contours = []
  for (let start = 0; start < next.length; start++) {
    if (next[start] === -1) continue
    const points = []
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity
    let edge = start
    do {
      const i = edge >> 1, vertical = edge & 1
      const fraction = (threshold - field[i]) / (field[i + (vertical ? stride : 1)] - field[i])
      const x = i % stride + (vertical ? 0 : fraction), y = Math.floor(i / stride) + (vertical ? fraction : 0)
      points.push([x, y])
      left = Math.min(left, x); right = Math.max(right, x)
      top = Math.min(top, y); bottom = Math.max(bottom, y)
      const following = next[edge]
      if (following === -1) throw unclear()
      next[edge] = -1
      edge = following
    } while (edge !== start)
    let area = 0, previous = points.at(-1)
    for (const point of points) {
      area += previous[0] * point[1] - point[0] * previous[1]
      previous = point
    }
    contours.push({ points, area: area / 2, left, right, top, bottom })
  }
  return contours
}

const coordinates = (x, y) => `${Math.round(x * 100) / 100} ${Math.round(y * 100) / 100}`

// Fit straight edges first, then a quadratic against the sampled arc. Split
// only when its measured error is visible at navigation size.
function contourPath(points, tolerance) {
  const closed = [...points, points[0]], length = [0]
  for (let i = 1; i < closed.length; i++)
    length.push(length[i - 1] + Math.hypot(closed[i][0] - closed[i - 1][0], closed[i][1] - closed[i - 1][1]))
  const commands = ['M' + coordinates(...points[0])]
  function fit(start, end) {
    const [x0, y0] = closed[start], [x1, y1] = closed[end]
    const span = length[end] - length[start]
    let weight = 0, sumX = 0, sumY = 0, lineError = 0
    for (let i = start + 1; i < end; i++) {
      const t = (length[i] - length[start]) / span, u = 1 - t, w = 2 * t * u
      const [x, y] = closed[i]
      lineError = Math.max(lineError, Math.hypot(x - (u * x0 + t * x1), y - (u * y0 + t * y1)))
      sumX += w * (x - u * u * x0 - t * t * x1)
      sumY += w * (y - u * u * y0 - t * t * y1)
      weight += w * w
    }
    if (lineError <= tolerance) {
      commands.push('L' + coordinates(x1, y1))
      return
    }
    const cx = sumX / weight, cy = sumY / weight
    let error = 0, split = start + 1
    for (let i = start + 1; i < end; i++) {
      const t = (length[i] - length[start]) / span, u = 1 - t, w = 2 * t * u
      const distance = Math.hypot(closed[i][0] - (u * u * x0 + w * cx + t * t * x1),
        closed[i][1] - (u * u * y0 + w * cy + t * t * y1))
      if (distance > error) { error = distance; split = i }
    }
    if (end - start >= 4 && error <= tolerance) {
      commands.push('Q' + coordinates(cx, cy) + ' ' + coordinates(x1, y1))
      return
    }
    const margin = Math.max(1, Math.floor((end - start) / 10))
    split = Math.max(start + margin, Math.min(end - margin, split))
    fit(start, split)
    fit(split, end)
  }
  const middle = Math.floor(points.length / 2)
  fit(0, middle)
  fit(middle, points.length)
  return commands.join('') + 'Z'
}

/** One byte per pixel, from transparent (0) to solid ink (255). */
export function traceFactoryIconMask(coverage, width, height) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 ||
      width > 256 || height > 256 || !ArrayBuffer.isView(coverage) || coverage.BYTES_PER_ELEMENT !== 1 ||
      coverage.length !== width * height) throw unclear()
  const contours = findContours(coverage, width, height)
  const main = contours.reduce((best, ring) => !best || ring.area > best.area ? ring : best, null)
  if (!main || main.area < 2) throw unclear()
  const span = Math.max(main.right - main.left, main.bottom - main.top)
  const clean = contours.filter(ring => {
    // Allow smaller features in/on the subject (e.g. a cutout or a letter).
    // Isolated border specks must not push the entire icon off center.
    const gap = Math.max(main.left - ring.right, ring.left - main.right, main.top - ring.bottom, ring.top - main.bottom)
    const minArea = span * span * (gap > span * .12 ? .003 : .00075)
    return Math.abs(ring.area) >= Math.max(1, minArea)
  })
  if (!clean.length || clean.length > 128) throw unclear()
  const inkArea = contours.reduce((total, ring) => total + ring.area, 0)
  const discardedArea = contours.reduce((total, ring) => total + Math.abs(ring.area), 0) -
    clean.reduce((total, ring) => total + Math.abs(ring.area), 0)
  // A texture made of hundreds of tiny holes must not become a solid block.
  if (discardedArea > inkArea * .35) throw unclear()
  const left = Math.min(...clean.map(ring => ring.left)), right = Math.max(...clean.map(ring => ring.right))
  const top = Math.min(...clean.map(ring => ring.top)), bottom = Math.max(...clean.map(ring => ring.bottom))
  const longest = Math.max(right - left, bottom - top)
  const density = clean.reduce((area, ring) => area + ring.area, 0) / (longest * longest)
  // Narrow or open shapes get a little optical overshoot, with their aspect
  // ratio and all negative space intact. A dense square gets more margin.
  const extent = Math.min(21.5, Math.max(19, 20 + (.58 - density) * 4))
  const scale = extent / longest, centerX = (left + right) / 2, centerY = (top + bottom) / 2
  const shapes = clean.map(ring => ring.points.map(([x, y]) => [12 + (x - centerX) * scale, 12 + (y - centerY) * scale]))
  for (const tolerance of [Math.min(.32, Math.max(.11, scale * .5)), .35]) {
    const d = shapes.map(shape => contourPath(shape, tolerance)).join('')
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill-rule="evenodd" d="${d}"/></svg>`
    if ('data:image/svg+xml,'.length + encodeURIComponent(svg).length <= 32768) return svg
  }
  throw unclear()
}
