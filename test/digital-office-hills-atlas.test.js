import { afterEach, expect, it, vi } from 'vitest'
import { DirectionalLight, Group, Vector3, WebGLRenderer, WebGLRenderTarget } from 'three'
import { paintRoofs } from '../packages/digital-efund/src/hills-roofs'
import { homeDesign } from '../packages/digital-efund/src/home-design'
import { residentialAreas } from '../packages/digital-efund/src/hills-plan'
import { valley } from '../packages/digital-efund/src/hills-overview'
import { HillsStage } from '../packages/digital-efund/src/hills-stage'

vi.mock('three', async (load) => ({ ...await load(), WebGLRenderer: vi.fn() }))
vi.mock('../packages/digital-efund/src/desktop', () => ({ scenePixelRatio: () => 2 }))
vi.mock('../packages/digital-efund/src/hills-park', async (load) => ({
  ...await load(),
  district: () => ({ root: new Group(), lens: valley, parcels: [], setOverview() {}, dispose() {} }),
}))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

function setup() {
  vi.stubGlobal('cancelAnimationFrame', vi.fn())
  const canvas = { width: 300, height: 150, dataset: {} }
  const sizes = []
  const release = vi.fn()
  const renderer = {
    domElement: canvas,
    shadowMap: { enabled: true, needsUpdate: false },
    setClearColor() {},
    setClearAlpha: vi.fn(),
    getPixelRatio: () => 1,
    setDrawingBufferSize: vi.fn((w, h, ratio) => {
      // Three sets the width first, temporarily retaining the old height.
      canvas.width = w * ratio
      sizes.push([canvas.width, canvas.height])
      canvas.height = h * ratio
      sizes.push([canvas.width, canvas.height])
    }),
    setViewport: vi.fn(),
    render: vi.fn((scene, camera) => {
      camera.updateMatrixWorld()
      scene.traverse((node) => {
        if (!(node instanceof DirectionalLight) || !node.castShadow || node.shadow.map) return
        node.shadow.map = new WebGLRenderTarget()
        node.shadow.map.addEventListener('dispose', release)
      })
    }),
    forceContextLoss: vi.fn(),
    dispose: vi.fn(),
  }
  WebGLRenderer.mockImplementation(function () { return renderer })
  const stage = new HillsStage(canvas, [], false, {}, { matches: true }, vi.fn())
  return { stage, canvas, renderer, release, sizes }
}

// Compare the canvas clip with the source's GL viewport. A one-row error
// at either edge would shift a roof or blend the same translucent pixel twice.
function atlas(width, height, sample, renderer) {
  let covered = 0
  let path, clip
  const ctx = {
    save() { expect(clip).toBeUndefined() },
    beginPath() { path = undefined },
    rect(...args) { path = args },
    clip() { clip = path },
    restore() { clip = undefined },
    drawImage(source, sx, sy, sw, sh, dx, dy, dw, dh) {
      const [x, y, w, h] = clip
      expect([x, y, w]).toEqual([0, covered, width])
      const end = y + h
      expect(source).toBe(renderer.domElement)
      expect([sx, sy, sw, sh, dx, dw, dh]).toEqual([0, 0, width * sample, source.height, 0, width, source.height / sample])
      expect(renderer.setViewport.mock.lastCall).toEqual([0, source.height + (dy - height) * sample, sw, height * sample])
      const gutter = sample === 2 ? 4 : 0
      expect(dy).toBeLessThanOrEqual(covered ? covered - gutter : 0)
      expect(dy + dh).toBeGreaterThanOrEqual(end === height ? end : end + gutter)
      covered = end
    },
  }
  const target = { width, height, getContext: () => ctx }
  return { target, covered: () => covered }
}

it('主区与外区分片覆盖全部行，两张图共用一块缓冲并在完成后释放阴影', () => {
  const { stage, canvas, renderer, release } = setup()
  const main = atlas(1352, 832, 2, renderer)
  const drawImage = vi.fn()
  const getContext = () => ({ drawImage, createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} })
  vi.stubGlobal('document', { createElement: () => ({ getContext }) })
  const tiles = residentialAreas.flatMap(a => a.plots).slice(0, 33).map(plot => ({
    parcel: { plot, design: homeDesign('resident-' + plot.lot, plot.lot, 1) },
    canvas: { getContext },
  }))
  stage.aerial(main.target, false, false, gl => paintRoofs(gl, tiles, false))
  expect(main.covered()).toBe(832)
  expect(renderer.render).toHaveBeenCalledTimes(6)
  expect(drawImage).toHaveBeenCalledTimes(33)
  for (const [i, args] of drawImage.mock.calls.entries()) {
    expect(args).toEqual([canvas, (i % 16) * 160, Math.floor((i % 32) / 16) * 160, 160, 160, 0, 0, 80, 80])
  }
  expect(renderer.setDrawingBufferSize.mock.calls).toEqual([[2704, 432, 1], [2560, 320, 1], [1, 1, 1]])
  expect(release).toHaveBeenCalledTimes(2)
  expect([stage.width, stage.height]).toEqual([2704, 1664])
  const landmark = new Vector3(83, 3, 14)
  const center = stage.project(landmark)
  stage.arrive(510, 910)
  expect([canvas.width, canvas.height]).toEqual([1020, 1820])
  stage.aerial(main.target, false, true)
  expect(stage.project(landmark)).toEqual(center)
  expect(renderer.render).toHaveBeenCalledTimes(7)
  expect(release).toHaveBeenCalledTimes(3)
  stage.dispose()
  expect(release).toHaveBeenCalledTimes(3)
  expect(renderer.forceContextLoss).toHaveBeenCalledOnce()
})

it('更新竖屏街景的底图时避免按原高度分配整幅缓冲，再恢复原尺寸', () => {
  const { stage, canvas, renderer, sizes } = setup()
  stage.arrive(510, 910)
  sizes.length = 0
  stage.aerial(atlas(1352, 832, 2, renderer).target, true)
  const heights = sizes.filter(([width]) => width === 2704).map(([, height]) => height)
  expect(Math.max(...heights)).toBe(432)
  expect([canvas.width, canvas.height]).toEqual([1020, 1820])
  stage.dispose()
})

it('外区绘制异常时仍回收离屏缓冲并能恢复街景', () => {
  const { stage, canvas, renderer, release } = setup()
  const { target } = atlas(1352, 832, 2, renderer)
  expect(() => stage.aerial(target, false, false, () => { throw Error('outer') })).toThrow('outer')
  expect(renderer.setClearAlpha).toHaveBeenLastCalledWith(1)
  expect([canvas.width, canvas.height]).toEqual([1, 1])
  expect(release).toHaveBeenCalledOnce()
  stage.arrive(650, 470)
  expect([canvas.width, canvas.height]).toEqual([1300, 940])
  stage.dispose()
  expect(release).toHaveBeenCalledTimes(2)
})
