import * as T from 'three'

// Keep the original camera, MSAA and pixel grid, but allocate one strip
// of the atlas at a time. A four-pixel gutter keeps the 2x downsampling
// filter away from the cut. The south panorama uses a 432px-high buffer.
export function paintAtlas(renderer: T.WebGLRenderer, target: HTMLCanvasElement, sample: 1 | 2, draw: () => void) {
  const canvas = renderer.domElement
  const rows = Math.ceil(target.height / 4)
  const gutter = sample === 2 ? 4 : 0
  const width = target.width * sample
  const height = (rows + gutter * 2) * sample
  if (renderer.getPixelRatio() !== 1 || canvas.width < width || canvas.height !== height) {
    // Three writes width first. Avoid briefly allocating the full atlas
    // width at the old street's (possibly portrait) drawing-buffer height.
    if (canvas.height > height && canvas.width < width) canvas.height = 1
    renderer.setDrawingBufferSize(width, height, 1)
  }
  const ctx = target.getContext('2d')!
  ctx.imageSmoothingQuality = 'high'
  for (let y = 0; y < target.height; y += rows) {
    const top = Math.max(0, Math.min(y - gutter, target.height - height / sample))
    // GL measures from the bottom. Canvas and the map measure from the top.
    renderer.setViewport(0, (top - target.height) * sample + height, width, target.height * sample)
    draw()
    ctx.save()
    ctx.beginPath()
    ctx.rect(0, y, target.width, rows)
    ctx.clip()
    ctx.drawImage(canvas, 0, 0, width, height, 0, top, target.width, height / sample)
    ctx.restore()
  }
}

type Finish = 'stone' | 'light' | 'glow' | 'shade'
type Form =
  | 'block'
  | 'post'
  | 'ball'
  | 'crown'
  | 'pine'
  | 'hip'
  | 'gable'
  | 'leaf'
  | 'pool'
  | 'disc'
  | 'arch'
  | 'plane'
  | 'dome'
  | 'vault'
  | 'mansard'
  | 'shed'
type Pieces = { form: Form; finish: Finish; matrices: number[]; tints: number[]; lots: number[] }
const pi = Math.PI

// A few indexed silhouettes keep the outline crisp even when the camera
// flies straight up to an eave or follows a palm frond.
function sculpture(points: number[][], faces: number[][]) {
  const geo = new T.BufferGeometry()
  const p: number[] = []
  for (const face of faces)
    for (let i = 2; i < face.length; i++) {
      for (const index of [face[0]!, face[i - 1]!, face[i]!]) p.push(...points[index]!)
    }
  geo.setAttribute('position', new T.Float32BufferAttribute(p, 3))
  geo.computeVertexNormals()
  return geo
}
function roof(span: number) {
  return sculpture(
    [
      [-0.5, 0, 0.5],
      [0.5, 0, 0.5],
      [0.5, 0, -0.5],
      [-0.5, 0, -0.5],
      [-span, 1, 0],
      [span, 1, 0],
    ],
    [
      [0, 1, 5, 4],
      [1, 2, 5],
      [2, 3, 4, 5],
      [3, 0, 4],
      [0, 3, 2, 1],
    ],
  )
}
function shape(form: Form): T.BufferGeometry {
  switch (form) {
    case 'block':
      return new T.BoxGeometry()
    case 'post':
      return new T.CylinderGeometry(0.88, 1, 1, 9)
    case 'crown':
      return new T.IcosahedronGeometry(1, 1)
    case 'ball':
      return new T.IcosahedronGeometry(1)
    case 'pine':
      return new T.ConeGeometry(1, 1, 8)
    case 'disc':
      return new T.CylinderGeometry(1, 1, 1, 36)
    case 'pool':
      return new T.CylinderGeometry(1, 1, 1, 12)
    case 'dome':
      return new T.SphereGeometry(1, 20, 8, 0, pi * 2, 0, pi / 2)
    case 'vault':
      return new T.CylinderGeometry(1, 1, 1, 18, 1, false, -pi / 2, pi).rotateX(-pi / 2)
    case 'mansard':
      return sculpture(
        [
          [-0.5, 0, 0.5],
          [0.5, 0, 0.5],
          [0.5, 0, -0.5],
          [-0.5, 0, -0.5],
          [-0.381, 1, 0.362],
          [0.381, 1, 0.362],
          [0.381, 1, -0.362],
          [-0.381, 1, -0.362],
        ],
        [
          [0, 1, 5, 4],
          [1, 2, 6, 5],
          [2, 3, 7, 6],
          [3, 0, 4, 7],
          [4, 5, 6, 7],
          [3, 2, 1, 0],
        ],
      )
    case 'shed':
      return sculpture(
        [
          [-0.5, 0, 0.5],
          [0.5, 0, 0.5],
          [0.5, 0, -0.5],
          [-0.5, 0, -0.5],
          [-0.5, 1, -0.5],
          [0.5, 1, -0.5],
        ],
        [
          [0, 1, 5, 4],
          [1, 2, 5],
          [2, 3, 4, 5],
          [3, 0, 4],
          [0, 3, 2, 1],
        ],
      )
    case 'hip':
      return roof(0.245)
    case 'gable':
      return roof(0.5)
    case 'plane':
      return new T.PlaneGeometry().rotateX(-pi / 2)
    case 'arch': {
      const arch = new T.Shape()
      arch.moveTo(-0.5, -0.5)
      arch.lineTo(0.5, -0.5)
      arch.lineTo(0.5, 0.14)
      arch.bezierCurveTo(0.5, 0.62, -0.5, 0.62, -0.5, 0.14)
      return new T.ShapeGeometry(arch, 10)
    }
    case 'leaf':
      return sculpture(
        [
          [0, 0, 0],
          [-0.42, 0.38, 0.32],
          [0, 0.51, 0.4],
          [0.46, 0.36, 0.34],
          [-0.33, 0.23, 0.7],
          [0, 0.31, 0.76],
          [0.33, 0.17, 0.74],
          [0, -0.52, 1],
        ],
        [
          [0, 1, 2],
          [0, 2, 3],
          [1, 4, 5, 2],
          [2, 5, 6, 3],
          [4, 7, 5],
          [5, 7, 6],
        ],
      )
  }
}

export function disposeScene(root: T.Object3D) {
  const geometry = new Set<T.BufferGeometry>()
  root.traverse((node) => {
    if (node instanceof T.InstancedMesh) node.dispose()
    if (node instanceof T.Mesh) geometry.add(node.geometry)
  })
  for (const item of geometry) item.dispose()
  root.removeFromParent()
}

export class Avenue {
  private pieces = new Map<string, Pieces>()
  private placements: { mesh: T.InstancedMesh; placements: Map<number, number[]>; saved?: Float32Array }[] = []
  readonly root = new T.Group()
  private hidden = 0
  constructor(
    readonly night: boolean,
    readonly finishes: Record<Finish, T.Material>,
  ) {}
  at(x = 0, y = 0, z = 0, yaw = 0, lot = 0) {
    return new Builder(this, new T.Matrix4().makeRotationY(yaw).setPosition(x, y, z), lot)
  }
  add(form: Form, finish: Finish, m: T.Matrix4, color: number, lot: number) {
    // Cull whole blocks, including their instance data. A close-up of one
    // front door should not redraw every balcony on the far hill.
    const key =
      form + finish + '/' + Math.floor((m.elements[12] + 37) / 74) + '/' + Math.floor((m.elements[14] + 37) / 74)
    let group = this.pieces.get(key)
    if (!group) {
      group = { form, finish, matrices: [], tints: [], lots: [] }
      this.pieces.set(key, group)
    }
    m.toArray(group.matrices, group.matrices.length)
    group.tints.push(color)
    group.lots.push(lot)
  }
  finish() {
    const shapes = new Map<Form, T.BufferGeometry>()
    const color = new T.Color()
    for (const { form, finish, matrices, tints, lots } of this.pieces.values()) {
      let geometry = shapes.get(form)
      if (!geometry) shapes.set(form, (geometry = shape(form)))
      const mesh = new T.InstancedMesh(geometry, this.finishes[finish], lots.length)
      mesh.instanceMatrix.array.set(matrices)
      const placements = new Map<number, number[]>()
      lots.forEach((lot, i) => {
        mesh.setColorAt(i, color.setHex(tints[i]!))
        if (!lot) return
        let indices = placements.get(lot)
        if (!indices) placements.set(lot, (indices = []))
        indices.push(i)
      })
      if (placements.size) this.placements.push({ mesh, placements })
      mesh.castShadow = mesh.receiveShadow = finish === 'stone'
      mesh.computeBoundingSphere()
      if (finish === 'glow') mesh.renderOrder = 2
      this.root.add(mesh)
    }
    this.pieces.clear()
    return this.root
  }
  // Hide only the shell of the visited property. Its garden, neighbors
  // and terrace stay exactly where they were on the approach.
  cutaway(lot: number) {
    if (this.hidden === lot) return
    const blank = new T.Matrix4().makeTranslation(0, -2000, 0)
    // Keep a copy only of the instances hidden at this moment. The other
    // blocks need neither a duplicate matrix array nor a GPU upload.
    for (const group of this.placements) {
      const { mesh, placements, saved } = group
      const previous = placements.get(this.hidden)
      const next = placements.get(lot)
      if (!previous && !next) continue
      const data = mesh.instanceMatrix.array
      if (previous && saved) {
        previous.forEach((i, j) => data.set(saved.subarray(j * 16, j * 16 + 16), i * 16))
        group.saved = undefined
      }
      if (next) {
        const backup = new Float32Array(next.length * 16)
        next.forEach((i, j) => {
          backup.set(data.subarray(i * 16, i * 16 + 16), j * 16)
          mesh.setMatrixAt(i, blank)
        })
        group.saved = backup
      }
      mesh.instanceMatrix.needsUpdate = true
    }
    this.hidden = lot
  }
  dispose() {
    disposeScene(this.root)
    this.placements.length = 0
    this.pieces.clear()
  }
}

const rotation = (yaw: number, pitch: number, roll: number) =>
  new T.Matrix4().makeRotationFromEuler(new T.Euler(pitch, yaw, roll, 'YXZ'))
export class Builder {
  constructor(
    private avenue: Avenue,
    private basis: T.Matrix4,
    private lot: number,
  ) {}
  get night() {
    return this.avenue.night
  }
  at(x: number, y: number, z: number, yaw = 0, scale = 1, pitch = 0, roll = 0, lot = this.lot) {
    const frame = rotation(yaw, pitch, roll).setPosition(x, y, z)
    if (scale !== 1) frame.scale(new T.Vector3(scale, scale, scale))
    return new Builder(this.avenue, this.basis.clone().multiply(frame), lot)
  }
  shape(
    form: Form,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    tint: number,
    finish: Finish = 'stone',
  ) {
    const frame = new T.Matrix4().makeScale(w, h, d).setPosition(x, y, z)
    this.avenue.add(form, finish, frame.premultiply(this.basis), tint, this.lot)
  }
  box(x: number, y: number, z: number, w: number, h: number, d: number, color: number, finish: Finish = 'stone') {
    this.shape('block', x, y, z, w, h, d, color, finish)
  }
  orb(x: number, y: number, z: number, w: number, h: number, d: number, color: number) {
    this.shape('ball', x, y, z, w, h, d, color)
  }
  post(x: number, y: number, z: number, r: number, h: number, color: number) {
    this.shape('post', x, y, z, r, h, r, color)
  }
  light(x: number, y: number, z: number, w: number, d: number, tint = 0xffc879) {
    if (this.night) this.shape('plane', x, y, z, w, 1, d, tint, 'glow')
  }
  shade(x: number, y: number, z: number, w: number, d: number) {
    this.shape('plane', x, y, z, w, 1, d, 0x121b26, 'shade')
  }
}

export function streetFinishes() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 96
  const ctx = canvas.getContext('2d')!
  const halo = ctx.createRadialGradient(48, 48, 0, 48, 48, 48)
  halo.addColorStop(0, '#fff')
  halo.addColorStop(0.38, '#ffffff80')
  halo.addColorStop(0.8, '#ffffff16')
  halo.addColorStop(1, '#ffffff00')
  ctx.fillStyle = halo
  ctx.fillRect(0, 0, 96, 96)
  const map = new T.CanvasTexture(canvas)
  const stone = new T.MeshLambertMaterial({ side: T.DoubleSide, flatShading: true, forceSinglePass: true })
  const light = new T.MeshBasicMaterial({ side: T.DoubleSide })
  const glow = new T.MeshBasicMaterial({
    map,
    transparent: true,
    opacity: 0.44,
    depthWrite: false,
    blending: T.AdditiveBlending,
  })
  const shade = new T.MeshBasicMaterial({ map, transparent: true, opacity: 0.42, depthWrite: false })
  return {
    stone,
    light,
    glow,
    shade,
    dispose() {
      map.dispose()
      for (const item of [stone, light, glow, shade]) item.dispose()
    },
  }
}
