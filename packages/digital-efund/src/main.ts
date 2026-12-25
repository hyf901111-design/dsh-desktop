import { desktop } from './desktop'
import * as T from 'three'
import { buildOffice } from './floor'
import { areas, focus, Tour, type Area } from './camera'
import { createRenderer } from './render'
import { lighting } from './lighting'
import { bind } from './controls'
import { mountChat } from './chat'
import { makeStaff } from './actors'
import { Room } from './room'
import { pointsAtRoom } from './meeting-display'

const status = document.getElementById('loading')!
const canvas = document.getElementById('view') as HTMLCanvasElement
function notice(text: string) {
  status.textContent = text
  status.hidden = false
}

async function start() {
  if (
    !canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      stencil: false,
      powerPreference: 'high-performance',
    })
  ) {
    document.getElementById('dock')!.hidden = true
    return notice('请开启浏览器的 WebGL 2 硬件加速后重新打开。')
  }
  const { scene, north, cutaway, surfaces, steam } = await buildOffice()
  const renderer = createRenderer(canvas, steam)
  const light = lighting(scene, surfaces)
  const reduce = matchMedia('(prefers-reduced-motion: reduce)')
  const abort = new AbortController()
  const { signal } = abort
  let frame = 0,
    lost = false,
    paused = false,
    last = 0,
    elapsed = 0,
    lastShadow = -1,
    key = '',
    clock = -1
  let redraw = true
  const loop = () => {
    if (!frame && !lost && !document.hidden && !signal.aborted) frame = requestAnimationFrame(paint)
  }
  const request = () => {
    redraw = true
    loop()
  }
  const tour = new Tour(request, reduce)
  const staff = makeStaff(scene, surfaces, !!desktop)
  let chat: ReturnType<typeof mountChat>
  const room = new Room(
    tour,
    staff,
    north,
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
  chat = mountChat(
    (state) => room.setState(state),
    signal,
    (id) => room.open(id),
    (text) => room.shareDraft(text),
  )
  bind(
    canvas,
    tour,
    () => {
      paused = !paused
      last = 0
      request()
    },
    (x, y, select) => {
      const person = x < 0 ? undefined : staff.pick(tour.camera, x, y, canvas)
      const meeting = x >= 0 && !person && pointsAtRoom(tour.camera, x, y, canvas, room.isOpen)
      if (select) {
        if (person) {
          if (room.preview) room.open()
          else {
            room.close()
            chat.choose(person)
          }
        } else if (meeting && (!room.isOpen || desktop)) room.open()
        else if (!meeting && room.isOpen) room.close()
      } else chat.hover(room.isOpen ? undefined : person, x, y, meeting && !room.isOpen)
      return !!person || meeting
    },
    signal,
  )
  let bufferWidth = 0,
    bufferHeight = 0
  const resize = (force = false) => {
    const { clientWidth: w, clientHeight: h } = canvas
    if (lost || !w || !h) return
    if (!force && w === bufferWidth && h === bufferHeight) return
    bufferWidth = w
    bufferHeight = h
    renderer.resize(w, h)
    tour.resize(w, h)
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
      resize(true)
      resume()
    },
    { signal },
  )

  function paint(now: number) {
    frame = 0
    if (!bufferWidth || !bufferHeight) {
      resize()
      if (!bufferWidth || !bufferHeight) return
    }
    if (!redraw && last && now - last < 1000 / 30 - 1) {
      loop()
      return
    }
    const steps = paused || !last ? 0 : Math.max(0, Math.min((now - last) / 1000, 0.13))
    elapsed += steps
    last = now
    redraw = false
    const view = tour.update(now)
    const projection = view.eye ? 'inside' : 'overview'
    if (canvas.dataset.projection !== projection) canvas.dataset.projection = projection
    const date = new Date()
    const stamp = Math.floor(date.getTime() / 15000) + date.getTimezoneOffset() * 1e10
    const timeChanged = stamp !== clock || projection !== key.split('|')[0]
    if (timeChanged) {
      const root = document.documentElement
      const scheme = desktop && root.dataset.odysseyTheme
      const night = light(date, view.eye, scheme === 'light' || scheme === 'dark' ? scheme : undefined)
      root.toggleAttribute('data-night', night)
      clock = stamp
    }
    const walls = projection + '|' + cutaway(view)
    const progress = staff.update(steps, elapsed, view.yaw, view.eye ? view : undefined)
    room.update(progress, steps)
    const shadows = walls !== key || timeChanged || now - lastShadow > 88
    if (shadows) lastShadow = now
    key = walls
    renderer.render(scene, tour.camera, focus, view.closeUp, shadows)
    renderer.present(tour.camera, elapsed * 1000)
    status.hidden = true
    if (!canvas.dataset.ready) canvas.dataset.ready = 'true'
    if (view.moving) request()
    else if (!paused) loop()
  }
  resize()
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
  window.addEventListener('hashchange', locate, { signal })
  window.addEventListener(
    'pagehide',
    (event) => {
      if (event.persisted) return
      abort.abort()
      clearInterval(timer)
      cancelAnimationFrame(frame)
      const materials = new Set<T.Material>()
      const geometries = new Set<T.BufferGeometry>()
      scene.traverse((item) => {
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
      renderer.dispose()
    },
    { signal },
  )
}
start().catch((error) => {
  console.error(error)
  notice('场景未能载入，请重新打开。')
})
