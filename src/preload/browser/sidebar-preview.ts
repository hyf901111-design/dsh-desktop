import type { BrowserBridge, BrowserTab } from '../../shared/browser-app'

type DragFrame = {
  owner: string
  id: string
  url: string
  canvas?: HTMLCanvasElement
  painted?: boolean
  release?: number
  stable?: boolean
  finalX?: number
  restored?: boolean
}

/**
 * A native page and the shell are composited on separate clocks. During
 * sidebar drags, paint one local frame inside the toolbar's coordinate space.
 * Keep the original tab alive; fall back to live layout if capture fails.
 */
export class BrowserSidebarPreview {
  private frame?: DragFrame

  constructor(private win: Window, private bridge: BrowserBridge, private schedule: () => void) {}

  clear() {
    const frame = this.frame
    if (!frame) return
    this.frame = undefined
    if (frame.release !== undefined) this.win.cancelAnimationFrame(frame.release)
    frame.canvas?.remove()
  }

  update(viewport: HTMLElement | null, tab: BrowserTab | undefined, owner: string, dragging: boolean, left: number) {
    if (!viewport || !tab?.url || tab.loading || tab.error || tab.page) {
      this.clear()
      return false
    }
    let frame = this.frame
    if (frame && (frame.id !== tab.id || frame.owner !== owner || frame.url !== tab.url)) {
      this.clear()
      return false
    }
    if (dragging && frame?.restored) {
      this.clear()
      frame = undefined
    }
    if (dragging && !frame) {
      frame = this.frame = { id: tab.id, owner, url: tab.url }
      void this.prepare(frame, viewport.ownerDocument)
    }
    if (!frame || frame.restored) return false
    if (dragging) {
      if (frame.release !== undefined) this.win.cancelAnimationFrame(frame.release)
      frame.release = undefined
      frame.finalX = undefined
      frame.stable = false
    } else if (!frame.painted) {
      this.clear()
      return false
    } else if (frame.finalX !== left) {
      // The grid can keep snapping after pointerup. Unrelated mutations
      // (loading indicators, notifications) must not delay the handoff.
      if (frame.release !== undefined) this.win.cancelAnimationFrame(frame.release)
      frame.finalX = left
      frame.stable = false
      // A slow frame can outlast the entire quiet period. Let at least two
      // paints pass, then check the actual column again in the next layout.
      const start = this.win.performance.now()
      let frames = 0
      const check = (now: number) => {
        if (this.frame !== frame) return
        if (++frames < 2 || now - start < 64) {
          frame.release = this.win.requestAnimationFrame(check)
          return
        }
        frame.release = undefined
        frame.stable = true
        this.schedule()
      }
      frame.release = this.win.requestAnimationFrame(check)
    } else if (frame.stable) {
      frame.restored = true
      // Keep the backing pixels until the native page is presented.
      this.win.requestAnimationFrame(() => this.win.requestAnimationFrame(() => {
        if (this.frame === frame) this.clear()
      }))
      return false
    }
    if (frame.canvas && frame.canvas.parentElement !== viewport) viewport.append(frame.canvas)
    return !!frame.painted
  }

  private async prepare(frame: DragFrame, doc: Document) {
    try {
      const data = await this.bridge.request('capture', { id: frame.id, purpose: 'sidebar-resize' })
      if (this.frame !== frame || typeof data !== 'string' || !data.startsWith('data:image/png;base64,')) return
      const image = doc.createElement('img')
      image.src = data
      await image.decode()
      if (this.frame !== frame) return
      const canvas = doc.createElement('canvas')
      canvas.setAttribute('aria-hidden', 'true')
      canvas.width = image.naturalWidth
      canvas.height = image.naturalHeight
      const context = canvas.getContext('2d')
      if (!context) return
      context.drawImage(image, 0, 0)
      frame.canvas = canvas
      this.schedule()
      // Only retire the live surface once its replacement has painted.
      this.win.requestAnimationFrame(() => this.win.requestAnimationFrame(() => {
        if (this.frame !== frame || !canvas.isConnected) return
        frame.painted = true
        this.schedule()
      }))
    } catch {
      // A closing or navigating tab may no longer have a frame to capture.
    }
  }
}
