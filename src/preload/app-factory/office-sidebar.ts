// Apply the lobby preference only on icon navigation. The shell still owns
// the rail width, drag snapping and compact-window overlay.
export function enterOfficeSidebar(doc: Document, profile: string) {
  const win = doc.defaultView!
  const key = 'ework.digital-efund.sidebar.' + profile
  const rail = () => doc.querySelector<HTMLElement>('[data-dsh-sidebar-root]')
  const state = () => rail()?.dataset.dshSidebarWide
  function show(wide: string) {
    const current = state()
    if (current && current !== wide) rail()?.querySelector<HTMLButtonElement>('.hHd-Xa_toggle')?.click()
  }
  const previous = state()
  let preferred = 'false'
  try {
    if (win.localStorage.getItem(key) === 'true') preferred = 'true'
  } catch {
    /* The rail is still usable without local storage. */
  }
  show(preferred)

  // A drag previews both widths before snapping. Persist only the final
  // state of an explicit gesture, never an automatic viewport adjustment.
  let drag: number | undefined
  let pending = 0
  function save() {
    pending = 0
    const wide = state()
    if (!wide) return
    try {
      win.localStorage.setItem(key, wide)
    } catch {
      /* session only */
    }
  }
  function settled() {
    win.cancelAnimationFrame(pending)
    pending = win.requestAnimationFrame(save)
  }
  function clicked(event: MouseEvent) {
    if (event.target instanceof win.Element && event.target.closest('[data-dsh-sidebar-root] .hHd-Xa_toggle'))
      settled()
  }
  function pressed(event: PointerEvent) {
    if (
      event.button === 0 &&
      event.target instanceof win.Element &&
      event.target.closest('.pI_x6G_handle[data-side=sidebar]')
    )
      drag = event.pointerId
  }
  function released(event: PointerEvent) {
    if (event.pointerId !== drag) return
    drag = undefined
    if (event.type === 'pointerup') settled()
  }
  doc.addEventListener('click', clicked, true)
  doc.addEventListener('pointerdown', pressed, true)
  doc.addEventListener('pointerup', released, true)
  doc.addEventListener('pointercancel', released, true)
  return () => {
    doc.removeEventListener('click', clicked, true)
    doc.removeEventListener('pointerdown', pressed, true)
    doc.removeEventListener('pointerup', released, true)
    doc.removeEventListener('pointercancel', released, true)
    if (pending) {
      win.cancelAnimationFrame(pending)
      save()
    }
    if (previous) show(previous)
  }
}
