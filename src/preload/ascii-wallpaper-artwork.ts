import { canvas2d, clamp, ease, luminance, scatter } from './wallpaper-canvas'

const columns = 68
const rows = 36
const cellSamples = 6
const sampleWidth = columns * cellSamples
const sampleHeight = rows * cellSamples
const characters = ' .,:;-=+*oxO08#%@'

function contourGlyph(dx: number, dy: number, weight: number): string {
  if (Math.abs(dx) > Math.abs(dy) * 1.6) return '|'
  if (Math.abs(dy) > Math.abs(dx) * 1.6) return weight > .72 ? '=' : '-'
  return dx * dy > 0 ? '/' : '\\'
}

function findEdges(channels: Float32Array[], width: number, height: number) {
  const magnitude = new Float32Array(width * height)
  const horizontal = new Float32Array(magnitude.length)
  const vertical = new Float32Array(magnitude.length)
  for (let y = 2; y < height - 2; y++) {
    for (let x = 2; x < width - 2; x++) {
      const i = y * width + x
      for (const channel of channels) {
        const dx = channel[i + 2]! - channel[i - 2]!
        const dy = channel[i + 2 * width]! - channel[i - 2 * width]!
        const strength = Math.hypot(dx, dy)
        if (strength <= magnitude[i]!) continue
        magnitude[i] = strength
        horizontal[i] = dx
        vertical[i] = dy
      }
    }
  }
  return { magnitude, horizontal, vertical }
}

type Mark = { x: number; y: number; glyph: string; ink: string; priority: number; index: number }

export function paintAsciiArtwork(
  doc: Document, source: HTMLImageElement | HTMLCanvasElement, width: number, height: number, legacy = false
): HTMLCanvasElement {
  const sw = 'naturalWidth' in source ? source.naturalWidth : source.width
  const sh = 'naturalHeight' in source ? source.naturalHeight : source.height
  const { context } = canvas2d(doc, sampleWidth, sampleHeight)
  const fit = Math.min(sampleWidth / sw, sampleHeight / sh)
  const dw = Math.max(1, Math.round(sw * fit)), dh = Math.max(1, Math.round(sh * fit))
  const left = Math.floor((sampleWidth - dw) / 2), top = Math.floor((sampleHeight - dh) / 2)
  const right = left + dw, bottom = top + dh
  // Old files have ink baked into the bitmap. Average that ink before tracing.
  context.filter = legacy ? 'blur(4px)' : 'blur(.85px)'
  context.drawImage(source, left, top, dw, dh)
  const pixels = context.getImageData(0, 0, sampleWidth, sampleHeight).data
  const area = sampleWidth * sampleHeight
  const tones = new Float32Array(area), redBlue = new Float32Array(area), green = new Float32Array(area)
  const histogram = new Uint32Array(64)
  let red = 0, g = 0, blue = 0
  for (let y = top; y < bottom; y++) {
    for (let x = left; x < right; x++) {
      const i = y * sampleWidth + x, offset = i * 4
      const r = pixels[offset]!, middle = pixels[offset + 1]!, b = pixels[offset + 2]!
      const tone = luminance(pixels, offset)
      tones[i] = tone
      redBlue[i] = (r - b) / 340
      green[i] = (middle - (r + b) * .5) / 290
      const bin = Math.floor(tone * 63)
      histogram[bin] = histogram[bin]! + 1
      red += r
      g += middle
      blue += b
    }
  }
  const percentile = (fraction: number) => {
    let total = 0
    for (let i = 0; i < histogram.length; i++) {
      total += histogram[i]!
      if (total >= dw * dh * fraction) return i / 63
    }
    return 1
  }
  const low = percentile(.04), high = percentile(.98)
  const black = Math.max(.012, low * .89)
  const range = Math.max(legacy ? .12 : .24, high - black)
  const edges = findEdges([tones, redBlue, green], sampleWidth, sampleHeight)
  const { canvas, context: ink } = canvas2d(doc, width, height)
  const shade = (sum: number, value: number) => Math.round(value + .08 * sum / (dw * dh))
  ink.fillStyle = `rgb(${shade(red, 7)},${shade(g, 11)},${shade(blue, 17)})`
  ink.fillRect(0, 0, width, height)

  const marks: Mark[] = []
  const cellWidth = width / columns, cellHeight = height / rows
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < columns; col++) {
      const x = col * cellSamples + cellSamples / 2, y = row * cellSamples + cellSamples / 2
      if (x < left || x >= right || y < top || y >= bottom) continue
      const center = y * sampleWidth + x
      let strongest = 0, peakX = x, peakY = y, dx = 0, dy = 0
      for (let sy = Math.max(top + 4, y - 3); sy < Math.min(bottom - 4, y + 3); sy++) {
        for (let sx = Math.max(left + 4, x - 3); sx < Math.min(right - 4, x + 3); sx++) {
          const i = sy * sampleWidth + sx
          const score = edges.magnitude[i]!
          if (score <= strongest) continue
          const gx = edges.horizontal[i]!, gy = edges.vertical[i]!
          const axis = Math.abs(gx) >= Math.abs(gy) ? 1 : sampleWidth
          // Keep the crest of each edge, so either side of a silhouette does
          // not become a second parallel row of glyphs.
          if (score < .99 * Math.max(edges.magnitude[i - axis]!, edges.magnitude[i + axis]!)) continue
          strongest = score
          peakX = sx
          peakY = sy
          dx = gx
          dy = gy
        }
      }
      const boundary = ease(Math.max(.035, range * .105), Math.max(.16, range * .34), strongest)
      const outline = boundary > .21
      const tone = tones[center]!
      const value = clamp((tone - black) / range, 0, 1)
      const index = row * columns + col, seed = index * 7
      const coverage = .63 * ease(.14, .66, value)
      if (!outline && (high - low < .025 || scatter(seed) >= coverage)) continue
      const strength = outline ? Math.max(.46 + boundary * .54, value * .70) : value
      const density = Math.round(strength * (characters.length - 1))
      const glyph = outline ? contourGlyph(dx, dy, boundary) : characters[density]!
      const channel = (component: number) => {
        const color = pixels[center * 4 + component]!
        return Math.round(clamp(70 + strength * 149 + (color - tone * 255) * 1.22, 34, 237))
      }
      const shiftX = outline ? clamp((peakX - x) * .037, -.10, .10) : (scatter(seed + 2) - .5) * .07
      const shiftY = outline ? clamp((peakY - y) * .059, -.16, .16) : (scatter(seed + 3) - .5) * .07
      marks.push({
        x: (col + .5 + shiftX) * cellWidth,
        y: (row + .5 + shiftY) * cellHeight,
        glyph,
        ink: `rgba(${channel(0)},${channel(1)},${channel(2)},${outline ? .60 + .34 * boundary : .38 + .48 * strength})`,
        priority: outline ? 1 + boundary : .70 * strength + .30 * scatter(seed + 4),
        index
      })
    }
  }
  const limit = Math.floor(columns * rows * .63)
  const chosen = marks.length > limit
    ? marks.sort((a, b) => b.priority - a.priority).slice(0, limit).sort((a, b) => a.index - b.index)
    : marks
  ink.textAlign = 'center'
  ink.textBaseline = 'middle'
  ink.font = `${cellWidth * .63}px ui-monospace, Menlo, monospace`
  for (const mark of chosen) {
    ink.fillStyle = mark.ink
    ink.fillText(mark.glyph, mark.x, mark.y)
  }
  return canvas
}
