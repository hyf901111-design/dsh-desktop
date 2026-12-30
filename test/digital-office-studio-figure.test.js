import { createHash } from 'node:crypto'
import { Vector3 } from 'three'
import { expect, it } from 'vitest'
import avatars from '../build/brand/subagent-avatars/manifest.json'
import { studioFigure } from '../packages/digital-efund/src/studio-figure'

it('每种聊天头像都有独立的立体造型，同角色换账号或改名不换造型', () => {
  function shape(character, id) {
    const figure = studioFigure({ id, character })
    try {
      const model = figure.mesh.children[0]
      const { position, color } = model.geometry.attributes
      expect(model.isSkinnedMesh).toBe(true)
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

it('工作时双手在键盘上移动，坐姿随工位平移旋转，离开房间释放骨骼和绘制资源', () => {
  const figure = studioFigure({ id: 'assistant', character: 'apollo' })
  const root = figure.mesh
  const model = root.children[0]
  root.position.set(2, 0, 3)
  root.rotation.y = 0.3
  const hands = model.skeleton.bones.filter(bone => bone.name === 'hand')
  const samples = hands.map(() => [])
  for (let time = 0; time <= 12; time += 0.1) {
    figure.update(time)
    root.updateMatrixWorld(true)
    hands.forEach((hand, i) => {
      const point = root.worldToLocal(hand.getWorldPosition(new Vector3()))
      if (point.z < -0.5 && Math.abs(point.x) < 0.2) samples[i].push(point.y)
    })
  }
  expect(hands).toHaveLength(2)
  for (const heights of samples) {
    expect(heights.length).toBeGreaterThan(10)
    expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(0.01)
    expect(Math.min(...heights)).toBeGreaterThan(0.85)
  }
  expect(root.position.toArray()).toEqual([2, 0, 3])
  expect(root.rotation.y).toBe(0.3)
  const released = []
  model.material.addEventListener('dispose', () => released.push('paint'))
  model.geometry.addEventListener('dispose', () => released.push('geometry'))
  figure.dispose()
  expect(released.sort()).toEqual(['geometry', 'paint'])
  expect(root.children).toHaveLength(0)
})

it('近看时转身抬头回应，短暂停留后面向自己的屏幕继续工作', () => {
  const figure = studioFigure({ id: 'work', character: 'athena' })
  try {
    const skeleton = figure.mesh.children[0].skeleton
    const head = skeleton.getBoneByName('head')
    const eyes = skeleton.getBoneByName('blink')
    figure.greet(48)
    let last = head.rotation.y
    for (let i = 0; i < 90; i++) {
      figure.update(48 + i / 30)
      expect(Math.abs(head.rotation.y - last)).toBeLessThan(0.21)
      expect(eyes.quaternion.equals(head.quaternion)).toBe(true)
      if (i === 24) {
        expect(head.rotation.y).toBeLessThan(-1.05)
        expect(head.rotation.y).toBeGreaterThan(-1.25)
        expect(head.rotation.x).toBeLessThan(0)
      }
      last = head.rotation.y
    }
    expect(Math.abs(last)).toBeLessThan(0.45)
  } finally {
    figure.dispose()
  }
})
