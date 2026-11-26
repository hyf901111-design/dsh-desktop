import { readFile } from 'node:fs/promises'
import sharp from 'sharp'
import { expect, it, vi } from 'vitest'
import { traceFactoryIconMask } from '../packages/dsh-research-task-runtime/app-factory-icon-contours.js'
import { generateAppFactoryIcon } from '../packages/dsh-research-task-runtime/app-factory-icon.js'

const brand = name => readFile(new URL('../build/brand/' + name + '.svg', import.meta.url))
const styleSheet = () => readFile(new URL('../packages/dsh-research-task-runtime/assets/app-factory-icon-style.png', import.meta.url))
const sample = body => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160">${body}</svg>`)
const alpha = (image, width = 160) => sharp(image, { density: 432 }).resize({ width }).ensureAlpha().extractChannel('alpha').raw().toBuffer({ resolveWithObject: true })

function bounds(data, width) {
  let left = width, top = data.length, right = -1, bottom = -1
  for (let i = 0; i < data.length; i++) {
    if (data[i] < 128) continue
    const x = i % width, y = Math.floor(i / width)
    left = Math.min(left, x); right = Math.max(right, x)
    top = Math.min(top, y); bottom = Math.max(bottom, y)
  }
  return { left, top, width: right - left + 1, height: bottom - top + 1 }
}

async function centeredInk(data, width, height) {
  return sharp(data, { raw: { width, height, channels: 1 } }).extract(bounds(data, width))
    .resize(128, 128, { fit: 'contain', background: '#000' }).greyscale().raw().toBuffer()
}

it('uses the actual browser, plug and note artwork at their relative home sizes in one small reference', async () => {
  const sheet = await styleSheet()
  expect(sheet.length).toBeLessThan(8 * 1024)
  const sources = [['odyssey-home-browser-28', 168], ['odyssey-home-plugin-28', 168], ['odyssey-app-note', 114]]
  for (const [index, [file, width]] of sources.entries()) {
    const { data, info } = await alpha(await brand(file), width)
    const left = index * 192 + Math.round((192 - info.width) / 2), top = Math.round((192 - info.height) / 2)
    const actual = await sharp(sheet).extract({ left, top, width: info.width, height: info.height }).greyscale().raw().toBuffer()
    const meanError = actual.reduce((total, pixel, i) => total + Math.abs(255 - data[i] - pixel), 0) / actual.length
    expect(meanError).toBeLessThan(2)
  }
})

it.each(['odyssey-home-browser-28', 'odyssey-home-plugin-28', 'odyssey-home-scheduled-28', 'odyssey-app-note'])(
  'retains the shape and cutouts of the real %s raster', async name => {
    const source = await alpha(await brand(name))
    const svg = traceFactoryIconMask(source.data, source.info.width, source.info.height)
    const output = await alpha(Buffer.from(svg), 256)
    const original = await centeredInk(source.data, source.info.width, source.info.height)
    const traced = await centeredInk(output.data, output.info.width, output.info.height)
    let overlap = 0, union = 0
    for (let i = 0; i < original.length; i++) {
      overlap += Math.min(original[i], traced[i])
      union += Math.max(original[i], traced[i])
    }
    expect(overlap / union).toBeGreaterThan(.955)
    expect(svg).toContain('Q')
    expect(('data:image/svg+xml,' + encodeURIComponent(svg)).length).toBeLessThan(4000)
  })

it('keeps a narrow, deliberately off-center subject proportional and centered after removing border specks', async () => {
  const pencil = '<path d="M55 118V28Q55 22 61 22H70Q76 22 76 28V118L65.5 142Z"/>'
  const clean = (await alpha(sample(pencil))).data
  const noisy = (await alpha(sample(pencil + '<circle cx="9" cy="7" r="2"/><circle cx="151" cy="151" r="2"/>'))).data
  const svg = traceFactoryIconMask(noisy, 160, 160)
  expect(svg).toBe(traceFactoryIconMask(clean, 160, 160))
  const { data } = await alpha(Buffer.from(svg), 240)
  const box = bounds(data, 240)
  expect(box.width / box.height).toBeCloseTo(21 / 120, 2)
  expect(box.height).toBeGreaterThan(210)
  expect(box.height).toBeLessThan(220)
  expect(Math.abs(2 * box.left + box.width - 240)).toBeLessThanOrEqual(2)
  expect(Math.abs(2 * box.top + box.height - 240)).toBeLessThanOrEqual(2)
})

it('preserves a star cut from a solid main piece and both detached wheels at 18 px', async () => {
  const truck = '<path fill-rule="evenodd" d="M18 39H103V91H18ZM60 45L64 56L77 56L67 64L71 77L60 69L49 77L53 64L43 56L56 56Z"/>'
    + '<path d="M107 55H126L142 74V91H107ZM37 98a11 11 0 1 0 .1 0ZM118 98a11 11 0 1 0 .1 0Z"/>'
  const { data } = await alpha(sample(truck))
  const svg = traceFactoryIconMask(data, 160, 160)
  expect(svg.match(/M/g)).toHaveLength(5)
  const output = await alpha(Buffer.from(svg), 18)
  const ink = (x, y) => output.data[y * 18 + x]
  expect(ink(6, 7)).toBeLessThan(40)
  expect(ink(4, 7)).toBeGreaterThan(205)
  expect(ink(3, 13)).toBeGreaterThan(180)
  expect(ink(14, 13)).toBeGreaterThan(180)
})

it('turns a legacy 56-pixel binary ring into two closed contours without seams through its solid area', async () => {
  const coverage = Uint8Array.from({ length: 56 * 56 }, (_, i) => {
    const radius = Math.hypot(i % 56 - 30, Math.floor(i / 56) - 24)
    return radius < 18 && radius > 7 ? 255 : 0
  })
  const svg = traceFactoryIconMask(coverage, 56, 56)
  expect(svg.match(/M/g)).toHaveLength(2)
  expect(svg.match(/Z/g)).toHaveLength(2)
  expect(svg).toContain('Q')
  for (const size of [18, 28]) {
    const { data } = await alpha(Buffer.from(svg), size)
    expect(data[Math.floor(size / 2) * size + Math.floor(size / 2)]).toBe(0)
    for (let i = 0; i < data.length; i++) {
      const radius = Math.hypot(i % size + .5 - size / 2, Math.floor(i / size) + .5 - size / 2) * 24 / size
      if (radius > 5.5 && radius < 8) expect(data[i]).toBeGreaterThan(250)
    }
  }
})

it('uses the normal BYOK image edits transport once with the same reference, description and no conversation', async () => {
  const png = await sharp(sample('<rect width="160" height="160" fill="black"/><circle cx="80" cy="80" r="55" fill="white"/><circle cx="80" cy="80" r="21"/>')).png().toBuffer()
  const request = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json({ data: [{ b64_json: png.toString('base64') }] }))
  const ctx = { get: key => key === 'credentials' ? { resolve: async () => ({ value: 'test-key' }) } : undefined, llm: { stream: vi.fn() } }
  try {
    const signal = new AbortController().signal
    const svg = await generateAppFactoryIcon(ctx, '带镂空圆心的白色圆环', signal, { available: () => false })
    expect(request).toHaveBeenCalledTimes(1)
    const [url, options] = request.mock.calls[0]
    expect(url).toBe('https://api.openai.com/v1/images/edits')
    expect(options).toMatchObject({ method: 'POST', signal })
    expect(options.body.get('prompt')).toContain('带镂空圆心的白色圆环')
    expect(options.body.get('size')).toBe('1024x1024')
    const references = options.body.getAll('image[]')
    expect(references).toHaveLength(1)
    expect(Buffer.from(await references[0].arrayBuffer())).toEqual(await styleSheet())
    expect(ctx.llm.stream).not.toHaveBeenCalled()
    const { data } = await alpha(Buffer.from(svg), 48)
    expect(data[24 * 48 + 24]).toBe(0)
    expect(data[10 * 48 + 24]).toBeGreaterThan(240)
  } finally { request.mockRestore() }
})

it('bounds the shared mask input and catalog output, including difficult raster noise', () => {
  expect(() => traceFactoryIconMask(new Uint8Array(300 * 40), 300, 40)).toThrow()
  expect(() => traceFactoryIconMask(new Uint8Array(100), 11, 10)).toThrow()
  expect(() => traceFactoryIconMask(new Uint8Array(160 * 160), 160, 160)).toThrow('没有清晰的图标轮廓')
  const checkerboard = Uint8Array.from({ length: 160 * 160 }, (_, i) =>
    (Math.floor((i % 160) / 3) + Math.floor(Math.floor(i / 160) / 3)) % 2 ? 0 : 255)
  expect(() => traceFactoryIconMask(checkerboard, 160, 160)).toThrow('没有清晰的图标轮廓')
})
