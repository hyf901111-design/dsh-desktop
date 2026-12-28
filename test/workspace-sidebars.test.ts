import { Window } from 'happy-dom'
import { expect, it, vi } from 'vitest'
import { setWorkspaceSidebars } from '../src/preload/workspace-sidebars'
import { enterOfficeSidebar } from '../src/preload/app-factory/office-sidebar'

it.each([
  { left: true, right: true }, { left: true, right: false },
  { left: false, right: true }, { left: false, right: false }
])('restores the original workspace sidebars after focusing the canvas ($left, $right)', async original => {
  const window = new Window()
  try {
    const doc = window.document as unknown as Document
    doc.body.innerHTML = '<aside data-dsh-sidebar-root><button class="hHd-Xa_toggle"></button></aside>' +
      '<button data-odyssey-panel-entry="right"></button>'
    const sidebar = doc.querySelector<HTMLElement>('aside')!
    const right = doc.querySelector<HTMLButtonElement>('[data-odyssey-panel-entry=right]')!
    sidebar.dataset.dshSidebarWide = String(original.left)
    right.setAttribute('aria-expanded', String(original.right))
    const toggleLeft = vi.fn(() => { sidebar.dataset.dshSidebarWide = String(sidebar.dataset.dshSidebarWide !== 'true') })
    const toggleRight = vi.fn(() => right.setAttribute('aria-expanded', String(right.getAttribute('aria-expanded') !== 'true')))
    sidebar.querySelector('button')!.onclick = toggleLeft
    right.onclick = toggleRight

    const collapsed = { left: false, right: false }
    const saved = setWorkspaceSidebars(doc, collapsed)
    expect(saved).toEqual(original)
    expect(setWorkspaceSidebars(doc, collapsed)).toEqual(collapsed)
    expect(setWorkspaceSidebars(doc, saved)).toEqual(collapsed)
    expect(sidebar.dataset.dshSidebarWide).toBe(String(original.left))
    expect(right.getAttribute('aria-expanded')).toBe(String(original.right))
    expect(toggleLeft).toHaveBeenCalledTimes(original.left ? 2 : 0)
    expect(toggleRight).toHaveBeenCalledTimes(original.right ? 2 : 0)
  } finally {
    await window.happyDOM.close()
  }
})

it('remembers a settled office drag per account and leaves both surrounding panes alone on exit', async () => {
  const window = new Window({ url: 'http://localhost/' })
  try {
    const doc = window.document as unknown as Document
    doc.body.innerHTML = '<aside data-dsh-sidebar-root data-dsh-sidebar-wide="true"><button class="hHd-Xa_toggle"></button></aside>' +
      '<div class="pI_x6G_handle" data-side="sidebar"></div><button data-odyssey-panel-entry="right" aria-expanded="true"></button>'
    const rail = doc.querySelector<HTMLElement>('aside')!
    const handle = window.document.querySelector('.pI_x6G_handle')!
    const toggle = rail.querySelector('button')!
    toggle.onclick = () => { rail.dataset.dshSidebarWide = String(rail.dataset.dshSidebarWide !== 'true') }
    const right = doc.querySelector<HTMLButtonElement>('[data-odyssey-panel-entry]')!
    right.onclick = vi.fn()

    const first = enterOfficeSidebar(doc, 'one')
    expect(rail.dataset.dshSidebarWide).toBe('false')
    handle.dispatchEvent(new window.PointerEvent('pointerdown', { pointerId: 3, bubbles: true }))
    window.dispatchEvent(new window.PointerEvent('pointerup', { pointerId: 3, bubbles: true }))
    // The last coordinate can be committed by the shell's own frame after
    // the capturing listener has already received pointerup.
    window.requestAnimationFrame(() => { rail.dataset.dshSidebarWide = 'true' })
    await vi.waitFor(() => expect(window.localStorage.getItem('ework.digital-efund.sidebar.one')).toBe('true'))
    first()
    const second = enterOfficeSidebar(doc, 'two')
    expect(rail.dataset.dshSidebarWide).toBe('false')
    second()
    expect(rail.dataset.dshSidebarWide).toBe('true')
    toggle.click()
    const reopened = enterOfficeSidebar(doc, 'one')
    expect(rail.dataset.dshSidebarWide).toBe('true')
    toggle.click()
    reopened()
    expect(rail.dataset.dshSidebarWide).toBe('false')
    toggle.click()
    const collapsed = enterOfficeSidebar(doc, 'one')
    expect(rail.dataset.dshSidebarWide).toBe('false')
    collapsed()
    expect(right.onclick).not.toHaveBeenCalled()
  } finally {
    await window.happyDOM.close()
  }
})
