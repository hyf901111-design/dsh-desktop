import * as T from 'three'
import type { MarketFrame } from './market-flight'
import { Avenue, streetFinishes, disposeScene } from './hills-kit'
import { districtLights } from './hills-park'
import { garden, shell } from './hills-villas'
import { houseZ, type HomeDesign } from './home-design'

export type Preview = {
  root: T.Group
  width: number
  height: number
  focus?: [number, number, number]
  pitch?: number
  yaw?: number
  dispose: () => void
}

// A single WebGL context per open sheet. Images are copied to ordinary
// canvases so six choices do not compete with the live map for contexts.
export class Studio {
  private renderer = new T.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' })
  private scene = new T.Scene()
  private lights
  private finishes = streetFinishes()
  camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 176)
  private dimension = ''
  constructor(private night = false) {
    this.lights = districtLights(night, 25, new T.Vector3())
    this.lights.sun.shadow.mapSize.setScalar(1024)
    this.lights.sun.shadow.camera.updateProjectionMatrix()
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = T.PCFSoftShadowMap
    this.scene.add(this.lights.root)
  }
  exterior(d: HomeDesign, gardens = true): Preview {
    const avenue = new Avenue(this.night, this.finishes)
    const k = avenue.at()
    if (gardens) garden(k, d, true)
    shell(k.at(0, 0.14, gardens ? houseZ : 0), d, gardens)
    const root = avenue.finish()
    return {
      root,
      width: gardens ? 18.22 : d.width * 0.941 + 1.81,
      height: gardens ? 13.52 : d.level === 1 ? 7.14 : 10.41,
      focus: [0, gardens ? 1.483 : d.level === 1 ? 1.886 : 2.836, 0],
      pitch: gardens ? 0.524 : 0.389,
      yaw: 0.53,
      dispose: () => avenue.dispose(),
    }
  }
  paint(
    canvas: HTMLCanvasElement,
    view: Preview,
    angle = view.yaw ?? 0.53,
    elevation = view.pitch ?? 0.517,
    scale = 1,
    offset?: T.Vector3,
    shot?: MarketFrame,
  ) {
    const width = Math.max(1, Math.round(canvas.clientWidth || canvas.width)),
      height = Math.max(1, Math.round(canvas.clientHeight || canvas.height))
    const ratio = shot && shot.controls < 1
      ? Math.min(1.25, 1190 / width, 970 / height)
      : Math.min(2.25, Math.max(1.75, window.devicePixelRatio || 1), 1600 / width, 1400 / height)
    const w = Math.max(1, Math.round(width * ratio)),
      h = Math.max(1, Math.round(height * ratio))
    const id = w + 'x' + h
    if (this.dimension !== id) {
      this.renderer.setSize(w, h, false)
      this.dimension = id
    }
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
    }
    const aspect = w / h
    const span = (Math.max(view.height, view.width / aspect) * 0.5) / scale
    const lens = this.camera
    if (shot) {
      // Off-axis framing keeps the projected foundation under the moving
      // map anchor without a second pan or an intermediate canvas crop.
      lens.left = (-width / 2 - shot.x) / shot.pixels
      lens.right = (width / 2 - shot.x) / shot.pixels
      lens.top = (height / 2 + shot.y) / shot.pixels
      lens.bottom = (-height / 2 + shot.y) / shot.pixels
    } else Object.assign(lens, { left: -span * aspect, right: span * aspect, top: span, bottom: -span })
    lens.updateProjectionMatrix()
    const center = new T.Vector3(...(view.focus ?? [0, 0, 0]))
    if (offset) center.add(offset)
    lens.position.setFromSphericalCoords(64, Math.PI / 2 - elevation, angle).add(center)
    lens.lookAt(center)
    this.scene.add(view.root)
    this.renderer.render(this.scene, lens)
    this.scene.remove(view.root)
    const context = canvas.getContext('2d')!
    context.clearRect(0, 0, w, h)
    context.drawImage(this.renderer.domElement, 0, 0)
  }
  still(canvas: HTMLCanvasElement, scene: Preview) {
    try {
      this.paint(canvas, scene)
    } finally {
      scene.dispose()
    }
  }
  // Hidden zones retain their models and 2D thumbnails, not a second
  // full-size MSAA surface. The next paint restores the requested size.
  park() {
    if (!this.dimension) return
    this.dimension = ''
    this.renderer.setDrawingBufferSize(1, 1, 1)
    const { shadow } = this.lights.sun
    shadow.map?.dispose()
    shadow.map = null
  }
  dispose() {
    this.lights.dispose()
    this.finishes.dispose()
    this.renderer.dispose()
    this.renderer.forceContextLoss()
  }
}

export function exhibit(root: T.Group, width: number, height: number, y: number, pitch = 0.61, yaw = 0.49): Preview {
  return { root, width, height, focus: [0, y, 0], pitch, yaw, dispose: () => disposeScene(root) }
}
