import { brandColorPartKeys, validBrandColor, type BrandArtworkId, type BrandArtworkLayer, type BrandArtworkColors, type BrandColorPart } from '../../shared/image-factory-canvas'
import type { Point, Size } from './raster'
import { graphicBottom, graphicTop, logoLeft, logoRight } from './efund-outlines'

export const brandColors = {
  blue: '#005096', bright: '#1eb9e1', medium: '#0078b4', gray: '#c1c6c8', gold: '#ffc819', white: '#ffffff',
}

export type BrandLabel = readonly [string, string]
type Box = [number, number, number, number]
type Artwork = {
  size: Size; label: BrandLabel; src: string; darkPreview?: true
  box: Box; paths: string[]; mark: string; background?: string
  source(mark: string, background?: string): string
}

function artwork(box: Box, paths: string[], mark: string, label: BrandLabel, background?: string, darkPreview?: true): Artwork {
  const [x, y, width, height] = box
  const outlines = paths.map(path => '<path d="' + path + '"/>').join('')
  function source(fill: string, base?: string) {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="' + box.join(' ') + '" width="' + width + '" height="' + height + '">' +
      (base ? '<rect x="' + x + '" y="' + y + '" width="' + width + '" height="' + height + '" fill="' + base + '"/>' : '') +
      '<g fill="' + fill + '">' + outlines + '</g></svg>'
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
  }
  return { label, size: { width, height }, src: source(mark, background), darkPreview, box, paths, mark, background, source }
}

const { blue, white } = brandColors
// Standalone marks include the original 0.75× clear space on all four sides.
const standalone: [number, number, number, number] = [586.9, 346, 249.3, 102.04]
const left: [number, number, number, number] = [535.91, 345.99, 300.27, 102.05]
const right: [number, number, number, number] = [957.04, 345.99, 300.32, 102.06]

export const brandArtwork: Record<BrandArtworkId, Artwork> = {
  'logo-blue': artwork(standalone, logoLeft, blue, ['中文标识 · 深蓝', 'Chinese logo · Blue']),
  'logo-white': artwork(standalone, logoLeft, white, ['中文标识 · 反白', 'Chinese logo · White'], undefined, true),
  'container-left': artwork(left, logoLeft, white, ['左侧标识容器', 'Left logo container'], blue),
  'container-right': artwork(right, logoRight, white, ['右侧标识容器', 'Right logo container'], blue),
  'container-left-white': artwork(left, logoLeft, blue, ['左侧标识容器 · 白底', 'Left logo container · White'], white),
  'container-right-white': artwork(right, logoRight, blue, ['右侧标识容器 · 白底', 'Right logo container · White'], white),
  'graphic-top': artwork([693.28, 181.28, 144, 109.46], graphicTop, blue, ['右上品牌图形', 'Top-right brand graphic']),
  'graphic-bottom': artwork([1072.33, 495.37, 144.01, 93.21], graphicBottom, blue, ['右下品牌图形', 'Bottom-right brand graphic']),
  'graphic-top-bright': artwork([693.28, 181.28, 144, 109.46], graphicTop, brandColors.bright, ['右上品牌图形 · 亮蓝', 'Top-right graphic · Bright blue'], undefined, true),
  'graphic-bottom-bright': artwork([1072.33, 495.37, 144.01, 93.21], graphicBottom, brandColors.bright, ['右下品牌图形 · 亮蓝', 'Bottom-right graphic · Bright blue'], undefined, true),
}

type ArtworkAppearance = Pick<BrandArtworkLayer, 'asset' | 'colors'>
const variants = new WeakMap<BrandArtworkColors, { asset: BrandArtworkId; src: string }>()

export function brandColorParts(layer: ArtworkAppearance) {
  const art = brandArtwork[layer.asset]
  return brandColorPartKeys(layer.asset).map(key => {
    const label: BrandLabel = key === 'background' ? ['背景', 'Background'] :
      layer.asset.startsWith('graphic-') ? ['图形', 'Graphic'] : ['标识', 'Logo']
    const defaultColor = key === 'mark' ? art.mark : art.background!
    return { key, label, defaultColor, color: layer.colors?.[key] ?? defaultColor }
  })
}

export function withBrandColor(layer: BrandArtworkLayer, key: BrandColorPart, color: string): BrandArtworkLayer {
  if (!validBrandColor(color) || !brandColorPartKeys(layer.asset).includes(key)) return layer
  const value = color.toLowerCase()
  const defaultColor = key === 'mark' ? brandArtwork[layer.asset].mark : brandArtwork[layer.asset].background!
  if (value === (layer.colors?.[key] ?? defaultColor).toLowerCase()) return layer
  const { colors: previous, ...base } = layer
  const colors = { ...previous }
  if (value === defaultColor) delete colors[key]
  else colors[key] = value
  return Object.keys(colors).length ? { ...base, colors } : base
}

export function brandArtworkSource(layer: ArtworkAppearance): string {
  const art = brandArtwork[layer.asset]
  if (!layer.colors) return art.src
  const cached = variants.get(layer.colors)
  if (cached?.asset === layer.asset) return cached.src
  const mark = validBrandColor(layer.colors.mark) ? layer.colors.mark : art.mark
  const background = art.background && (validBrandColor(layer.colors.background) ? layer.colors.background : art.background)
  const src = mark === art.mark && background === art.background ? art.src : art.source(mark, background)
  variants.set(layer.colors, { asset: layer.asset, src })
  return src
}

type HitTest = { context: CanvasRenderingContext2D; paths: Map<string[], Path2D[]> }
const hitTests = new WeakMap<Document, HitTest>()

// Use vector winding, including the counters in the logo. A click on an
// unpainted point only selects a background when the asset really has one.
export function hitBrandColorPart(doc: Document, layer: BrandArtworkLayer, canvas: Size, point: Point): BrandColorPart | undefined {
  const art = brandArtwork[layer.asset]
  const width = layer.width * canvas.width, height = layer.height * canvas.height
  const scale = Math.min(width / art.size.width, height / art.size.height)
  if (!(scale > 0)) return
  const dx = point.x - layer.x * canvas.width - width / 2
  const dy = point.y - layer.y * canvas.height - height / 2
  const angle = (layer.rotation ?? 0) * Math.PI / 180
  const x = (dx * Math.cos(angle) + dy * Math.sin(angle)) / scale + art.size.width / 2
  const y = (dy * Math.cos(angle) - dx * Math.sin(angle)) / scale + art.size.height / 2
  if (x < 0 || x > art.size.width || y < 0 || y > art.size.height) return
  const Path = doc.defaultView?.Path2D
  if (!Path) return
  let tester = hitTests.get(doc)
  if (!tester) {
    const context = doc.createElement('canvas').getContext('2d')
    if (!context) return
    tester = { context, paths: new Map() }
    hitTests.set(doc, tester)
  }
  let paths = tester.paths.get(art.paths)
  if (!paths) {
    paths = art.paths.map(d => new Path(d))
    tester.paths.set(art.paths, paths)
  }
  if (paths.some(path => tester.context.isPointInPath(path, x + art.box[0], y + art.box[1]))) return 'mark'
  return art.background ? 'background' : undefined
}
