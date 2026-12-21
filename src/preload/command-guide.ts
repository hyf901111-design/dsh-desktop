import { guideReferences, type Anchor } from './command-referent'
import { actionFor, commandCandidates } from './command-numbers'
import { guideNames, knownGuide, type GuideArea, type GuideSlot } from '../shared/command-guide'

// Restrict point-only tools to their first-party toolbar. A row,
// webview or document cannot nominate itself with a matching label.
const toolbars = {
  'scheduled.create': '.st-center button.st-new',
  'integrations.add': '.ig-root .ig-heading button.ig-add-trigger[data-action=add]',
  'integrations.market.plugins': '.ig-root:has(.ig-tabs [data-tab="plugins"][aria-selected=true]) .ig-heading button[data-action=market]',
  'integrations.market.skills': '.ig-root:has(.ig-tabs [data-tab="skills"][aria-selected=true]) .ig-heading button[data-action=market]',
  'integrations.market.apps': '.ig-root:has(.ig-tabs [data-tab="apps"][aria-selected=true]) .ig-heading button[data-action=market]',
  'integrations.market.mcp': '.ig-root:has(.ig-tabs [data-tab="mcp"][aria-selected=true]) .ig-heading button[data-action=market]',
  'knowledge.filter': '.knowledge-workspace .knowledge-file-list .knowledge-toolbar > button.knowledge-filter-trigger',
  'knowledge.add': '.knowledge-workspace .knowledge-file-list .knowledge-toolbar > button.knowledge-primary',
  'knowledge.next': '.knowledge-workspace .knowledge-file-list button.knowledge-pagination-step[aria-label="下一页"]',
  'knowledge.previous': '.knowledge-workspace .knowledge-file-list button.knowledge-pagination-step[aria-label="上一页"]',
} as const
const selectors = [
  ...Object.values(toolbars),
  commandCandidates,
  'button[data-workspace-new-session]',
  '.ew-app-welcome :is(button[data-workspace-app-create],button[data-workspace-app-import])',
  '[data-dsh-sidebar-root] button.odyssey-quick-command',
  '.st-center :is([role=tab][data-filter],.st-type-filter select,.st-search input)',
  '.ig-root :is(.ig-tabs [role=tab][data-tab],.ig-search input[name=query])',
  '.knowledge-workspace :is(button[data-knowledge-section],.knowledge-file-list .knowledge-search input)',
].join(',')


function identify(node: HTMLElement): GuideSlot | undefined {
  const data = node.dataset
  // User-named items are not controls for this channel.
  if (data.sessionResult !== undefined || data.workspaceAppProject !== undefined || data.recentKey !== undefined) return
  const rail = !!node.closest('[data-dsh-sidebar-root]')
  const area: GuideArea = node.closest('dialog')
    ? 'dialog'
    : rail
      ? 'rail'
      : node.closest('[data-home-app-shortcuts]')
        ? 'home'
        : node.closest('.t8lSSG_panel,[data-odyssey-panel-entry]')
          ? 'right'
          : 'center'
  const target = actionFor(node)
  let name: string | undefined
  if (typeof target === 'string') name = target
  else if (target?.kind === 'choice') name = target.change.field + '.' + target.change.value
  else if (target?.kind === 'panel') name = target.panel
  else if (target?.kind === 'tab') name = 'tab.' + target.tab
  else if (target?.kind === 'explore') name = rail ? 'explore' : 'explore.' + target.page
  else if (target?.kind === 'factory') name = target.page
  else if (target) name = target.kind
  else if (node.matches('.odyssey-quick-command')) name = 'siren'
  else if (data.workspaceNewSession !== undefined) name = 'new'
  else if (data.workspaceAppCreate !== undefined) name = 'create'
  else if (data.workspaceAppImport !== undefined) name = 'import'
  else if (node.matches('input')) name = 'query'
  else if (node.matches('select')) name = 'type'
  else if (data.filter) name = 'status.' + data.filter
  else if (data.tab) name = 'category.' + data.tab
  else if (data.knowledgeSection) name = 'library.' + data.knowledgeSection
  if (!name && area === 'center') name = Object.keys(toolbars).find((key) => node.matches(toolbars[key as keyof typeof toolbars]))
  if (name && knownGuide(name)) return { name, area }
}

function rectOf(node: HTMLElement) {
  if (
    !node.isConnected ||
    node.closest(':disabled,[hidden],[inert],[aria-disabled=true],[aria-hidden=true]') ||
    !node.checkVisibility({ opacityProperty: true, visibilityProperty: true })
  )
    return
  const rect = node.getBoundingClientRect()
  const hit = node.ownerDocument.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)
  if (rect.width >= 10 && rect.height >= 10 && hit && node.contains(hit)) return rect
}

const same = (a: GuideSlot, b?: GuideSlot) => a.name === b?.name && a.area === b.area

// Anchor a passive callout to a real, visible control. Never focus it,
// scroll it into view, capture input, dispatch a click or replace a
// vanished object with another copy in a different part of the window.
export function commandGuide(doc: Document, owner: () => unknown) {
  const win = doc.defaultView!
  let clear = () => {}
  const references = guideReferences(doc, owner, (el) => {
    const node = el.closest<HTMLElement>(selectors)
    const slot = node && identify(node)
    if (node && slot) return { node, slot }
  })
  function inspect() {
    if (doc.querySelector('.VOzbGW_overlay,dialog[open]:not(.srb-session-search,[data-explore-menu])')) return []
    const root = doc.querySelector('dialog[open]') ?? doc
    const entries: Anchor[] = []
    for (const node of root.querySelectorAll<HTMLElement>(selectors)) {
      const slot = identify(node)
      if (slot && rectOf(node)) entries.push({ node, slot })
      if (entries.length >= 80) return []
    }
    return entries
  }
  function mark(node:HTMLElement,label:string,valid:()=>boolean) {
    clear()
    const expected = owner()
    const layer = doc.createElement('div')
    layer.dataset.sirenGuide = ''
    layer.setAttribute('aria-hidden', 'true')
    layer.inert = true
    layer.popover = 'manual'
    layer.style.cssText =
      'position:fixed;inset:0;margin:0;padding:0;border:0;background:transparent;width:100%;height:100%;z-index:2147483647;pointer-events:none;overflow:hidden;user-select:none'
    const halo = doc.createElement('div'),
      tag = doc.createElement('div')
    halo.style.cssText =
      'position:absolute;box-sizing:border-box;border:3px solid #4897ff;border-radius:12px;box-shadow:0 0 0 1px #fff,0 2px 10px #153d8352;pointer-events:none'
    tag.style.cssText =
      'position:absolute;box-sizing:border-box;max-width:calc(100vw - 16px);padding:6px 10px;border-radius:7px;color:white;background:#1253b4;font:600 13px/1.35 system-ui;box-shadow:0 2px 10px #1018293d;white-space:nowrap;pointer-events:none'
    tag.textContent = label
    layer.append(halo, tag)
    const hide = () => {
      win.clearTimeout(timer)
      if (frame !== undefined) win.cancelAnimationFrame(frame)
      for (const event of events) win.removeEventListener(event, hide, true)
      layer.remove()
      if (clear === hide) clear = () => {}
    }
    const events = ['pointerdown', 'wheel', 'keydown', 'pagehide', 'blur']
    let timer: number | undefined, frame: number | undefined
    // Floating labels must not cover adjacent controls. Sample only the
    // four small placement regions, never walk a potentially huge editor.
    const occupied =
      'button,input,textarea,select,a[href],[role=button],[role=tab],[role=menuitem],[contenteditable=true]'
    let lastGeometry = ''
    let checkAfter = 0
    function position() {
      if (!layer.isConnected || expected !== owner() || !valid())
        return false
      const rect = rectOf(node)
      if (!rect) return false
      const x = Math.max(2, rect.left - 5),
        y = Math.max(2, rect.top - 5)
      const edge = Math.min(win.innerWidth - 2, rect.right + 5),
        bottom = Math.min(win.innerHeight - 2, rect.bottom + 5)
      const width = tag.offsetWidth,
        height = tag.offsetHeight
      const geometry = [x, y, edge, bottom, width, height, win.innerWidth, win.innerHeight].join('/')
      const now = win.performance.now()
      if (geometry === lastGeometry && now < checkAfter) return true
      lastGeometry = geometry
      checkAfter = now + 220
      const midX = Math.max(8, Math.min((x + edge - width) / 2, win.innerWidth - width - 8))
      const midY = Math.max(8, Math.min((y + bottom - height) / 2, win.innerHeight - height - 8))
      const places: [number, number][] = [
        [midX, bottom + 8],
        [midX, y - height - 8],
        [edge + 8, midY],
        [x - width - 8, midY],
      ]
      const spot = places.find(([tx, ty]) => {
        if (tx < 4 || ty < 4 || tx + width > win.innerWidth - 4 || ty + height > win.innerHeight - 4) return false
        for (let i = 0; i <= 5; i++) {
          for (const j of [1, height / 2, height - 1]) {
            if (doc.elementFromPoint(tx + 1 + ((width - 2) * i) / 5, ty + j)?.closest(occupied)) return false
          }
        }
        return true
      })
      Object.assign(halo.style, { left: x + 'px', top: y + 'px', width: edge - x + 'px', height: bottom - y + 'px' })
      // The ring, spoken answer and client status still identify the
      // target on a dense toolbar with no free room for a second label.
      tag.style.visibility = spot ? 'visible' : 'hidden'
      if (spot) Object.assign(tag.style, { left: spot[0] + 'px', top: spot[1] + 'px' })
      return true
    }
    const loop = () => {
      if (!position()) {
        hide()
        return
      }
      frame = win.requestAnimationFrame(loop)
    }
    doc.body.append(layer)
    try {
      layer.showPopover?.()
      if (!position()) {
        hide()
        return false
      }
      if (!win.matchMedia('(prefers-reduced-motion: reduce)').matches)
        halo.animate(
          [
            { transform: 'scale(1.12)', opacity: 0.3 },
            { transform: 'scale(1)', opacity: 1 },
          ],
          { duration: 165, easing: 'ease-out' },
        )
      for (const event of events) win.addEventListener(event, hide, true)
      clear = hide
      frame = win.requestAnimationFrame(loop)
      timer = win.setTimeout(hide, 5500)
      return true
    } catch {
      hide()
      return false
    }
  }
  function indicate(entries: Anchor[], index: number) {
    const target = entries[index]
    if (!target) return
    const fresh = inspect().filter((entry) => same(entry.slot, target.slot))
    if (fresh.length !== 1 || fresh[0]!.node !== target.node) return
    if (mark(target.node,guideNames[target.slot.name],()=>target.node.matches(selectors)&&same(target.slot,identify(target.node)))) { references.mark(target);return target.slot }
  }
  function indicateRow(control: { node: HTMLElement; label: string; valid: () => boolean }) {
    references.forget()
    return mark(control.node, control.label, control.valid)
  }
  return {
    inspect,
    indicate,
    indicateRow,
    references,
    clear: () => {
      clear()
      references.forget()
    },
  }
}
