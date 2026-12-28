import * as T from 'three'
import { Avenue, type Builder, type streetFinishes } from './hills-kit'
import { houseFrame, styledHome } from './hills-styles'
import { garden, canopy, shell } from './hills-villas'
import { houseZ, type HomeDesign } from './home-design'
import { pathsToDoors, type Parcel } from './hills-park'
import { distance, yardDepth } from './hills-plan'
import { sides } from './kit'

const { smoothstep, lerp } = T.MathUtils
type Finishes = ReturnType<typeof streetFinishes>

// In seconds from the first rendered frame, independent of frame rate.
// The camera moves off the sample view while the plot is being prepared.
export const buildSeconds = 3.85
export function constructionPhase(t: number) {
  return t < 0.69
    ? '铺设地基'
    : t < 1.61
      ? '搭建梁柱'
      : t < 2.44
        ? '安装墙体和门窗'
        : t < 3.05
          ? '铺设屋顶'
          : '布置庭院'
}

// A temporary timber skeleton. Each member runs from one actual joint to
// the next. The studs sit just inside the finished walls, so the cladding
// covers them naturally as it rises. No scaling of the complete building.
function framing(d: HomeDesign, material: T.Material) {
  const { w, z, depth, height, ridge } = houseFrame(d)
  const x = w / 2 - 0.092,
    back = -z / 2 + 0.093,
    front = back + depth - 0.186
  const eave = height - 0.088
  const beams: {
    start: number
    duration: number
    a: T.Vector3
    delta: T.Vector3
    rotation: T.Quaternion
    size: number
  }[] = []
  const up = new T.Vector3(0, 1, 0)
  const joint = (x: number, y: number, z: number) => new T.Vector3(x, y, z)
  function timber(a: T.Vector3, b: T.Vector3, start: number, duration: number, size = 0.116) {
    const delta = b.clone().sub(a)
    const rotation = new T.Quaternion().setFromUnitVectors(up, delta.clone().normalize())
    beams.push({ a, delta, rotation, start, duration, size })
  }
  const sections = Math.ceil(depth / 1.17)
  for (const side of sides) {
    const edge = x * side
    const face = side > 0 ? front : back
    for (let i = 0; i <= sections; i++) {
      const a = i / sections,
        u = lerp(back, front, a)
      timber(joint(edge, 0, u), joint(edge, eave, u), 0.67 + 0.36 * a, 0.393, 0.142)
    }
    for (let i = 1; i < 6; i++) {
      const u = (i / 3 - 1) * x
      timber(joint(u, 0, face), joint(u, eave, face), side > 0 ? 1.04 : 0.706, 0.39)
    }
    timber(joint(edge, eave, back), joint(edge, eave, front), 1.079, 0.43, 0.153)
    timber(joint(-x, eave, face), joint(x, eave, face), side > 0 ? 1.425 : 1.074, 0.197, 0.163)
    for (const a of [back, front - 1.06])
      timber(joint(edge, 0.085, a), joint(edge, 0.989, a + 1.056), 1.15, 0.304, 0.094)
  }
  for (let i = 0; i <= sections; i++) {
    const a = i / sections,
      u = lerp(back, front, a)
    timber(joint(-x, eave, u), joint(x, eave, u), 1.143 + a * 0.362, 0.274, 0.105)
    if (ridge && d.level === 1) {
      const peak = joint(0, eave + ridge * 0.94, u)
      for (const side of sides) timber(joint(x * side, eave, u), peak, 1.45 + a * 0.369, 0.32)
      timber(joint(0, eave, u), peak, 1.562 + a * 0.346, 0.245, 0.086)
    }
  }
  const mesh = new T.InstancedMesh(new T.BoxGeometry(), material, beams.length)
  mesh.frustumCulled = false
  mesh.castShadow = mesh.receiveShadow = true
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  for (let i = 0; i < beams.length; i++)
    mesh.setColorAt(i, new T.Color([0xc48c56, 0xd49859, 0xb47a48, 0xe0ae70][i % 4]!))
  const matrix = new T.Matrix4(),
    center = new T.Vector3(),
    size = new T.Vector3()
  return {
    mesh,
    update(t: number) {
      mesh.visible = t > 0.66 && t < 3.13
      if (!mesh.visible) return
      for (const [i, b] of beams.entries()) {
        const fraction = smoothstep(t, b.start, b.start + b.duration)
        center.copy(b.a).addScaledVector(b.delta, fraction * 0.5)
        size.set(b.size, Math.max(0.0001, fraction * b.delta.length()), b.size)
        if (!fraction) center.y = -1500
        mesh.setMatrixAt(i, matrix.compose(center, b.rotation, size))
      }
      mesh.instanceMatrix.needsUpdate = true
    },
    dispose() {
      mesh.dispose()
      mesh.geometry.dispose()
    },
  }
}

// Keep the temporary equipment off the doorstep and out of neighbouring
// lots, even when the street runs behind the camera.
function siteEquipment(k: Builder) {
  const orange = 0xe77a2f,
    chalk = 0xffefce,
    ink = 0x36404a
  for (const sign of sides) {
    const post = k.at(sign * 2.58, 0, 4.58, sign * 0.09)
    post.box(0, 0.06, 0, 0.47, 0.102, 0.452, ink)
    post.shape('pine', 0, 0.366, 0, 0.197, 0.628, 0.197, orange)
    post.post(0, 0.343, 0, 0.116, 0.104, chalk)
    post.post(0, 0.49, 0, 0.073, 0.069, chalk)
  }
  const planks = k.at(-3.32, 0, 3.491, -0.086)
  for (const side of sides) planks.box(side * 0.813, 0.09, 0, 0.213, 0.148, 1.176, 0x76523a)
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 4; j++)
      planks.box(i * 0.047, 0.22 + i * 0.135, (j - 1.5) * 0.262, 2.689, 0.12, 0.246, i === 1 ? 0xba8050 : 0xd5a56a)
  const barrier = k.at(3.41, 0, 3.359, -0.109)
  for (const side of sides) {
    barrier.box(side * 0.996, 0.071, 0, 0.217, 0.122, 0.691, ink)
    barrier.box(side * 0.996, 0.441, 0, 0.114, 0.85, 0.142, 0x565c5c)
    barrier.box(side * 0.996, 0.964, 0, 0.143, 0.169, 0.149, 0xffb24e, 'light')
  }
  barrier.box(0, 0.617, 0.061, 2.53, 0.345, 0.106, chalk)
  for (let j = -3; j <= 3; j++)
    barrier.at(j * 0.345, 0.617, 0, 0, 1, 0, 0.396).box(0, 0, 0.124, 0.163, 0.3, 0.025, orange)
  barrier.light(0, 0.14, 0.554, 3.26, 2.19, 0xffcd7f)
}

// Temporary builders use the exact same geometry and local origin as
// the occupied parcel. Never attach clipping planes to shared street
// materials. Maps (including the lamp halo) remain owned by the district.
export function construction(p: Parcel, night: boolean, street: Finishes) {
  const { plot, design: d } = p
  const root = new T.Group()
  root.position.set(plot.x, p.center.y - 0.14, plot.z)
  root.rotation.y = plot.yaw
  const forward = new T.Vector3(Math.sin(plot.yaw), 0, Math.cos(plot.yaw))
  const ground = root.position.y,
    origin = forward.dot(root.position)
  const fromBack = new T.Plane(forward.clone().negate(), origin)
  const fromFloor = new T.Plane(new T.Vector3(0, -1, 0), ground)
  const roofEdge = new T.Plane(forward.clone().negate(), origin)
  const groups: Avenue[] = [],
    local: T.Material[] = []
  function part(plane?: T.Plane) {
    const finishes = {
      stone: street.stone.clone(),
      light: street.light.clone(),
      glow: street.glow.clone(),
      shade: street.shade.clone(),
    }
    for (const mat of Object.values(finishes)) {
      if (plane) {
        mat.clippingPlanes = [plane]
        mat.clipShadows = true
      }
      local.push(mat)
    }
    const pieces = new Avenue(night, finishes)
    groups.push(pieces)
    return { pieces, root: pieces.root, finishes }
  }
  const bed = part(fromBack),
    facade = part(fromFloor),
    roof = part(roofEdge),
    plants = part(),
    tools = part()
  const house = facade.pieces.at(0, 0.14, houseZ)
  pathsToDoors(bed.pieces.at(), plot)
  garden(bed.pieces.at(), d, false, plants.pieces.at())
  canopy(plants.pieces.at(), d)
  if (d.look.style) styledHome(house, d, roof.pieces.at(0, 0.14, houseZ))
  else shell(house, d, false)
  siteEquipment(tools.pieces.at())
  for (const layer of groups) root.add(layer.finish())
  const studs = framing(d, street.stone)
  studs.mesh.position.set(0, 0.14, houseZ)
  root.add(studs.mesh)
  const { z, eave } = houseFrame(d)
  const streetEdge = distance(plot, plot.gate)
  return {
    root,
    update(t: number) {
      const grading = smoothstep(t, 0.026, 0.818)
      fromBack.constant = origin + lerp(-yardDepth / 2 - 0.1, streetEdge, grading)
      bed.finishes.glow.opacity = street.glow.opacity * smoothstep(grading, 0.8, 1)
      const equipment = smoothstep(t, 0.61, 0.958) * (1 - smoothstep(t, 2.554, 2.974))
      tools.root.visible = equipment > 0.001
      tools.root.position.y = -(1 - equipment) * 1.15
      tools.finishes.glow.opacity = street.glow.opacity * equipment
      studs.update(t)
      const wall = smoothstep(t, 1.575, d.look.style ? 2.615 : 3.02)
      fromFloor.constant = ground + lerp(0.072, d.look.style ? eave + 0.615 : 8.6, wall)
      facade.root.visible = wall > 0
      // Rigid roof panels arrive along the ridge, then settle onto the
      // wall plate. The completed building's scale and rotation never change.
      const covered = smoothstep(t, 2.417, 3.028)
      roofEdge.constant = origin + houseZ + lerp(-z / 2 - 1.46, z / 2 + 1.46, covered)
      roof.root.visible = covered > 0
      roof.root.position.y = 0.39 * (1 - smoothstep(t, 2.683, 3.161))
      const gardenReady = smoothstep(t, 2.93, 3.739)
      plants.root.visible = gardenReady > 0.001
      plants.root.scale.y = Math.max(0.001, gardenReady)
      const light = smoothstep(t, 3.023, 3.786)
      for (const kit of [facade, roof, plants]) {
        if (night) kit.finishes.light.color.setScalar(lerp(0.153, 1, light))
        kit.finishes.glow.opacity = street.glow.opacity * light
      }
      plants.finishes.shade.opacity = street.shade.opacity * gardenReady
    },
    dispose() {
      root.removeFromParent()
      studs.dispose()
      for (const kit of groups) kit.dispose()
      for (const material of local) material.dispose()
    },
  }
}
