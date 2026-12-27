import { it, expect } from 'vitest'
import * as T from 'three'
import { Kit } from '../packages/digital-efund/src/kit'
import { auditorium, canopyAt, levelAt, pavilion, programScreens, programSign, screen } from '../packages/digital-efund/src/theater-plan'
import { envelope, plaza, soffit } from '../packages/digital-efund/src/theater-shell'
import { aisleEdge, bowl, stage } from '../packages/digital-efund/src/theater-hall'
import { foyer } from '../packages/digital-efund/src/theater-foyer'

it('leaves a continuous 3.4 m passage to the stairs and mounts the E Fund mark above reception', () => {
  const finish = new T.MeshBasicMaterial()
  const gold = new T.MeshBasicMaterial()
  const surfaces = new Proxy({}, { get: (_, key) => key === 'brand' ? gold : finish })
  const hall = Kit.build('门厅', surfaces, k => foyer(k, {console: finish}))
  const passage = new T.Box3(new T.Vector3(6.25, 0.08, -5.78), new T.Vector3(9.65, 2.72, 2.29))
  const sign = new T.Box3()
  const tri = new T.Triangle()
  for (const mesh of hall.children) {
    if (mesh.material === gold) sign.expandByObject(mesh)
    const index = mesh.geometry.index
    const vertices = mesh.geometry.attributes.position
    for (let i = 0; i < index.count; i += 3) {
      tri.a.fromBufferAttribute(vertices, index.getX(i))
      tri.b.fromBufferAttribute(vertices, index.getX(i + 1))
      tri.c.fromBufferAttribute(vertices, index.getX(i + 2))
      if (passage.intersectsTriangle(tri)) throw Error('通廊被占用 ' + tri.getMidpoint(new T.Vector3()).toArray())
    }
  }
  expect(sign.getCenter(new T.Vector3()).x).toBeCloseTo(8.27, 1)
  expect(sign.min.y).toBeGreaterThan(2)
  expect(sign.max.z).toBeLessThan(-7.57)
  expect(sign.max.x - sign.min.x).toBeGreaterThan(2.8)
  const { width, height, y, z } = programSign
  const [left, right] = programScreens
  expect(right.x - left.x).toBeGreaterThan(width + 0.129)
  expect((left.x + right.x) / 2).toBeCloseTo(sign.getCenter(new T.Vector3()).x, 1)
  expect(y - height / 2).toBeGreaterThan(sign.max.y + 1)
  expect(z).toBeGreaterThan(sign.max.z + 1.5)
  expect(y + height / 2).toBeLessThan(canopyAt(z - pavilion.z) - .4)
  // The panels hang in front of the desk. Both faces, down to their lower
  // corners, must be unobstructed by the gold sign, mounts and corridor walls.
  for (const panel of programScreens) {
    for (const x of [panel.x - width * .49, panel.x, panel.x + width * .49])
      for (const row of [y - height * .49, y, y + height * .49]) {
        const ray = new T.Raycaster(new T.Vector3(x, row, z + 3), new T.Vector3(0, 0, -1), 0, 2.999)
        expect(ray.intersectObject(hall)).toHaveLength(0)
      }
  }
})

it('keeps the screen in sight from all 54 seats with the skylight, railings and foyer in place', () => {
  const finish = new T.MeshBasicMaterial({ side: T.DoubleSide })
  const surfaces = new Proxy({}, { get: () => finish })
  const art = { row: Array(6).fill(finish), console: finish, exit: finish }
  const hall = Kit.build('完整剧院', surfaces, k => {
    plaza(k)
    envelope(k, art, finish)
    soffit(k, finish)
    foyer(k, art)
    bowl(k, art)
    const front = k.at(screen.x, 0, 0)
    stage(front)
    for (const side of [-1, 1]) aisleEdge(front, side)
  })
  hall.updateMatrixWorld(true)
  const ray = new T.Raycaster()
  const hits = []
  expect(auditorium).toHaveLength(54)
  for (const seat of auditorium) {
    const eye = new T.Vector3(seat.x, levelAt(seat.row) + 1.36, seat.z - 0.17)
    for (const [u, v] of [[0, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const target = new T.Vector3(screen.x + u * screen.width / 2, screen.y + v * screen.height / 2, screen.z)
      ray.far = target.distanceTo(eye) - 0.002
      ray.set(eye, target.sub(eye).normalize())
      const [hit] = ray.intersectObject(hall)
      if (hit) hits.push({ seat: seat.id, u, v, point: hit.point })
    }
  }
  expect(hits).toEqual([])
})
