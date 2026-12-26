import { it, expect } from 'vitest'
import * as T from 'three'
import { Kit } from '../packages/digital-efund/src/kit'
import type { Surfaces } from '../packages/digital-efund/src/surfaces'
import type { TheaterArt } from '../packages/digital-efund/src/theater-art'
import { foyer } from '../packages/digital-efund/src/theater-foyer'

it('leaves a continuous 3.4 m passage to the stairs and mounts the E Fund mark above reception', () => {
  const finish = new T.MeshBasicMaterial()
  const gold = new T.MeshBasicMaterial()
  const surfaces = new Proxy({} as Surfaces, { get: (_, key) => key === 'brand' ? gold : finish })
  const hall = Kit.build('门厅', surfaces, k => foyer(k, {console: finish} as TheaterArt))
  const passage = new T.Box3(new T.Vector3(6.25, 0.08, -5.78), new T.Vector3(9.65, 2.72, 2.29))
  const sign = new T.Box3()
  const tri = new T.Triangle()
  for (const mesh of hall.children as T.Mesh[]) {
    if (mesh.material === gold) sign.expandByObject(mesh)
    const index = mesh.geometry.index!
    const vertices = mesh.geometry.attributes.position!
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
})
