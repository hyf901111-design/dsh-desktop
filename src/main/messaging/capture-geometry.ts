type Size = { width: number; height: number }
type Rect = Size & { x: number; y: number }
export type CaptureSelection = Rect & { viewportWidth: number; viewportHeight: number }
export type RecordingMaskEdge = { side: 'top' | 'right' | 'bottom' | 'left'; offset: number; length: number }

export function captureSelection(selection: unknown): CaptureSelection {
  const rect = selection as Partial<CaptureSelection> | undefined
  if (!rect || ![rect.x, rect.y, rect.width, rect.height, rect.viewportWidth, rect.viewportHeight]
    .every(value => typeof value === 'number' && Number.isFinite(value) && value >= 0))
    throw Error('所选区域无效。')
  const { x, y, width, height, viewportWidth, viewportHeight } = rect as CaptureSelection
  if (width < 4 || height < 4 || viewportWidth > 30000 || viewportHeight > 30000 ||
      x + width > viewportWidth + 0.01 || y + height > viewportHeight + 0.01)
    throw Error('所选区域超出显示器。')
  return { x, y, width, height, viewportWidth, viewportHeight }
}

export function pixelCrop({ x, y, width, height, viewportWidth, viewportHeight }: CaptureSelection, image: Size): Rect {
  const left = Math.floor(x * image.width / viewportWidth)
  const top = Math.floor(y * image.height / viewportHeight)
  const right = Math.min(image.width, Math.ceil((x + width) * image.width / viewportWidth))
  const bottom = Math.min(image.height, Math.ceil((y + height) * image.height / viewportHeight))
  return { x: left, y: top, width: right - left, height: bottom - top }
}

export function screenshotCrop(selection: unknown, image: Size): Rect {
  return pixelCrop(captureSelection(selection), image)
}

export function recordingMaskAreas(display: Rect, selection?: CaptureSelection): { bounds: Rect; edge?: RecordingMaskEdge }[] {
  if (!selection) return [{ bounds: display }]
  const crop = pixelCrop(selection, display)
  const right = crop.x + crop.width
  const bottom = crop.y + crop.height
  const areas: { bounds: Rect; edge: RecordingMaskEdge }[] = [
    { bounds: { x: 0, y: 0, width: display.width, height: crop.y },
      edge: { side: 'bottom', offset: crop.x, length: crop.width } },
    { bounds: { x: 0, y: bottom, width: display.width, height: display.height - bottom },
      edge: { side: 'top', offset: crop.x, length: crop.width } },
    { bounds: { x: 0, y: crop.y, width: crop.x, height: crop.height },
      edge: { side: 'right', offset: 0, length: crop.height } },
    { bounds: { x: right, y: crop.y, width: display.width - right, height: crop.height },
      edge: { side: 'left', offset: 0, length: crop.height } },
  ]
  return areas.filter(({ bounds }) => bounds.width > 0 && bounds.height > 0).map(({ bounds, edge }) => ({
    bounds: { ...bounds, x: bounds.x + display.x, y: bounds.y + display.y }, edge
  }))
}

export function recordingBarBounds(screen: Rect, workArea: Rect, selection: CaptureSelection): Rect {
  const crop = pixelCrop(selection, screen)
  const selected = { ...crop, x: screen.x + crop.x, y: screen.y + crop.y }
  const width = Math.min(300, workArea.width)
  const height = Math.min(48, workArea.height)
  const gutter = Math.min(8, Math.floor((workArea.width - width) / 2))
  const edge = Math.min(8, Math.floor((workArea.height - height) / 2))
  const left = workArea.x + gutter
  const right = workArea.x + workArea.width - width - gutter
  const bottom = workArea.y + workArea.height - height - edge
  const top = workArea.y + edge
  const nearX = Math.max(left, Math.min(right, selected.x + Math.round((selected.width - width) / 2)))
  const nearY = Math.max(top, Math.min(bottom, selected.y + Math.round((selected.height - height) / 2)))
  const candidates = [
    { x: nearX, y: selected.y + selected.height + 8 }, { x: nearX, y: selected.y - height - 8 },
    { x: selected.x + selected.width + 8, y: nearY }, { x: selected.x - width - 8, y: nearY },
  ]
  const position = candidates.find(({ x, y }) => x >= left && x <= right && y >= top && y <= bottom) ??
    { x: nearX, y: Math.max(top, Math.min(bottom, selected.y + selected.height - height - 8)) }
  return { ...position, width, height }
}
