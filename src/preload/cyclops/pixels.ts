// A two-colour sprite cell with a common ground anchor. Rows use # for
// foreground, . for the cut-outs and spaces for transparent pixels.
export type Tile = readonly string[]
const size = 64,
  cx = 32,
  baseline = 46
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
