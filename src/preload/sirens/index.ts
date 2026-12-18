import { chestMarkup, mountChest, type ChestRequest } from '../cyclops/chest'
import chestCss from '../cyclops/chest.css?raw'
import plates from './prologue.png?inline'
import { workspaceColorScheme } from '../workspace-surface-host'
import frame from './frame.html?raw'
import { mountVoyage } from './nav.js'
import ScoreWorker from './worker.js?worker&inline'

type AccountRequest = (input: Record<string, unknown>) => ReturnType<ChestRequest>
const chimes = { sealOne: 1, sealTwo: 2, sealThree: 3, treasure: 4 }

export function mountSirensTabs(doc: Document, request: AccountRequest) {
  const tabs = new Map<HTMLElement, () => void>()
  function attach(host: HTMLElement) {
    if (tabs.has(host)) return
    const shell = doc.createElement('section')
    const shadow = shell.attachShadow({ mode: 'open' })
    shadow.innerHTML = frame + '<style>' + chestCss + '</style>'
    const panel = shadow.querySelector('aside')!
    panel.insertAdjacentHTML('beforeend', chestMarkup)
    const button = panel.querySelector('button')!
    button.id = 'chest'
    button.setAttribute('aria-label', 'Open the island chest')
    host.append(shell)
    const account: AccountRequest = input => request({ ...input, game: 'sirens' })
    const game = mountVoyage(shadow.querySelector<HTMLElement>('#game')!, {
      score: () => new ScoreWorker(),
      plates,
      request: account,
      makeChest({ sound, reduce }) {
        const chest = mountChest(panel.querySelector<HTMLElement>('.loot')!, account, cue => sound(chimes[cue]), reduce)
        // Give the crew a moment to make landfall. Check the run in parallel.
        let elapsed = -1
        return {
          setDark: chest.setDark,
          reset() {
            elapsed = -1
            panel.hidden = true
            chest.reset()
          },
          begin(claim) {
            elapsed = 0
            chest.win({ win: claim })
          },
          advance(dt) {
            if (elapsed < 0) return
            elapsed += dt
            if (elapsed >= 1.15) {
              elapsed = -1
              panel.hidden = false
            }
          }
        }
      }
    })
    const syncTheme = () => game.setLight(workspaceColorScheme(doc) === 'light')
    const themes = new MutationObserver(syncTheme)
    themes.observe(doc.documentElement, { attributes: true, attributeFilter: ['data-odyssey-theme', 'data-theme', 'class'] })
    themes.observe(doc.body, { attributes: true, attributeFilter: ['data-ds-dark-theme'] })
    syncTheme()
    const sync = () => game.visible(host.dataset.sirensPanel === 'active' && host.clientWidth > 0 && host.clientHeight > 0)
    const state = new MutationObserver(sync)
    state.observe(host, { attributes: true, attributeFilter: ['data-sirens-panel'] })
    const size = new ResizeObserver(sync)
    size.observe(host)
    sync()
    function remove() {
      tabs.delete(host)
      host.removeEventListener('odyssey:sirens-dispose', remove)
      themes.disconnect()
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
