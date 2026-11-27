import { positionFigmaCanvasContextMenu } from '../../shared/canvas-context-menu.mjs'

export type BoardMenuAction = { action: string; label: string; disabled?: boolean; shortcut?: string;
  checked?: boolean; icon?: SVGSVGElement; submenu?: boolean }
type Point = { x: number; y: number }
type MenuOptions = { label?: string; back?: () => void; focusAction?: string }

/** Both board menus share the same actions, keyboard behavior and client menu surface. */
export function mountBoardMenu(root: HTMLElement, stage: HTMLElement, trigger: HTMLButtonElement) {
  const doc = root.ownerDocument, win = doc.defaultView!
  const menu = doc.createElement('div')
  menu.className = 'af-board-menu'
  menu.dataset.factoryBoardContext = ''
  menu.role = 'menu'
  menu.tabIndex = -1
  menu.id = 'af-board-menu-' + win.crypto.randomUUID()
  menu.hidden = true
  root.append(menu)
  trigger.setAttribute('aria-haspopup', 'menu')
  trigger.setAttribute('aria-expanded', 'false')
  let anchor: HTMLElement = trigger, source=trigger, point: Point | undefined
  let choose: ((action: string) => void) | undefined, back: (() => void) | undefined
  function close(restore = false) {
    if (menu.hidden) return
    menu.hidden = true
    menu.replaceChildren()
    source.setAttribute('aria-expanded', 'false')
    source.removeAttribute('aria-controls')
    choose = back = undefined
    if (restore && anchor.isConnected) anchor.focus({preventScroll: true})
  }
  function position() {
    if (menu.hidden) return
    const parent = root.getBoundingClientRect()
    const button = source.getBoundingClientRect()
    const location = point || { x: source.dataset.action === 'overflow' ? button.right - menu.offsetWidth : button.left, y: button.bottom + 4 }
    positionFigmaCanvasContextMenu(menu, {left: location.x - parent.left, top: location.y - parent.top}, root)
  }
  function open(groups: BoardMenuAction[][], onChoose: (action: string) => void, cursor?: Point, button=trigger, options: MenuOptions = {}) {
    close()
    source=button
    anchor = cursor ? stage : source
    point = cursor
    choose = onChoose
    back = options.back
    menu.setAttribute('aria-label', options.label || (cursor ? '原型画板操作' : source.dataset.factoryBoardLabel || '画板菜单'))
    if (!cursor) {
      source.setAttribute('aria-expanded', 'true')
      source.setAttribute('aria-controls', menu.id)
    }
    if (back) {
      const row = doc.createElement('button')
      row.type = 'button'
      row.role = 'menuitem'
      row.tabIndex = -1
      row.dataset.back = ''
      row.setAttribute('aria-label', '返回更多工具')
      row.textContent = options.label || ''
      menu.append(row)
    }
    for (const group of groups.filter(entries => entries.length)) {
      if (menu.childElementCount) {
        const rule = doc.createElement('div')
        rule.role = 'separator'
        menu.append(rule)
      }
      for (const {action, label, disabled, shortcut, checked, icon, submenu} of group) {
        const item = doc.createElement('button')
        item.type = 'button'
        item.role = checked===undefined?'menuitem':'menuitemradio'
        if (checked !== undefined) item.setAttribute('aria-checked', String(checked))
        if (submenu) item.setAttribute('aria-haspopup', 'menu')
        item.setAttribute('aria-label',label)
        item.tabIndex = -1
        item.dataset.action = action
        item.disabled = !!disabled
        item.textContent = label
        if (icon) item.prepend(icon.cloneNode(true))
        if (shortcut) {
          const key = doc.createElement('kbd')
          key.setAttribute('aria-hidden', 'true')
          key.textContent = shortcut
          item.append(key)
        }
        menu.append(item)
      }
    }
    menu.hidden = false
    position()
    const rows = [...menu.querySelectorAll<HTMLButtonElement>('button[data-action]:enabled')]
    const initial = rows.find(row => row.dataset.action === options.focusAction) || rows[0] || menu
    initial.focus({preventScroll: true})
  }
  menu.addEventListener('click', event => {
    const row = (event.target as Element).closest<HTMLButtonElement>('button')
    if (!row || row.disabled || !choose) return
    if (row.hasAttribute('data-back')) { back?.(); return }
    const run = choose
    close(true)
    run(row.dataset.action!)
  })
  menu.addEventListener('contextmenu', event => { event.preventDefault(); event.stopPropagation() })
  menu.addEventListener('keydown', event => {
    event.stopPropagation()
    if (event.key === 'ArrowLeft' && back) { event.preventDefault(); back(); return }
    const focused = doc.activeElement as HTMLButtonElement | null
    if (event.key === 'ArrowRight' && focused?.hasAttribute('aria-haspopup')) { event.preventDefault(); focused.click(); return }
    if (event.key === 'Escape' || event.key === 'Tab') {
      if (event.key === 'Escape') event.preventDefault()
      close(true)
      return
    }
    if (!['Home','End','ArrowUp','ArrowDown'].includes(event.key)) return
    event.preventDefault()
    const rows = [...menu.querySelectorAll<HTMLButtonElement>('button:enabled')]
    const at = rows.indexOf(doc.activeElement as HTMLButtonElement)
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? rows.length - 1 :
      (at + (event.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length
    rows[next]?.focus()
  })
  trigger.addEventListener('keydown', event => {
    if (event.key === 'ArrowDown' && menu.hidden) { event.preventDefault(); trigger.click() }
  })
  function outside(event: Event) {
    if (menu.hidden) return
    const target = event.target as Node
    if (!menu.contains(target) && (point || !source.contains(target))) close()
  }
  const lifetime = new win.AbortController()
  const signal = lifetime.signal
  doc.addEventListener('pointerdown', outside, {capture: true, signal})
  doc.addEventListener('focusin', outside, {capture: true, signal})
  doc.addEventListener('sherlock:workspace-pointerdown', () => close(), {signal})
  win.addEventListener('blur', () => close(), {signal})
  const resize = new win.ResizeObserver(position)
  resize.observe(root)
  return {open, close, element: menu, get trigger() { return menu.hidden || point ? undefined : source }, get submenu() { return Boolean(back) },
    dispose() { lifetime.abort(); resize.disconnect(); menu.remove() }}
}
