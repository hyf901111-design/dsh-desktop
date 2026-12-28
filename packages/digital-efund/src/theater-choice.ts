import type { Presence } from './venue-switch'

// One presentation, one audience. A multi-organization member explicitly
// picks a destination before the projector or schedule port can be opened.
export function chooseTheater(rooms: NonNullable<Presence['theaters']>, signal: AbortSignal) {
  return new Promise<string | undefined>((resolve) => {
    if (signal.aborted) return resolve(undefined)
    const panel = document.createElement('dialog')
    panel.id = 'theater-choice'
    panel.setAttribute('aria-label', '选择组织剧院')
    panel.innerHTML = '<header>选择组织剧院<button type="button" aria-label="取消">×</button></header><p>仅该组织的观众能看到你的放映</p>'
    const close = (org?: string) => {
      signal.removeEventListener('abort', cancel)
      panel.close()
      panel.remove()
      resolve(org)
    }
    const cancel = () => close()
    panel.oncancel = (event) => { event.preventDefault(); cancel() }
    panel.querySelector('button')!.onclick = cancel
    for (const room of rooms) {
      const item = document.createElement('button')
      item.type = 'button'
      item.textContent = room.name
      item.onclick = () => close(room.org)
      panel.append(item)
    }
    signal.addEventListener('abort', cancel, { once: true })
    document.body.append(panel)
    panel.showModal()
    panel.querySelector<HTMLButtonElement>(':scope > button')?.focus()
  })
}
