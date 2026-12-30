// @vitest-environment happy-dom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { ImageFactoryGallery, galleryArtwork } from '../src/preload/image-factory/gallery'
import { galleryExamples } from '../src/preload/image-factory/gallery-examples'
import type { ImageScene } from '../src/preload/image-factory/layers'
import { displacedTemplatePositions, galleryPhotoPlacement, galleryTemplateLayers, originalGalleryReference } from '../src/preload/image-factory/gallery-layout'
import { marketingExamples } from '../src/preload/image-factory/marketing-templates'
import { marketingPrompts } from '../src/preload/image-factory/marketing-prompts'

it('can reuse the exact poster JPEG only when it still matches the bundled image', () => {
  const source = galleryArtwork('efund-active-prism')!
  const encoded = source.split(',')[1]!
  const data = Uint8Array.from(atob(encoded), c => c.charCodeAt(0))
  const photo = {mediaType:'image/jpeg', data} as const
  const reference = originalGalleryReference(photo, source)
  expect(reference?.mediaType).toBe('image/jpeg')
  expect(reference?.data === encoded).toBe(true)
  expect(originalGalleryReference(photo, galleryArtwork('blueprint-city'))).toBeUndefined()
  expect(originalGalleryReference(photo, undefined)).toBeUndefined()
  expect(originalGalleryReference({...photo, mediaType:'image/png'}, source)).toBeUndefined()
  expect(originalGalleryReference({...photo, data:data.subarray(1)}, source)).toBeUndefined()
  data[data.length - 1] = data[data.length - 1]! ^ 1
  expect(originalGalleryReference(photo, source)).toBeUndefined()
})

it('only recovers displaced positions for intact full-bleed layered designs', () => {
  const example = galleryExamples.find(item => item.id === 'efund-active-prism')!
  const size = { width: 1008, height: 1792 }
  const layers = galleryTemplateLayers(example, size, zh => zh, () => crypto.randomUUID())
  const data = Uint8Array.from(atob(galleryArtwork(example.id)!.split(',')[1]!), c => c.charCodeAt(0))
  const photo = { kind: 'image', id: 'photo', assetId: 'source', mediaType: 'image/jpeg', raster: size, data,
    frame: { x: -.34, y: -.07, width: 1, height: 1 } } as const
  const scene = { ...size, id: 'scene', title: example.title[0], layers: [photo, ...layers.map((l, i) => i === 4 ? { ...l, x: .55 } : l)] } as ImageScene
  const positions = displacedTemplatePositions(scene, galleryArtwork)
  expect(positions).toHaveLength(22)
  expect(positions).toEqual([{ x: 0, y: 0 }, ...layers.map(({ x, y }) => ({ x, y }))])
  expect(scene.layers[5]).toMatchObject({ x: .55 })
  const edited = scene.layers.map(l => l.kind === 'text' ? { ...l, text: 'edited' } : l)
  expect(displacedTemplatePositions({ ...scene, layers: edited }, galleryArtwork)).toBeUndefined()
  expect(displacedTemplatePositions({ ...scene, layers: [scene.layers[0]!, ...layers] }, galleryArtwork)).toBeUndefined()
  expect(displacedTemplatePositions(scene, () => undefined)).toBeUndefined()
  data[10] = data[10]! ^ 1
  expect(displacedTemplatePositions(scene, galleryArtwork)).toBeUndefined()
})

it('shows only E Fund templates and offers a separate image-only prompt gallery without category filters', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const mount = document.body.appendChild(document.createElement('div'))
  const root = createRoot(mount)
  const use = vi.fn(), onTemplate = vi.fn(), onImport = vi.fn()
  try {
    await act(() => root.render(createElement(ImageFactoryGallery, { t: zh => zh, busy: false, onUse: use, onTemplate, onImport })))
    const cards = () => Array.from(mount.querySelectorAll('.if-gallery-cycle[data-repeat="false"] article'))
    const button = (label: string) => [...mount.querySelectorAll<HTMLButtonElement>('button')].find(item => item.textContent === label)!
    expect([...mount.querySelectorAll('.if-gallery-mode button')].map(item => item.textContent)).toEqual(['基于模板修改', '基于提示词生成', '导入图片'])
    await act(async () => button('导入图片').click())
    expect(onImport).toHaveBeenCalledOnce()
    expect(cards()).toHaveLength(24)
    expect(mount.querySelector('[aria-label="模板分类"]')).toBeNull()
    const rollup = cards().find(item => item.querySelector('h3')?.textContent === '线下易拉宝')!
    await vi.waitFor(() => expect(Array.from(rollup.querySelectorAll('.if-gallery-tag'), tag => tag.textContent))
      .toEqual(['2:5', '640 × 1600 px']))
    expect(rollup.querySelector<HTMLElement>('.if-gallery-media')?.style.aspectRatio).toBe('640 / 1600')
    const banner = cards().find(item => item.querySelector('h3')?.textContent === '会议背景')!
    await vi.waitFor(() => expect(banner.querySelector<HTMLElement>('.if-gallery-media')?.style.aspectRatio).toBe('1280 / 720'))
    await act(async () => button('基于提示词生成').click())
    const prompts = [...mount.querySelectorAll<HTMLButtonElement>('.if-prompt-cycle[data-repeat="false"] button')]
    expect(prompts).toHaveLength(45)
    expect(mount.querySelectorAll('.if-prompt-lane').length).toBeGreaterThan(1)
    expect(mount.querySelector('.if-prompt-gallery')?.querySelector('h3, p, .if-gallery-details')).toBeNull()
    expect(prompts.every(item => item.querySelector('img') && item.getAttribute('aria-label') &&
      item.classList.contains('if-gallery-art') && item.querySelector('.if-gallery-use')?.textContent === '做同款')).toBe(true)
    expect(cards()).toHaveLength(0)
    await act(async () => prompts.find(item => item.getAttribute('aria-label')?.startsWith('动力棱镜'))!.click())
    expect(use).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/画面比例为 9:16。$/u), '动力棱镜')
    expect(onTemplate).not.toHaveBeenCalled()
  } finally {
    await act(() => root.unmount())
    mount.remove()
    vi.unstubAllGlobals()
  }
})

it('pages several cards in either direction and pauses only over content or while concealed', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const win = document.defaultView!
  let nextFrame = 1
  const request = vi.spyOn(win, 'requestAnimationFrame').mockImplementation(() => nextFrame++)
  const cancel = vi.spyOn(win, 'cancelAnimationFrame').mockImplementation(() => {})
  let setCycleWidth: (width: number) => void
  vi.stubGlobal('ResizeObserver', class {
    constructor(private readonly resized: ResizeObserverCallback) {}
    observe(target: Element) {
      let width = 0
      vi.spyOn(target, 'getBoundingClientRect').mockImplementation(() => new DOMRect(0, 0, width, 450))
      setCycleWidth = value => {
        width = value
        this.resized([{ target } as ResizeObserverEntry], this as unknown as ResizeObserver)
      }
    }
    disconnect() {}
  })
  const mount = document.body.appendChild(document.createElement('div'))
  const root = createRoot(mount)
  try {
    await act(() => root.render(createElement(ImageFactoryGallery, { t: zh => zh, busy: false, onUse: () => {}, onTemplate: () => {} })))
    setCycleWidth!(3000)
    expect(request).toHaveBeenCalledOnce()
    const visibleFrame = request.mock.results[0]?.value
    setCycleWidth!(0)
    expect(cancel).toHaveBeenLastCalledWith(visibleFrame)
    setCycleWidth!(3000)
    expect(request).toHaveBeenCalledTimes(2)

    const stride = 220
    const cycleWidth = galleryExamples.length * stride
    setCycleWidth!(cycleWidth)
    const viewport = mount.querySelector<HTMLElement>('.if-gallery-viewport')!
    const track = viewport.querySelector('.if-gallery-track')!
    const cycle = track.querySelector('.if-gallery-cycle')!
    const card = cycle.querySelector('article')!
    const image = card.querySelector('.if-gallery-art')!
    const caption = card.querySelector('h3')!
    const pointer = (target: Element, type: 'pointerover' | 'pointerout', relatedTarget?: Element) => {
      target.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerType: 'mouse', relatedTarget }))
    }
    cancel.mockClear()
    for (const blank of [viewport, track, cycle, card]) pointer(blank, 'pointerover')
    expect(cancel).not.toHaveBeenCalled()
    pointer(image, 'pointerover', card)
    expect(cancel).toHaveBeenLastCalledWith(request.mock.results[1]?.value)
    cancel.mockClear()
    pointer(image, 'pointerout', caption)
    pointer(caption, 'pointerover', image)
    expect(request).toHaveBeenCalledTimes(2)
    expect(cancel).not.toHaveBeenCalled()
    pointer(caption, 'pointerout', card)
    expect(request).toHaveBeenCalledTimes(3)

    Object.defineProperty(viewport, 'clientWidth', { value: 680 })
    const flip = async (label: string, start: number) => {
      await act(() => mount.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`)!.click())
      request.mock.lastCall![0](start)
      request.mock.lastCall![0](start + 260)
    }
    await flip('向右翻页', 1000)
    expect(viewport.scrollLeft).toBe(3 * stride)
    await flip('向左翻页', 2000)
    expect(viewport.scrollLeft).toBe(0)
    await flip('向左翻页', 3000)
    expect(viewport.scrollLeft).toBe(cycleWidth - 3 * stride)
    await flip('向右翻页', 4000)
    expect(viewport.scrollLeft).toBe(0)
  } finally {
    await act(() => root.unmount())
    mount.remove()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})

it('uses the editable project route for a preview with a logo and poster title', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const mount = document.body.appendChild(document.createElement('div'))
  const root = createRoot(mount)
  const onUse = vi.fn(), onTemplate = vi.fn()
  try {
    await act(() => root.render(createElement(ImageFactoryGallery, { t: zh => zh, busy: false, onUse, onTemplate })))
    const card = mount.querySelector('article')!
    const button = card.querySelector('button')!
    expect(button.getAttribute('aria-label')).toBe('山海长跑 · 做同款 · 可编辑模板')
    await vi.waitFor(() => expect(card.querySelector('.if-gallery-layout [data-template-copy]')?.textContent).toBe('山海长跑'))
    expect(card.querySelector('.if-gallery-layout image[href^="data:image/svg"]')?.getAttribute('href')).toMatch(/^data:image\/svg\+xml/u)
    await act(() => button.click())
    expect(onTemplate).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: 'steady-horizon', material: ['品牌海报', 'Brand poster'] }))
    expect(onUse).not.toHaveBeenCalled()
  } finally {
    await act(() => root.unmount())
    mount.remove()
    vi.unstubAllGlobals()
  }
})

it('builds campaign previews and projects from the same editable artwork, copy and decoration layers', () => {
  expect(new Set(marketingPrompts.map(prompt => prompt.id)).size).toBe(23)
  for (const prompt of marketingPrompts) expect(galleryArtwork(prompt.id), prompt.id).toMatch(/^data:image\/jpeg;/u)
  for (const example of marketingExamples) {
    const [width, height] = example.format.split(':').map(n => Number(n) * 100) as [number, number]
    let id = 0
    const layers = galleryTemplateLayers(example, { width, height }, zh => zh, () => String(++id))
    const labels = layers.flatMap(layer => layer.kind === 'text' ? [layer.text] : [])
    expect(labels).toContain(example.title[0])
    expect(labels).toContain(example.subtitle[0])
    expect(labels.length).toBeGreaterThan(10)
    expect(layers.some(layer => layer.kind === 'brand' && layer.asset === 'container-left')).toBe(true)
    expect(layers.filter(layer => layer.kind === 'shape').length).toBeGreaterThan(2)
    for (const layer of layers) {
      expect(layer.x + layer.width).toBeLessThanOrEqual(1)
      expect(layer.y + (layer.kind === 'text' ? layer.fontSize * 1.2 / height : layer.height)).toBeLessThanOrEqual(1)
    }
    if (example.format === '9:16') {
      expect(labels).toContain('风险提示及资料来源')
      expect(labels).toContain('〔填写发布安排〕')
    }
  }
})

it('reserves separate rows for headlines, summaries and campaign callouts in each locale', () => {
  const cases = [
    ['efund-active-prism', { width: 1008, height: 1792 }, [[1, 2], [3, 4], [5, 6], [7, 8]]],
    ['efund-marathon-city', { width: 900, height: 1200 }, [[0, 1], [1, 2], [7, 8]]],
    ['efund-fund-learning', { width: 960, height: 960 }, [[0, 1], [1, 2], [3, 4], [5, 6], [7, 8]]],
    ['first-light', { width: 720, height: 1280 }, [[0, 1], [1, 2]]],
  ] as const
  for (const [id, size, pairs] of cases) {
    const example = galleryExamples.find(item => item.id === id)!
    for (const locale of [0, 1] as const) {
      const layers = galleryTemplateLayers(example, size, (...text) => text[locale], () => crypto.randomUUID())
        .filter(layer => layer.kind === 'text')
      for (const [first, second] of pairs) {
        const top = layers[first]!, bottom = layers[second]!
        const height = top.text.split('\n').length * top.fontSize * 1.2 / size.height
        expect(bottom.y - top.y - height, top.text + ' / ' + bottom.text).toBeGreaterThan(.008)
      }
    }
  }
})

it('keeps the revised headings clear of the photography and uses short rules selectively', () => {
  const example = (id: string) => galleryExamples.find(item => item.id === id)!
  const layersFor = (id: string, width: number, height: number) =>
    galleryTemplateLayers(example(id), { width, height }, zh => zh, () => crypto.randomUUID())
  const shortRule = (id: string) => layersFor(id, 900, 1600).some(layer =>
    layer.kind === 'shape' && layer.width <= .20 && layer.height <= .02 && layer.y < .4)
  for (const id of ['efund-fund-learning', 'efund-etf-feature-cards', 'efund-industry-pinwheel']) expect(shortRule(id), id).toBe(false)
  expect(shortRule('efund-active-prism')).toBe(true)
  expect(galleryExamples.filter(item => shortRule(item.id)).length).toBeLessThan(galleryExamples.length / 2)

  const placement = galleryPhotoPlacement('efund-fund-learning')!
  const masthead = layersFor('efund-fund-learning', 960, 960).filter(layer => layer.kind === 'text' && layer.y < .5)
  expect(masthead).toHaveLength(3)
  expect(masthead.every(layer => layer.x + layer.width < placement.x)).toBe(true)
  const etfSubtitle = layersFor('efund-etf-feature-cards', 1008, 1792).find(layer =>
    layer.kind === 'text' && layer.text === example('efund-etf-feature-cards').subtitle[0])
  expect(etfSubtitle?.kind).toBe('text')
  if (etfSubtitle?.kind === 'text') expect(etfSubtitle.y + etfSubtitle.fontSize * 1.2 / 1792).toBeLessThan(.21)
})

it('frames both interview subjects above a single editable full-width caption block', () => {
  const example = galleryExamples.find(item => item.id === 'research-desk')!
  const photo = galleryPhotoPlacement(example.id)
  expect(photo).toMatchObject({ x: 0, width: 1, height: 1 })
  expect(photo!.y).toBeLessThan(-.10)
  const layers = galleryTemplateLayers(example, { width: 900, height: 1200 }, zh => zh, () => crypto.randomUUID())
  const blocks = layers.filter(layer => layer.kind === 'shape')
  expect(blocks).toHaveLength(1)
  const caption = blocks[0]!
  expect(caption).toMatchObject({ x: 0, width: 1 })
  expect(caption.y - photo!.y).toBeGreaterThan(.87)
  expect(caption.y).toBeLessThan(photo!.y + photo!.height)
  const copy = layers.filter(layer => layer.kind === 'text')
  expect(copy).toHaveLength(3)
  expect(copy.every(layer => layer.y > caption.y && layer.x === copy[0]!.x)).toBe(true)
})
