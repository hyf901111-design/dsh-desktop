import { checkFlight, rememberFrame, trimFlights } from './town-computer-film'
import type { ComputerFlight } from '../../../packages/digital-efund/src/computer-flight'
import type { OfficePages } from '../../shared/digital-office'
import { townComputerChrome } from './town-computer-chrome'
import { enterComputerSidebar } from './office-sidebar'

export type TownComputerStop = { id: string; index: number } & (
  | { desk: string; view: unknown }
  | { lot: number; org?: string; focused?: boolean; studioAgent?: string }
)

type Level = {
  stop: TownComputerStop
  label: string
  profile: string
  pages: OfficePages
  shot?: ComputerFlight
  frame: ReturnType<typeof rememberFrame>
  parentSidebar?: boolean
}
type Transfer = { host: HTMLElement; frame: HTMLIFrameElement }

// Preserve the browsing context across adjacent visits, never its document.
// On older engines a normal frame replacement is still correct.
function moveFrame(parent: HTMLElement, frame: HTMLIFrameElement) {
  const target = parent as HTMLElement & { moveBefore?(node: Node, before: Node | null): void }
  if (!target.moveBefore || !frame.isConnected || !parent.isConnected) return false
  try {
    target.moveBefore(frame, parent.firstChild)
    return true
  } catch {
    return false
  }
}

// Go through the same save, selection and teardown path as a click on Home.
// The old scene is disposed during this call, including its message port.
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
  onReturn?: (parentSidebar: boolean | undefined) => void,
) {
  const win = doc.defaultView!
  const levels: Level[] = []
  const chrome = townComputerChrome(doc, leave, () => !!returning)
  let operation: AbortController | undefined
  let entering: string | undefined
  let vacant: (Transfer & { owner: string; ready: boolean; timer: number }) | undefined
  let returning: { level: Level; claimed: boolean; destination: 'map' | 'parent'; flight?: ReturnType<typeof chrome.pullBack>; transfer?: Transfer } | undefined
  let timer = 0

  function refresh(image?: HTMLCanvasElement) {
    const top = levels.at(-1)
    if (top) chrome.show(top.label, levels.length, top.shot, image)
    else chrome.hide()
  }
  function cancel() {
    entering = undefined
    clearVacant()
    win.clearTimeout(timer)
    returning?.transfer?.host.remove()
    returning = undefined
    chrome.clearFlight()
    operation?.abort()
    operation = undefined
  }
  function clearVacant() {
    if (!vacant) return
    win.clearTimeout(vacant.timer)
    vacant.host.remove()
    vacant = undefined
  }
  // Chromium can retain a detached renderer for several seconds. On quick
  // re-entry reuse one empty sandbox, instead of overlapping two renderers.
  // Only a completed, blank navigation is eligible. The next document always
  // gets a fresh nonce, port and state, including on a direct return.
  function takeVacant() {
    const slot = vacant
    if (!slot) return
    if (!slot.ready || !slot.frame.isConnected || slot.owner !== profile() || slot.frame.srcdoc !== '') {
      clearVacant()
      return
    }
    win.clearTimeout(slot.timer)
    vacant = undefined
    return {
      frame: slot.frame,
      release: () => slot.host.remove(),
      attach(parent: HTMLElement) {
        const moved = moveFrame(parent, slot.frame)
        slot.host.remove()
        return moved
      },
    }
  }
  function handoff(frame: HTMLIFrameElement) {
    const trip = returning
    const owner = profile()
    if (!owner || (trip ? trip.claimed || trip.transfer || trip.level.profile !== owner : entering !== owner)) return false
    const host = doc.createElement('div')
    host.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:-1'
    if (!trip) host.hidden = true
    doc.body.append(host)
    if (!moveFrame(host, frame)) {
      host.remove()
      return false
    }
    if (trip) trip.transfer = { host, frame }
    else {
      clearVacant()
      const slot = { host, frame, owner, ready: false, timer: win.setTimeout(clearVacant, 3500) }
      vacant = slot
      delete frame.dataset.digitalOffice
      frame.removeAttribute('title')
      frame.addEventListener('load', () => { slot.ready = true }, { once: true })
      frame.srcdoc = ''
    }
    return true
  }
  function reset() {
    cancel()
    levels.length = 0
    chrome.hide()
  }
  async function enter(stop: TownComputerStop, label: string, screen: DOMRect, pages: OfficePages, pictures?: ComputerFlight) {
    const owner = profile()
    if (!owner || operation) return false
    const task = (operation = new win.AbortController())
    try {
      const shot = checkFlight(win, pictures)
      const frame = rememberFrame(win, screen)
      return await chrome.enter(screen, shot, async image => {
        entering = owner
        if (owner !== profile() || !(await showHome(doc, task.signal)) || task.signal.aborted || owner !== profile())
          return false
        const parentSidebar = enterComputerSidebar(doc)
        levels.push({ stop, label, profile: owner, pages, shot, frame, parentSidebar })
        trimFlights(levels)
        refresh(image)
        return true
      })
    } finally {
      if (operation === task) {
        entering = undefined
        operation = undefined
      }
    }
  }
  async function leave(destination: 'map' | 'parent') {
    const top = levels.at(-1)
    if (!top || operation) return
    if (top.profile !== profile()) return reset()
    const task = (operation = new win.AbortController())
    // A direct map visit must not replay a desk flight or send a restore
    // message. Keep the whole stack intact until the new scene commits.
    returning = { level: top, claimed: false, destination,
      flight: destination === 'parent' ? chrome.pullBack(top.frame) : undefined }
    timer = win.setTimeout(cancel, 15000)
    try {
      if (returning.flight?.firstPaint) await returning.flight.firstPaint
      if (task.signal.aborted) return
      if (top.profile !== profile()) return reset()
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
      leavingOffice: trip.destination === 'map' && levels.some(level => 'desk' in level.stop),
      previous: trip.transfer?.frame,
      covered: !!trip.flight?.covered,
      reattach(parent: HTMLElement, frame: HTMLIFrameElement) {
        if (returning !== trip || trip.transfer?.frame !== frame) return false
        const moved = moveFrame(parent, frame)
        trip.transfer.host.remove()
        trip.transfer = undefined
        return moved
      },
      stop: trip.destination === 'map' ? undefined : 'desk' in trip.level.stop
        ? { ...trip.level.stop, park: trip.level.shot?.park }
        : trip.level.stop,
      mount(scene: HTMLIFrameElement) {
        if (returning !== trip) return
        // The mounted scene has its own first-paint deadline after load.
        // Allow that deadline to finish before the navigation watchdog.
        win.clearTimeout(timer)
        timer = win.setTimeout(cancel, 35000)
        const home = trip.destination === 'map'
        const restore = home ? levels[0] : trip.level
        levels.length = home ? 0 : levels.length - 1
        onReturn?.(restore?.parentSidebar)
        refresh()
        trip.flight?.mount(scene)
      },
      presented(scene: HTMLIFrameElement) {
        if (returning !== trip) return
        win.clearTimeout(timer)
        returning = undefined
        operation = undefined
        trip.flight?.present(scene)
      },
      cancel() {
        if (returning === trip) cancel()
      },
    }
  }
  return {
    // The replacement sandbox is created before mount() pops its level.
    get sceneScale() {
      const popping = returning?.claimed && returning.level === levels.at(-1)
      if (popping && returning?.destination === 'map') return 1
      return chrome.scale(levels.length - (popping ? 1 : 0))
    },
    get enteringComputer() { return !!entering },
    // Each visit has a new sandbox document and port. Popping the last
    // level releases the shared copy of the installed source.
    get installedPages() {
      const first = levels[0]
      return first && first.profile === profile() ? first.pages : undefined
    },
    enter,
    handoff,
    takeVacant,
    takeReturn,
    reset,
    dispose() {
      reset()
      chrome.dispose()
    },
  }
}
