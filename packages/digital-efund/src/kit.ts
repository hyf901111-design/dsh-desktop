import { glassFill } from './computer-flight'
import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

export const PI = Math.PI
export const TAU = PI * 2
export const sides = [-1, 1]
export type XYZ = [number, number, number]
export type Surface = T.Material
export type Monitor = { desk: string; matrix: T.Matrix4; bezel: T.Vector3[] }

export function monitors(layer: T.Object3D): Monitor[] {
  return layer.userData.monitors ?? []
}

export function screenPose(matrix: T.Matrix4) {
  const normal = new T.Vector3().setFromMatrixColumn(matrix, 2).normalize()
  const size = new T.Vector3().setFromMatrixScale(matrix)
  return {
    center: new T.Vector3().setFromMatrixPosition(matrix),
    normal,
    yaw: Math.atan2(normal.x, normal.z),
    pitch: Math.asin(normal.y),
    ratio: size.x / size.y,
    span: (aspect: number) => Math.max(size.y, size.x / aspect) / glassFill,
  }
}

export { random } from './random'

// One mesh per finish and cutaway layer. Baking local frames here lets small props
// share a draw call even when the furniture they belong to faces different ways.
class Batch {
  positions: number[] = []
  normals: number[] = []
  colors: number[] = []
  uv: number[] = []
  indices: number[] = []

  append(shape: T.BufferGeometry, matrix: T.Matrix4, tint: number, gain: number) {
    const { position, normal, uv } = shape.attributes
    const start = this.positions.length / 3
    const rgb = new T.Color(tint).multiplyScalar(gain)
    const norm = new T.Matrix3().getNormalMatrix(matrix)
    const v = new T.Vector3()
    for (let i = 0; i < position.count; i++) {
      v.fromBufferAttribute(position, i).applyMatrix4(matrix)
      this.positions.push(v.x, v.y, v.z)
      v.fromBufferAttribute(normal, i).applyNormalMatrix(norm)
      this.normals.push(v.x, v.y, v.z)
      this.colors.push(rgb.r, rgb.g, rgb.b)
      this.uv.push(uv.getX(i), uv.getY(i))
    }
    if (shape.index) {
      for (const idx of shape.index.array) this.indices.push(start + idx)
    } else {
      for (let i = 0; i < position.count; i++) this.indices.push(start + i)
    }
  }

  finish(surface: Surface) {
    const geometry = new T.BufferGeometry()
    for (const [key, source, size] of [
      ['position', this.positions, 3],
      ['normal', this.normals, 3],
      ['color', this.colors, 3],
      ['uv', this.uv, 2],
    ] as const)
      geometry.setAttribute(key, new T.Float32BufferAttribute(source, size))
    geometry.setIndex(this.indices)
    const mesh = new T.Mesh(geometry, surface)
    mesh.castShadow = !surface.transparent && surface instanceof T.MeshStandardMaterial
    mesh.receiveShadow = surface instanceof T.MeshStandardMaterial
    mesh.renderOrder = surface.userData.order || 0
    mesh.matrixAutoUpdate = false
    return mesh
  }
}

const cube = new T.BoxGeometry()
const quad = new T.PlaneGeometry()
const stone = new T.IcosahedronGeometry(1)
const bulb = new T.IcosahedronGeometry(1, 1)
const shapes = new Map<string, T.BufferGeometry>()
function cached(key: string, make: () => T.BufferGeometry) {
  if (!shapes.has(key)) shapes.set(key, make())
  return shapes.get(key)!
}

function roundedBox(w: number, h: number, d: number, radius: number) {
  return cached(`soft/${w}/${h}/${d}/${radius}`, () => new RoundedBoxGeometry(w, h, d, 1, radius))
}

const casingVertices = new WeakMap<T.BufferGeometry, T.Vector3[]>()
function corners(shape: T.BufferGeometry) {
  const vertices = casingVertices.get(shape)
  if (vertices) return vertices
  const position = shape.getAttribute('position')
  const points = new Map<string, T.Vector3>()
  for (let i = 0; i < position.count; i++) {
    const p = new T.Vector3().fromBufferAttribute(position, i)
    points.set(p.toArray().join(','), p)
  }
  const unique = Array.from(points.values())
  casingVertices.set(shape, unique)
  return unique
}

function frame(x: number, y: number, z: number, yaw: number, pitch: number, roll: number) {
  return new T.Matrix4().makeRotationFromEuler(new T.Euler(pitch, yaw, roll, 'YXZ')).setPosition(x, y, z)
}

export class Kit {
  private constructor(
    readonly surfaces: import('./surfaces').Surfaces,
    private batches: Map<Surface, Batch>,
    private transform: T.Matrix4,
    private steam: T.Vector3[],
    private layer: T.Group,
  ) {}

  static build(name: string, surfaces: import('./surfaces').Surfaces, assemble: (k: Kit) => void) {
    const group = new T.Group()
    group.name = name
    const batches = new Map<Surface, Batch>()
    const steam: T.Vector3[] = []
    assemble(new Kit(surfaces, batches, new T.Matrix4(), steam, group))
    group.userData.steam = steam
    for (const [surface, batch] of batches) group.add(batch.finish(surface))
    return group
  }

  at(x: number, y: number, z: number, yaw = 0, scale = 1, pitch = 0, roll = 0) {
    const local = frame(x, y, z, yaw, pitch, roll)
    if (scale !== 1) local.scale(new T.Vector3(scale, scale, scale))
    return new Kit(this.surfaces, this.batches, this.transform.clone().multiply(local), this.steam, this.layer)
  }

  mount(object: T.Object3D) {
    object.applyMatrix4(this.transform)
    this.layer.add(object)
  }

  warmCup() {
    this.steam.push(new T.Vector3(0, 0.126, 0).applyMatrix4(this.transform))
  }

  shape(geo: T.BufferGeometry, matrix: T.Matrix4, color: number, surface: Surface = this.surfaces.paint, gain = 1) {
    let batch = this.batches.get(surface)
    if (!batch) this.batches.set(surface, (batch = new Batch()))
    batch.append(geo, new T.Matrix4().multiplyMatrices(this.transform, matrix), color, gain)
  }

  box(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: number,
    surface: Surface = this.surfaces.paint,
    gain = 1,
  ) {
    this.shape(cube, new T.Matrix4().makeScale(w, h, d).setPosition(x, y, z), color, surface, gain)
  }

  round(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    radius: number,
    color: number,
    surface: Surface = this.surfaces.paint,
  ) {
    const geo = roundedBox(w, h, d, radius)
    this.shape(geo, new T.Matrix4().setPosition(x, y, z), color, surface)
  }

  // A horizontal slab with rounded ends, independent of the thickness.
  slab(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    radius: number,
    color: number,
    surface: Surface = this.surfaces.paint,
    gain = 1,
  ) {
    const geo = cached(`slab/${w}/${d}/${radius}`, () => {
      const a = w / 2,
        b = d / 2,
        r = Math.min(radius, a, b)
      const s = new T.Shape()
      s.moveTo(-a + r, -b)
      s.lineTo(a - r, -b)
      s.quadraticCurveTo(a, -b, a, -b + r)
      s.lineTo(a, b - r)
      s.quadraticCurveTo(a, b, a - r, b)
      s.lineTo(-a + r, b)
      s.quadraticCurveTo(-a, b, -a, b - r)
      s.lineTo(-a, -b + r)
      s.quadraticCurveTo(-a, -b, -a + r, -b)
      const result = new T.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false, curveSegments: 5 })
      result.translate(0, 0, -0.5).rotateX(-PI / 2)
      const { uv, normal } = result.attributes
      for (let i = 0; i < uv.count; i++) {
        if (Math.abs(normal.getY(i)) > 0.99) uv.setXY(i, uv.getX(i) / w + 0.5, uv.getY(i) / d + 0.5)
      }
      return result
    })
    this.shape(geo, new T.Matrix4().makeScale(1, h, 1).setPosition(x, y, z), color, surface, gain)
  }

  cyl(
    x: number,
    y: number,
    z: number,
    r: number,
    h: number,
    color: number,
    surface: Surface = this.surfaces.paint,
    top = 1,
    n = 12,
    gain = 1,
  ) {
    const geo = cached(`column/${n}/${top}`, () => new T.CylinderGeometry(top, 1, 1, n))
    this.shape(geo, new T.Matrix4().makeScale(r, h, r).setPosition(x, y, z), color, surface, gain)
  }

  rod(a: XYZ, b: XYZ, r: number, color: number, surface: Surface = this.surfaces.paint, top = 1, n = 6) {
    const v = new T.Vector3(...a),
      end = new T.Vector3(...b),
      dir = end.clone().sub(v)
    const len = dir.length()
    const q = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), dir.normalize())
    const geo = cached(`column/${n}/${top}`, () => new T.CylinderGeometry(top, 1, 1, n))
    this.shape(geo, new T.Matrix4().compose(v.lerp(end, 0.5), q, new T.Vector3(r, len, r)), color, surface)
  }

  ellipsoid(
    x: number,
    y: number,
    z: number,
    rx: number,
    ry: number,
    rz: number,
    color: number,
    surface: Surface = this.surfaces.paint,
    detail = false,
    gain = 1,
  ) {
    this.shape(
      detail ? bulb : stone,
      new T.Matrix4().makeScale(rx, ry, rz).setPosition(x, y, z),
      color,
      surface,
      gain,
    )
  }

  ring(
    x: number,
    y: number,
    z: number,
    r: number,
    thickness: number,
    color: number,
    surface: Surface = this.surfaces.paint,
    gain = 1,
  ) {
    const geo = cached(`ring/${r}/${thickness}`, () => new T.TorusGeometry(r, thickness, 6, 32).rotateX(PI / 2))
    this.shape(geo, new T.Matrix4().setPosition(x, y, z), color, surface, gain)
  }

  // Save the actual casing vertices before batching. Its thickness and the
  // offset between the glass and the chin matter at oblique viewing angles.
  bezel(y: number, w: number, h: number, d: number, radius: number, color: number, surface = this.surfaces.paint) {
    const shape = radius ? roundedBox(w, h, d, radius) : cube
    const local = new T.Matrix4().makeTranslation(0, y, 0)
    if (!radius) local.scale(new T.Vector3(w, h, d))
    this.shape(shape, local, color, surface)
    const matrix = new T.Matrix4().multiplyMatrices(this.transform, local)
    return corners(shape).map(p => p.clone().applyMatrix4(matrix))
  }

  // The flight still targets the glass, independently of the outer casing.
  monitor(desk: string, bezel: T.Vector3[], y: number, z: number, w: number, h: number, material = this.surfaces.computer, gain = 1) {
    const matrix = this.transform.clone().multiply(new T.Matrix4().makeScale(w, h, 1).setPosition(0, y, z))
    const screens: Monitor[] = this.layer.userData.monitors ??= []
    screens.push({ desk, matrix, bezel })
    this.face(0, y, z, w, h, material, 0xffffff, gain)
  }

  face(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    surface: Surface,
    color = 0xffffff,
    gain = 1,
    pitch = 0,
  ) {
    this.shape(quad, frame(x, y, z, 0, pitch, 0).scale(new T.Vector3(w, h, 1)), color, surface, gain)
  }

  shadow(x: number, y: number, z: number, length: number, width: number) {
    this.face(x, y + 0.004, z, length, width, this.surfaces.contact, 0x1b0c29, 1, -PI / 2)
  }
}
