import { quotaGainLabel } from '../../shared/cyclops-reward'
import { workspaceColorScheme } from '../workspace-surface-host'
import frame from './frame.html?raw'
import { mountVoyage } from './nav.js'
import ScoreWorker from './worker.js?worker&inline'

type ChestRequest = (input: Record<string, unknown>) => Promise<unknown>

export function mountSirensTabs(doc: Document, request: ChestRequest) {
  const tabs = new Map<HTMLElement, () => void>()
  function attach(host: HTMLElement) {
    if (tabs.has(host)) return
    const shell = doc.createElement('section')
    const shadow = shell.attachShadow({ mode: 'open' })
    shadow.innerHTML = frame
    host.append(shell)
    const game = mountVoyage(shadow.querySelector<HTMLElement>('#game')!, {
      score: () => new ScoreWorker(),
      request: input => request({ ...input, game: 'sirens' }),
      gainLabel: quotaGainLabel,
      light: workspaceColorScheme(doc) === 'light'
    })
    const sync = () => game.visible(host.dataset.sirensPanel === 'active' && host.clientWidth > 0 && host.clientHeight > 0)
    const state = new MutationObserver(sync)
    state.observe(host, { attributes: true, attributeFilter: ['data-sirens-panel'] })
    const size = new ResizeObserver(sync)
    size.observe(host)
    sync()
    function remove() {
      tabs.delete(host)
      host.removeEventListener('odyssey:sirens-dispose', remove)
      state.disconnect()
      size.disconnect()
      game.dispose()
      shell.remove()
    }
    tabs.set(host, remove)
    host.addEventListener('odyssey:sirens-dispose', remove)
  }
  const mount = (event: Event) => {
    if (event.target instanceof HTMLElement && event.target.hasAttribute('data-sirens-panel')) attach(event.target)
  }
  doc.addEventListener('odyssey:sirens-mount', mount)
  doc.querySelectorAll<HTMLElement>('[data-sirens-panel]').forEach(attach)
  return () => {
    doc.removeEventListener('odyssey:sirens-mount', mount)
    for (const remove of tabs.values()) remove()
  }
}
