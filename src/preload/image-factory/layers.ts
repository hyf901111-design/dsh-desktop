import { canvasFor, containedRasterBounds, encode, type Point, type Raster, type Size } from './raster'
import { imageFactoryExportFonts } from './fonts'
import { brandArtwork, brandArtworkSource } from './brand-artwork'
import { drawAiWatermark } from './watermark'

import { canvasFonts as imageFonts, type BrandOverlay, type StoredImageLayer, type TextLayer } from '../../shared/image-factory-canvas'

export { imageFonts, type TextLayer }

export type ImageLayer = StoredImageLayer & { data: Uint8Array; raster: Raster }
export type CanvasLayer = ImageLayer | TextLayer | BrandOverlay
export type ImageScene = Size & { id: string; title: string; layers: CanvasLayer[]; aiWatermark?: true; originalSize?: Size }

export function originalCanvasSize(scene: ImageScene): Size {
  if (scene.originalSize) return scene.originalSize
  const image = scene.layers.find(layer => layer.kind === 'image')
  const { width, height } = image?.raster ?? scene
  return { width, height }
}
export const textResizeHandles = ['nw', 'ne', 'w', 'e', 'sw', 'se'] as const
export type TextResizeHandle = typeof textResizeHandles[number]

export function textLayerStyle(layer: TextLayer, size: Size) {
  const family = layer.family === 'system-ui' ? layer.family : '"' + layer.family + '"'
  return {
    position: 'absolute', left: layer.x * 100 + '%', top: layer.y * 100 + '%', width: layer.width * size.width + 'px',
    font: layer.weight + ' ' + layer.fontSize + 'px ' + family + ', "PingFang SC", sans-serif',
    lineHeight: '1.2', minHeight: '1.2em', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', tabSize: '8',
    transform: layer.rotation ? 'rotate(' + layer.rotation + 'deg)' : undefined,
    textAlign: layer.align, color: layer.color, boxSizing: 'border-box', letterSpacing: 'normal', wordSpacing: 'normal',
  } as const
}

export function textTopInsideCanvas(y: number, textHeight: number, canvasHeight: number) {
  return Math.min(Math.max(0, y), Math.max(0, 1 - textHeight / canvasHeight))
}

export function resizeTextLayer(layer: TextLayer, canvas: Size, height: number, handle: TextResizeHandle, dx: number, dy: number) {
  const width = layer.width * canvas.width
  const west = handle.endsWith('w'), north = handle.startsWith('n')
  const horizontalDelta = west ? -dx : dx
  const xForWidth = (nextWidth: number) => west ? layer.x + (width - nextWidth) / canvas.width : layer.x
  if (handle.length === 1) {
    const minimumWidth = Math.max(1, Math.min(width, 24))
    const nextWidth = Math.min(Math.max(canvas.width, width), Math.max(minimumWidth, width + horizontalDelta))
    return { x: xForWidth(nextWidth), width: nextWidth / canvas.width }
  }

  const verticalDelta = north ? -dy : dy
  const requested = 1 + (width * horizontalDelta + height * verticalDelta) / (width ** 2 + height ** 2)
  const maximumScale = Math.min(600 / layer.fontSize, Math.max(1, canvas.width / width))
  const scale = Math.min(maximumScale, Math.max(8 / layer.fontSize, requested))
  const nextWidth = width * scale
  return {
    x: xForWidth(nextWidth),
    y: north ? layer.y + height * (1 - scale) / canvas.height : layer.y,
    width: nextWidth / canvas.width,
    fontSize: Math.min(600, Math.max(8, Math.round(layer.fontSize * scale * 10) / 10)),
  }
}

export function imageLayerBounds(layer: ImageLayer, canvas: Size) {
  const frame = layer.frame
  return frame ? { x: frame.x * canvas.width, y: frame.y * canvas.height, width: frame.width * canvas.width, height: frame.height * canvas.height }
    : containedRasterBounds(layer.raster, canvas)
}

export function imageLayerFrame(layer: ImageLayer, canvas: Size) {
  if (layer.frame) return layer.frame
  const box = imageLayerBounds(layer, canvas)
  return { x:box.x / canvas.width, y:box.y / canvas.height, width:box.width / canvas.width, height:box.height / canvas.height }
}

// Layout is non-destructive. Move the same asset, keep the source pixels
// and derive the other dimension from the original (not the canvas) ratio.
export function placeCanvasImage(layer:ImageLayer, canvas:Size, patch:Record<string,unknown>): ImageLayer {
  const old = imageLayerFrame(layer,canvas)
  const ratio = layer.raster.width / layer.raster.height * canvas.height / canvas.width
  const cover = patch.cover === true
  const valid = (v:unknown, min:number, max:number):v is number =>
    typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max
  const width = cover ? Math.max(1,ratio) : valid(patch.width,.005,2) ? patch.width :
    valid(patch.height,.005,2) ? patch.height * ratio : old.width
  const height = cover ? Math.max(1,1/ratio) : width === old.width ? old.height : width / ratio
  const x = cover ? (1-width)/2 : valid(patch.x,-2,2) ? patch.x : old.x
  const y = cover ? (1-height)/2 : valid(patch.y,-2,2) ? patch.y : old.y
  const rotation = cover ? 0 : valid(patch.rotation,-180,180) ? patch.rotation : layer.rotation
  if (Math.max(width,height)>8 || x>=1 || y>=1 || x+width<=0 || y+height<=0) return layer
  if (x===old.x && y===old.y && width===old.width && height===old.height && (rotation??0)===(layer.rotation??0)) return layer
  return {...layer, frame:{x,y,width,height},rotation}
}

export function rotateVector(point: Point, degrees: number): Point {
  const angle = degrees * Math.PI / 180
  const cos = Math.cos(angle), sin = Math.sin(angle)
  return { x: point.x * cos - point.y * sin, y: point.x * sin + point.y * cos }
}

export function rotationBetween(center: Point, start: Point, end: Point) {
  const angle = (p: Point) => Math.atan2(p.y - center.y, p.x - center.x)
  return (angle(end) - angle(start)) * 180 / Math.PI
}

export const normalRotation = (degrees: number) => ((degrees + 180) % 360 + 360) % 360 - 180

export function resizeImageLayer(layer: ImageLayer, canvas: Size, handle: string, dx: number, dy: number) {
  const bounds = imageLayerBounds(layer, canvas)
  const west = handle.endsWith('w'), north = handle.startsWith('n')
  const { x, y } = rotateVector({x:dx, y:dy}, -(layer.rotation ?? 0))
  const { width, height } = bounds
  const requested = 1 + ((west ? -x : x) * width + (north ? -y : y) * height) / (width ** 2 + height ** 2)
  const scale = Math.min(8 * Math.min(canvas.width / width, canvas.height / height), Math.max(Math.min(1, 8 / Math.max(width, height)), requested))
  const centerOffset = rotateVector({x:(west ? -1 : 1) * width * (scale - 1) / 2,
    y:(north ? -1 : 1) * height * (scale - 1) / 2}, layer.rotation ?? 0)
  return {...layer, frame:{ x:(bounds.x + width * (1 - scale) / 2 + centerOffset.x) / canvas.width,
    y:(bounds.y + height * (1 - scale) / 2 + centerOffset.y) / canvas.height,
    width:width * scale / canvas.width, height:height * scale / canvas.height }}
}

function rotateContext(context: CanvasRenderingContext2D, x: number, y: number, degrees?: number) {
  if (!degrees) return
  context.translate(x, y)
  context.rotate(degrees * Math.PI / 180)
  context.translate(-x, -y)
}

export function drawImageLayer(context: CanvasRenderingContext2D, layer: ImageLayer, canvas: Size) {
  const {x, y, width, height} = imageLayerBounds(layer, canvas)
  if (!layer.rotation) {
    context.drawImage(layer.raster.image, x, y, width, height)
    return
  }
  context.save()
  rotateContext(context, x + width / 2, y + height / 2, layer.rotation)
  context.drawImage(layer.raster.image, x, y, width, height)
  context.restore()
}

export { moveLayerUnits as moveLayer } from './layer-groups'

async function drawTextLayers(context: CanvasRenderingContext2D, size: Size, layers: TextLayer[], rasterSize = size) {
  const doc = context.canvas.ownerDocument
  const svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('width', String(rasterSize.width))
  svg.setAttribute('height', String(rasterSize.height))
  if (rasterSize !== size) svg.setAttribute('viewBox', `0 0 ${size.width} ${size.height}`)
  const content = doc.createElementNS(svg.namespaceURI, 'foreignObject')
  content.setAttribute('width', '100%')
  content.setAttribute('height', '100%')
  const art = doc.createElement('div')
  Object.assign(art.style, { position: 'relative', width: '100%', height: '100%', overflow: 'hidden' })
  const faces = await imageFactoryExportFonts(doc, layers)
  if (faces) {
    const style = doc.createElement('style')
    style.textContent = faces
    art.append(style)
  }
  for (const layer of layers) {
    const text = doc.createElement('div')
    Object.assign(text.style, textLayerStyle(layer, size))
    text.textContent = layer.text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/gu, '')
    art.append(text)
  }
  content.append(art)
  svg.append(content)
  // Chromium lays out the same HTML as the canvas preview, including Unicode
  // wrapping, tabs and fonts. A self-contained data URL keeps the canvas readable.
  const markup = new doc.defaultView!.XMLSerializer().serializeToString(svg)
  const validUnicode = new TextDecoder().decode(new TextEncoder().encode(markup))
  const raster = doc.createElement('img')
  raster.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(validUnicode)
  await raster.decode()
  context.drawImage(raster, 0, 0, size.width, size.height)
}

// Draw unwrapped poster copy with the page's loaded faces. Re-embedding the entire
// Chinese typeface in a separate SVG for each group can stall a chat submission.
async function drawPreviewText(context: CanvasRenderingContext2D, size: Size, layers: TextLayer[], signal?: AbortSignal) {
  const doc = context.canvas.ownerDocument
  signal?.throwIfAborted()
  const ready = await Promise.all(layers.map(async layer => {
    const font = textLayerStyle(layer, size).font
    await doc.fonts.load(font, layer.text)
    return {layer, font}
  }))
  for (const {layer, font} of ready) {
    signal?.throwIfAborted()
    const lines = layer.text.split('\n')
    const width = layer.width * size.width
    context.save()
    context.font = font
    if (/[\t\r]/u.test(layer.text) || lines.some(line => context.measureText(line).width + 1 >= width)) {
      context.restore()
      // Preserve the editor's HTML wrapping and tab stops for free-form text.
      await drawTextLayers(context, size, [layer], context.canvas)
      continue
    }
    const left = layer.x * size.width, top = layer.y * size.height
    const height = layer.fontSize * 1.2
    rotateContext(context, left + width / 2, top + height * lines.length / 2, layer.rotation)
    context.fillStyle = layer.color
    context.textAlign = layer.align
    context.textBaseline = 'alphabetic'
    const x = left + (layer.align === 'center' ? width / 2 : layer.align === 'right' ? width : 0)
    const metrics = context.measureText('M')
    const baseline = top + (height + metrics.fontBoundingBoxAscent - metrics.fontBoundingBoxDescent) / 2
    lines.forEach((line, row) => context.fillText(line, x, baseline + row * height))
    context.restore()
  }
}

// Track painted regions in image-local coordinates so the original text and
// branding can remain editable and the painted pixels move with the image.
export function placedImageRegions(layer: ImageLayer, canvas: Size) {
  const box = imageLayerBounds(layer, canvas)
  const center = {x:box.x + box.width / 2,y:box.y + box.height / 2}
  return (layer.paintedRegions ?? []).map(region => region.map(point => {
    const delta = rotateVector({x:(point.x - .5) * box.width,y:(point.y - .5) * box.height}, layer.rotation ?? 0)
    return {x:center.x + delta.x,y:center.y + delta.y}
  }))
}

export async function drawLayers(context: CanvasRenderingContext2D, scene: ImageScene, paintText = drawTextLayers) {
  const text: TextLayer[] = []
  for (const layer of scene.layers) {
    if (layer.kind === 'text') {
      if (layer.text.trim()) text.push(layer)
    } else {
      if (text.length) await paintText(context, scene, text)
      text.length = 0
      if (layer.kind === 'image') drawImageLayer(context, layer, scene)
      else {
        const x = layer.x * scene.width, y = layer.y * scene.height
        const width = layer.width * scene.width, height = layer.height * scene.height
        if (layer.kind === 'shape') {
          context.save()
          rotateContext(context, x + width / 2, y + height / 2, layer.rotation)
          context.fillStyle = layer.color
          context.fillRect(x, y, width, height)
          context.restore()
        } else {
          const art = brandArtwork[layer.asset]
          const image = context.canvas.ownerDocument.createElement('img')
          image.src = brandArtworkSource(layer)
          await image.decode()
          const scale = Math.min(width / art.size.width, height / art.size.height)
          const w = art.size.width * scale, h = art.size.height * scale
          context.save()
          rotateContext(context, x + width / 2, y + height / 2, layer.rotation)
          context.drawImage(image, x + (width - w) / 2, y + (height - h) / 2, w, h)
          context.restore()
        }
      }
    }
  }
  if (text.length) await paintText(context, scene, text)
  const image = scene.layers.find(layer => layer.kind === 'image')
  if (image?.paintedRegions?.length) {
    context.save()
    context.beginPath()
    for (const [first, ...rest] of placedImageRegions(image, scene)) {
      if (!first) continue
      context.moveTo(first.x, first.y)
      for (const point of rest) context.lineTo(point.x, point.y)
      context.closePath()
    }
    context.clip()
    drawImageLayer(context, image, scene)
    context.restore()
  }
}

/** The chat sees the layered composition. Its image tool receives the original raster separately. */
export async function renderCanvasPreview(doc: Document, scene: ImageScene, signal?: AbortSignal) {
  const scale = Math.min(1, 960 / Math.max(scene.width, scene.height))
  const size = { width: Math.max(1, Math.round(scene.width * scale)), height: Math.max(1, Math.round(scene.height * scale)) }
  const { canvas, context } = canvasFor(doc, size)
  context.scale(size.width / scene.width, size.height / scene.height)
  context.fillStyle = '#fff'
  context.fillRect(0, 0, scene.width, scene.height)
  await drawLayers(context, scene, (ctx, size, layers) => drawPreviewText(ctx, size, layers, signal))
  signal?.throwIfAborted()
  if (scene.aiWatermark) drawAiWatermark(context, scene)
  let blob = await encode(canvas, 'image/jpeg', .84)
  if (blob.size > 768 * 1024) blob = await encode(canvas, 'image/jpeg', .65)
  if (blob.size > 768 * 1024) throw Error('画板预览过大。')
  return blob
}
