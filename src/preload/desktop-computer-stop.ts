import { desktopComputerActivityChannel, desktopComputerStateChannel, windowsComputerStopAccelerator } from '../shared/desktop-menu'

type DesktopComputerIpc = {
  invoke(channel: string, ...args: unknown[]): Promise<unknown>
  on(channel: string, listener: (event: unknown, active: boolean) => void): unknown
  removeListener(channel: string, listener: (event: unknown, active: boolean) => void): unknown
}

export function mountDesktopComputerStop(doc: Document, ipc: DesktopComputerIpc, locale: 'en' | 'zh'): () => void {
  const stop = doc.createElement('button')
  stop.type = 'button'
  stop.hidden = true
  stop.dataset.eworkDesktopControlStop = ''
  stop.textContent = locale === 'zh' ? '停止电脑控制' : 'Stop Desktop Control'
  const shortcut = windowsComputerStopAccelerator.replace('CommandOrControl', 'Control')
  stop.title = `${stop.textContent} (${shortcut.replace('Control', 'Ctrl')})`
  stop.setAttribute('aria-keyshortcuts', shortcut)
  stop.addEventListener('click', event => {
    if (event.isTrusted) {
      void ipc.invoke('desktop-menu:execute', 'stop-computer-use').catch(error => console.error('[desktop] Unable to stop desktop control', error))
    }
  })
  doc.body.append(stop)

  let receivedActivity = false
  const receive = (_event: unknown, active: boolean) => {
    receivedActivity = true
    stop.hidden = active !== true
  }
  ipc.on(desktopComputerActivityChannel, receive)
  void ipc.invoke(desktopComputerStateChannel).then(active => {
    if (!receivedActivity && stop.isConnected) stop.hidden = active !== true
  }).catch(() => {})
  return () => {
    ipc.removeListener(desktopComputerActivityChannel, receive)
    stop.remove()
  }
}
