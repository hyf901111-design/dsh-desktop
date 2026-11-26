import { readFile } from 'node:fs/promises'
import { expect, it, vi } from 'vitest'
import sharp from 'sharp'
import { generateAppFactoryIcon } from '../packages/dsh-research-task-runtime/app-factory-icon.js'
import { factoryGlyphSvg, matchFactoryIconReference } from '../packages/dsh-research-task-runtime/app-factory-icon-subjects.js'
import { factoryIconLibrary, factorySubjectIcon } from '../src/preload/app-factory/icon-library'
import { describedFactoryIcon } from '../src/preload/app-factory/described-icon'

const svgForIcon = icon => decodeURIComponent(icon.slice('data:image/svg+xml,'.length))

it('uses the client’s exact paths for customized subjects across the palette', () => {
  for (const { label, icon } of factoryIconLibrary) {
    const description = '一枚' + label + '图标，中央镂空月牙'
    const reference = matchFactoryIconReference(description)
    expect(reference?.label).toBe(label)
    expect(factoryGlyphSvg(...reference.paths)).toBe(svgForIcon(icon))
    expect(describedFactoryIcon(description, new Set())).toBeUndefined()
  }
})

it.each([
  ['厢式货车的车厢中间镂空一枚五角星', '货车'], ['一辆卡车，只要侧面，不要正面', '货车'],
  ['厢式货车只要正面，不画侧面', '卡车'], ['一辆卡车，不要正面', '货车'], ['truck in profile', '货车'],
  ['A delivery truck, only front view', '卡车'], ['truck, not a front view, only side view', '货车'],
  ['带人民币符号的方程式赛车', '赛车'], ['Ｆ１ 赛车，中间放一个 S', '赛车'],
  ['a camera without shadows', '相机'], ['a sailboat with a crescent cut out', '帆船'],
  ['一个未知主题的图标', undefined], ['帆船和沙漏组合', undefined], ['一辆卡车载着一棵树', undefined],
  ['struck by lightning', undefined], ['没有相机的海岸', undefined], ['a tent or a mountain', undefined]
])('chooses a single compatible base when possible for %s', (description, expected) => {
  expect(matchFactoryIconReference(description)?.label).toBe(expected)
})

it('sends one compact cargo reference for the star request and returns the provider’s original drawing', async () => {
  const description = '厢式货车的车厢中间镂空一枚五角星'
  const reply = await sharp(Buffer.from('<svg width="128" height="128"><rect width="128" height="128" fill="white"/><circle cx="64" cy="64" r="42"/><circle cx="64" cy="64" r="20" fill="white"/></svg>')).png().toBuffer()
  const generate = vi.fn(async () => ({ data: reply }))
  const hosted = { available: () => true, models: [{ id: 'image' }], capture: () => generate }
  const signal = new AbortController().signal
  const svg = await generateAppFactoryIcon({}, description, signal, hosted)
  expect(generate).toHaveBeenCalledTimes(1)
  const [[request, options]] = generate.mock.calls
  expect(options.signal).toBe(signal)
  expect(request.prompt).toContain('纯白负形')
  expect(request.prompt.endsWith(description)).toBe(true)
  expect(request.references).toHaveLength(1)
  const [{ data, mediaType }] = request.references
  expect(mediaType).toBe('image/png')
  expect(data.length).toBeLessThan(8 * 1024)
  const actual = await sharp(data).greyscale().raw().toBuffer({ resolveWithObject: true })
  expect(actual.info).toMatchObject({ width: 384, height: 384 })
  const base = Buffer.from(svgForIcon(factorySubjectIcon('货车')))
  const expected = await sharp(base, { density: 1152 }).flatten({ background: '#fff' }).greyscale().raw().toBuffer()
  const error = actual.data.reduce((sum, value, i) => sum + Math.abs(value - expected[i]), 0)
  expect(error / expected.length).toBeLessThan(1)
  expect(svg.match(/M/g)).toHaveLength(2)
  const resultAlpha = await sharp(Buffer.from(svg)).resize(48, 48).ensureAlpha().extractChannel('alpha').raw().toBuffer()
  expect(resultAlpha[24 * 48 + 24]).toBe(0)
  expect(resultAlpha[10 * 48 + 24]).toBeGreaterThan(240)

  await generateAppFactoryIcon({}, '把货车和帆船组合成一个图标', signal, hosted)
  expect(generate).toHaveBeenCalledTimes(2)
  const fallback = generate.mock.calls[1][0]
  const sheet = await readFile(new URL('../packages/dsh-research-task-runtime/assets/app-factory-icon-style.png', import.meta.url))
  expect(fallback.references).toEqual([{ mediaType: 'image/png', data: sheet }])
  expect(fallback.prompt).toContain('把货车和帆船组合成一个图标')
})
