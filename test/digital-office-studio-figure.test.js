import { createHash } from 'node:crypto'
import { Box3 } from 'three'
import { expect, it } from 'vitest'
import avatars from '../build/brand/subagent-avatars/manifest.json'
import { studioPlan } from '../packages/digital-efund/src/studio-worktables'
import { studioFigure } from '../packages/digital-efund/src/studio-figure'

it('每个聊天角色只渲染浮空头像和眼睛，改名不换造型', () => {
  function shape(character, id) {
    const figure = studioFigure({ id, character })
    try {
      const meshes = []
      figure.mesh.traverse(node => {
        if (node.isMesh) meshes.push(node)
      })
      expect(meshes).toHaveLength(2)
      expect(meshes.every(m => !m.isSkinnedMesh)).toBe(true)
      const { position, color } = meshes[0].geometry.attributes
      expect(new Box3().setFromObject(figure.mesh).min.y).toBeGreaterThan(0.88)
      return createHash('sha256').update(position.array).update(color.array).digest('hex')
    } finally {
      figure.dispose()
    }
  }
  const distinct = new Set(avatars.characters.map(({ key }) => shape(key, 'assistant')))
  expect(distinct.size).toBe(avatars.characters.length)
  expect(shape('athena', 'first')).toBe(shape('athena', 'second'))
  expect(shape('athena', 'first')).toBe(shape('unknown', 'first'))
})

it('每个工位独立轻浮、眨眼和点头，离开时释放两组网格和共用材质', () => {
  const figure = studioFigure({ id: 'assistant', character: 'apollo' })
  const twin = studioFigure({ id: 'another', character: 'apollo' })
  const root = figure.mesh
  const face = root.children[0]
  const gaze = face.getObjectByName('studio-eyes')
  root.position.set(2, 0, 3)
  root.rotation.y = 0.3
  const height = [], pitch = [], blink = [], other = []
  for (let tick = 0; tick < 240; tick++) {
    figure.update(tick / 30)
    twin.update(tick / 30)
    height.push(face.position.y)
    other.push(twin.mesh.children[0].position.y)
    pitch.push(face.rotation.x)
    blink.push(gaze.scale.y)
  }
  expect(Math.min(...height)).toBeGreaterThan(1.33)
  expect(Math.max(...height)).toBeLessThan(1.45)
  expect(Math.max(...height) - Math.min(...height)).toBeGreaterThan(0.07)
  expect(Math.max(...pitch) - Math.min(...pitch)).toBeGreaterThan(0.05)
  expect(Math.min(...blink)).toBeLessThan(0.2)
  expect(height).not.toEqual(other)
  expect(root.position.toArray()).toEqual([2, 0, 3])
  expect(root.rotation.y).toBe(0.3)
  const released = []
  face.children[0].material.addEventListener('dispose', () => released.push('paint'))
  face.children[0].geometry.addEventListener('dispose', () => released.push('face'))
  gaze.children[0].geometry.addEventListener('dispose', () => released.push('eyes'))
  figure.dispose()
  twin.dispose()
  expect(released.sort()).toEqual(['eyes', 'face', 'paint'])
  expect(root.children).toHaveLength(0)
})

it('近看时平滑转向访客，抬头点头后继续看自己的屏幕', () => {
  const figure = studioFigure({ id: 'work', character: 'athena' })
  try {
    const face = figure.mesh.children[0]
    figure.update(48)
    figure.greet(48)
    let last = face.rotation.y
    for (let i = 0; i < 75; i++) {
      figure.update(48 + i / 30)
      expect(Math.abs(face.rotation.y - last)).toBeLessThan(0.24)
      if (i === 24) {
        expect(face.rotation.y).toBeCloseTo(Math.PI - 1.93, 1)
        expect(face.rotation.x).toBeLessThan(0)
      }
      last = face.rotation.y
    }
    expect(Math.abs(last - (Math.PI - 0.978))).toBeLessThan(0.1)
  } finally {
    figure.dispose()
  }
})

it('两侧工位各自朝向屏幕，回看时不把头像镜像翻转', () => {
  const who = { id: 'work', character: 'odysseus' }
  const left = studioFigure(who, 1), right = studioFigure(who, -1)
  try {
    left.greet(7)
    right.greet(7)
    for (const t of [1, 7.2, 7.82, 9]) {
      left.update(t)
      right.update(t)
      const a = left.mesh.children[0], b = right.mesh.children[0]
      expect(a.rotation.y).toBeLessThan(Math.PI)
      expect(a.rotation.y + b.rotation.y).toBeCloseTo(2 * Math.PI)
      expect(b.scale.x).toBe(1)
      expect(a.position.equals(b.position)).toBe(true)
    }
  } finally {
    left.dispose()
    right.dispose()
  }
})

it('通排桌共用连续桌面，按名单为每位子智能体保留独立工位', () => {
  const groupSizes = [[], [1], [2], [2, 1], [2, 1, 1], [3, 1, 1], [3, 1, 2]]
  for (const [count, groups] of groupSizes.entries()) {
    const { tables, positions } = studioPlan(count)
    expect(tables.map(table => table.seats)).toEqual(groups)
    expect(positions).toHaveLength(count)
    let index = 0
    for (const table of tables) {
      const row = positions.slice(index, index + table.seats)
      index += table.seats
      for (const [i, place] of row.entries()) {
        expect(place.kind).toBe(table.kind)
        expect(place.yaw).toBe(table.yaw)
        const dx = place.x - table.x, dz = place.z - table.z
        expect(dx * Math.sin(table.yaw) + dz * Math.cos(table.yaw)).toBeCloseTo(0)
        if (i) expect(Math.hypot(place.x - row[i - 1].x, place.z - row[i - 1].z)).toBeGreaterThan(2)
      }
    }
  }
})
