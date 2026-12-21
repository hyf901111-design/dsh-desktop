// Siren's cursor is local to Odyssey. Never move the system pointer, send
// mouse-down, take capture, focus a control or restore an old selection.
const navigation = new WeakMap<Document, AbortController>()
export const commandNavigating = (doc: Document) => navigation.get(doc)?.signal.aborted === false

const pointers = new WeakMap<Document, {element: HTMLElement; timer: number}>()

export function clearCommandPointer(doc: Document) {
  const old = pointers.get(doc)
  if (!old) return
  doc.defaultView?.clearTimeout(old.timer)
  old.element.remove()
  pointers.delete(doc)
}

function draw(doc: Document, x: number, y: number) {
  const win = doc.defaultView!
  const previous = pointers.get(doc)?.element
  const start = previous?.getBoundingClientRect()
  clearCommandPointer(doc)
  const cursor = doc.createElement('div')
  cursor.dataset.sirenPointer = ''
  cursor.setAttribute('aria-hidden','true')
  cursor.inert = true
  cursor.style.cssText = 'position:fixed;inset:auto;z-index:2147483647;margin:0;border:0;padding:0;width:22px;height:26px;background:transparent;pointer-events:none!important;user-select:none;overflow:visible;filter:drop-shadow(0 1px 2px #0006)'
  cursor.style.left = (x-3)+'px'
  cursor.style.top = (y-3)+'px'
  cursor.innerHTML = '<svg viewBox="0 0 22 26" width="22" height="26" style="pointer-events:none"><path d="M3 3L19 11 12 13 9 21Z" fill="#377af5" stroke="white" stroke-width="1.65" stroke-linejoin="round"/></svg>'
  cursor.popover = 'manual'
  doc.body.append(cursor)
  // A manual popover keeps the cursor above a native dialog without taking
  // focus or closing any existing menus. Decoration must never block a click.
  try { cursor.showPopover?.() } catch { cursor.remove(); return }
  if (!win.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const from = start ? 'translate('+(start.left+3-x)+'px,'+(start.top+3-y)+'px)' : 'translate(6px,6px)'
    cursor.animate?.([{transform:from}, {transform:'none',offset:.18}, {transform:'scale(.84)',offset:.26},
      {transform:'none',opacity:1,offset:.43}, {opacity:1,offset:.74},{opacity:0}], {duration:550,fill:'forwards'})
  }
  pointers.set(doc, {element:cursor,timer:win.setTimeout(() => clearCommandPointer(doc),560)})
}

// Recheck the real hit target immediately before a single activation. The
// event is local to that node, never sent to whatever is under the OS mouse.
export function pointAtCommand(node: HTMLElement | null | undefined, activate = false, valid?: () => boolean) {
  if (!node?.isConnected || node.closest(':disabled,[aria-disabled=true],[hidden],[inert],[aria-hidden=true]')) return false
  const doc = node.ownerDocument
  const win = doc.defaultView
  if (!win || win.closed) return false
  const rect = node.getBoundingClientRect()
  const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2
  const hit = () => (!valid || valid()) && node.isConnected && node.checkVisibility({opacityProperty:true, visibilityProperty:true}) &&
    node.contains(doc.elementFromPoint(x,y)) && !node.closest(':disabled,[aria-disabled=true],[hidden],[inert],[aria-hidden=true]')
  if (!(rect.width > 0 && rect.height > 0) || x < 0 || y < 0 || x >= win.innerWidth || y >= win.innerHeight || !hit()) return false
  // A virtual list can reuse a button for a different action while its
  // bounding box stays identical. Observe only this control during draw:
  // opening a top-layer decoration can synchronously run beforetoggle.
  const task = navigation.get(doc)
  const parent = node.parentNode
  const handler = node.onclick
  const observer = new win.MutationObserver(()=>{})
  observer.observe(node,{attributes:true,childList:true,characterData:true,subtree:true})
  let changed: boolean
  try {
    draw(doc,x,y)
    changed = observer.takeRecords().length > 0
  } finally { observer.disconnect() }
  if (changed || node.parentNode !== parent || node.onclick !== handler ||
      task?.signal.aborted || navigation.get(doc) !== task || !hit()) {
    clearCommandPointer(doc)
    return false
  }
  // detail=1 avoids activating keyboard-only focus restoration in controls.
  if (activate) node.dispatchEvent(new win.MouseEvent('click', {
    view:win, bubbles:true, cancelable:true, composed:true, detail:1, clientX:x, clientY:y
  }))
  return true
}

// A shortcut may exist only inside the closed More menu. A semantic
// destination can open it without a click, but a visible, covered shortcut
// must never be treated as absent.
export function pointAtShortcut(doc: Document, destination: string) {
  const selector = destination === 'home' ? '[data-sidebar-home]' : destination === 'messaging' ? '[data-messaging-entry]' :
    '[data-navigation-rail] [data-navigation-app="' + destination + '"],[data-home-app-shortcuts] button[data-home-app="' + destination + '"]'
  let visible = false
  const win = doc.defaultView!
  for (const node of doc.querySelectorAll<HTMLElement>(selector)) {
    // An inactive tray page is still laid out behind the viewport clip.
    // Its centre can even hit a different launcher. Treat only these
    // parked copies as absent and keep checking any mounted rail copy.
    if (node.matches('[data-home-app-shortcuts] .home-app-viewport > .home-app-page[inert] > button[data-home-app]')) continue
    if (!node.checkVisibility({opacityProperty:true,visibilityProperty:true})) continue
    const {width,height,left,top,right,bottom} = node.getBoundingClientRect()
    if (!width || !height || right <= 0 || bottom <= 0 || left >= win.innerWidth || top >= win.innerHeight) continue
    visible = true
    if (pointAtCommand(node)) return true
  }
  return !visible
}

// A subsequent page change may dismiss only an untouched, voice-owned
// preview. DOM attributes are styling, never proof of ownership.
const previews = new WeakMap<HTMLDialogElement, AbortController>()
const untouched = new WeakSet<HTMLDialogElement>()
export const ownsCommandPreview = (dialog: HTMLDialogElement) =>
  untouched.has(dialog) && dialog.open && !dialog.matches(':modal')

// Both show() and showModal() run the browser's focusing steps. For a
// spoken preview, use the non-modal open state without moving the caret.
// A physical click can still enter the preview and type normally.
export function openCommandPreview(dialog: HTMLDialogElement) {
  const doc = dialog.ownerDocument
  const win = doc.defaultView!
  // close events are queued. A closed and immediately reused dialog must
  // neither lose its new escape handler nor retain the previous one.
  previews.get(dialog)?.abort()
  const current = new win.AbortController()
  previews.set(dialog,current)
  untouched.add(dialog)
  const dismiss = (event: KeyboardEvent) => {
    if (event.defaultPrevented || event.key !== 'Escape' || event.isComposing ||
        !dialog.open || !dialog.isConnected || doc.querySelector('dialog:modal')) return
    event.preventDefault()
    const cancel = new win.Event('cancel',{cancelable:true})
    if (dialog.dispatchEvent(cancel)) dialog.close()
  }
  const cleanup = () => {
    if (dialog.open) return
    current.abort()
    previews.delete(dialog)
    untouched.delete(dialog)
    delete dialog.dataset.sirenPreview
  }
  dialog.dataset.sirenPreview = ''
  dialog.open = true
  win.addEventListener('keydown',dismiss,{signal:current.signal})
  dialog.addEventListener('close',cleanup,{signal:current.signal})
}

// Track physical input even before the first command. A gesture may have
// begun before speech or while a remote transcript was still in flight.
export function watchCommandInput(doc: Document, onTakeOver?: () => void, movingDuringCommand?:()=>boolean) {
  const win = doc.defaultView!
  const pressed = new Set<number>()
  let composing: Element | null = null
  let dragging = false
  let edited: Element | null = null
  const takeOver = () => {
    for (const dialog of doc.querySelectorAll<HTMLDialogElement>('dialog[open]')) untouched.delete(dialog)
    clearCommandPointer(doc)
    navigation.get(doc)?.abort()
    onTakeOver?.()
  }
  const focused = () => {
    let node = doc.activeElement
    while (node?.shadowRoot?.activeElement) node = node.shadowRoot.activeElement
    return node as HTMLElement | null
  }
  const observe = (event: Event) => {
    if (!event.isTrusted) return
    const pointer = event as PointerEvent
    switch (event.type) {
      case 'pointerdown':
      case 'gotpointercapture':
        if (pressed.has(pointer.pointerId)) return
        pressed.add(pointer.pointerId)
        break
      case 'lostpointercapture':
        if (!pointer.buttons) pressed.delete(pointer.pointerId)
        return
      case 'pointerup':
      case 'pointercancel':
        pressed.delete(pointer.pointerId)
        return
      case 'pointermove':
        if (!pointer.buttons) {
          pressed.delete(pointer.pointerId)
          // The browser may deliver pointermove after a layout change
          // under a stationary pointer. Yield only to real displacement.
          if ((pointer.movementX || pointer.movementY) && movingDuringCommand?.()) takeOver()
          return
        }
        if (pressed.has(pointer.pointerId)) return
        pressed.add(pointer.pointerId)
        break
      case 'dragstart':
        dragging = true
        break
      case 'dragend':
      case 'drop':
        dragging = false
        pressed.clear()
        return
      case 'compositionstart':
        composing = focused()
        break
      case 'compositionend':
        composing = null
        return
      case 'input':
        edited = focused()
        // A trusted clear ends the draft. Otherwise a subsequent Siren
        // write to that empty field is mistaken for user typing at the
        // readback boundary. Keep the takeover below even for a clear.
        if (edited?.matches('input') && (edited as HTMLInputElement).value === '') edited = null
        break
      case 'focusout':
        // Chromium can omit a trusted compositionend on cancellation. The
        // original editor losing focus also ends ownership of its IME draft.
        if (composing && event.composedPath().includes(composing)) composing = null
        if (edited && event.composedPath().includes(edited)) edited = null
        return
      case 'blur':
        if (event.target !== win) return
        pressed.clear()
        dragging = false
        composing = null
        break
      case 'keydown':
        if (['Control', 'Alt', 'Meta', 'Shift', 'Fn'].includes((event as KeyboardEvent).key)) return
        break
    }
    takeOver()
  }
  const events = ['pointerdown','pointerup','pointercancel','gotpointercapture','lostpointercapture','pointermove','dragstart','dragend',
    'drop','compositionstart','compositionend','keydown','beforeinput','input','wheel','focusout','blur','pagehide']
  for (const event of events) win.addEventListener(event,observe,{capture:true,passive:true})
  return {
    begin(task: AbortController, editor?:HTMLIFrameElement) {
      navigation.get(doc)?.abort()
      const focus = focused()
      const field = focus?.matches('input,textarea') ? focus as HTMLInputElement : undefined
      const selection = win.getSelection()
      if (task.signal.aborted || pressed.size || dragging || composing && composing === focus ||
          selection && !selection.isCollapsed || focus !== editor && focus?.matches('iframe,webview,input[type=password]') ||
          field && (field.selectionStart !== field.selectionEnd || field === edited && field.value.length > 0) ||
          focus && focus === edited && focus.isContentEditable && focus.textContent?.trim()) {
        task.abort()
        return false
      }
      navigation.set(doc,task)
      return true
    },
    end(task: AbortController) { if (navigation.get(doc) === task) navigation.delete(doc) },
    dispose() {
      navigation.get(doc)?.abort()
      navigation.delete(doc)
      clearCommandPointer(doc)
      for (const event of events) win.removeEventListener(event,observe,true)
    }
  }
}
