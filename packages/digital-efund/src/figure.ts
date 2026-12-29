// The editor and contact list use the same mesh, palette and joints as the office.
// There is one static thumbnail renderer per window, never a WebGL context per row.
import * as T from 'three'
import { look, profileSVG, seedOf, type Identity } from './identity'
import { sculpt } from './sculpt'
import { menuIcon } from './figure-icons'
import { Worker } from './life'
import { animate } from './motion'
import type { Surfaces } from './surfaces'

type Person = Pick<Identity, 'id' | 'character' | 'appearance'>
type View = 'loop' | 'hair' | 'outfit'
const edge = 112

export function model(person: Person, crop: 'head' | 'outfit' | 'full' = 'full') {
  const paint = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.91 })
  const style = look(person)
  const rig = sculpt(style, { paint } as Surfaces, paint, crop)
  const actor = new Worker(0, seedOf(person.id))
  actor.pose = {
    x: 0,
    z: 0,
    yaw: 0,
    chair: 0,
    seat: 0,
    step: 0,
    walk: 0,
    progress: 0,
    effort: 1,
    place: { ...actor.place, kind: 'visit', x: 0, z: 0, yaw: 0, seat: 0, turn: 0 },
  }
  return {
    rig,
    actor,
    style,
    dispose() {
      rig.mesh.removeFromParent()
      rig.mesh.skeleton.dispose()
      rig.mesh.geometry.dispose()
      paint.dispose()
    },
  }
}

function studio(canvas: HTMLCanvasElement) {
  const context = canvas.getContext('webgl2', { antialias: true, alpha: true, powerPreference: 'low-power' })
  if (!context) throw new Error('3D 预览不可用')
  const renderer = new T.WebGLRenderer({ canvas, context, alpha: true, antialias: true })
  renderer.setClearColor(0, 0)
  const scene = new T.Scene()
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.05, 12)
  const key = new T.DirectionalLight(0xfff4e2, 2.18)
  key.position.set(-3, 5, 4)
  const rim = new T.DirectionalLight(0xffeed8, 2.9)
  rim.position.set(3, 3, -3)
  scene.add(new T.HemisphereLight(0xfffaff, 0xe6dbe1, 1.78), key, rim)
  return { renderer, scene, camera }
}

function aim(camera: T.OrthographicCamera, y: number, height: number, ratio = 1) {
  camera.left = (-height * ratio) / 2
  camera.right = -camera.left
  camera.top = height / 2
  camera.bottom = -camera.top
  camera.position.set(0, y + 0.32, 4)
  camera.lookAt(0, y, 0)
  camera.updateProjectionMatrix()
}

let thumbnails: ReturnType<typeof studio> | undefined
let idle: ReturnType<typeof setTimeout> | undefined
function leaving(event: PageTransitionEvent) {
  if (!event.persisted) release()
}
function release() {
  clearTimeout(idle)
  window.removeEventListener('pagehide', leaving)
  thumbnails?.renderer.dispose()
  thumbnails?.renderer.forceContextLoss()
  thumbnails = undefined
}
export function fallbackFace(person: Person, view: View = 'loop') {
  return (
    'data:image/svg+xml;charset=utf-8,' +
    encodeURIComponent(view === 'loop' ? profileSVG(person, true) : menuIcon(look(person), view === 'outfit'))
  )
}

// Optical framing pairs [span, vertical centre] in model units, indexed by
// haircut. Calibrated across all six poses to fill about 52% of each tile
// with opaque pixels, leaving space for the full silhouette at either turn.
// Use the same projection through a loop so blinking never changes scale.
const portraitFrames: [number, number][] = [
  [0.76, 0.06], [0.76, 0.06], [0.765, 0.06], [0.775, 0.065], // short
  [0.84, 0.023], [0.79, 0.099], [0.79, 0.019], [0.89, -0.014], // bob, bun, ponytail, long
  [0.72, 0.037], [0.78, 0.084], [0.765, 0.058], [0.825, 0.1], // cropped to curly
  [0.805, 0.049], [0.92, -0.018], [0.84, 0.099], [0.88, -0.025], // fringe to braids
  [0.735, 0.053], [0.96, 0.052], [0.88, 0.059], [0.795, 0.09], // part, half-up, side pony, spikes
]

// Bake blinks and different look directions into a horizontal strip. CSS can
// replay the loop when the list is visible, without running the 3D model.
export function renderThumbnail(person: Person, view: View) {
  if (thumbnails?.renderer.getContext().isContextLost()) release()
  if (!thumbnails) {
    thumbnails = studio(document.createElement('canvas'))
    window.addEventListener('pagehide', leaving)
  }
  const { renderer, scene, camera } = thumbnails
  clearTimeout(idle)
  idle = setTimeout(release, 45000)
  const count = view === 'loop' ? 6 : 1
  renderer.setSize(edge * count, edge, false)
  renderer.autoClear = false
  renderer.clear()
  const figure = model(person, view === 'outfit' ? 'outfit' : 'head')
  const { rig, actor, style } = figure
  scene.add(rig.mesh)
  try {
    const cut = style.haircut
    const hairYaw = cut === 6 ? 0.68 : cut === 18 ? -0.14 : 0.24
    actor.phase = 0
    for (let i = 0; i < count; i++) {
      animate(rig, style, actor, 2.7 + i * 0.2)
      // Re-use a constant base direction so cuts can be compared side by side.
      rig.mesh.rotation.y =
        (view === 'hair' ? hairYaw : view === 'outfit' ? -0.18 : [0, 0, 0.13, 0.25, -0.12, -0.24][i]) -
        rig.face.rotation.y
      rig.eyes.scale.y = i === 1 ? 0.05 : 1
      if (view === 'outfit') aim(camera, rig.body.position.y + 0.19, 0.973)
      else if (view === 'loop') {
        const [span, elevation] = portraitFrames[cut] ?? [1, 0.04]
        aim(camera, rig.face.position.y + elevation, span)
        // Centre the asymmetric side ponytail without shifting the gaze.
        camera.position.x = cut === 18 ? 0.072 : 0
      } else {
        const bun = cut === 5 || cut === 14 || cut === 17
        const longer = style.long && !bun && cut !== 18
        // The style picker also shows the back of the hair at a wider angle.
        const span = cut === 17 || cut === 18 ? 1.01 : bun ? 0.89 : longer ? 0.946 : cut >= 8 ? 0.812 : 0.735
        const elevation = cut === 17 ? 0.047 : bun ? 0.097 : longer ? -0.05 : cut >= 8 ? 0.083 : 0.048
        aim(camera, rig.face.position.y + elevation, span)
      }
      renderer.setViewport(edge * i, 0, edge, edge)
      renderer.render(scene, camera)
    }
    return renderer.domElement.toDataURL('image/png')
  } finally {
    figure.dispose()
  }
}

export function createPreview(canvas: HTMLCanvasElement, person: Person, closeUp: boolean, bottomInset = 0) {
  const { scene, renderer, camera } = studio(canvas)
  const media = matchMedia('(prefers-reduced-motion: reduce)')
  let figure = model(person)
  scene.add(figure.rig.mesh)
  let frame = 0,
    last = 0,
    turn = -0.14,
    focus = closeUp ? 1 : 0,
    target = focus,
    dirty = true
  const invalidate = () => {
    dirty = true
  }
  const size = new ResizeObserver(invalidate)
  size.observe(canvas)
  media.addEventListener('change', invalidate)
  function draw(now: number) {
    frame = requestAnimationFrame(draw)
    if (document.hidden || (!dirty && (media.matches || now - last < 1000 / 26))) return
    const width = canvas.clientWidth,
      height = canvas.clientHeight
    if (!width || !height) return
    if (dirty) {
      const ratio = Math.min(2, window.devicePixelRatio || 1)
      const w = Math.round(width * ratio),
        h = Math.round(height * ratio)
      if (canvas.width !== w || canvas.height !== h) renderer.setSize(w, h, false)
    }
    const { rig, style, actor } = figure
    const t = media.matches ? 2.6 : now / 1000
    animate(rig, style, actor, t)
    if (media.matches) rig.eyes.scale.y = 1
    rig.mesh.rotation.y = turn
    focus = media.matches ? target : T.MathUtils.damp(focus, target, 14, Math.max(0, now - last) * 0.001)
    const ratio = width / height
    // Frame the feet above the temporary controls. Reduce that inset as
    // we zoom in so the cropped figure reaches the edge of the viewport.
    const usable = height - Math.min(bottomInset, height * .2)
    const full = Math.max(2.34, 1.18 * usable / width)
    const extra = full * (height / usable - 1)
    const face = Math.max(1.1, (style.haircut === 18 ? 1.07 : 0.93) / ratio)
    aim(
      camera,
      T.MathUtils.lerp(full * 0.45 - extra / 2, rig.face.position.y + 0.012, focus),
      T.MathUtils.lerp(full + extra, face, focus),
      ratio,
    )
    renderer.render(scene, camera)
    last = now
    dirty = false
  }
  frame = requestAnimationFrame(draw)
  return {
    update(value: Person) {
      const next = model(value)
      figure.dispose()
      figure = next
      scene.add(next.rig.mesh)
      dirty = true
    },
    rotate(angle: number) {
      turn = angle
      dirty = true
    },
    zoom(detail: number) {
      target = Math.min(1, Math.max(0, detail))
      dirty = true
    },
    dispose() {
      cancelAnimationFrame(frame)
      size.disconnect()
      media.removeEventListener('change', invalidate)
      figure.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
    },
  }
}
