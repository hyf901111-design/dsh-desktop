import { digitalEfundAppId } from '../../shared/builtin-workspace-apps'
import { icons } from '../scheduled/icons'
import command from '../../shared/command-mark.svg?inline'

function set(element: HTMLElement, name: string, value: string | null) {
  if (value === element.getAttribute(name)) return
  if (value === null) element.removeAttribute(name)
  else element.setAttribute(name, value)
}

// The desktop is scaled into the glass. Keep the window's compact navigation
// outside it, using the same, ordered buttons (including overflowed pins).
// No second sidebar store, pinned defaults, session list or copied DOM IDs.
export function syncComputerRail(doc: Document, group: Element | null) {
  const bezel = doc.getElementById('town-computer-bezel')
  const source = group?.closest('[data-dsh-sidebar-root]')
  if (!bezel || !source || !group) {
    bezel?.querySelector('#town-computer-rail')?.remove()
    return
  }
  const english = doc.documentElement.dataset.odysseyLocale === 'en'
  let rail = bezel.querySelector<HTMLElement>('#town-computer-rail')
  if (!rail) {
    rail = doc.createElement('nav')
    rail.id = 'town-computer-rail'
    bezel.append(rail)
  }
  set(rail, 'aria-label', english ? 'Town navigation' : '小镇应用导航')
  const items = new Map(Array.from(rail.querySelectorAll<HTMLButtonElement>('button'),
    button => [button.dataset.townAction!, button]))
  let index = 0
  function add(key: string, original: HTMLButtonElement | null, icon: string) {
    if (!original) return
    const button = items.get(key) ?? doc.createElement('button')
    items.delete(key)
    if (!button.dataset.townAction) {
      button.type = 'button'
      button.dataset.townAction = key
    }
    const name = key === digitalEfundAppId ? (english ? 'Town · Back one level' : '易方达小镇 · 返回上一层') :
      original.getAttribute('aria-label') || original.title || original.textContent?.trim() || ''
    set(button, 'title', name)
    set(button, 'aria-label', name)
    // The outer shell stays in Town even when the inner client opens Home.
    const pressed = original.getAttribute('aria-pressed')
    set(button, 'aria-pressed', key === digitalEfundAppId ? 'true' : pressed === null ? null : 'false')
    set(button, 'data-count', original.getAttribute('data-messaging-count'))
    if (button.disabled !== original.disabled) button.disabled = original.disabled
    if (button.style.getPropertyValue('--town-glyph') !== icon) button.style.setProperty('--town-glyph', icon)
    // The town pin steps back one level via the trusted exit control.
    // Other destinations follow the native handlers, including save guards.
    if (key !== digitalEfundAppId)
      button.onclick = () => { if (original.isConnected && !original.disabled) original.click() }
    const before = rail!.children.item(index++)
    if (before !== button) rail!.insertBefore(button, before)
  }
  add('search', source.querySelector('[data-sidebar-session-search]'), 'url(/odyssey-b-search-20.svg)')
  add('home', group.querySelector('[data-sidebar-home]'), 'url("' + icons.homeRail + '")')
  for (const pin of group.querySelectorAll<HTMLButtonElement>('[data-navigation-rail] > button:not([data-empty])')) {
    const app = pin.hasAttribute('data-messaging-entry') ? 'messaging' : pin.dataset.navigationApp
    if (app) add(app, pin, pin.style.getPropertyValue('--navigation-glyph'))
  }
  add('more', group.querySelector('button.st-more'), 'url(/odyssey-b-more-20.svg)')
  add('command', source.querySelector('.odyssey-quick-command'), 'url("' + command + '")')
  add('alerts', source.querySelector('.srb-bell'), 'url(/odyssey-b-notifications-20.svg)')
  add('explore', source.querySelector('[data-explore-trigger]'), 'none')
  for (const obsolete of items.values()) obsolete.remove()
}
