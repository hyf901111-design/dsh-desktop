// A two-colour sprite cell with a common ground anchor. Rows use # for
// foreground, . for the cut-outs and spaces for transparent pixels.
export type Tile = readonly string[]
const size = 128,
  cx = 64,
  baseline = 96
export class PixelFrame {
  private grid = new Uint8Array(size * size)
  private bitmap?: HTMLCanvasElement

  dot(x: number, y: number, ink = true) {
    this.bitmap = undefined
    this.grid[(y + baseline) * size + x + cx] = ink ? 1 : 2
  }

  stamp(tile: Tile, x: number, y: number) {
    for (const [row, line] of tile.entries()) {
      for (let col = 0; col < line.length; col++) {
        const v = line[col]
        if (v !== ' ') this.dot(x + col, y + row, v === '#')
      }
    }
    return this
  }

  // A single pixel of negative space cuts the silhouette out of the
  // etched floor. Bake it once, after the separate layers have been posed.
  private bake(doc: Document) {
    const canvas = doc.createElement('canvas')
    canvas.width = canvas.height = size
    const c = canvas.getContext('2d')!
    const pixels = c.createImageData(size, size)
    const { data } = pixels,
      g = this.grid
    for (let i = 0; i < g.length; i++) {
      if (g[i] === 1) {
        data[4 * i + 3] = 255
        continue
      }
      if (g[i] === 2 || g[i - 1] === 1 || g[i + 1] === 1 || g[i - size] === 1 || g[i + size] === 1) {
        data.fill(255, 4 * i, 4 * i + 4)
      }
    }
    c.putImageData(pixels, 0, 0)
    return canvas
  }

  draw(c: CanvasRenderingContext2D, x: number, y: number, pitch: number) {
    this.bitmap ??= this.bake(c.canvas.ownerDocument)
    c.save()
    c.imageSmoothingEnabled = false
    c.translate(Math.round(x), Math.round(y))
    c.scale(pitch, pitch)
    c.drawImage(this.bitmap, -cx, -baseline)
    c.restore()
  }
}

// Dither in sprite coordinates, so the hatch follows the cloth or pottery
// when the camera moves. Each cell is still strictly ink or paper.
const screen = [0, 10, 3, 13, 15, 4, 8, 6, 2, 12, 1, 11, 9, 7, 14, 5]
export class Etching extends PixelFrame {
  tone(x: number, y: number, level: number) {
    this.dot(x, y, level > screen[(x & 3) + ((y & 3) << 2)]!)
  }
  row(y: number, left: number, right: number, level = 16) {
    for (let x = Math.round(left); x <= Math.round(right); x++) this.tone(x, y, level)
  }
  line(x1: number, y1: number, x2: number, y2: number, level = 16, weight = 1) {
    const n = Math.max(1, Math.abs(x2 - x1), Math.abs(y2 - y1))
    for (let i = 0; i <= n; i++) {
      const x = Math.round(x1 + ((x2 - x1) * i) / n),
        y = Math.round(y1 + ((y2 - y1) * i) / n)
      this.row(y, x, x + weight - 1, level)
    }
  }
}

// Both the cave and the chest are drawn in black ink on white paper.
// Map the completed frame once for dark mode, without changing the source sprites.
export function invertInk(c: CanvasRenderingContext2D) {
  c.save()
  c.resetTransform()
  c.globalCompositeOperation = 'difference'
  c.fillStyle = '#fff'
  c.fillRect(0, 0, c.canvas.width, c.canvas.height)
  c.restore()
}
