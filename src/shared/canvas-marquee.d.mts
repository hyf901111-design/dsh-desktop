type CanvasRect = Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>

export function marqueeScreenStyle(rect: CanvasRect, root: Element): CanvasRect & {
  '--odyssey-marquee-stroke': string
}
