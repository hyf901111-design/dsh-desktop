import type { mountChat } from './chat'
import { desktop } from './desktop'
import type { createVenueHome } from './venue-home'
import { createVenueLayer } from './venue-layer'
import { rememberVenue, venueNames, type Venue } from './venue-switch'

// Keep the normal map, membership checks and chat port. A static cutaway
// replaces the camera, so neither entry nor return waits for a WebGL frame.
export function mountFlatTown(
  home: ReturnType<typeof createVenueHome>,
  venue: Venue,
  chat: ReturnType<typeof mountChat>,
  signal: AbortSignal,
) {
  const root = document.documentElement
  const preview = home.use2D()
  const view = document.getElementById('view')!
  const back = document.getElementById('town-back')!
  const avatar = document.getElementById('speaker-avatar')!
  const room = document.createElement('section')
  room.id = 'town-2d-room'
  room.hidden = true
  const layer = createVenueLayer()
  const open = document.createElement('button')
  open.type = 'button'
  const showChat = () => desktop ? desktop.showPane() : chat.showTeam()
  open.addEventListener('click', showChat, { signal })
  avatar.removeAttribute('aria-pressed')
  avatar.title = '查看场景聊天'
  avatar.setAttribute('aria-label', avatar.title)
  avatar.addEventListener('click', showChat, { signal })
  room.append(layer.node, open)
  view.hidden = true
  view.after(room)
  const mode = document.createElement('div')
  mode.id = 'town-2d-mode'
  mode.setAttribute('role', 'status')
  mode.title = '当前环境无法使用 WebGL 2，住宅、工位和放映等三维功能暂不可用。'
  document.body.append(mode)
  const label = () => {
    mode.textContent = home.visible ? '2D 模式 · 点击建筑进入聊天' : '2D 模式'
  }
  let timer: number | undefined
  window.addEventListener('odyssey:town-market', () => {
    mode.textContent = '市场需要 3D 模式'
    clearTimeout(timer)
    timer = window.setTimeout(label, 3000)
  }, { signal })
  // The host's accessible catalogue normally waits for the camera to
  // reach the reading desk. The cutaway needs no camera transition.
  const closeDesk = () => root.removeAttribute('data-reading-desk')
  window.addEventListener('odyssey:office-session', closeDesk, { signal })
  window.addEventListener('odyssey:reading-desk', event => {
    const { open, turn } = (event as CustomEvent).detail
    if (!open) return closeDesk()
    if (room.hidden || venue !== 'library') return
    root.setAttribute('data-reading-desk', '')
    window.dispatchEvent(new CustomEvent('odyssey:reading-ready', { detail: turn }))
  }, { signal })
  window.addEventListener('odyssey:themechange', () => {
    if (!room.hidden) void layer.load(preview(venue))
  }, { signal })
  signal.addEventListener('abort', () => {
    clearTimeout(timer)
    layer.release()
    mode.remove()
    room.remove()
  }, { once: true })

  if (!home.visible) home.show(venue)
  else home.showMap()
  label()
  home.connect(async next => {
    if (await chat.enterVenue(next) === false) return undefined
    if (signal.aborted) return false
    venue = next
    root.dataset.odysseyVenue = room.dataset.venue = venue
    room.setAttribute('aria-label', venueNames[venue])
    open.textContent = venueNames[venue] + ' · 聊天'
    void layer.load(preview(venue))
    room.hidden = back.hidden = false
    mode.textContent = '2D 模式'
    if (!desktop) rememberVenue(window, venue)
    window.dispatchEvent(new CustomEvent('odyssey:venue-ready', { detail: venue }))
    return true
  })
  back.addEventListener('click', () => {
    closeDesk()
    chat.close()
    room.hidden = back.hidden = true
    layer.release()
    window.dispatchEvent(new Event('odyssey:venue-home-opened'))
    home.show(venue, true)
    label()
  }, { signal })
}
