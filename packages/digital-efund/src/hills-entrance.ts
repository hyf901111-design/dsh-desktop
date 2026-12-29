import * as T from 'three'
import { Avenue, type Builder, streetFinishes } from './hills-kit'
import { entrance } from './hills-overview'
import { model } from './figure'
import { animate } from './motion'
import { PI, sides } from './kit'

const iron = 0x34484b,
  bronze = 0xb78850,
  oak = 0x99572d,
  white = 0xffefcf,
  stone = 0xd7ba8f
const base = new T.Vector3(entrance.x, 0.112, entrance.z)
const axis = new T.Vector3(0, 1, 0)
export const guardPoint = base.clone().add(new T.Vector3(-2.218, 0.072, 1.665).applyAxisAngle(axis, entrance.yaw))
const gateBox = new T.Box3(new T.Vector3(-5.76, -0.16, -2.25), new T.Vector3(4.61, 3.74, 2.178))
export function hitEntrance(ray: T.Ray) {
  const r = ray.clone()
  r.origin.sub(base).applyAxisAngle(axis, -entrance.yaw)
  r.direction.applyAxisAngle(axis, -entrance.yaw)
  const intersection = r.intersectBox(gateBox, new T.Vector3())
  return intersection?.distanceToSquared(r.origin) ?? Infinity
}

function cabin(k: Builder) {
  const window = k.night ? 0xffdf9c : 0x688b98
  k.box(0, 1.49, 0, 3.084, 2.918, 2.966, iron)
  k.box(0, 0.55, 0, 3.19, 1.1, 3.105, oak)
  k.box(0, 0.14, 0, 3.236, 0.28, 3.133, stone)
  for (let i = 0; i < 4; i++) {
    const wall = k.at(0, 0, 0, (i * PI) / 2).at(0, 0, 1.561)
    for (let j = -9; j <= 9; j++) wall.box(j * 0.157, 0.654, 0, 0.114, 0.76, 0.094, j % 2 ? 0x945333 : 0xa86642)
    wall.box(0, 1.065, 0.006, 3.285, 0.101, 0.24, white)
    for (let bay = -1; bay <= 1; bay++) {
      const win = wall.at(bay * 0.963, 1.991, -0.042)
      win.box(0, 0, 0, 0.905, 1.644, 0.057, window, 'light')
      win.box(0.386, 0, 0.037, 0.088, 1.637, 0.035, k.night ? 0xfdeab7 : 0x99b8bb)
      win.box(0, 0.446, 0.041, 0.929, 0.058, 0.061, iron)
      if (i === 0 && bay < 1) {
        const blind = win.at(0, 0.766, 0.019)
        for (let j = 0; j < 8; j++) blind.box(0, -j * 0.093, 0.024, 0.903, 0.071, 0.058, white)
      }
    }
  }
  k.box(0, 1.119, 1.702, 2.973, 0.079, 0.36, oak)
  k.box(0, 2.941, 0, 3.825, 0.149, 3.716, white)
  k.box(0, 3.101, 0, 3.879, 0.214, 3.821, iron)
  k.shape('hip', 0, 3.203, 0, 3.872, 0.714, 3.833, 0x3f6c68)
  k.box(0, 3.914, 0, 1.963, 0.091, 0.154, bronze)
  k.box(0, 2.838, 1.786, 3.427, 0.046, 0.061, 0xffe49c, 'light')
  for (const s of sides) k.box(1.483 * s, 2.003, 1.553, 0.16, 1.774, 0.163, iron)
}

// An open gate on the existing pedestrian path. Stone piers, two folded
// leaves and recessed warm lights frame the path rather than blocking it.
export function gatehouse(world: Builder) {
  const k = world.at(entrance.x, 0.112, entrance.z, entrance.yaw)
  k.box(-0.52, -0.062, 0, 10.52, 0.125, 5.019, stone)
  for (let i = 0; i < 9; i++) k.box(-0.52, 0.018, (i - 4) * 0.55, 10.504, 0.039, 0.536, i % 2 ? 0xd7c6a9 : 0xe2ceb1)
  cabin(k.at(-3.789, 0.036, -0.621))
  const entranceLight = k.night ? 0xffe091 : 0xffebbc
  for (const side of sides) {
    const post = k.at(1.84 * side, 0.024, -0.505)
    post.box(0, 1.565, 0, 0.566, 3.13, 0.567, stone)
    post.box(0, 0.296, 0, 0.708, 0.572, 0.673, white)
    post.box(0, 2.974, 0, 0.754, 0.147, 0.77, iron)
    post.box(0, 1.87, 0.307, 0.235, 0.622, 0.105, bronze)
    post.box(0, 1.87, 0.387, 0.169, 0.493, 0.108, entranceLight, 'light')
    const leaf = post.at(-0.299 * side, 0, -1.037)
    for (let j = -4; j <= 4; j++) leaf.box(0, 1.019, j * 0.202, 0.084, 1.839, 0.06, iron)
    for (const h of [0.258, 0.387, 1.761, 1.912]) leaf.box(0, h, 0, 0.1, 0.078, 1.785, iron)
    post.light(0, 0.055, 0.604, 4.2, 4.1, 0xffce82)
  }
  const lintel = k.at(0, 3.22, -0.526)
  lintel.box(0, 0.031, 0, 4.693, 0.338, 0.69, iron)
  lintel.box(0, 0.244, 0, 4.797, 0.093, 0.787, bronze)
  lintel.box(0, -0.153, 0.212, 3.243, 0.048, 0.139, entranceLight, 'light')
  const seal = lintel.at(0, 0.024, 0.369, 0, 1, PI / 2)
  seal.shape('disc', 0, 0, 0, 0.392, 0.079, 0.392, bronze)
  seal.shape('disc', 0, 0.045, 0, 0.338, 0.038, 0.338, iron)
  for (const t of [0, PI / 2, PI, PI * 1.5])
    seal
      .at(0, 0.061, 0, t)
      .at(0, 0, 0.042, 0, 1, PI / 2)
      .shape('pine', 0, 0.121, 0, 0.101, 0.291, 0.055, entranceLight, 'light')
  k.box(3.844, 0.656, -0.626, 3.396, 1.311, 0.518, stone)
  k.box(3.844, 1.362, -0.626, 3.62, 0.134, 0.675, white)
  k.box(3.865, 0.252, -0.017, 3.148, 0.498, 0.808, iron)
  for (let i = 0; i < 8; i++) {
    for (const side of sides)
      k.orb(2.584 + i * 0.357, 0.673, 0.17 * side, 0.266, 0.289, 0.264, i % 2 ? 0x57734b : 0x7b9954)
    k.orb(2.544 + i * 0.388, 0.903, 0.086, 0.133, 0.091, 0.142, i % 3 ? 0xffc27a : 0xe69276)
  }
  k.shade(-2.218, 0.057, 1.665, 1.542, 0.931)
  k.light(-3.324, 0.063, 1.229, 5.44, 3.427, 0xffdf94)
}

// A local character, never an account or a participant in the office chat.
export function attendant(night: boolean) {
  const person = model({
    id: 'town-gatekeeper',
    character: '',
    appearance: {
      v: 1,
      gender: 0,
      hair: 0,
      hairColor: 4,
      skin: 1,
      face: 1,
      eyes: 1,
      brows: 0,
      smile: 1,
      glasses: 0,
      build: 3,
      height: 2,
      outfit: 1,
      jacket: 14,
      trousers: 0,
      freckles: false,
      beard: false,
      earrings: false,
    },
  })
  const root = new T.Group()
  root.position.copy(guardPoint)
  root.rotation.y = entrance.yaw + 0.117
  const finishes = streetFinishes()
  const cap = new Avenue(night, finishes)
  const k = cap.at(),
    navy = 0x253654,
    visor = 0x12223a
  k.shape('disc', 0, 0.218, 0.023, 0.314, 0.154, 0.339, navy)
  k.at(0, 0.311, 0.033, 0, 1, -0.098).shape('disc', 0, 0, 0, 0.348, 0.103, 0.354, navy)
  k.shape('disc', 0, 0.208, 0.023, 0.317, 0.024, 0.342, 0xe9b953)
  k.at(0, 0.15, 0.31, 0, 1, 0.169).shape('disc', 0, 0, 0, 0.253, 0.024, 0.155, visor)
  k.at(0, 0.268, 0.364, 0, 1, PI / 2).shape('disc', 0, 0, 0, 0.055, 0.029, 0.06, 0xffd276)
  const hat = cap.finish()
  person.rig.face.add(hat)
  root.add(person.rig.mesh)
  person.rig.mesh.scale.setScalar(1.128)
  const key = new T.PointLight(0xffefd6, night ? 3.12 : 1.69, 4.05, 1.82)
  key.position.set(0.622, 2.47, 0.985)
  const animateGuard = (t: number, talking: boolean) => {
    animate(person.rig, person.style, person.actor, t, undefined, talking)
  }
  animateGuard(0, false)
  return {
    root,
    key,
    animate: animateGuard,
    dispose() {
      hat.removeFromParent()
      cap.dispose()
      finishes.dispose()
      person.dispose()
      key.removeFromParent()
      root.removeFromParent()
    },
  }
}
