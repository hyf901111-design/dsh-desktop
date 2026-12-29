// Rebuild the checked-in day and night layers from the desktop repository:
//   node packages/digital-efund/tools/render-community.mjs [output-directory]
// Uses the same PLAYWRIGHT_MODULE_PATH / PLAYWRIGHT_EXECUTABLE_PATH as the
// scene browser checks. All geometry, materials and signs come from this repo.
// A full run also saves the matched camera crops for the live room transition.
import { build } from 'esbuild'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const output = process.argv[2] || resolve(root, 'assets/venues')
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright'
)
await mkdir(output, { recursive: true })
const { outputFiles } = await build({
  stdin: {
    contents: `
    import {bake,streetHeights} from './tools/community-layers.mjs'
    window.streetHeights=streetHeights
    import {models} from './tools/community-models.mjs'
    import {outlook} from './tools/theater-outlook.mjs'
    window.outlook=outlook
    window.models=models
    window.ground=bake`,
    resolveDir: root,
  },
  bundle: true,
  write: false,
  format: 'iife',
  loader: { '.png': 'dataurl', '.svg': 'text', '.webp': 'dataurl' },
})
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH,
  args: ['--enable-unsafe-swiftshader'],
})
async function save(name, src) {
  const data = Buffer.from(src, 'base64')
  if (data.length < 1024) throw Error('Empty render: ' + name)
  await writeFile(resolve(output, name + '.webp'), data)
  console.log(name, Math.round(data.length / 1024) + ' KiB')
}
async function stage() {
  const page = await browser.newPage({ offline: true })
  page.on('pageerror', (err) => console.warn(err.message))
  await page.addScriptTag({ content: outputFiles[0].text })
  return page
}
const framing = {}
try {
  for (const venue of (process.env.BAKES || 'office library theater mcdonalds ground').split(' ')) {
    if (venue === 'depth' || venue === 'ground') {
      const page = await stage()
      const png = await page.evaluate(() => window.streetHeights())
      await writeFile(resolve(output, 'park-heights.png'), Buffer.from(png, 'base64'))
      await page.close()
      if (venue === 'depth') continue
    }
    if (venue === 'panorama' || venue === 'ground') {
      for (const theme of ['light', 'dark']) {
        const page = await stage()
        const layer = await page.evaluate((dark) => window.outlook(dark), theme === 'dark')
        await save('outlook-' + theme, layer)
        await page.close()
      }
    }
    if (venue === 'panorama') continue
    if (venue === 'ground') {
      for (const theme of ['light', 'dark']) {
        const page = await stage()
        const layers = await page.evaluate((theme) => window.ground(theme === 'dark'), theme)
        for (const [key, src] of Object.entries(layers)) await save('park-' + key + '-' + theme, src)
        await page.close()
      }
    } else {
      const page = await stage()
      const { camera, frames } = await page.evaluate((name) => window.models(name), venue)
      framing[venue] = camera
      for (const [name, src] of frames) await save(name, src)
      await page.close()
    }
  }
  if (Object.keys(framing).length === 4)
    await writeFile(resolve(output, 'framing.json'), JSON.stringify(framing, null, 2) + '\n')
} finally {
  await browser.close()
}
