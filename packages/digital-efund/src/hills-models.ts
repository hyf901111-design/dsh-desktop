import * as T from 'three'
import { Avenue, streetFinishes } from './hills-kit'
import { districtLights } from './hills-park'
import { shell, garden } from './hills-villas'
import { type HomeDesign, houseZ } from './home-design'

// One lens and one drawing surface for all three scale models. This renders
// only on a resize or a drag. It does not run a second animation loop.
export function displayModels(canvas: HTMLCanvasElement, designs: HomeDesign[]) {
  const renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' })
  const lights = districtLights(false, 56, new T.Vector3())
  const finishes = streetFinishes()
  const scene = new T.Scene()
  scene.add(lights.root)
  const lens = new T.OrthographicCamera(-27, 27, 8.38, -8.38, 0.05, 148)
  lens.position.set(0, 31, 42)
  lens.lookAt(0, 1.08, 0)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  lights.sun.shadow.camera.updateProjectionMatrix()
  const plots = designs.map((d, i) => {
    const lot = new Avenue(false, finishes)
    const base = lot.at()
    garden(base, d, true)
    shell(base.at(0, 0.14, houseZ), d)
    const model = lot.finish()
    model.position.x = 18 * (i - 1)
    scene.add(model)
    return lot
  })
  let angle = -0.496,
    frame = 0
  let pointer: { id: number; x: number; angle: number } | undefined
  function draw() {
    frame = 0
    plots.forEach((p) => (p.root.rotation.y = angle))
    renderer.render(scene, lens)
  }
  function turn(next: number) {
    angle = next
    if (!frame) frame = requestAnimationFrame(draw)
  }
  function resize() {
    const width = Math.max(canvas.clientWidth, 1)
    const resolution = Math.min(2316, Math.ceil(width * Math.max(2, window.devicePixelRatio || 1)))
    const height = Math.round((resolution * 16.76) / 54)
    if (canvas.width === resolution && canvas.height === height) return
    renderer.setSize(resolution, height, false)
    turn(angle)
  }
  const obs = new ResizeObserver(resize)
  obs.observe(canvas)
  resize()
  canvas.onpointerdown = (e) => {
    if (e.button || !e.isPrimary) return
    pointer = { id: e.pointerId, x: e.clientX, angle }
    canvas.setPointerCapture(e.pointerId)
  }
  canvas.onpointermove = (e) => {
    if (pointer?.id === e.pointerId) turn(pointer.angle + ((e.clientX - pointer.x) * 9) / canvas.clientWidth)
  }
  canvas.onlostpointercapture = () => (pointer = undefined)
  canvas.ondblclick = () => turn(-0.496)
  canvas.onkeydown = (e) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home'].includes(e.key)) return
    e.preventDefault()
    turn(e.key === 'Home' ? -0.496 : angle + ((e.key === 'ArrowLeft' ? -1 : 1) * Math.PI) / 12)
  }
  return () => {
    obs.disconnect()
    cancelAnimationFrame(frame)
    canvas.onpointerdown =
      canvas.onpointermove =
      canvas.onlostpointercapture =
      canvas.ondblclick =
      canvas.onkeydown =
        null
    plots.forEach((p) => p.dispose())
    lights.dispose()
    finishes.dispose()
    renderer.dispose()
    renderer.forceContextLoss()
  }
}
