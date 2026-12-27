import * as T from 'three'
import type { makeStaff } from './actors'
import type { Tour } from './camera'
import type { Cinema } from './theater'
import { desktop } from './desktop'
import { mountConsole } from './presenter-console'
import { speakerEye, speakerLens } from './presenter-view'
import { mountProjectionDesk } from './projection-desk'
import { liveTheater } from './live-theater'
import { mediaTypes, Projector, timeCode } from './projector'
import {
  auditorium,
  centralSeat,
  columns,
  lectern,
  levelAt,
  presenter,
  rows,
  screen,
  seatName,
  type CinemaSeat,
} from './theater-plan'

const paths = {
  rack:'M2 5a2 2 0 0 1 2-2h5l2 2h9a2 2 0 0 1 2 2v1H5L2 18zm4 5h17l-3 9a2 2 0 0 1-2 1H2z',
  enter:
    'M3 3h18a2 2 0 0 1 2 2v11H1V5a2 2 0 0 1 2-2zm6 3v7l6.4-3.5zM3 18a2 2 0 0 1 2 0l2 2v2H1v-2zm8 0a2 2 0 0 1 2 0l2 2v2H9v-2zm8 0a2 2 0 0 1 2 0l2 2v2h-6v-2z',
  wide: 'M3 3h7v2H5v5H3zm11 0h7v7h-2V5h-5zM3 14h2v5h5v2H3zm16 0h2v7h-7v-2h5z',
  chair:
    'M5 5a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v6a3 3 0 0 0-2 3v1H7v-1a3 3 0 0 0-2-3zM2 14a1.7 1.7 0 0 1 3.4 0v3h13.2v-3a1.7 1.7 0 0 1 3.4 0v3a3 3 0 0 1-2 3v2h-3v-2H7v2H4v-2a3 3 0 0 1-2-3z',
  film: 'M2 6.5A2.5 2.5 0 0 1 4.5 4h10A2.5 2.5 0 0 1 17 6.5v11a2.5 2.5 0 0 1-2.5 2.5h-10A2.5 2.5 0 0 1 2 17.5zM18 10l5-3.5v11L18 14z',
  close: 'm5 6.4 1.4-1.4 5.6 5.6L17.6 5 19 6.4 13.4 12l5.6 5.6-1.4 1.4-5.6-5.6L6.4 19 5 17.6l5.6-5.6z',
  upload: 'M11 14V6L7 10 5.5 8.5 12 2l6.5 6.5L17 10l-4-4v8zM3 13h2v6h14v-6h2v7a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z',
  play: 'M6 4.5A1.5 1.5 0 0 1 8.3 3.3l12 7.5a1.45 1.45 0 0 1 0 2.4l-12 7.5A1.5 1.5 0 0 1 6 19.5z',
  pause:
    'M5 4a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1zm9 0a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1h-3a1 1 0 0 1-1-1z',
  volume:
    'M2 8h5l6-5v18l-6-5H2zm13 1 1.6-1.4a6 6 0 0 1 0 8.8L15 15a4 4 0 0 0 0-6zm3-3 1.5-1.5a10.5 10.5 0 0 1 0 15L18 18a8.5 8.5 0 0 0 0-12z',
  muted: 'M1 8h5l6-5v18l-6-5H1zm13 1 1.5-1.5 3 3 3-3L23 9l-3 3 3 3-1.5 1.5-3-3-3 3L14 15l3-3z',
}
function icon(name: keyof typeof paths) {
  return (
    '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" fill-rule="evenodd" aria-hidden="true"><path d="' +
    paths[name] +
    '"/></svg>'
  )
}
function rootElement() {
  const root = document.createElement('section')
  root.id = 'cinema'
  root.hidden = true
  root.setAttribute('aria-label', '方达剧院')
  root.innerHTML = `
    <nav id="cinema-bar" aria-label="观影操作">
      <button id="watch" title="入座观影 (F)"></button>
      <button id="chairs" aria-expanded="false" aria-controls="seat-map">${icon('chair')}</button>
      <button id="present-media" aria-label="选择放映内容" title="上台放映 (P)" aria-expanded="false" aria-controls="film-list">${icon('rack')}</button>
    </nav>
    <section id="seat-map" aria-label="选座" class="cinema-panel" hidden>
      <header><strong>选择座位</strong><span id="seat-preview"></span><button class="dismiss" aria-label="关闭选座">${icon('close')}</button></header>
      <div class="cinema-screen">银幕</div>
      <div id="cinema-rows"></div>
      <div class="cinema-key"><span>${icon('chair')}可选</span><span>${icon('chair')}已占</span><span>${icon('chair')}我的座位</span></div>
    </section>
    <section id="film-list" aria-label="放映内容" hidden>
      <button class="dismiss" title="收起片源" aria-label="关闭放映面板">${icon('close')}</button>
      <div id="film-local">
      <input id="film-input" type="file" hidden multiple accept="${mediaTypes}" />
      <button id="add-film" aria-label="选择本地影片或图片" title="选择本地影片或图片">${icon('upload')}选择文件</button>
      <div id="cinema-queue" aria-label="放映列表"></div>
      <button id="clear-films" aria-label="清空放映列表" hidden>清空</button>
      </div>
      <div id="film-error" role="alert" hidden></div>
    </section>
    <div id="cinema-status" role="status" hidden></div>
    <div id="cinema-hint" hidden></div>
    <div id="transport" role="group" aria-label="播放控制" hidden>
      <button id="film-play"></button>
      <time id="film-time">00:00</time>
      <input id="film-seek" aria-label="播放进度" type="range" step="0.1" min="0" max="1" value="0">
      <time id="film-length">00:00</time>
      <button id="film-sound"></button>
      <input id="film-volume" aria-label="音量" type="range" min="0" max="1" step="0.01" value="0.72">
      <button id="film-end" aria-label="结束放映" title="结束放映">${icon('close')}</button>
    </div>`
  document.body.append(root)
  return root
}
type Staff = ReturnType<typeof makeStaff>
const ray = new T.Raycaster(),
  ndc = new T.Vector2(),
  hit = new T.Vector3()
// Include the microphone stems and a small picking margin. The box follows
// the lectern on stage instead of catching clicks across the rear lobby.
const toLectern = new T.Matrix4().makeRotationY(lectern.yaw).setPosition(lectern.x, lectern.y, lectern.z).invert()
const lecternBox = new T.Box3().setFromCenterAndSize(
  new T.Vector3(0, 0.81, 0),
  new T.Vector3(lectern.width + 0.36, 1.74, lectern.depth + 0.38),
)
const picture = new T.Box3().setFromCenterAndSize(
  new T.Vector3(screen.x, screen.y, screen.z),
  new T.Vector3(screen.width, screen.height, 0.1),
)
// Use the same local frame as each chair, including the turn at the
// ends of the arc. Rigid transforms preserve distances between ray hits.
const localRay = new T.Ray()
const chairBox = new T.Box3(new T.Vector3(-0.572, 0.156, -0.468), new T.Vector3(0.572, 1.326, 0.402))
const seats = auditorium.map((seat) => ({
  seat,
  worldToSeat: new T.Matrix4().makeRotationY(seat.yaw).setPosition(seat.x, levelAt(seat.row), seat.z).invert(),
}))
function target(tour: Tour, x: number, y: number) {
  ray.setFromCamera(ndc.set((2 * x) / innerWidth - 1, 1 - (2 * y) / innerHeight), tour.camera)
  let best: 'screen' | 'lectern' | CinemaSeat | undefined,
    distance = Infinity
  const test = (box: T.Box3, value: typeof best, probe = ray.ray) => {
    if (!probe.intersectBox(box, hit)) return
    const d = probe.origin.distanceToSquared(hit)
    if (d < distance) {
      best = value
      distance = d
    }
  }
  test(lecternBox, 'lectern', localRay.copy(ray.ray).applyMatrix4(toLectern))
  if (ray.ray.direction.z < 0) test(picture, 'screen')
  if (tour.visit.active) return best
  for (const { seat, worldToSeat } of seats)
    test(chairBox, seat, localRay.copy(ray.ray).applyMatrix4(worldToSeat))
  return best
}
export function mountTheater(
  cinema: Cinema,
  staff: Staff,
  tour: Tour,
  canvas: HTMLCanvasElement,
  signal: AbortSignal,
  redraw: () => void,
  prepare: () => void,
  ensureOwner: () => string | undefined,
) {
  const root = rootElement()
  const find = <T extends HTMLElement = HTMLButtonElement>(id: string) => root.querySelector<T>('#' + id)!
  const chairBtn = find('chairs'),
    mediaBtn = find('present-media'),
    watch = find('watch')
  const filmPane = find('film-list'),
    seatPane = find('seat-map'),
    status = find('cinema-status'),
    hint = find('cinema-hint')
  const queue = find('cinema-queue'),
    input = find<HTMLInputElement>('film-input'),
    select = find('add-film')
  const transport = find('transport'),
    play = find('film-play'),
    sound = find('film-sound')
  const seek = find<HTMLInputElement>('film-seek'),
    volume = find<HTMLInputElement>('film-volume')
  let active = false,
    focusSeat: CinemaSeat | undefined,
    pending: CinemaSeat | undefined,
    lastSeat: CinemaSeat | undefined
  let life = staff.life,
    timeout = 0,
    fade = 0
  const player = new Projector(cinema, sync)
  const desk = desktop?.projection && mountProjectionDesk(
    root, desktop.projection, player, canvas, signal, dismiss, message, redraw,
    () => active && (consolePad.active ? canProject() : stage(false)),
  )
  let approaching = false, openSources = false
  let returnSeat: CinemaSeat | undefined
  const consolePad = mountConsole(root, {
    player, desk, icon, standby: cinema.standby, leave: overview,
    seat: () => move(),
  })
  const wire = desktop?.projection?.sendStage
  const live = wire && liveTheater(root, cinema, player, signal, wire, redraw, {
    active: () => active && !signal.aborted,
    offer: () => beginStage(true),
    leave: () => {
      if (approaching || consolePad.active) overview()
      staff.life.leaveStage(returnSeat)
      returnSeat = pending = undefined
      input.value = ''
      desk?.reset()
      player.clear()
      consolePad.clear()
      dismiss(false)
      redraw()
    },
    locate: (id) => { staff.observeStage(id); redraw() },
    message, icon,
  })
  function canProject() { return active && (!live || live.allowed) }
  const occupied = (place: CinemaSeat) =>
    staff.life.workers.some((w) => w !== staff.life.viewer && w.destination === place)
  const me = () => staff.life.viewer
  function follow() {
    if (approaching) arrive()
    const pad = consolePad.update(tour.camera)
    desk?.track(tour.camera, !!cinema.film, approaching || tour.travelling ? [] : pad)
  }
  function message(text: string) {
    clearTimeout(timeout)
    status.textContent = text
    status.hidden = !text
    timeout = window.setTimeout(() => {
      status.hidden = true
    }, 2850)
  }
  function wake() {
    root.removeAttribute('data-quiet')
    clearTimeout(fade)
    if (tour.visit.active && !consolePad.active && !approaching && player.video && !player.video.paused && filmPane.hidden && seatPane.hidden)
      fade = window.setTimeout(() => root.toggleAttribute('data-quiet', true), 2350)
  }
  function dismiss(focus = true) {
    desk?.picker.hide()
    seatPane.hidden = filmPane.hidden = true
    mediaBtn.setAttribute('aria-expanded', 'false')
    chairBtn.setAttribute('aria-expanded', 'false')
    if (focus) canvas.focus({ preventScroll: true })
    wake()
  }
  function panel(next: HTMLElement) {
    if (next === filmPane && !consolePad.active) {
      void stage(true)
      return
    }
    const show = next.hidden || (next === filmPane && consolePad.onlyNotes)
    dismiss(!show)
    if (!show) return
    next.hidden = false
    if (next === filmPane) {
      consolePad.pick()
      mediaBtn.setAttribute('aria-expanded', 'true')
      if (desk) desk.picker.show()
      else select.focus({ preventScroll: true })
    } else {
      chairBtn.setAttribute('aria-expanded', 'true')
      renderSeats()
      const focus =
        seatPane.querySelector<HTMLElement>('[aria-pressed=true], [data-preferred]') ??
        seatPane.querySelector<HTMLElement>('[data-seat]:enabled')
      focus?.focus({ preventScroll: true })
    }
    wake()
  }
  function highlight(next?: CinemaSeat) {
    if (next === focusSeat) return
    focusSeat = next
    cinema.highlight(next)
    redraw()
  }
  const getSeat = () => auditorium.find((s) => s === me()?.place)
  const cells = seats.map(({ seat }) => {
    const b = document.createElement('button')
    b.innerHTML = icon('chair')
    b.dataset.seat = seat.id
    b.onclick = () => move(seat)
    b.onmouseenter = b.onfocus = () => {
      find('seat-preview').textContent = b.title
      if (!b.disabled && !tour.visit.active) highlight(seat)
    }
    b.onmouseleave = b.onblur = () => {
      find('seat-preview').textContent = ''
      highlight(pending)
    }
    b.onkeydown = (e) => {
      const delta: Record<string, number> = {
        ArrowUp: -columns,
        ArrowDown: columns,
        ArrowLeft: -1,
        ArrowRight: 1,
      }
      const step = delta[e.key]
      if (!step) return
      e.preventDefault()
      for (let i = auditorium.indexOf(seat) + step; i >= 0 && i < cells.length; i += step) {
        if (Math.abs(step) === 1 && Math.floor(i / columns) !== seat.row) break
        if (!cells[i]!.disabled) {
          cells[i]!.focus()
          break
        }
      }
    }
    return b
  })
  for (let row = 0; row < rows; row++) {
    const strip = document.createElement('div')
    strip.innerHTML = '<span>' + (row + 1) + '</span>'
    strip.append(...cells.slice(row * columns, (row + 1) * columns))
    find('cinema-rows').append(strip)
  }
  function renderSeats() {
    const mine = getSeat()
    cells.forEach((button, i) => {
      const seat = auditorium[i]!,
        taken = occupied(seat)
      const title = seatName(seat) + (taken ? '，已占' : mine === seat ? '，我的座位' : '')
      button.disabled = taken
      button.title = title
      button.setAttribute('aria-label', title)
      button.setAttribute('aria-pressed', String(mine === seat))
      button.toggleAttribute('data-preferred', !mine && seat === centralSeat)
    })
  }
  function lowerDesk() {
    const vacated = consolePad.active || approaching
    approaching = openSources = false
    if (consolePad.active) consolePad.show(false)
    live?.sync()
    canvas.removeAttribute('data-presenter')
    mediaBtn.title = '上台放映 (P)'
    if (vacated && !player.loaded && !player.video && find('project-opening')?.hidden) live?.release()
  }
  function overview() {
    lowerDesk()
    pending = undefined
    tour.back()
    highlight()
    dismiss()
    renderMode()
  }
  function frameSeat(seat: CinemaSeat) {
    const height = levelAt(seat.row) + (staff.eyeHeight ?? 1.36)
    tour.visit.watch(seat.x, height, seat.z - 0.17)
    hint.hidden = status.hidden = true
    highlight()
    redraw()
  }
  function enter(seat: CinemaSeat) {
    const viewer = me()
    if (!viewer || viewer.journey || viewer.place !== seat) return
    pending = undefined
    highlight()
    // A ride already in progress keeps its lens, including any user zoom.
    if (tour.visit.kind !== 'seat') frameSeat(seat)
    renderMode()
    redraw()
  }
  function seatViewer() {
    const reason = me() ? undefined : ensureOwner()
    const viewer = me()
    if (!viewer) message(reason ?? '请先登录并启用自己的主智能体。')
    return viewer
  }
  // The full route has already been checked and reserved. During an interior
  // move keep the local rig out of shot and finish its arrival with the lens.
  function lastSteps() {
    const owner = me()
    const trip = owner?.journey
    if (!owner || !trip) return
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
    const settle = trip.to === presenter ? trip.arrival + 0.48 : 0.64
    trip.time = Math.max(0, trip.duration - (reduce ? 0 : settle))
    owner.pose = trip.sample()
  }
  async function stage(choose: boolean) {
    if (!active || approaching || me()?.journey) return false
    if (live && !live.allowed && !(await live.claim(!choose))) return false
    if (!canProject()) return false
    if (beginStage(choose)) return true
    live?.release()
    return false
  }
  function beginStage(choose: boolean) {
    if (!active || approaching) return false
    // A personal screening is still available with no assigned avatar.
    // It must never borrow a colleague, claim a seat or change presence.
    if (!me()) ensureOwner()
    const owner = me()
    life = staff.life
    if (owner?.journey) return false
    if (owner && !life.takeStage()) { message('暂时无法到达讲台。'); return false }
    if (owner?.place !== presenter) returnSeat = getSeat()
    find('speaker-seat').hidden = !owner
    prepare()
    pending = undefined
    highlight()
    dismiss()
    hint.hidden = status.hidden = true
    approaching = true
    openSources = choose && !player.loaded
    lastSteps()
    tour.visit.atDesk(speakerEye, speakerLens)
    renderMode()
    redraw()
    return true
  }
  function arrive() {
    const owner = me()
    if (owner?.journey || tour.travelling) return
    if (owner && owner.place !== presenter) { overview(); return }
    approaching = false
    canvas.setAttribute('data-presenter','')
    consolePad.show(true)
    live?.sync()
    mediaBtn.title = '切换片源 (P)'
    renderMode()
    if (openSources || player.error) panel(filmPane)
    openSources = false
    redraw()
  }
  function move(next?: CinemaSeat) {
    const viewer = seatViewer()
    life = staff.life
    if (!viewer || viewer.journey) return
    const preferred = viewer.place === presenter && returnSeat ? returnSeat : centralSeat
    const distance = (s: CinemaSeat) => Math.abs(s.column - preferred.column) + Math.abs(s.row - preferred.row)
    const seat = next ?? getSeat() ?? (!occupied(preferred) ? preferred :
      auditorium.filter(s => !occupied(s)).sort((a,b) => distance(a) - distance(b))[0])
    if (!seat) return message('暂无空座。')
    if (occupied(seat)) return message('这个座位已有观众，请选空座。')
    prepare()
    if (!staff.life.takeSeat(seat)) return message('暂时无法到达这个座位，请换一个。')
    const riding = tour.visit.active
    if (riding) lastSteps()
    lowerDesk()
    dismiss()
    if (viewer.place === seat) return enter(seat)
    pending = seat
    if (riding) frameSeat(seat)
    else highlight(seat)
    hint.hidden = status.hidden = true
    renderMode()
  }
  function toggleView() {
    if (tour.visit.active || pending) overview()
    else move()
  }
  function renderMode() {
    const eye = tour.visit.active
    const walking = me()?.journey
    const seat = (lastSeat = getSeat())
    canvas.dataset.seat = seat?.id ?? ''
    canvas.toggleAttribute('data-walking', !!walking)
    root.toggleAttribute('data-eye', eye)
    document.documentElement.toggleAttribute('data-auditorium-eye', eye)
    const label = eye ? '返回全景' : walking ? '正在入座' : seat ? '观影' : '入座观影'
    watch.innerHTML = icon(eye ? 'wide' : 'enter')
    watch.disabled = !!walking
    watch.setAttribute('aria-label', label)
    watch.title = label + ' (F)'
    chairBtn.disabled = !!walking
    const name = walking && pending ? seatName(pending) : seat && !walking ? seatName(seat) + ' · 换座' : '选座'
    chairBtn.title = name
    mediaBtn.disabled = !!walking
    root.toggleAttribute('data-approaching', approaching)
    chairBtn.setAttribute('aria-label', walking ? '正在入座' : seat ? '换座，当前为' + seatName(seat) : '选座')
    wake()
  }
  function updateButton(button: HTMLButtonElement, label: string, pic: keyof typeof paths) {
    if (button.title === label) return
    button.innerHTML = icon(pic)
    button.title = label
    button.setAttribute('aria-label', label)
  }
  let previousVideo: HTMLVideoElement | undefined,
    wasPlaying = false,
    selection = -2,
    count = -1
  function sync() {
    live?.sync()
    consolePad.sync()
    const { video, files, selected, muted, loaded } = player
    const playing = !!video && !video.paused && !video.ended
    if (count !== files.length || selection !== selected) {
      queue.replaceChildren()
      count = files.length
      selection = selected
      files.forEach((file, i) => {
        const row = document.createElement('div')
        const item = document.createElement('button')
        item.innerHTML = icon('play')
        item.setAttribute('aria-pressed', String(i === selected))
        const name = document.createElement('span')
        name.textContent = file.name
        item.title = file.name
        item.append(name)
        item.onclick = () => {
          dismiss()
          desk?.end()
          if (i === selected && video && player.video) player.toggle()
          else player.select(i)
        }
        const remove = document.createElement('button')
        updateButton(remove, '移除 ' + file.name, 'close')
        remove.onclick = () => player.remove(i)
        row.append(item, remove)
        queue.append(row)
      })
      find('clear-films').hidden = !files.length
    }
    if (previousVideo !== video || wasPlaying !== playing) {
      previousVideo = video
      wasPlaying = playing
      wake()
    }
    const error = find('film-error')
    error.textContent = player.error
    error.hidden = !player.error
    if (player.error && filmPane.hidden && active && !approaching) {
      if (consolePad.active) panel(filmPane)
      else message(player.error)
    }
    transport.hidden = !video
    if (video) {
      updateButton(play, playing ? '暂停' : '播放', playing ? 'pause' : 'play')
      updateButton(
        sound,
        muted || !player.volume ? '取消静音' : '静音',
        muted || !player.volume ? 'muted' : 'volume',
      )
      volume.value = String(muted ? 0 : player.volume)
      seek.disabled = !loaded || !Number.isFinite(video.duration)
      seek.max = String(seek.disabled ? 1 : video.duration)
      seek.value = String(video.currentTime)
      find('film-time').textContent = timeCode(video.currentTime)
      find('film-length').textContent = timeCode(video.duration)
    }
    root.toggleAttribute('data-loaded', loaded)
    root.toggleAttribute('data-playing', playing)
    redraw()
  }
  find('film-end').onclick = () => {
    desk?.end()
    player.end()
    canvas.focus({ preventScroll: true })
  }
  play.onclick = () => {
    player.toggle()
    canvas.focus({ preventScroll: true })
  }
  sound.onclick = () => {
    player.sound(player.volume || 0.72, !!player.volume && !player.muted)
    canvas.focus({ preventScroll: true })
  }
  seek.oninput = () => player.seek(+seek.value)
  volume.oninput = () => player.sound(+volume.value, false)
  // After a drag, release the controls so they can fade out over the film.
  seek.onpointerup = volume.onpointerup = () => canvas.focus({ preventScroll: true })
  select.onclick = () => input.click()
  function add(files: FileList | null) {
    if (!files?.length || !canProject()) return
    dismiss()
    desk?.end()
    player.add(files)
  }
  input.onchange = () => {
    add(input.files)
    input.value = ''
  }
  find('clear-films').onclick = () => {
    desk?.end()
    player.clear()
  }
  filmPane.ondragover = (e) => {
    e.preventDefault()
    filmPane.setAttribute('data-drag', '')
  }
  filmPane.ondragleave = () => filmPane.removeAttribute('data-drag')
  filmPane.ondrop = (e) => {
    e.preventDefault()
    filmPane.removeAttribute('data-drag')
    add(e.dataTransfer?.files ?? null)
  }
  root.querySelectorAll<HTMLButtonElement>('.dismiss').forEach((b) => (b.onclick = () => dismiss()))
  chairBtn.onclick = () => {
    if (seatViewer()) panel(seatPane)
  }
  mediaBtn.onclick = () => panel(filmPane)
  watch.onclick = toggleView
  function outside(e: Event) {
    if (active && !consolePad.active && !(e.target instanceof Node && root.contains(e.target))) {
      if (!seatPane.hidden || !filmPane.hidden) dismiss(false)
    }
  }
  window.addEventListener('pointerdown', outside, { capture: true, signal })
  window.addEventListener('focusin', outside, { signal })
  window.addEventListener(
    'pointermove',
    () => {
      if (active && tour.visit.active) wake()
    },
    { signal },
  )
  window.addEventListener(
    'keydown',
    (e) => {
      if (
        !active ||
        e.defaultPrevented ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        e.isComposing ||
        document.querySelector('dialog[open]')
      )
        return
      if (desk?.key(e)) {
        e.preventDefault()
        return
      }
      const key = e.key.toLowerCase()
      if (key === 'escape' && (e.target as HTMLElement)?.id === 'cue-text') {
        canvas.focus({preventScroll:true})
      }
      else if (key === 'escape' && (!seatPane.hidden || !filmPane.hidden)) dismiss()
      else if (key === 'escape' && tour.visit.active) overview()
      else if (e.target === seek || e.target === volume) {
        // Keep native arrow, Home and End adjustments on the focused slider.
        if (key !== ' ' && key !== 'f') return
        if (!e.repeat) {
          canvas.focus({ preventScroll: true })
          if (key === ' ') player.toggle()
          else toggleView()
        }
      } else if ((e.target as HTMLElement)?.closest('input,textarea,[contenteditable],button')) return
      else if (key === 'p') {
        if (!e.repeat) panel(filmPane)
      } else if (key === 'f') {
        if (!e.repeat) toggleView()
      } else if (key === ' ') {
        if (!e.repeat) player.video ? player.toggle() : panel(filmPane)
      } else if (key === 'escape' || key === '0' || key === 'home') overview()
      else return
      e.preventDefault()
    },
    { capture: true, signal },
  )
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden) { player.pause(); consolePad.pause() }
    },
    { signal },
  )
  window.addEventListener('odyssey:office-session', () => {
    live?.reset()
    returnSeat = undefined
    if (active && (approaching || consolePad.active)) overview()
    consolePad.clear()
    player.clear()
  }, {signal})
  window.addEventListener('pagehide', () => player.pause(), { signal })
  signal.addEventListener(
    'abort',
    () => {
      active = false
      consolePad.clear()
      player.clear()
      clearTimeout(timeout)
      clearTimeout(fade)
      root.remove()
    },
    { once: true },
  )
  function step() {
    if (!active) return
    if (staff.life !== life) {
      life = staff.life
      staff.observeStage(live?.presenter)
      returnSeat = undefined
      if (tour.visit.active || pending) overview()
      renderMode()
      if (!seatPane.hidden) renderSeats()
    }
    // Begin the final, seated shot as the owner lowers into the chair.
    // Moving directly between seats never detours through the overview.
    const trip = me()?.journey
    if (pending && trip && !tour.visit.active && trip.duration - trip.time < 0.82 &&
        !matchMedia('(prefers-reduced-motion: reduce)').matches) frameSeat(pending)
    if (pending && !me()?.journey) {
      if (getSeat() === pending) enter(pending)
      else overview()
    }
    if (
      (!me()?.journey && lastSeat !== getSeat()) ||
      root.hasAttribute('data-eye') !== tour.visit.active ||
      canvas.hasAttribute('data-walking') !== !!me()?.journey
    )
      renderMode()
  }
  return {
    step,
    follow,
    suspend() {
      live?.reset()
      if (approaching || consolePad.active || pending) overview()
      consolePad.clear()
      desk?.reset()
      player.pause()
      dismiss(false)
      highlight()
      hint.hidden = true
    },
    activate(visible: boolean) {
      active = visible
      root.hidden = !visible
      life = staff.life
      if (!visible) {
        live?.reset()
        lowerDesk()
        consolePad.clear()
        desk?.reset()
        player.pause()
        pending = undefined
        highlight()
        dismiss(false)
        hint.hidden = status.hidden = true
        document.documentElement.removeAttribute('data-auditorium-eye')
        delete canvas.dataset.seat
        canvas.removeAttribute('data-walking')
      } else {
        renderMode()
        sync()
      }
    },
    hit(x: number, y: number, click: boolean, persona: boolean) {
      if (approaching || consolePad.active || tour.travelling) return false
      const aimed = x < 0 ? undefined : target(tour, x, y)
      const spot = persona && !tour.visit.active && aimed !== 'lectern' ? undefined : aimed
      hint.hidden = true
      highlight(pending)
      if (!spot) return false
      const seat = typeof spot === 'object' ? spot : undefined
      if (seat && (occupied(seat) || !!me()?.journey)) return false
      if (click) {
        if (spot === 'lectern') void stage(true)
        else if (spot === 'screen') {
          if (live?.watching) {
            if (!tour.visit.active) move()
          }
          else if (player.video) player.toggle()
          else if (tour.visit.active) {
            if (!desk?.read()) panel(filmPane)
          }
          else move()
        } else move(spot)
      } else if (spot !== 'screen') {
        if (seat) highlight(seat)
        hint.textContent = seat ? seatName(seat) + ' · 入座' : live?.watching ? '申请上台' : '演讲台'
        hint.hidden = false
        hint.style.left = Math.max(6, Math.min(innerWidth - hint.offsetWidth - 6, x + 14)) + 'px'
        hint.style.top = Math.max(6, y - 41) + 'px'
      }
      return true
    },
  }
}
