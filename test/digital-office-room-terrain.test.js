import { createHash } from 'node:crypto'
import { OrthographicCamera } from 'three'
import { afterEach, expect, it, vi } from 'vitest'
import { district } from '../packages/digital-efund/src/hills-park'
import { plotFor, residentialAreas } from '../packages/digital-efund/src/hills-plan'

afterEach(() => vi.unstubAllGlobals())

// Compare all triangles touching the room patch in draw order, including
// colour and lighting. Reindexing vertices must not change any pixels.
function triangles(geometry, center) {
  const hash = createHash('sha256')
  const indices = geometry.index.array
  const { position, normal, color } = geometry.attributes
  const block = new Float32Array(27 * 512)
  let used = 0
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i], b = indices[i + 1], c = indices[i + 2]
    if (center && (
      Math.min(position.getX(a), position.getX(b), position.getX(c)) > center.x + 72 ||
      Math.max(position.getX(a), position.getX(b), position.getX(c)) < center.x - 72 ||
      Math.min(position.getZ(a), position.getZ(b), position.getZ(c)) > center.z + 72 ||
      Math.max(position.getZ(a), position.getZ(b), position.getZ(c)) < center.z - 72
    )) continue
    for (let j = i; j < i + 3; j++) {
      const id = indices[j]
      for (const attr of [position, normal, color]) {
        block[used++] = attr.getX(id)
        block[used++] = attr.getY(id)
        block[used++] = attr.getZ(id)
      }
    }
    if (used === block.length) {
      hash.update(block)
      used = 0
    }
  }
  return hash.update(block.subarray(0, used)).digest('hex')
}

it.each([
  [0, 1, true],
  [-1, residentialAreas[0].plots[0].lot, false],
])('街区 %i 从电脑返回时保留近处地形，拉远前完整恢复并释放局部网格', (page, lot, night) => {
  const ctx = { createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} }
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => ctx }) })
  const homes = [{ lot, id: 'resident', mine: true }]
  const room = district(homes, night, page, lot)
  const street = district(homes, night, page)
  try {
    const land = scene => scene.root.children.find(m => m.isMesh && !m.isInstancedMesh && !Array.isArray(m.material))
    const full = land(street).geometry
    const patch = land(room).geometry
    const plot = plotFor(lot)
    expect(patch.attributes.position.count).toBeLessThan(full.attributes.position.count / 2)
    expect(triangles(patch, plot)).toBe(triangles(full, plot))

    const release = vi.fn()
    patch.addEventListener('dispose', release)
    const camera = new OrthographicCamera(-12, 12, 6, -6, 0.1, 48)
    camera.position.set(plot.x, 20, plot.z)
    camera.rotation.x = -Math.PI / 2
    room.ensureTerrain(camera)
    expect(land(room).geometry).toBe(patch)
    expect(release).not.toHaveBeenCalled()
    if (page === 0) {
      camera.right = 180
      camera.updateProjectionMatrix()
      room.ensureTerrain(camera)
    } else room.ensureTerrain()
    expect(release).toHaveBeenCalledOnce()
    expect(room.ensureTerrain).toBeUndefined()
    expect(triangles(land(room).geometry)).toBe(triangles(full))
    room.setOverview(true)
    const overlay = room.root.children.find(m => Array.isArray(m.material))
    expect(overlay.geometry).toBe(land(room).geometry)
    expect(overlay.geometry.groups).toEqual(full.groups)
  } finally {
    room.dispose()
    street.dispose()
  }
})
