import type {GuideSlot} from '../shared/command-guide'
import type { SceneInterruption, ScenePart, ScenePulse } from '../shared/command-live'
import type { ClientTarget } from '../shared/command-navigation'
import type { WorkspaceSurfaceHost } from './workspace-surface-host'

// Work on the trusted application shell. Never enter an embedded web page,
// an editor frame or a user's document. Only change *kinds* leave the window.
const results =
  '.st-list,.ig-list,.knowledge-file-list,#ew-app-welcome-recent,.srb-session-search-results,#odyssey-explore-usage'
const controls = '.st-center,.ig-tabs,.ig-search,[data-knowledge-section],.knowledge-search,.odyssey-explore-tabs'
const layout =
  '[data-odyssey-panel-entry],[data-sidebar-session-view],[data-odyssey-panel-tab-id],[data-odyssey-resident-files-tab],[data-odyssey-resident-conversation-tab],[data-sidebar-home]'
const layer = 'dialog[open],.VOzbGW_overlay,[aria-modal=true]:not(dialog),.st-detail,.ig-connection-form'
const within = (node: Element, selector: string) => node.matches(selector) || !!node.querySelector(selector)
const bodyKeys = ['data-workspace-surface', 'data-workspace-welcome-app', 'data-session-workspace-switch']

function modalAllowed(node: Element, action?: ClientTarget) {
  if (!action || typeof action === 'string') return false
  if (action.kind === 'explore') return !!node.closest('dialog[data-explore-menu]')
  if (action.kind === 'settings') return !!node.closest('.VOzbGW_overlay')
  return action.kind === 'search' && !!node.closest('dialog.srb-session-search')
}

// Observe continuously only while Siren is listening or executing. Inspect
// records, not just the end state: a dialog can open AND close before a
// single animation frame. Coalesce ordinary redraws; never delay a brake.
export function watchCommandScene(
  doc: Document,
  host: Pick<WorkspaceSurfaceHost, 'current'>,
  send: (pulse: ScenePulse) => void,
  brake: () => void,
  targets?:()=>GuideSlot[],
  references?:()=>()=>void,
) {
  const win = doc.defaultView!
  const releaseReferences=references?.()
  let serial = 0
  let previous=''
  let timer: number | undefined
  let owner = host.current()
  let author: { action: ClientTarget } | undefined
  const pending = new Set<ScenePart>()
  const publish = (interrupt?: SceneInterruption) => {
    win.clearTimeout(timer)
    timer = undefined
    if (!pending.size) return
    const changed = [...pending]
    pending.clear()
    if (interrupt) brake()
    let inventory: GuideSlot[] | undefined
    if (interrupt) previous = ''
    else if (targets && changed.some((part) => part !== 'results')) {
      // Title and body edits never trigger a separate inventory channel.
      // Only stable catalog IDs may be sent, and only when they change.
      const slots = targets()
      const key = JSON.stringify(slots)
      if (previous !== key) {
        previous = key
        inventory = slots
      }
    }
    send({
      serial: ++serial,
      changed,
      ...(inventory ? { targets: inventory } : {}),
      ...(interrupt ? { interrupt } : {}),
    })
  }
  function queue() {
    if (pending.size && timer === undefined) timer = win.setTimeout(publish, 32)
  }
  function changed(records: MutationRecord[]) {
    let interrupt: SceneInterruption | undefined
    const action = author?.action
    const now = host.current()
    let route = owner !== now
    owner = now
    function cover(node: Element) {
      pending.add('modal')
      if (!modalAllowed(node, action)) interrupt = 'obscured'
    }
    for (const record of records) {
      const node = record.target instanceof win.Element ? record.target : record.target.parentElement
      if (!node) continue
      const name = record.attributeName
      if (node === doc.body && name && bodyKeys.includes(name) && record.oldValue !== node.getAttribute(name))
        route = true
      if (name === 'open' && node.matches('dialog')) {
        if (
          node.hasAttribute('open') ||
          (record.oldValue !== null && (!action || !node.matches('[data-explore-menu],.srb-session-search')))
        )
          cover(node)
        else pending.add('modal')
      }
      if (
        name === 'aria-modal' &&
        !node.matches('dialog') &&
        (node.getAttribute(name) === 'true' || record.oldValue === 'true')
      )
        cover(node)
      if (
        name === 'class' &&
        node.matches('.VOzbGW_overlay') !== !!record.oldValue?.split(/\s+/u).includes('VOzbGW_overlay') &&
        (node.matches('.VOzbGW_overlay') || !action)
      )
        cover(node)
      if (record.type === 'childList') {
        for (const child of record.addedNodes) {
          if (!(child instanceof win.Element) || child.hasAttribute('data-siren-pointer')) continue
          if (child.matches(layer)) cover(child)
          for (const top of child.querySelectorAll(layer)) cover(top)
          if (!pending.has('results') && within(child, results)) pending.add('results')
          if (!pending.has('controls') && within(child, controls)) pending.add('controls')
          if (!pending.has('layout') && within(child, layout)) pending.add('layout')
        }
        for (const child of record.removedNodes) {
          if (!(child instanceof win.Element)) continue
          if (within(child, layer)) {
            pending.add('modal')
            if (!action) interrupt = 'obscured'
          }
          if (!pending.has('results') && within(child, results)) pending.add('results')
          if (!pending.has('controls') && within(child, controls)) pending.add('controls')
          if (!pending.has('layout') && within(child, layout)) pending.add('layout')
        }
      }
      if (!pending.has('results') && node.closest(results)) pending.add('results')
      if (!pending.has('controls') && node.closest(controls)) pending.add('controls')
      if (!pending.has('layout') && node.closest(layout)) pending.add('layout')
    }
    if (route) {
      pending.add('page')
      if (!action) interrupt ??= 'moved'
    }
    if (interrupt) publish(interrupt)
    else queue()
  }
  const observer = new win.MutationObserver(changed)
  observer.observe(doc.documentElement, {
    childList: true,
    subtree: true,
    attributeOldValue: true,
    attributes: true,
    characterData: true,
    attributeFilter: [
      ...bodyKeys,
      'open',
      'class',
      'hidden',
      'aria-modal',
      'aria-expanded',
      'aria-selected',
      'aria-current',
      'aria-busy',
      'aria-pressed',
      'disabled',
      'data-state',
      'data-enabled',
      'data-task-type',
    ],
  })
  function resized(){pending.add('layout');queue()}
  win.addEventListener('resize',resized)
  pending.add('page')
  publish()
  const flush = () => changed(observer.takeRecords())
  return {
    // A purposeful navigation owns only its own transition. Draining
    // beforehand keeps an older popup out of the new command's allowance.
    navigation(action: ClientTarget) {
      flush()
      const entry = (author = { action })
      return () => {
        if (author !== entry) return
        flush()
        author = undefined
        publish()
      }
    },
    flush,
    dispose() {
      releaseReferences?.()
      win.removeEventListener('resize',resized)
      observer.disconnect()
      win.clearTimeout(timer)
      pending.clear()
      author = undefined
    },
  }
}

// A view may commit synchronously, in a later render, or never. Wait for
// actual mutations of its controls; don't issue the change again or force
// a layout on every timer tick. The last read covers property-only updates.
export function nextControlRender(root: Element, deadline: number, signal: AbortSignal) {
  signal.throwIfAborted()
  const win = root.ownerDocument.defaultView!
  return new Promise<void>((resolve, reject) => {
    const observer = new win.MutationObserver(finish)
    const timer = win.setTimeout(finish, Math.max(0, deadline - Date.now()))
    function finish() {
      observer.disconnect()
      win.clearTimeout(timer)
      signal.removeEventListener('abort', finish)
      if (signal.aborted) reject(signal.reason)
      else resolve()
    }
    signal.addEventListener('abort', finish, { once: true })
    observer.observe(root, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['disabled', 'hidden', 'aria-selected', 'aria-current', 'aria-busy', 'value', 'selected', 'data-odyssey-theme', 'data-ds-dark-theme','data-theme'],
    })
  })
}
