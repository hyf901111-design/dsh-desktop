import { browserIcons } from '../browser/icons'
import { clientViewport } from '../client-viewport'
import bookmarkIcon from '../image-factory/assets/bookmark.svg?inline'

const icons = {
  add: browserIcons.plus,
  prototype: browserIcons.file,
  project: browserIcons.folder,
  conversation: browserIcons.chat,
  save: bookmarkIcon,
  version: browserIcons.history,
  delete: browserIcons.trash,
  check: browserIcons.check
}

export function configureFactoryMenuButton(button: HTMLButtonElement) {
  button.setAttribute('aria-haspopup', 'menu')
  button.setAttribute('aria-expanded', 'false')
  button.addEventListener('keydown', event => {
    if (event.key === 'ArrowDown' && button.getAttribute('aria-expanded') !== 'true') {
      event.preventDefault()
      button.click()
    }
  })
}

function glyph(doc: Document, icon: keyof typeof icons) {
  const element = doc.createElement('i')
  element.className = 'af-menu-icon'
  element.setAttribute('aria-hidden', 'true')
  element.style.maskImage = 'url("' + icons[icon].replaceAll('"', '%22') + '")'
  return element
}

const timestamps = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false
})

export function factoryMenuItem(button: HTMLButtonElement, icon: keyof typeof icons, details: {timestamp?: number; checked?: boolean; status?: string} = {}) {
  const doc = button.ownerDocument
  const { timestamp, checked, status } = details
  const label = doc.createElement('span')
  label.className = 'af-menu-label'
  label.textContent = button.textContent
  button.className = 'af-menu-item'
  button.tabIndex = -1
  button.role = checked === undefined ? 'menuitem' : 'menuitemradio'
  button.replaceChildren(glyph(doc, icon), label)
  if (icon === 'delete') button.classList.add('af-menu-danger')
  if (status) {
    const state = doc.createElement('small')
    state.className = 'af-menu-state'
    state.textContent = status
    label.setAttribute('data-ui-preserve', '')
    button.append(state)
  }
  const date = timestamp === undefined ? undefined : new Date(timestamp)
  if (date && Number.isFinite(date.getTime())) {
    const time = doc.createElement('time')
    time.dateTime = date.toISOString()
    time.textContent = timestamps.format(date)
    button.title = label.textContent + ' · ' + time.textContent
    button.append(time)
  }
  if (icon === 'conversation') {
    label.setAttribute('data-ui-preserve','')
    button.setAttribute('data-ui-preserve-title','')
  } else if (icon === 'version') button.setAttribute('data-factory-version-label','')
  if (checked !== undefined) {
    button.setAttribute('aria-checked', String(checked))
    if (checked) button.append(glyph(doc, 'check'))
  }
  return button
}

export type FactoryEditorMenuOptions = {
  title: string
  section: string
  align: 'start' | 'end'
  actions: HTMLButtonElement[]
  footer?: HTMLButtonElement
}

export function showFactoryEditorMenu(root: HTMLElement, anchor: HTMLButtonElement, options: FactoryEditorMenuOptions, onClose: () => void) {
  const doc = root.ownerDocument, win = doc.defaultView!
  const menu = doc.createElement('div')
  menu.className = 'af-editor-menu'
  menu.id = 'af-menu-' + win.crypto.randomUUID()
  menu.role = 'menu'
  menu.setAttribute('aria-label', options.title)
  const heading = doc.createElement('div')
  heading.className = 'af-menu-heading'
  heading.id = menu.id + '-section'
  heading.textContent = options.section
  const list = doc.createElement('div')
  list.className = 'af-menu-list'
  list.role = 'group'
  list.setAttribute('aria-labelledby', heading.id)
  const separator = () => {
    const rule = doc.createElement('div')
    rule.role = 'separator'
    return rule
  }
  if (options.actions.length) menu.append(...options.actions, separator())
  menu.append(heading, list)
  if (options.footer) menu.append(separator(), options.footer)
  root.append(menu)
  anchor.setAttribute('aria-controls', menu.id)
  anchor.setAttribute('aria-expanded', 'true')

  function position() {
    const view = clientViewport(doc)
    const bounds = view.rect(root), trigger = view.rect(anchor)
    const edge = 6
    const preferredLeft = (options.align === 'end' ? trigger.right - menu.offsetWidth : trigger.left) - bounds.left - root.clientLeft
    const left = Math.max(edge, Math.min(preferredLeft, root.clientWidth - menu.offsetWidth - edge))
    const top = Math.max(edge, Math.min(trigger.bottom - bounds.top - root.clientTop + 4, root.clientHeight - 38))
    menu.style.left = left + 'px'
    menu.style.top = top + 'px'
    menu.style.maxHeight = Math.max(0, Math.min(400, root.clientHeight - top - edge)) + 'px'
  }
  position()
  const resize = new win.ResizeObserver(position)
  resize.observe(root)
  resize.observe(anchor)
  if (anchor.parentElement) resize.observe(anchor.parentElement)

  let returnFocus = true
  const dismissOutside = () => { returnFocus = false; onClose() }
  const outside = (event: Event) => {
    const target = event.target as Node
    if (!menu.contains(target) && !anchor.contains(target)) dismissOutside()
  }
  const key = (event: KeyboardEvent) => {
    const target = event.target as Node
    if (!menu.contains(target) && !anchor.contains(target)) return
    if (event.key === 'Escape' || event.key === 'Tab') {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
      }
      onClose()
      return
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
    event.preventDefault()
    event.stopPropagation()
    const items = [...menu.querySelectorAll<HTMLButtonElement>('button:enabled')]
    const index = items.indexOf(doc.activeElement as HTMLButtonElement)
    let next = 0
    if (event.key === 'End') next = items.length - 1
    if (event.key === 'ArrowUp') next = index <= 0 ? items.length - 1 : index - 1
    if (event.key === 'ArrowDown') next = (index + 1) % items.length
    items[next]?.focus()
  }
  doc.addEventListener('pointerdown', outside, true)
  doc.addEventListener('focusin', outside, true)
  doc.addEventListener('sherlock:workspace-pointerdown', dismissOutside)
  doc.addEventListener('keydown', key, true)
  options.actions[0]?.focus({preventScroll: true})
  return {
    list,
    dispose() {
      resize.disconnect()
      doc.removeEventListener('pointerdown', outside, true)
      doc.removeEventListener('focusin', outside, true)
      doc.removeEventListener('sherlock:workspace-pointerdown', dismissOutside)
      doc.removeEventListener('keydown', key, true)
      menu.remove()
      anchor.setAttribute('aria-expanded', 'false')
      anchor.removeAttribute('aria-controls')
      if (returnFocus && anchor.isConnected) anchor.focus({preventScroll: true})
    }
  }
}
