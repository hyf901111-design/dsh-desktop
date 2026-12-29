import { townComputerChrome } from './town-computer-chrome'

export type TownComputerStop = { id: string; index: number } & (
  | { desk: string; view: unknown }
  | { lot: number; org?: string }
)

type Level = { stop: TownComputerStop; label: string; profile: string }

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
  let returning: Level | undefined
  let timer = 0

  function refresh() {
    const top = levels.at(-1)
    if (top) chrome.show(top.label, levels.length)
    else chrome.hide()
  }
  function cancel() {
    win.clearTimeout(timer)
    returning = undefined
    operation?.abort()
    operation = undefined
  }
  function reset() {
    cancel()
    levels.length = 0
    chrome.hide()
  }
  async function enter(stop: TownComputerStop, label: string, screen: DOMRect) {
    const owner = profile()
    if (!owner || operation) return false
    const task = (operation = new win.AbortController())
    try {
      return await chrome.enter(screen, async () => {
        if (owner !== profile() || !(await showHome(doc, task.signal)) || task.signal.aborted || owner !== profile())
          return false
        levels.push({ stop, label, profile: owner })
        refresh()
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
    returning = top
    timer = win.setTimeout(cancel, 30000)
    try {
      // Normal app navigation flushes notes, presentations and sheets first.
      await openTown(task.signal)
    } catch {
      if (operation === task) cancel()
    }
  }
  function resume(): TownComputerStop | undefined {
    if (!returning || returning !== levels.at(-1)) return
    if (returning.profile !== profile()) {
      reset()
      return
    }
    const { stop } = returning
    levels.pop()
    cancel()
    refresh()
    return stop
  }
  return {
    enter,
    resume,
    reset,
    dispose() {
      reset()
      chrome.dispose()
    },
  }
}
