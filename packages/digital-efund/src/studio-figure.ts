import * as T from 'three'
import { look, seedOf } from './identity'
import { PI, sides, type Kit, type XYZ } from './kit'
import { Worker } from './life'
import { animate } from './motion'
import { sculpt, type Rig } from './sculpt'
import type { Surfaces } from './surfaces'

// The two ends of each chat portrait's gradient, then the fabric and cut of
// its town outfit. Keep the sculpture stable when a user renames an assistant.
const portraits = {
  odysseus:     [0xec3766, 0xffac53, 0x375375, 9],
  penelope:     [0xdb5993, 0xffac98, 0x65958a, 8],
  telemachus:   [0x089fe3, 0x7af5ce, 0x177784, 7],
  polyphemus:   [0xf61170, 0xff9656, 0xbc4552, 4],
  circe:        [0x5332c9, 0xfb94eb, 0x554280, 3],
  calypso:      [0x2db7bd, 0x93efc7, 0x337779, 5],
  nausicaa:     [0xae85ed, 0x65cbff, 0x556ab4, 2],
  aeolus:       [0x9781ed, 0x81f0ed, 0x8fb4da, 4],
  siren:        [0xab1cbb, 0xff5880, 0x793677, 0],
  scylla:       [0x008bdd, 0x44ecc1, 0x235473, 3],
  charybdis:    [0x4724d2, 0x14c8ff, 0x3549a4, 4],
  hermes:       [0xff7953, 0xffdf70, 0x387d72, 7],
  zeus:         [0xff9b45, 0xffea83, 0xc48b3b, 1],
  poseidon:     [0x2141d6, 0x28caff, 0x214984, 5],
  athena:       [0x7252ef, 0xf995ed, 0x4d559f, 0],
  hera:         [0x631aa6, 0xef43bd, 0x772a76, 9],
  apollo:       [0xff5739, 0xffca37, 0xd46938, 6],
  artemis:      [0x7357ef, 0xb3f2f1, 0x51548a, 2],
  aphrodite:    [0xf02983, 0xffaa71, 0xb44565, 0],
  hades:        [0x6831dc, 0x1e25b4, 0x29234e, 9],
  persephone:   [0xd90a58, 0xff7c8c, 0x8d2c54, 8],
  helen:        [0xec3681, 0xffb783, 0xc65b67, 2],
  paris:        [0x7150ef, 0x3fc5f8, 0x4a5592, 4],
  achilles:     [0xf31664, 0xff6541, 0xac304a, 7],
  hector:       [0x0282bb, 0x5ce3d1, 0x2d6671, 3],
  agamemnon:    [0xe9333c, 0xffac52, 0x8f342c, 1],
  menelaus:     [0xfc2e59, 0xff9d78, 0x157672, 9],
  cassandra:    [0x28b8b5, 0xc3f1b4, 0x526b9b, 8],
  patroclus:    [0x5367d3, 0x54c2fd, 0x5274ae, 7],
  'trojan-horse': [0xea3870, 0xffb254, 0xa46039, 5],
} as const
type Character = keyof typeof portraits
const gold = 0xffc056, pearl = 0xfff2d8, teal = 0x33dbc9, lilac = 0xb69af9, coral = 0xff615f

function puff(k: Kit, x: number, y: number, z: number, w: number, h: number, d: number, color: number, roll = 0) {
  k.at(x, y, z, 0, 1, 0, roll).ellipsoid(0, 0, 0, w, h, d, color, undefined, true)
}

function spiral(k: Kit, color: number, radius: number) {
  const curve = Array.from({ length: 25 }, (_, i) => {
    const r = radius * i / 24
    return new T.Vector3(r * Math.sin(i * 0.41), r * Math.cos(i * 0.41), -r * 0.34)
  })
  const coil = new T.TubeGeometry(new T.CatmullRomCurve3(curve), 32, 0.064, 7)
  k.shape(coil, new T.Matrix4(), color)
  coil.dispose()
  for (const i of [0, 24]) {
    const end = curve[i]!
    puff(k, end.x, end.y, end.z, 0.065, 0.065, 0.065, color)
  }
}

// All ornaments are solid and extend across the temples or crown so they
// are also legible from behind the chair. Local +Z faces the keyboard.
function head(k: Kit, role: Character) {
  const [base, light] = portraits[role]
  puff(k, 0, 0, 0, 0.317, 0.283, 0.264, base)
  const cap = (color: number) => puff(k, 0, 0.15, -0.025, 0.339, 0.18, 0.303, color)
  const band = (color: number) => k.ring(0, 0.13, -0.009, 0.318, 0.029, color)
  const crest = (color: number) => {
    for (let j = -1; j <= 2; j++) {
      const plume = k.at(0, 0.225, -0.041, 0, 1, -j * 0.37)
      plume.ellipsoid(0, 0.166, 0, 0.062, 0.132, 0.095, j % 2 ? color : gold, undefined, true)
    }
  }
  const veil = (color: number) => {
    if (role !== 'menelaus') cap(color)
    for (const s of sides) puff(k, s * 0.281, -0.025, -0.07, 0.092, 0.251, 0.188, color, s * 0.28)
    puff(k, 0, -0.045, -0.174, 0.315, 0.235, 0.128, color)
  }
  const crown = () => {
    k.cyl(0, 0.195, 0, 0.282, 0.114, gold, undefined, 1.04)
    for (let i = 0; i < 8; i++) {
      const b = k.at(0, 0, 0, i * PI / 4)
      b.rod([0, 0.24, 0.232], [0, i % 2 ? 0.343 : 0.407, 0.279], 0.096, gold, undefined, 0.12)
    }
  }
  switch (role) {
    case 'odysseus':
      k.cyl(0, 0.261, 0, 0.334, 0.285, 0xf28244, undefined, 0.14)
      band(gold)
      k.rod([-0.299, 0, 0], [-0.373, 0.167, 0], 0.026, 0x935328)
      k.rod([-0.299, 0, 0], [-0.362, -0.18, 0], 0.026, 0x935328)
      k.rod([-0.373, 0.167, 0], [-0.362, -0.18, 0], 0.009, gold)
      for (const s of sides) puff(k, s * 0.093, -0.108, 0.227, 0.111, 0.038, 0.04, pearl, s * 0.23)
      break
    case 'penelope':
    case 'nausicaa':
    case 'helen':
    case 'cassandra':
      veil(role === 'penelope' ? 0x8ac9b7 : role === 'helen' ? 0xfa8294 : role === 'nausicaa' ? 0xa2bafa : lilac)
      if (role === 'helen') {
        band(gold)
        for (const s of [-1, 0, 1]) puff(k, s * 0.145, 0.24, 0.213, 0.05, 0.137, 0.052, gold, -s * 0.52)
      } else if (role === 'cassandra') {
        puff(k, 0.333, 0.059, 0.026, 0.066, 0.142, 0.072, gold, -0.37)
        puff(k, 0.362, 0.041, 0.045, 0.056, 0.079, 0.061, 0xff9347)
      } else puff(k, 0.304, 0.012, 0.124, 0.053, 0.089, 0.05, role === 'nausicaa' ? pearl : gold)
      break
    case 'telemachus':
      k.rod([-0.301, -0.191, 0], [-0.391, 0.298, 0], 0.023, gold)
      puff(k, -0.394, 0.231, 0, 0.079, 0.184, 0.074, gold, 0.22)
      k.rod([0.213, 0, 0], [0.439, -0.031, 0], 0.174, base, undefined, 0.055)
      break
    case 'polyphemus':
      puff(k, 0, 0.26, 0, 0.066, 0.1, 0.069, base)
      for (const s of sides) puff(k, 0.242 * s, -0.093, 0, 0.129, 0.146, 0.163, base)
      break
    case 'circe':
      k.cyl(0, 0.279, 0, 0.366, 0.329, 0x7834ce, undefined, 0.11)
      k.ring(0, 0.121, 0, 0.36, 0.026, 0x5122a9)
      k.ring(0, 0.222, 0, 0.248, 0.026, lilac)
      break
    case 'calypso':
      puff(k, 0.09, 0.243, 0, 0.267, 0.106, 0.182, teal, -0.28)
      for (const i of [-1, 0, 1]) puff(k, 0.284 + i * 0.046, -0.11, 0.145, 0.041, 0.093, 0.039, coral, -i * 0.46)
      break
    case 'aeolus':
      for (const s of sides) puff(k, s * 0.275, 0, 0, 0.145, 0.13, 0.169, s > 0 ? lilac : light)
      puff(k, 0, 0.247, 0, 0.205, 0.186, 0.185, light)
      spiral(k.at(0, 0.26, 0.202, 0, 0.62), 0x71c4ef, 0.2)
      spiral(k.at(0, 0.26, -0.202, PI, 0.62), 0x71c4ef, 0.2)
      break
    case 'siren':
    case 'hermes':
      if (role === 'hermes') cap(0x36bcad)
      else k.cyl(0, 0.235, 0, 0.233, 0.248, base, undefined, 0.09)
      for (const s of sides) for (let j = 0; j < 3; j++)
        puff(k, s * (0.365 - j * 0.028), (role === 'hermes' ? 0.267 : 0.043) - j * 0.073, -0.026,
          0.065, 0.154 - j * 0.022, 0.079, role === 'hermes' ? pearl : teal, -s * 0.89)
      break
    case 'scylla':
      for (const s of sides) for (let j = 0; j < 3; j++)
        puff(k, s * (0.342 - j * j * 0.036), 0.063 - j * 0.158, -0.055, 0.115, 0.174, 0.104,
          j === 0 ? teal : base, s * (j * 0.96 - 1.2))
      break
    case 'charybdis':
      spiral(k.at(0, 0, -0.284, PI), 0x2394ea, 0.315)
      spiral(k.at(0, -0.141, 0.271, 0, 0.55), 0x277edd, 0.22)
      break
    case 'zeus':
    case 'agamemnon':
      if (role === 'agamemnon') crown()
      else {
        k.rod([0.35, 0.227, 0.062], [0.267, 0, 0.067], 0.057, gold)
        k.rod([0.267, 0, 0.067], [0.381, 0, 0.07], 0.051, gold)
        k.rod([0.381, 0, 0.07], [0.303, -0.17, 0.072], 0.052, gold, undefined, 0.1)
      }
      for (let i = -2; i <= 2; i++) puff(k, i * 0.103, -0.185 + i * i * 0.017, 0.2 - i * i * 0.02,
        0.104, 0.119, 0.097, role === 'zeus' ? pearl : 0xd34129)
      break
    case 'poseidon':
      k.rod([0.255, -0.064, 0], [0.352, -0.064, 0], 0.045, gold)
      k.rod([0.349, -0.236, 0], [0.349, 0.304, 0], 0.025, teal)
      for (const s of sides) k.rod([0.349, 0.069, 0], [0.349 + s * 0.093, 0.243, 0], 0.025, teal)
      for (const i of [-1, 0, 1]) puff(k, i * 0.141, 0.219, 0, 0.117, 0.122, 0.141, light, -0.34)
      break
    case 'athena':
      cap(0x5552cd)
      band(0x7a99fd)
      puff(k, 0.033, 0.335, -0.093, 0.086, 0.147, 0.224, 0x3776e9, -0.3)
      puff(k, 0.074, 0.434, -0.19, 0.07, 0.069, 0.227, 0x52ddef, -0.59)
      for (const s of sides) puff(k, s * 0.277, -0.005, -0.008, 0.068, 0.154, 0.135, 0x6364d9)
      break
    case 'hera':
    case 'apollo':
      for (let j = -3; j <= 3; j++) {
        const plume = k.at(0, 0, -0.069, 0, 1, 0, j * 0.51)
        if (role === 'hera') {
          puff(plume, 0, 0.328, 0, 0.115, 0.159, 0.119, Math.abs(j) > 1 ? lilac : teal)
          puff(plume, 0, 0.304, -0.065, 0.078, 0.087, 0.082, 0x7951d7)
        } else puff(plume, 0, 0.307, 0, 0.058, 0.111, 0.076, gold)
      }
      break
    case 'artemis': {
      for (let i = 0; i < 5; i++) k.at(0, 0, 0, 0, 1, 0, i * 2 * PI / 5).cyl(0, 0.253, 0, 0.17, 0.257, light, undefined, 0.3)
      const moon = (i: number): XYZ => [0.095 * Math.sin(i * 0.37), 0.28 - 0.09 * Math.cos(i * 0.37), 0.177]
      for (const s of sides) for (let i = 0; i < 4; i++)
        k.rod(moon(i * s), moon((i + 1) * s), 0.038 - i * 0.008, gold, undefined, i === 3 ? 0.11 : 0.81)
      break
    }
    case 'aphrodite':
      for (const s of sides) {
        puff(k, s * 0.139, 0.111, -0.029, 0.207, 0.225, 0.217, base, -s * 0.57)
        puff(k, s * 0.144, -0.185, 0.119, 0.082, 0.203, 0.119, lilac, -s * 0.91)
      }
      break
    case 'hades':
      for (let i = 0; i < 3; i++) puff(k, 0, 0.265 + i * 0.103, 0, 0.11 - i * 0.034, 0.081, 0.101 - i * 0.034, base)
      break
    case 'persephone':
    case 'paris':
      if (role === 'paris') {
        cap(coral)
        puff(k, 0.094, 0.272, -0.078, 0.237, 0.126, 0.162, coral, -0.41)
      } else for (const s of sides) puff(k, -0.212 + s * 0.051, 0.21, 0.034, 0.059, 0.11, 0.094, 0x79dfa0, -s * 0.95)
      puff(k, 0.263, -0.119, 0.141, 0.121, 0.11, 0.118, role === 'paris' ? gold : 0xec342f)
      puff(k, 0.27, -0.011, 0.146, 0.026, 0.063, 0.035, teal, -0.81)
      break
    case 'achilles':
    case 'hector':
    case 'patroclus':
      cap(light)
      band(role === 'patroclus' ? pearl : base)
      if (role === 'patroclus') {
        const rim = (i: number): XYZ => [0, 0.143 + 0.191 * Math.cos(i * PI / 10), -0.012 + 0.298 * Math.sin(i * PI / 10)]
        for (let i = -5; i < 5; i++) k.rod(rim(i), rim(i + 1), 0.03, pearl)
        k.rod([0, 0.01, 0.27], [0, 0.15, 0.277], 0.022, pearl)
      } else crest(role === 'achilles' ? coral : 0xff9147)
      for (const s of sides) puff(k, s * 0.265, -0.059, 0, 0.074, 0.192, 0.152, base)
      k.at((role === 'achilles' ? -1 : 1) * 0.315, -0.058, 0, 0, 1, 0, PI / 2)
        .cyl(0, 0, 0, 0.123, 0.086, role === 'patroclus' ? pearl : gold)
      break
    case 'menelaus':
      veil(0x2bc8bc)
      crown()
      break
    case 'trojan-horse':
      for (const s of sides) {
        puff(k, s * 0.153, 0.274, -0.056, 0.068, 0.139, 0.076, gold, -s * 0.27)
        puff(k, s * 0.064, -0.099, 0.311, 0.019, 0.021, 0.012, 0x8b3548)
      }
      puff(k, 0, -0.149, 0.211, 0.19, 0.114, 0.123, 0xff9d75)
      for (let i = 0; i < 4; i++) puff(k, 0, 0.222 - i * 0.117, -0.198, 0.069, 0.134, 0.13, coral)
      break
  }
}

function eyes(k: Kit, cyclops: boolean) {
  for (const s of cyclops ? [0] : sides) {
    const eye = k.at(0.094 * s, 0, s ? 0.013 : 0.033, s * 0.31, s ? 1 : 1.46)
    puff(eye, 0, 0, 0, 0.081, 0.041, 0.021, 0xfffefa)
    puff(eye, 0, 0.004, 0.017, 0.028, 0.03, 0.01, 0x222031)
    puff(eye, -0.009, 0.014, 0.027, 0.008, 0.008, 0.003, 0xfffefa)
  }
}

function tint(rig: Rig, base: number, light: number) {
  const { color, position, skinIndex } = rig.mesh.geometry.attributes
  const face = rig.mesh.skeleton.bones.indexOf(rig.face)
  const a = new T.Color(base), b = new T.Color(light), c = new T.Color()
  for (let i = 0; i < position.count; i++) {
    if (skinIndex.getX(i) !== face || c.fromBufferAttribute(color, i).getHex() !== base) continue
    c.lerpColors(a, b, T.MathUtils.clamp(0.46 + 1.41 * position.getY(i) + 0.81 * position.getX(i), 0, 1))
    color.setXYZ(i, c.r, c.g, c.b)
  }
}

export function studioFigure(person: { id: string; character: string }) {
  const role = Object.hasOwn(portraits, person.character) ? person.character as Character : 'athena'
  const [base, light, jacket, outfit] = portraits[role]
  const style = { ...look({ id: 'studio', character: role }), jacket, outfit, long: false, skin: base, height: 1 }
  const paint = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.91 })
  const rig = sculpt(style, { paint } as Surfaces, paint, 'full', {
    head: k => head(k, role),
    eyes: k => eyes(k, role === 'polyphemus'),
  })
  tint(rig, base, light)
  const actor = new Worker(0, seedOf(person.id), undefined, {
    id: person.id, kind: 'work', x: 0, z: 0, yaw: PI, door: { x: 0, z: 0 }, turn: 0, seat: 0.502,
  })
  const mesh = new T.Group()
  mesh.add(rig.mesh)
  const update = (seconds: number) => animate(rig, style, actor, seconds)
  update(0)
  return {
    mesh,
    update,
    greet(seconds: number) {
      actor.greetAt = seconds
      actor.greetYaw = -1.22
    },
    dispose() {
      mesh.removeFromParent()
      rig.mesh.removeFromParent()
      rig.mesh.skeleton.dispose()
      rig.mesh.geometry.dispose()
      paint.dispose()
    },
  }
}
