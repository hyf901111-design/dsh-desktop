import { desktop } from './desktop'
import * as T from 'three'
import { buildOffice } from './floor'
import { buildRestaurant } from './restaurant'
import { mountTheater } from './theater-ui'
import { bindAgentTalk, waitForTalk, type TalkEntry } from './agent-talk'
import { buildLibrary } from './library'
import { libraryPicker } from './library-picker'
import { ledger, ledgerSize, stacks } from './library-targets'
import { shelfEye, shelfLayout } from './library-shelf'
import { buildTheater, type Cinema } from './theater'
import { landing } from './theater-plan'
import { Surfaces } from './surfaces'
import { townShell } from './town-shell'
import { createParkView } from './park-view'
import { officePlan } from './layout'
import { preferredVenue, rememberVenue, toVenue, type Venue } from './venue-switch'
import type { StageLayout } from './actors'
import { areas, focus, Tour, type Area } from './camera'
import { createRenderer } from './render'
import { daylight, lighting } from './lighting'
import { createComputer } from './computer'
import { officeComputers } from './office-computers'
import { flexDesks } from './flex-desks'
import { createVenueHome } from './venue-home'
import { mountFlatTown } from './flat-town'
import { bind } from './controls'
import { mountChat, type OfficeState } from './chat'
import { makeStaff } from './actors'
import { Room } from './room'
import { pointsAtRoom } from './meeting-display'

const status = document.getElementById('loading')!
const canvas = document.getElementById('view') as HTMLCanvasElement
function revealTown() {
  window.dispatchEvent(new Event('odyssey:town-presented'))
}
function notice(text: string) {
  status.textContent = text
  status.hidden = false
  revealTown()
}

function townContext() {
  // A machine may only expose the system's default adapter. Keep the
  // preference local to this canvas and never change Chromium's GPU policy.
  for (const powerPreference of ['high-performance', 'default'] as const) {
    try {
      const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, stencil: false, powerPreference })
      if (gl && !gl.isContextLost()) return gl
    } catch {
      // Some embedded browsers throw instead of returning null.
    }
  }
  return null
}

async function start() {
  let context: WebGL2RenderingContext | null = null
  // Only assemble the requested venue. Keep the shared avatar rigs, renderer,
  // message ports and draft controls alive for the entire document lifetime.
  const root = document.documentElement
  const reduce = matchMedia('(prefers-reduced-motion: reduce)')
  const abort = new AbortController()
  const { signal } = abort
  // An iframe can leave while its assets are still loading. Release the
  // drawing buffers on permanent teardown, never on a tab hide or BFCache.
  window.addEventListener('pagehide', (event) => {
    if (event.persisted) return
    abort.abort()
    if (context && !context.isContextLost()) context.getExtension('WEBGL_lose_context')?.loseContext()
  }, { signal })
  const returning = desktop?.returning
  let sameSession = true
  if (returning)
    window.addEventListener('odyssey:office-session', () => { sameSession = false }, { once: true, signal })
  if (returning === 'office') root.dataset.odysseyVenue = 'office'
  let venue: Venue = desktop ? toVenue(root.dataset.odysseyVenue) : preferredVenue(window)
  if (!desktop) root.toggleAttribute('data-night', daylight(new Date()).night >= 0.5)
  let desks: ReturnType<typeof officeComputers> | undefined
  let flex: ReturnType<typeof flexDesks> | undefined
  const computer = createComputer(signal)
  const home = createVenueHome(reduce, signal, computer)
  // Keep explicit camera and rehearsal links direct. The application opens
  // on the community map, with the last confirmed venue selected.
  const direct = !desktop && /^#(area=|look=|connect$|meeting$|rehearsal$)/.test(location.hash)
  if (!direct) home.show(venue, false, !!returning)
  // Decode the map alongside the first 3D frame, without waiting for the roster or chat.
  let mapReady = desktop && !returning ? home.decodeMap() : undefined
  // On return, attach while the venue loads. A house also needs private
  // chat even when there is no public venue to receive its roster yet.
  let room: Room
  let pendingState: OfficeState | undefined
  function applyState(state: OfficeState) {
    if (!room) {
      pendingState = state
      return
    }
    home.members(state.people)
    desks?.assign(state.visible)
    flex?.assign(state.flex)
    const seat = computer.current
    if (seat && 'desk' in seat && !state.visible.some(p => !p.visiting && p.id === seat.id && p.deskId === seat.desk))
      computer.dismiss()
    room.setState(state)
  }
  const connectChat = () => mountChat(applyState, signal, id => room?.open(id), venue)
  const returnChat = returning ? connectChat() : undefined
  function showFlatTown() {
    mountFlatTown(home, venue, returnChat ?? connectChat(), signal)
    if (desktop?.projection) {
      const unsupported = async () => { throw Error('当前为二维小镇，无法使用剧院直播演讲。') }
      bindAgentTalk(signal, { enter: unsupported, present: unsupported })
    }
    void home.decodeMap().then(() => {
      if (!signal.aborted) requestAnimationFrame(revealTown)
    })
  }
  // A direct house return has its own renderer. Keep its drawing buffers
  // separate from the public map until the user leaves the house.
  if (returning !== 'home') {
    context = townContext()
    if (!context) return showFlatTown()
  }
  const surfaces = new Surfaces()
  if (returning === 'home') {
    const stop = await desktop?.returnStop
    if (signal.aborted) return
    home.attachHills(surfaces)
    // The house owns its renderer. Wait for the actual exit before allocating
    // the main drawing buffer, park, office model and staff.
    let leave!: () => void
    const left = new Promise<void>(resolve => { leave = resolve })
    const restored = sameSession && stop && 'lot' in stop && await home.resumeHouse(stop, leave)
    if (signal.aborted) return
    if (restored) {
      status.hidden = true
      requestAnimationFrame(revealTown)
      await left
      if (signal.aborted) return
    }
    context = townContext()
    if (!context) return showFlatTown()
    home.showMap()
    if (!restored) mapReady = home.decodeMap()
  }
  // The hillside has no office signage. Only decode and paint it when
  // opening the map or a public building, never on a direct house return.
  await surfaces.load()
  if (signal.aborted) return
  type World = Awaited<ReturnType<typeof buildOffice>> & {
    light: ReturnType<typeof lighting>
    layout?: StageLayout
    cinema?: Cinema
    section?: ReturnType<typeof townShell>
    bookWall?: T.Group
    catalog?: T.Group
    update?(t: number, presenting?: number): void
  }
  const cache = new Map<Venue, World>()
  async function load(venue: Venue): Promise<World> {
    const cached = cache.get(venue)
    if (cached) return cached
    let world: World
    if (venue === 'theater' || venue === 'library') {
      world = venue === 'library' ? buildLibrary(surfaces) : buildTheater(surfaces)
    } else {
      const level = venue === 'mcdonalds' ? buildRestaurant(surfaces) : await buildOffice(surfaces)
      world = { ...level, light: lighting(level.scene, surfaces, venue === 'mcdonalds') }
    }
    if (venue !== 'theater') world.section = townShell(world.scene, venue, surfaces)
    if (venue === 'office' && desktop?.computer) {
      desks = officeComputers(world.scene, surfaces, openDesk)
      if (desktop.deskGesture) flex = flexDesks(async (event, id) => {
        if (switching || home.visible || venue !== 'office' || room.preview || computer.current) return
        if (room.isOpen) room.close()
        await chat.setDesk(event, id)
        request()
      }, (event, id) => {
        const index = desks?.ownMonitor(id)
        if (index !== undefined) openDesk(index, event)
      })
    }
    cache.set(venue, world)
    return world
  }
  let world = await load(venue)
  if (signal.aborted) return
  // A choice can arrive over the client port while the first model is loading.
  if (desktop && venue !== toVenue(root.dataset.odysseyVenue)) {
    venue = toVenue(root.dataset.odysseyVenue)
    world = await load(venue)
    if (signal.aborted) return
  }
  let renderer: ReturnType<typeof createRenderer>
  try {
    renderer = createRenderer(canvas, world.steam, venue, context)
  } catch (error) {
    console.warn('小镇三维渲染器初始化失败，已切换到二维模式。', error)
    return showFlatTown()
  }
  const park = createParkView(renderer.gl, surfaces)
  let bufferWidth = 0, bufferHeight = 0
  if (returning !== 'home') home.attachHills(surfaces)
  // Pedestrians share the context, but draw into their own small atlas.
  // The full-size drawing buffer is only needed for a street or a room.
  let viewportPending = true
  function prepareViewport() {
    if (!viewportPending || !bufferWidth || !bufferHeight) return
    renderer.resize(bufferWidth, bufferHeight)
    viewportPending = false
  }
  home.attachPark(renderer.gl, surfaces, (...args) => {
    prepareViewport()
    park.street(...args)
  })
  const display = new T.Group()
  world.north.add(display)
  let frame = 0,
    lost = false,
    paused = false,
    last = 0,
    elapsed = 0,
    lastShadow = -1,
    key = '',
    clock = -1
  let redraw = true
  let firstRoom = true
  const loop = () => {
    if (!frame && !lost && !document.hidden && !signal.aborted) frame = requestAnimationFrame(paint)
  }
  const request = () => {
    redraw = true
    loop()
  }
  const tour = new Tour(request, reduce)
  const staff = makeStaff(world.scene, surfaces, !!desktop, world.layout)
  let chat: ReturnType<typeof mountChat>
  room = new Room(
    tour,
    staff,
    display,
    () => chat,
    request,
    signal,
    () => {
      if (paused) {
        paused = false
        last = 0
        request()
      }
    },
  )
  chat = returnChat ?? connectChat()
  if (pendingState) {
    applyState(pendingState)
    pendingState = undefined
  }
  let theater: ReturnType<typeof mountTheater> | undefined
  const portrait = document.getElementById('speaker-avatar') as HTMLButtonElement
  const reflectFollow = () => {
    const pressed = String(tour.following)
    if (portrait.getAttribute('aria-pressed') === pressed) return
    portrait.setAttribute('aria-pressed', pressed)
    portrait.title = tour.following ? '退出跟随，恢复原视角' : '镜头跟随我的分身'
  }
  portrait.addEventListener('pointerdown', event => {
    if (document.activeElement?.id === 'message') event.preventDefault()
  }, { signal })
  const toggleOwner = () => {
    if (home.visible || switching) return
    if (tour.following) tour.endFollow()
    else {
      if (room.isOpen) room.close()
      if (chat.showOwner()) return
      const owner = staff.ownerAnchor
      if (owner) tour.follow(owner)
    }
    reflectFollow()
  }
  portrait.addEventListener('click', toggleOwner, { signal })
  const setupTheater = () => {
    if (!world.cinema) return
    theater ??= mountTheater(
      world.cinema,
      staff,
      tour,
      canvas,
      signal,
      request,
      () => {
        if (room.isOpen) room.close()
        if (paused) {
          paused = false
          last = 0
        }
        request()
      },
      chat.showOwner,
    )
    theater.activate(true)
  }
  const shelf = desktop?.library && libraryPicker(desktop.library, canvas, signal)
  let waitingForDesk: number | undefined
  let pendingDesk: {turn?: number; slot?: number} | undefined
  const readAtDesk = (open: boolean, turn?: number, slot?: number) => {
    // Keyboard access in the host can precede the end of the camera approach.
    // Take the latest request and honour a close or session change en route.
    pendingDesk = undefined
    const book = world.catalog
    if (!book || (!open && !root.hasAttribute('data-reading-desk'))) return
    if (open && home.visible) {
      pendingDesk = {turn,slot}
      return
    }
    waitingForDesk = open ? turn : undefined
    root.toggleAttribute('data-reading-desk', open)
    delete root.dataset.readingShelf
    if (open) {
      if (room.isOpen) room.close()
      chat.hover(undefined,-1,-1)
      if (slot !== undefined && Number.isInteger(slot) && stacks[slot]) {
        root.dataset.readingShelf = String(slot)
        const reverse = tour.camera.getWorldDirection(new T.Vector3()).z > 0
        tour.visit.atDesk(shelfEye(slot, reverse),
          () => shelfLayout(slot, canvas.clientWidth, canvas.clientHeight).fov, 'shelf')
      } else {
        const { x, y, z, pitch, distance, ratio, height } = ledger
        tour.visit.atDesk({ x, y: y + distance * Math.sin(pitch), z: z + distance * Math.cos(pitch),
          yaw: 0, pitch }, () => {
          const layout = ledgerSize(canvas.clientWidth, canvas.clientHeight)
          book.scale.x = layout.ratio / ratio
          return T.MathUtils.radToDeg(2 * Math.atan(height * canvas.clientHeight / (2 * layout.height * distance)))
        })
      }
    } else {
      tour.visit.leave()
      book.scale.x = 1
    }
    key = ''
    request()
  }
  window.addEventListener('odyssey:reading-desk', event => {
    const { open, turn, slot } = (event as CustomEvent).detail
    readAtDesk(open, turn, slot)
  }, {signal})
  window.addEventListener('odyssey:office-session', () => readAtDesk(false), {signal})
  function openDesk(index: number, event: MouseEvent) {
    if (venue !== 'office' || home.visible || switching || room.preview || computer.current || flex?.pending) return
    if (room.isOpen) room.close()
    chat.hover(undefined, -1, -1)
    desks?.open(index, tour, computer, event)
    if (computer.current) computer.rememberPark(park.photograph())
    request()
  }
  bind(
    canvas,
    tour,
    () => {
      paused = !paused
      last = 0
      request()
    },
    (x, y, select, tap) => {
      if (tour.travelling) return false
      const hit = x < 0 ? undefined : staff.pick(tour.camera, x, y, canvas)
      const person = hit?.person
      if (tour.visit.anchored) return false
      if (venue === 'office' && !room.preview) {
        const monitor = desks?.pick(x, y, tap, hit?.foreground)
        if (monitor || person) flex?.highlight()
        if (monitor || (!person && flex?.pick(tour.camera, x, y, tap))) {
          chat.hover(undefined, -1, -1)
          return true
        }
      }
      if (person?.mine && !room.preview) {
        if (select) {
          chat.hover(undefined, -1, -1)
          toggleOwner()
        } else chat.hover(person, x, y)
        return true
      }
      if (world.bookWall && shelf && shelf(tour.camera, person || home.visible ? -1 : x, y, select, world.bookWall.visible)) {
        if (select && room.isOpen) room.close()
        chat.hover(undefined, -1, -1)
        return true
      }
      if (world.cinema && theater?.hit(x, y, select, !!person)) {
        chat.hover(undefined, -1, -1)
        return true
      }
      const meeting =
        x >= 0 &&
        !world.cinema &&
        !person &&
        pointsAtRoom(tour.camera, x, y, canvas, room.isOpen, venue === 'mcdonalds' || venue === 'library')
      if (select) {
        if (person) {
          if (room.preview) room.open()
          else {
            room.close()
            chat.choose(person, tap)
          }
        } else if (meeting && (!room.isOpen || desktop)) room.open()
        else if (!meeting && room.isOpen) room.close()
      } else chat.hover(room.isOpen ? undefined : person, x, y, meeting && !room.isOpen)
      return !!person || meeting
    },
    signal,
  )
  const resize = (force = false) => {
    const { clientWidth: w, clientHeight: h } = canvas
    if (lost || !w || !h) return
    if (!force && w === bufferWidth && h === bufferHeight) return
    bufferWidth = w
    bufferHeight = h
    viewportPending = true
    tour.resize(w, h)
    home.refreshStreet()
  }
  const resume = () => {
    if (document.hidden) {
      cancelAnimationFrame(frame)
      frame = 0
    }
    last = 0
    clock = -1
    request()
  }
  window.addEventListener('resize', () => resize(true), { signal })
  const bounds = new ResizeObserver(() => resize())
  bounds.observe(canvas)
  signal.addEventListener('abort', () => bounds.disconnect(), { once: true })
  window.addEventListener('focus', resume, { signal })
  // Redraw even if the simulation is paused. Neither the camera nor the
  // conversation is restarted when the surrounding client changes theme.
  if (desktop)
    window.addEventListener(
      'odyssey:themechange',
      () => {
        clock = -1
        request()
      },
      { signal },
    )
  window.addEventListener('pageshow', resume, { signal })
  document.addEventListener('visibilitychange', resume, { signal })
  const timer = window.setInterval(() => {
    if (!document.hidden) request()
  }, 15000)
  canvas.addEventListener(
    'webglcontextlost',
    (event) => {
      event.preventDefault()
      lost = true
      firstRoom = true
      cancelAnimationFrame(frame)
      frame = 0
      notice('正在恢复画面…')
    },
    { signal },
  )
  canvas.addEventListener(
    'webglcontextrestored',
    () => {
      lost = false
      key = ''
      renderer.gl.shadowMap.enabled = true
      renderer.gl.shadowMap.type = T.PCFSoftShadowMap
      renderer.gl.shadowMap.autoUpdate = false
      park.invalidate()
      resize(true)
      resume()
    },
    { signal },
  )

  function presentFirstView() {
    status.hidden = true
    if (canvas.dataset.ready) return
    canvas.dataset.ready = 'true'
    if (home.visible) home.refreshStreet()
    if (mapReady) void mapReady.then(() => requestAnimationFrame(revealTown))
    else if (returning === 'office') requestAnimationFrame(revealTown)
  }
  function paint(now: number) {
    frame = 0
    // Hold the first office paint until the restored desk is confirmed.
    if (home.deferred) return
    if (!bufferWidth || !bufferHeight) {
      resize()
      if (!bufferWidth || !bufferHeight) return
    }
    const arrival = home.arrival(now)
    if (arrival?.covered) return request()
    if (!home.visible && pendingDesk) readAtDesk(true, pendingDesk.turn, pendingDesk.slot)
    // The opaque map is already a complete view. Do not upload a hidden
    // district, room, shadow maps and post-processing targets behind it.
    const browsing = home.visible && !arrival
    if (!redraw && last && now - last < (browsing ? 110 : 1000 / 30 - 1)) {
      loop()
      return
    }
    const steps = paused || !last ? 0 : Math.max(0, Math.min((now - last) / 1000, 0.13))
    elapsed += steps
    last = now
    redraw = false
    if (world.cinema) theater?.step()
    // The camera and the rendered rigs must sample the same step, even on
    // a slow machine, or every stride introduces an extra frame of delay.
    staff.advance(steps)
    const view = tour.update(now, arrival, tour.following ? staff.ownerAnchor : undefined)
    reflectFollow()
    const atComputer = tour.visit.kind === 'computer'
    const officeCamera = venue === 'office' && !home.visible && !room.preview && !tour.travelling && !atComputer
      ? tour.camera : undefined
    desks?.place(officeCamera, bufferWidth, bufferHeight)
    flex?.place(officeCamera, bufferWidth, bufferHeight)
    const projection = tour.travelling ? 'moving' : view.eye ? 'inside' : 'overview'
    if (canvas.dataset.projection !== projection) canvas.dataset.projection = projection
    const date = new Date()
    const stamp = Math.floor(date.getTime() / 15000) + date.getTimezoneOffset() * 1e10
    const timeChanged = stamp !== clock || projection !== key.split('|')[0]
    if (timeChanged || tour.travelling) {
      const root = document.documentElement
      const scheme = desktop && root.dataset.odysseyTheme
      const night = world.light(date, tour.interior, scheme === 'light' || scheme === 'dark' ? scheme : undefined)
      root.toggleAttribute('data-night', night)
      clock = stamp
    }
    world.update?.(elapsed, tour.speaking)
    const walls = projection + '|' + world.cutaway(view, atComputer ? tour.camera : undefined)
    const progress = staff.update(elapsed, view.yaw, view.eye ? view : undefined)
    room.update(progress, steps)
    // Keep live assignments moving while browsing, but don't redraw a
    // hidden WebGL viewport or run an idle lobby at the full frame rate.
    if (browsing) {
      presentFirstView()
      if (!paused && staff.life.meeting) loop()
      return
    }
    prepareViewport()
    if (world.cinema) theater?.follow()
    const silhouette = walls + '|' + (world.section?.(view, root.hasAttribute('data-night'), arrival?.progress) ?? 0)
    const shadows = silhouette !== key || timeChanged || now - lastShadow > 88
    if (shadows) lastShadow = now
    key = silhouette
    const backdrop = park.draw(tour.camera, venue, root.hasAttribute('data-night'), bufferWidth, bufferHeight, arrival?.progress, atComputer)
    if (backdrop && world.cinema) backdrop.opacity *= 1 - world.cinema.darkness * 0.87
    renderer.render(world.scene, tour.camera, focus, view.closeUp, shadows, backdrop)
    renderer.present(tour.camera, elapsed * 1000, world.cinema?.film)
    firstRoom = false
    if (computer.current && 'desk' in computer.current) computer.capture(canvas)
    if (waitingForDesk !== undefined && !tour.travelling && tour.visit.anchored) {
      window.dispatchEvent(new CustomEvent('odyssey:reading-ready', {detail:waitingForDesk}))
      waitingForDesk = undefined
    }
    if (arrival) {
      home.presented()
      request()
    }
    presentFirstView()
    const stop = computer.current
    if (atComputer && !tour.travelling && stop && 'desk' in stop && !computer.ready)
      computer.arrived(desks?.finalOutline(stop.index, tour.camera))
    if (atComputer && computer.ready) return
    if (view.moving) request()
    else if (!paused) loop()
  }
  const officeLabel = canvas.getAttribute('aria-label')!
  const back = document.querySelector<HTMLButtonElement>('#town-back')!
  function publishVenue() {
    back.hidden = false
    if (!desktop) rememberVenue(window, venue)
    window.dispatchEvent(new CustomEvent('odyssey:venue-ready', { detail: venue }))
  }
  function labelVenue() {
    canvas.dataset.venue = venue
    root.dataset.odysseyVenue = venue
    const dining = venue === 'mcdonalds'
    canvas.setAttribute(
      'aria-label',
      world.cinema
        ? '方达剧院。点击银幕左侧的演讲台选择放映内容，点击空座让我的数字分身入座。按 F 入座或返回全景，空格键播放或暂停。'
        : venue === 'library'
          ? '图书馆。点书架按分类查找，点检索台查看全部共享文件。'
          : dining
          ? officeLabel.replace('办公室', '餐厅').replace('会议室', '讨论区')
          : officeLabel.replace('三维办公室', ' · 数字富凯'),
    )
    // The installed client renders the discussion in its own document.
    const panel = document.getElementById('meeting')
    if (panel) {
      const name = world.cinema ? '观众席' : venue === 'library' ? '共读区' : dining ? '长桌讨论区' : '会议室'
      panel.setAttribute('aria-label', name)
      panel.querySelector('h2')!.textContent = name
      panel
        .querySelector('[data-room="close"]')!
        .setAttribute('aria-label', world.cinema ? '回到剧院' : venue === 'library' ? '回到图书馆' : dining ? '回到门店' : '回到办公室')
    }
    if (!home.visible) publishVenue()
  }
  let switching = false
  async function change(next: Venue, talk?: TalkEntry) {
    if (switching || signal.aborted) return false
    switching = true
    // An already connected host can deliver the stage while the room is
    // still loading. Retain only this entry's latest status, never media.
    let status: unknown
    const rememberStage = (event: Event) => {
      const data = (event as CustomEvent).detail
      if (data?.type === 'stage' || data?.type === 'offline' || data?.type === 'personal') status = data
    }
    if (talk && next === 'theater' && !world.cinema)
      window.addEventListener('odyssey:theater-live', rememberStage)
    try {
      // Already-loaded rooms can ask for their roster immediately.
      // Allow a paint before building any new room synchronously.
      if (home.approaching && !cache.has(next)) {
        await home.mapFrame()
        if (signal.aborted || !home.visible) return false
      }
      const level = next === venue ? world : await load(next)
      if (signal.aborted) return false
      // Confirm even a cached room only after it has loaded. During the
      // round trip, prepare public scenery without touching the roster.
      const moving = home.approaching ? home.mapFrame(firstRoom) : undefined
      let settled = false
      let warm: number | undefined
      const preparePark = () => {
        if (settled || home.deferred || signal.aborted) return
        warm = window.requestIdleCallback?.(() => {
          if (signal.aborted || lost || document.hidden || !home.visible || document.getElementById('theater-choice')) return
          try {
            park.prepare(root.hasAttribute('data-night'))
          } catch (error) {
            console.warn('小镇街景预加载失败，绘制时将重试。', error)
          }
        })
      }
      if (moving) void moving.then(preparePark)
      else preparePark()
      try {
        if ((await chat.enterVenue(next, talk)) === false) return undefined
      } finally {
        settled = true
        if (warm !== undefined) cancelIdleCallback(warm)
      }
      if (moving) await moving
      if (signal.aborted) return false
      if (next === venue) return true
      readAtDesk(false)
      if (world.cinema) theater?.activate(false)
      if ((level.cinema || world.cinema) && room.isOpen) room.close()
      renderer.changeFloor(level.steam, next)
      level.north.add(display)
      staff.relocate(level.scene, level.layout)
      world = level
      venue = next
      key = ''
      clock = -1
      last = 0
      tour.useFloor(level.layout?.plan ?? officePlan)
      setupTheater()
      if (status) window.dispatchEvent(new CustomEvent('odyssey:theater-live', { detail: status }))
      chat.hover(undefined, -1, -1)
      labelVenue()
      return true
    } catch (error) {
      if (talk) throw error
      if (!signal.aborted) console.error(error)
      return false
    } finally {
      window.removeEventListener('odyssey:theater-live', rememberStage)
      switching = false
    }
  }
  function openHome() {
    if (home.visible || switching) return
    tour.endFollow(false)
    readAtDesk(false)
    if (world.cinema) theater?.suspend()
    if (room.isOpen) room.close()
    chat.close()
    tour.visit.stop()
    chat.hover(undefined, -1, -1)
    back.hidden = true
    // Release the room before the map can request its read-only figures.
    window.dispatchEvent(new Event('odyssey:venue-home-opened'))
    home.show(venue, true)
    request()
  }
  back.addEventListener('click', openHome, { signal })
  resize()
  if (world.layout) tour.useFloor(world.layout.plan)
  setupTheater()
  labelVenue()
  function locate() {
    const hash = new URLSearchParams(location.hash.slice(1))
    const area = hash.get('area') as Area
    const station = hash.get('look')
    if (location.hash === '#rehearsal') room.rehearse()
    else if (location.hash === '#meeting') room.open()
    else if (station) tour.see(station)
    else tour.go(areas.includes(area) ? area : 'all', true)
  }
  locate()
  home.connect(async (next, resuming, talk) => {
    const result = await change(next, talk)
    if (!result) return result
    if (firstRoom && home.approaching && !lost && renderer.gl.extensions.has('KHR_parallel_shader_compile')) {
      try {
        await renderer.prepare(world.scene, tour.camera)
      } catch (error) {
        if (!signal.aborted) console.warn('室内材质将随首帧载入。', error)
      }
      if (signal.aborted) return false
    }
    if (!resuming) {
      chat.showOwner()
      // A visitor without a seated twin uses the same aisle, never another person's seat.
      tour.landAt(staff.ownerAnchor ?? (world.cinema ? { x: landing.x, y: 2.28, z: landing.z } : undefined))
    }
    last = 0
    key = ''
    publishVenue()
    request()
    return true
  })
  if (desktop?.projection) bindAgentTalk(signal, {
    async enter(org, stop) {
      if (switching || computer.current || home.deferred || room.preview)
        throw Error('小镇正在切换场景，请稍后再试。')
      if (world.cinema && !home.visible) {
        if (theater?.occupied) throw Error('剧院已有主持或放映，请先结束。')
        if (chat.matchesTheater(org)) {
          publishVenue()
          return
        }
      }
      if (!home.visible) openHome()
      await waitForTalk(() => !home.returning, stop, 8000, '返回小镇超时。')
      // The ordinary accept path loads the roster and publishes venue-ready
      // before the dissolve. Wait for the map to release input as well.
      if (!await home.enterTheater(org, stop)) throw Error('当前无法从小镇进入剧院。')
      await waitForTalk(() => !home.visible, stop, 20000, '进入剧院超时。')
      if (venue !== 'theater' || !chat.matchesTheater(org)) throw Error('剧院已切换。')
    },
    async present(item, org, stop) {
      if (venue !== 'theater' || !theater || home.visible || switching || !chat.matchesTheater(org))
        throw Error('请先进入指定组织的剧院。')
      return theater.present(item, stop)
    },
  })
  window.addEventListener(
    'hashchange',
    () => {
      if (location.hash && home.visible) home.resume()
      locate()
    },
    { signal },
  )
  signal.addEventListener(
    'abort',
    () => {
      clearInterval(timer)
      cancelAnimationFrame(frame)
      const materials = new Set<T.Material>()
      const geometries = new Set<T.BufferGeometry>()
      back.hidden = true
      for (const level of cache.values()) level.cinema?.release()
      for (const { scene } of cache.values())
        scene.traverse((item) => {
          if (item instanceof T.DirectionalLight) item.shadow.dispose()
          if (item instanceof T.SkinnedMesh) item.skeleton.dispose()
          if (item instanceof T.Mesh) {
            geometries.add(item.geometry)
            materials.add(item.material)
            if (item instanceof T.InstancedMesh) item.dispose()
          }
        })
      for (const geometry of geometries) geometry.dispose()
      for (const material of materials) {
        if ('map' in material && material.map instanceof T.Texture) material.map.dispose()
        material.dispose()
      }
      park.dispose()
      renderer.dispose()
    },
    { once: true },
  )
  if (returning === 'office') {
    const stop = await desktop?.returnStop
    if (signal.aborted) return
    if (sameSession && stop && 'desk' in stop && stop.park) await park.restore(stop.park, signal)
    if (signal.aborted) return
    if (sameSession && stop && 'desk' in stop && await home.resumeOffice()) {
      if (!sameSession || !desks?.restore(stop, tour)) park.invalidate()
      request()
      return
    }
    if (signal.aborted) return
    park.invalidate()
    home.showMap()
    mapReady = home.decodeMap()
    request()
  }
}
start().catch((error) => {
  console.error(error)
  document.querySelector<HTMLDialogElement>('#venue-home')?.close()
  document.documentElement.removeAttribute('data-venue-home')
  document.querySelector('main')!.inert = false
  notice('场景未能载入，请重新打开。')
})
