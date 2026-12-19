import { workspaceColorScheme } from '../workspace-surface-host'
import { mountIthaca } from './game.js'

type RecordState = { profile: string; data: string | null }
type Store = (update?: RecordState & { next: string }) => RecordState | null

/** A tab switch preserves a match. A profile switch starts from that player's save. */
export function mountIthacaTabs(doc: Document, record: Store) {
  const tabs = new Map<HTMLElement, () => void>()
  function attach(host: HTMLElement) {
    if (tabs.has(host)) return
    const shell = doc.createElement('section')
    host.append(shell)
    let state = record()
    const game = mountIthaca(shell.attachShadow({ mode: 'open' }), {
      read: () => state?.data ?? null,
      write(next) {
        if (!state) return false
        const saved = record({ ...state, next })
        if (!saved) return false
        state = saved
        return true
      },
    })
    function syncTheme() {
      const scheme = workspaceColorScheme(doc)
      if (shell.dataset.scheme !== scheme) shell.dataset.scheme = scheme
    }
    const themes = new MutationObserver(syncTheme)
    themes.observe(doc.documentElement, { attributes: true, attributeFilter: ['data-odyssey-theme', 'data-theme', 'class'] })
    themes.observe(doc.body, { attributes: true, attributeFilter: ['data-ds-dark-theme'] })
    syncTheme()
    const sync = () => game.visible(host.dataset.ithacaPanel === 'active' && host.clientWidth > 0 && host.clientHeight > 0)
    const visibility = new MutationObserver(sync)
    visibility.observe(host, { attributes: true, attributeFilter: ['data-ithaca-panel'] })
    const size = new ResizeObserver(sync)
    size.observe(host)
    sync()
    function changed() {
      if (record()?.profile === state?.profile) return
      remove()
      if (host.isConnected) attach(host)
    }
    function remove() {
      tabs.delete(host)
      visibility.disconnect()
      themes.disconnect()
      size.disconnect()
      host.removeEventListener('odyssey:ithaca-dispose', remove)
      doc.removeEventListener('sherlock:knowledge-account-changed', changed)
      game.dispose()
      shell.remove()
    }
    tabs.set(host, remove)
    host.addEventListener('odyssey:ithaca-dispose', remove)
    doc.addEventListener('sherlock:knowledge-account-changed', changed)
  }
  function mount(event: Event) {
    if (event.target instanceof HTMLElement && event.target.hasAttribute('data-ithaca-panel')) attach(event.target)
  }
  doc.addEventListener('odyssey:ithaca-mount', mount)
  doc.querySelectorAll<HTMLElement>('[data-ithaca-panel]').forEach(attach)
  return () => {
    doc.removeEventListener('odyssey:ithaca-mount', mount)
    for (const remove of tabs.values()) remove()
  }
}
