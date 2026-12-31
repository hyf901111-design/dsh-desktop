import type { Stop } from './computer'
import type { ComputerFlight } from './computer-flight'
import type { GroupStatus } from '../../../src/shared/digital-office'

// Only the trusted installed application bootstraps this capability. The
// 3D page can request a fixed office action, never an arbitrary URL or token.
export type DesktopOffice = {
  screenScale?: number
  returning?: 'office' | 'home'
  returnStop?: Promise<Stop | undefined>
  deskGesture?(event: MouseEvent, desk: string | null): boolean
  computer?(event: MouseEvent, stop: object, ratio: number): ((shot?: ComputerFlight) => void) | undefined
  openPeer?(press: MouseEvent | KeyboardEvent, scenePeer?: string): void
  library?(index: number): void
  projection?: import('./projection-link').ProjectionLink
  request(data: object): Promise<{ status: number; body: any }>
  remember?(target: string, text: string, members?: string[]): void
  groupStatus?(status: GroupStatus): void
  rememberNote?(note: import('./feedback').MeetingDraft): void
  showPane(): void
}
declare global {
  interface Window {
    digitalOffice?: DesktopOffice
  }
}
export const desktop = window.digitalOffice

// Shrink only the drawing buffers. Camera framing, input and layout still
// use the full logical viewport, even several monitors deep.
export function scenePixelRatio() {
  const dpr = window.devicePixelRatio || 1
  return Math.min(dpr, Math.max(1, dpr * (desktop?.screenScale ?? 1)))
}

// In a sandbox, the IPC for a user action can arrive just before the host's
// frame focus event. Do not ask an inactive document to take focus itself.
export function focusControl(element: HTMLElement | null) {
  if (!element) return
  const apply = () => element.focus({ preventScroll: true })
  if (!desktop || document.hasFocus()) return apply()
  const ready = () => {
    if (element.isConnected && document.hasFocus() && document.activeElement === document.body) apply()
  }
  window.addEventListener('focus', ready, { once: true })
  window.setTimeout(() => window.removeEventListener('focus', ready), 250)
}
