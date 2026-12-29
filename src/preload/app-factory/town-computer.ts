import { checkFlight, trimFlights } from './town-computer-film'
import type { ComputerFlight } from '../../../packages/digital-efund/src/computer-flight'
import { townComputerChrome } from './town-computer-chrome'

export type TownComputerStop = { id: string; index: number } & (
  | { desk: string; view: unknown }
  | { lot: number; org?: string; focused?: boolean }
)

type Level = { stop: TownComputerStop; label: string; profile: string; shot?: ComputerFlight }

// Go through the same save, selection and teardown path as a click on Home.
// The old scene is disposed during this call. No frame or client is parked.
function showHome(doc: Document, signal: AbortSignal) {
  const win = doc.defaultView!
  const rail = doc.querySelector('[data-dsh-sidebar-root]')
  if (!rail || signal.aborted) return Promise.resolve(false)
  return new Promise<boolean>((resolve) => {
    const observe = new win.MutationObserver(check)
    const timer = win.setTimeout(failed, 5500)
    function finish(ok: boolean) {
      observe.disconnect()
      win.clearTimeout(timer)
      signal.removeEventListener('abort', failed)
      doc.removeEventListener('sherlock:conversation-exit-failed', failed)
      resolve(ok)
    }
    function failed() {
      finish(false)
    }
    function check() {
      if (doc.body.dataset.workspaceSurface) return
      const home = doc.querySelector(
        '.pI_x6G_centerCol .wSkVaW_root[data-odyssey-page="home"]:not([data-ework-turn-session])',
      )
      if (home && !home.closest('[hidden],[data-odyssey-subagent-panel],[data-workspace-conversation-covered]'))
        finish(true)
    }
    observe.observe(doc.body, {
      subtree: true,
      attributes: true,
      childList: true,
      attributeFilter: [
        'data-odyssey-page',
        'data-ework-turn-session',
        'data-workspace-surface',
        'data-workspace-conversation-covered',
        'hidden',
      ],
    })
    doc.addEventListener('sherlock:conversation-exit-failed', failed)
    signal.addEventListener('abort', failed)
    if (rail.dispatchEvent(new win.CustomEvent('sherlock:sidebar-show-home', { bubbles: true, cancelable: true })))
      failed()
    else check()
  })
}

export function mountTownComputers(
  doc: Document,
  profile: () => string | null,
  openTown: (signal: AbortSignal) => Promise<void>,
) {
  const win = doc.defaultView!
  const levels: Level[] = []
  const chrome = townComputerChrome(doc, leave)
  let operation: AbortController | undefined
  let returning: { level: Level; claimed: boolean; flight: ReturnType<typeof chrome.pullBack> } | undefined
  let timer = 0

  function refresh(image?: HTMLImageElement) {
    const top = levels.at(-1)
    if (top) chrome.show(top.label, levels.length, top.shot, image)
    else chrome.hide()
  }
  function cancel() {
    win.clearTimeout(timer)
    returning = undefined
    chrome.clearFlight()
    operation?.abort()
    operation = undefined
  }
  function reset() {
    cancel()
    levels.length = 0
    chrome.hide()
  }
  async function enter(stop: TownComputerStop, label: string, screen: DOMRect, pictures?: ComputerFlight) {
    const owner = profile()
    if (!owner || operation) return false
    const task = (operation = new win.AbortController())
    try {
      const shot = checkFlight(win, pictures)
      return await chrome.enter(screen, shot, async image => {
        if (owner !== profile() || !(await showHome(doc, task.signal)) || task.signal.aborted || owner !== profile())
          return false
        levels.push({ stop, label, profile: owner, shot })
        trimFlights(levels)
        refresh(image)
        return true
      })
    } finally {
      if (operation === task) operation = undefined
    }
  }
  async function leave() {
    const top = levels.at(-1)
    if (!top || operation) return
    if (top.profile !== profile()) return reset()
    const task = (operation = new win.AbortController())
    returning = { level: top, claimed: false, flight: chrome.pullBack() }
    timer = win.setTimeout(cancel, 15000)
    try {
      // Normal app navigation flushes notes, presentations and sheets first.
      await openTown(task.signal)
    } catch {
      if (operation === task) cancel()
    }
  }
  // Only a fresh mount initiated by Exit may claim the bookmark. A normal
  // launch from Home, even inside a computer, always opens the town map.
  function takeReturn() {
    const trip = returning
    if (!trip || trip.claimed || trip.level !== levels.at(-1)) return
    if (trip.level.profile !== profile()) {
      reset()
      return
    }
    trip.claimed = true
    return {
      stop: trip.level.stop,
      mount(scene: HTMLIFrameElement) {
        if (returning !== trip) return
        levels.pop()
        refresh()
        trip.flight.mount(scene)
      },
      presented(scene: HTMLIFrameElement) {
        if (returning !== trip) return
        win.clearTimeout(timer)
        returning = undefined
        operation = undefined
        trip.flight.present(scene)
      },
      cancel() {
        if (returning === trip) cancel()
      },
    }
  }
  return {
    enter,
    takeReturn,
    reset,
    dispose() {
      reset()
      chrome.dispose()
    },
  }
}
