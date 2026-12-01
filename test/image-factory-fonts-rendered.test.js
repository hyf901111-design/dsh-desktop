import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { expect, it } from 'vitest'
import { efundImageFactoryFont } from '../scripts/lib/image-factory-web-font.mjs'

it('encodes a bounded layered chat thumbnail with separate image, shape, text and brand pixels', async () => {
  const playwright = process.env.PLAYWRIGHT_MODULE_PATH
    ? await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href) : await import('playwright')
  const browser = await playwright.chromium.launch({headless:true, executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH})
  try {
    const bundle = await build({stdin:{resolveDir:process.cwd(),contents:
      "export {renderCanvasPreview} from './src/preload/image-factory/layers'"}, bundle:true, write:false,
      format:'iife', globalName:'preview', platform:'browser'})
    const page = await browser.newPage()
    await page.addScriptTag({content:bundle.outputFiles[0].text})
    const result = await page.evaluate(async () => {
      const raster = document.createElement('canvas')
      raster.width = raster.height = 10
      const paint = raster.getContext('2d')
      paint.fillStyle = '#00aa00'
      paint.fillRect(0, 0, 10, 10)
      const scene = {width:2000, height:1000, layers:[
        {kind:'image', raster:{width:10,height:10,image:raster}, frame:{x:0,y:0,width:1,height:1}},
        {kind:'shape', x:0, y:0, width:.5, height:1, color:'#ee0000'},
        {kind:'text', x:.1, y:.1, width:.4, text:'LAYER', color:'#fff', family:'system-ui', weight:700, fontSize:130, align:'left'},
        {kind:'brand', asset:'logo-blue', x:.55,y:.1,width:.4,height:.5},
      ]}
      const blob = await window.preview.renderCanvasPreview(document, scene)
      const bitmap = await createImageBitmap(blob)
      const output = document.createElement('canvas')
      output.width = bitmap.width; output.height = bitmap.height
      const ctx = output.getContext('2d', {willReadFrequently:true})
      ctx.drawImage(bitmap, 0, 0)
      bitmap.close()
      const pixel = (x, y) => Array.from(ctx.getImageData(x, y, 1, 1).data)
      const count = (x, width, predicate) => {
        const pixels = ctx.getImageData(x, 0, width, output.height).data
        let matches = 0
        for (let i = 0; i < pixels.length; i += 4) if (predicate(pixels[i],pixels[i+1],pixels[i+2])) matches++
        return matches
      }
      return {width:output.width,height:output.height,bytes:blob.size,mime:blob.type,
        left:pixel(10,400),right:pixel(950,400),text:count(0,480,(r,g,b)=>Math.min(r,g,b)>200),
        brand:count(480,480,(r,g,b)=>r<40 && g>40 && b>g+30)}
    })
    expect(result).toMatchObject({width:960,height:480,mime:'image/jpeg'})
    expect(result.bytes).toBeLessThanOrEqual(768 * 1024)
    expect(result.left[0]).toBeGreaterThan(200)
    expect(result.right[1]).toBeGreaterThan(140)
    expect(result.text).toBeGreaterThan(200)
    expect(result.brand).toBeGreaterThan(200)
  } finally {
    await browser.close()
  }
})

it('loads the poster typefaces in the editor and embeds their glyphs in exported pixels', async () => {
  const playwright = process.env.PLAYWRIGHT_MODULE_PATH
    ? await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href) : await import('playwright')
  const browser = await playwright.chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH })
  try {
    const bundle = await build({
      stdin: { resolveDir: process.cwd(), contents: `
        import { drawLayers, textLayerStyle } from './src/preload/image-factory/layers'
        import { imageFactoryFontFaces } from './src/preload/image-factory/fonts'
        window.fixture = { drawLayers, textLayerStyle, imageFactoryFontFaces }
      ` },
      bundle: true, write: false, format: 'iife', platform: 'browser',
    })
    const page = await browser.newPage()
    const warnings = []
    page.on('console', message => { if (message.type() === 'warning') warnings.push(message.text()) })
    await page.route('https://image-factory-fonts.test/**', async route => {
      const name = new URL(route.request().url()).pathname.split('/').at(-1)
      if (!name) return route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<!doctype html>' })
      const path = name === 'STHeiti_YFD.ttf' ? 'skills/efund-ppt-maker/assets/fonts/STHeiti_YFD.ttf' : 'build/fonts/image-factory/' + name
      const file = await readFile(path)
      const body = name === 'STHeiti_YFD.ttf' ? efundImageFactoryFont(file) : file
      return route.fulfill({ contentType: name.endsWith('.woff2') ? 'font/woff2' : 'font/ttf', body })
    })
    await page.goto('https://image-factory-fonts.test/')
    await page.addScriptTag({ content: bundle.outputFiles[0].text })
    const result = await page.evaluate(async () => {
      const { drawLayers, textLayerStyle, imageFactoryFontFaces } = window.fixture
      const stylesheet = document.createElement('style')
      stylesheet.textContent = imageFactoryFontFaces
      document.head.append(stylesheet)
      const output = document.createElement('canvas')
      output.width = 700; output.height = 134
      const context = output.getContext('2d', { willReadFrequently: true })
      const scene = { width: output.width, height: output.height, layers: [] }
      const testFace = async (family, text) => {
        const layer = { kind: 'text', text, x: .02, y: .02, width: .9, family, fontSize: 55, weight: 700, align: 'left', color: '#000000' }
        const preview = document.createElement('div')
        Object.assign(preview.style, textLayerStyle(layer, scene))
        preview.textContent = text
        document.body.append(preview)
        const loaded = await document.fonts.load(preview.style.font, text)
        const pixels = async family => {
          context.clearRect(0, 0, output.width, output.height)
          await drawLayers(context, { ...scene, layers: [{ ...layer, family }] })
          return context.getImageData(0, 0, output.width, output.height).data
        }
        const rendered = await pixels(family), fallback = await pixels('system-ui')
        const different = rendered.some((value, index) => value !== fallback[index])
        preview.remove()
        return { family, loaded: loaded.some(face => face.family.includes(family) && face.status === 'loaded'), different }
      }
      const results = []
      for (const [family, text] of [
        ['Source Han Sans CN', '春日海报 财经精选'], ['STHeiti_YFD', '春日海报 财经精选'], ['ZCOOL XiaoWei', '春日海报 财经精选'],
        ['Montserrat', 'SUMMER FESTIVAL'], ['Archivo Black', 'SUMMER FESTIVAL'], ['Playfair Display', 'SUMMER FESTIVAL'],
      ]) {
        try { results.push(await testFace(family, text)) }
        catch (error) { throw Error(family + ': ' + error.message) }
      }
      return results
    }).catch(error => {
      throw Error([error.message, ...warnings].join('\n'))
    })
    for (const face of result) expect(face, face.family).toMatchObject({ loaded: true, different: true })
  } finally {
    await browser.close()
  }
}, 20_000)
