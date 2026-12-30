import { Window } from 'happy-dom'
import { expect, it, vi } from 'vitest'
import { setWorkspaceSidebars } from '../src/preload/workspace-sidebars'
import { enterComputerSidebar, enterOfficeSidebar } from '../src/preload/app-factory/office-sidebar'
import { mountTownComputers } from '../src/preload/app-factory/town-computer'
import { WorkspaceSurfaceHost } from '../src/preload/workspace-surface-host'

// Keep the real visit stack and workspace changes, without a WebGL flight.
let back: () => Promise<void>
vi.mock('../src/preload/app-factory/town-computer-chrome', () => ({
  townComputerChrome: (_doc: Document, leave: typeof back) => {
    back = leave
    return {
      enter: (_screen: DOMRect, _shot: unknown, navigate: () => Promise<boolean>) => navigate(),
      pullBack: () => ({ mount() {}, present() {} }),
      show() {}, hide() {}, dispose() {}, clearFlight() {},
    }
  },
}))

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

function desktop(window: Window, wide: boolean) {
  const doc = window.document as unknown as Document
  doc.body.innerHTML = '<div data-dsh-frame><aside data-dsh-sidebar-root><button class="hHd-Xa_toggle"></button></aside>' +
    '<div class="pI_x6G_centerCol"><div class="wSkVaW_root" data-odyssey-page="home"></div></div></div>'
  const frame = doc.querySelector<HTMLElement>('[data-dsh-frame]')!
  const rail = doc.querySelector<HTMLElement>('aside')!
  frame.toggleAttribute('data-sidebar-collapsed', !wide)
  rail.dataset.dshSidebarWide = String(wide)
  const toggle = rail.querySelector('button')!
  toggle.onclick = () => {
    // DSH leaves the wide contents mounted for 150ms on collapse.
    if (!frame.toggleAttribute('data-sidebar-collapsed')) rail.dataset.dshSidebarWide = 'true'
  }
  return { doc, rail, frame, toggle, expanded: () => !frame.hasAttribute('data-sidebar-collapsed') }
}

it('restores the sidebar during a closing animation without dismissing a pending Home transition', async () => {
  const window = new Window({ url: 'http://localhost/' })
  try {
    const { doc, rail, expanded, toggle } = desktop(window, true)
    const host = new WorkspaceSurfaceHost(doc)
    host.register('app-factory', doc.createElement('section'))
    host.open('app-factory', 'town')
    const leave = enterOfficeSidebar(doc, 'reader')
    expect(rail.dataset.dshSidebarWide).toBe('true')
    expect(expanded()).toBe(false)
    toggle.click()
    toggle.click()
    const changes = vi.fn(leave)
    doc.addEventListener('sherlock:workspace-surface-change', () => changes())
    doc.querySelector<HTMLElement>('.wSkVaW_root')!.dataset.odysseyPage = 'conversation'
    doc.dispatchEvent(new doc.defaultView!.CustomEvent('sherlock:sidebar-home-opened', { detail: { conversationTarget: null } }))
    expect(changes).toHaveBeenCalledTimes(1)
    expect(expanded()).toBe(true)
    expect(doc.querySelector('[data-workspace-conversation-covered]')).toBeTruthy()
    expect(window.localStorage.getItem('ework.digital-efund.sidebar.reader')).toBe('false')
    host.dispose()
  } finally {
    await window.happyDOM.close()
  }
})

it('keeps compact icons without auto-opening an overlay on the narrow track', async () => {
  const window = new Window({ url: 'http://localhost/' })
  try {
    const { doc, frame, expanded } = desktop(window, false)
    frame.setAttribute('data-sidebar-narrow-track', 'true')
    window.localStorage.setItem('ework.digital-efund.sidebar.reader', 'true')
    const leave = enterOfficeSidebar(doc, 'reader')
    expect(expanded()).toBe(false)
    leave()
    expect(enterComputerSidebar(doc)).toBe(false)
    expect(expanded()).toBe(false)
  } finally {
    await window.happyDOM.close()
  }
})

it('opens the directory per computer and restores each parent only after a successful return', async () => {
  const window = new Window({ url: 'http://localhost/' })
  try {
    const { doc, rail, expanded } = desktop(window, false)
    const scene = doc.createElement('iframe')
    let leave: ReturnType<typeof enterOfficeSidebar> | undefined
    let parent: boolean | undefined
    function town() {
      doc.body.dataset.workspaceSurface = 'app-factory'
      leave ??= enterOfficeSidebar(doc, 'reader')
    }
    const home = () => {
      leave?.(parent)
      parent = leave = undefined
      delete doc.body.dataset.workspaceSurface
    }
    let fail = true
    const computers = mountTownComputers(doc, () => 'reader', async () => {
      if (fail) throw new Error('save failed')
      town()
    }, previous => { parent = previous })
    const enter = () => computers.enter({ id: 'reader', index: 0, lot: 1 }, 'Reader',
      rail.getBoundingClientRect(), { html: '', conversation: '' })
    town()
    expect(await enter()).toBe(false)
    expect(expanded()).toBe(false)
    rail.addEventListener('sherlock:sidebar-show-home', event => { event.preventDefault(); home() })
    for (let depth = 0; depth < 2; depth++) {
      town()
      expect(expanded()).toBe(false)
      expect(await enter()).toBe(true)
      expect(expanded()).toBe(true)
    }
    await back()
    expect(expanded()).toBe(true)
    expect(computers.takeReturn()).toBeUndefined()
    fail = false
    for (const outer of [true, false]) {
      await back()
      const trip = computers.takeReturn()!
      trip.mount(scene)
      trip.presented(scene)
      expect(expanded()).toBe(false)
      home()
      expect(expanded()).toBe(outer)
    }
    expect(window.localStorage.getItem('ework.digital-efund.sidebar.reader')).toBeNull()
    computers.dispose()
  } finally {
    await window.happyDOM.close()
  }
})
