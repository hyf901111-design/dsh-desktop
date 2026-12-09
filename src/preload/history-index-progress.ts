import type { IpcRenderer } from 'electron'

const channel = 'history:index-progress'
const placement = '[data-dsh-sidebar-root] [data-sidebar-add-workspace]'

export function mountHistoryIndexProgress(doc: Document, ipc: Pick<IpcRenderer, 'invoke' | 'on' | 'removeListener'>) {
  const ring = doc.createElement('span')
  ring.className = 'ework-history-index-progress'
  ring.tabIndex = 0
  ring.setAttribute('role', 'progressbar')
  ring.setAttribute('aria-valuemin', '0')
  ring.setAttribute('aria-valuemax', '100')
  let percentage: number | null = null
  let received = false, disposed = false

  const render = () => {
    const add = percentage === null ? null : doc.querySelector(placement)
    if (!add) { ring.remove(); return }
    const label = doc.documentElement.dataset.odysseyLocale === 'en'
      ? 'Indexing conversations' : '正在索引会话'
    const value = String(percentage)
    const description = label + ' ' + value + '%'
    if (ring.title !== description) {
      ring.title = description
      ring.setAttribute('aria-label', label)
      ring.setAttribute('aria-valuenow', value)
      ring.style.setProperty('--history-index-progress', value + '%')
    }
    if (ring.nextSibling !== add) add.before(ring)
  }
  const observer = new doc.defaultView!.MutationObserver(render)

  const update = (value: unknown) => {
    if (disposed) return
    const next = typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < 100 ? value : null
    if (next === percentage) return
    if (percentage === null) observer.observe(doc.documentElement, {
      childList: true, subtree: true, attributes: true, attributeFilter: ['data-odyssey-locale']
    })
    if (next === null) observer.disconnect()
    percentage = next
    render()
  }
  const listener = (_event: unknown, value: unknown) => {
    received = true
    update(value)
  }
  ipc.on(channel, listener)
  void ipc.invoke(channel).then(value => { if (!received) update(value) }).catch(() => {})
  return () => {
    disposed = true
    ipc.removeListener(channel, listener)
    observer.disconnect()
    ring.remove()
  }
}
