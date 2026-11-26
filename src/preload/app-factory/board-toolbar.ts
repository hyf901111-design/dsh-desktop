import type { BoardMenuAction } from './board-menu'

/** Measure the rendered buttons, as the spreadsheet ribbon does. The remaining
 * tools keep their original groups and use the same board commands in More. */
export function mountBoardToolbar(tools: HTMLElement, more: HTMLButtonElement,
  changed: (focused: HTMLElement | null, firstReturned: HTMLButtonElement | undefined) => void) {
  const doc = tools.ownerDocument, win = doc.defaultView!
  const groups = Array.from(tools.children, group => ({
    element: group as HTMLElement,
    buttons: Array.from(group.querySelectorAll('button'))
  }))
  const buttons = groups.flatMap(group => group.buttons)
  let shown = buttons.length, disposed = false

  function fit() {
    if (disposed || !tools.getClientRects().length) return
    const focused = doc.activeElement as HTMLElement | null
    const previous = shown
    for (const {element, buttons} of groups) {
      element.hidden = false
      for (const button of buttons) button.hidden = false
    }
    more.hidden = false
    const end = buttons.at(-1)!.getBoundingClientRect().right
    shown = buttons.length
    more.hidden = end <= more.getBoundingClientRect().right + .25
    if (!more.hidden) {
      const limit = tools.getBoundingClientRect().right + .25
      const cut = buttons.findIndex(button => button.getBoundingClientRect().right > limit)
      if (cut >= 0) shown = cut
      for (const button of buttons.slice(shown)) button.hidden = true
      for (const {element, buttons} of groups) element.hidden = buttons[0]!.hidden
    }
    if (shown !== previous) changed(focused, buttons.slice(previous,shown).find(button => !button.disabled))
  }

  function overflowItems(): BoardMenuAction[][] {
    return groups.map(group => group.buttons.filter(button => button.hidden).map(button => {
      const action = button.dataset.action!
      const name = button.getAttribute('aria-label')!
      const match = /^(.*) \(([A-Z])\)$/.exec(name)
      const submenu = button.hasAttribute('aria-haspopup')
      const pressed = button.getAttribute('aria-pressed')
      return {
        action, label: match?.[1] || name, icon: button.querySelector('svg') || undefined,
        shortcut: match?.[2] || (action === 'reset' ? button.textContent || undefined : undefined),
        disabled: button.disabled, checked: submenu || pressed === null ? undefined : pressed === 'true', submenu
      }
    }))
  }
  const observer = new win.ResizeObserver(fit)
  observer.observe(tools.parentElement!)
  doc.fonts.addEventListener('loadingdone', fit)
  fit()
  return {overflowItems, fit, dispose() { disposed = true; observer.disconnect(); doc.fonts.removeEventListener('loadingdone', fit) }}
}
