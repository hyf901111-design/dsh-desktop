type Size = { width: number; height: number }
type Rect = Size & { x: number; y: number }

export function screenshotCrop(selection: unknown, image: Size): Rect {
  const rect = selection as Partial<Rect & { viewportWidth: number; viewportHeight: number }> | undefined
  if (!rect || ![rect.x, rect.y, rect.width, rect.height, rect.viewportWidth, rect.viewportHeight]
    .every(value => typeof value === 'number' && Number.isFinite(value) && value >= 0))
    throw Error('所选截图区域无效。')
  const { x, y, width, height, viewportWidth, viewportHeight } = rect as Required<typeof rect>
  if (width < 4 || height < 4 || viewportWidth > 30000 || viewportHeight > 30000 ||
      x + width > viewportWidth + 0.01 || y + height > viewportHeight + 0.01)
    throw Error('所选截图区域超出显示器。')
  const left = Math.floor(x * image.width / viewportWidth)
  const top = Math.floor(y * image.height / viewportHeight)
  const right = Math.min(image.width, Math.ceil((x + width) * image.width / viewportWidth))
  const bottom = Math.min(image.height, Math.ceil((y + height) * image.height / viewportHeight))
  return { x: left, y: top, width: right - left, height: bottom - top }
}
