// Only the trusted installed application bootstraps this capability. The
// 3D page can request a fixed office action, never an arbitrary URL or token.
export type DesktopOffice = {
  request(data: object): Promise<{ status: number; body: any }>
  remember?(target: string, text: string, members?: string[]): void
  onPane(ready: (port: MessagePort) => void): void
  showPane(): void
}
declare global {
  interface Window {
    digitalOffice?: DesktopOffice
    officeConversation?: { onOffice(ready: (port: MessagePort) => void): void }
  }
}
export const desktop = window.digitalOffice
