import { Notification } from 'electron'

// Electron's native notification can outlive the JS event delegate. Keep a
// bounded set alive so a click from Notification Center can still find it.
export class DesktopNotifications {
  private readonly active = new Set<Notification>()

  show(title: string, body: string, open?: () => void | Promise<void>) {
    let notification: Notification | undefined
    try {
      if (!Notification.isSupported()) return
      const item = notification = new Notification({ title, body })
      item.once('click', () => {
        if (!this.active.delete(item) || !open) return
        void Promise.resolve().then(open).catch(error => {
          console.warn('[desktop-notification] unable to open notification', error)
        })
      })
      item.on('close', event => {
        // On Windows a banner may time out while its Action Center entry remains clickable.
        if (event?.reason !== 'timedOut') this.active.delete(item)
      })
      item.once('failed', (_event, error) => {
        if (this.active.delete(item)) console.warn('[desktop-notification] native delivery failed', error)
      })
      this.active.add(item)
      if (this.active.size > 128) this.dismiss(this.active.values().next().value!)
      item.show()
    } catch (error) {
      if (notification) this.active.delete(notification)
      console.warn('[desktop-notification] unable to show notification', error)
    }
  }

  clear() {
    for (const item of this.active) this.dismiss(item)
  }

  private dismiss(item: Notification) {
    this.active.delete(item)
    try { item.close() }
    catch (error) { console.warn('[desktop-notification] unable to dismiss notification', error) }
  }
}
