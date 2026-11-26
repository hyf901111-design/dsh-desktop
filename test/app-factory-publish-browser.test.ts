import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { expect, it } from 'vitest'

it('keeps publication inside a narrow central pane in a light client and leaves both side panes usable', async () => {
  const pw = await import(process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
  const result = await build({
    entryPoints: ['src/preload/app-factory/publish-dialog.ts'], bundle: true, write: false, format: 'iife', globalName: 'factoryPublish',
    plugins: [{name: 'raw-assets', setup(ctx) {
      ctx.onResolve({filter: /\?raw$/}, args => ({path: resolve(args.resolveDir, args.path.slice(0, -4)), namespace: 'raw'}))
      ctx.onLoad({filter: /.*/, namespace: 'raw'}, async args => ({contents: await readFile(args.path, 'utf8'), loader: 'text'}))
    }}]
  })
  const browser = await pw.chromium.launch({executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH})
  try {
    const page = await browser.newPage({viewport: {width: 1100, height: 700}, colorScheme: 'light'})
    await page.setContent(`<html data-theme="light"><style>
      :root{color-scheme:light;--odyssey-composer-solid:#fff;--odyssey-text:#111;--odyssey-input:#fff}
      body{display:grid;grid-template-columns:230px 332px 1fr;margin:0}
      main{position:relative;height:470px;margin-top:75px}
    </style><body>
      <aside><button>左侧栏</button></aside><main><button id="open">打开发布</button></main>
      <aside><input aria-label="右侧对话"></aside></body></html>`)
    await page.addScriptTag({content: result.outputFiles[0]!.text})
    await page.evaluate(() => {
      const api = (window as unknown as { factoryPublish: typeof import('../src/preload/app-factory/publish-dialog') }).factoryPublish
      document.getElementById('open')!.onclick = () => api.showFactoryPublish(document.querySelector('main')!,
        {name: '每周报告', description: '汇总本周数据', icon: api.defaultFactoryIcon()}, async () => {}, async () => api.defaultFactoryIcon())
    })
    const opener = page.getByRole('button', {name: '打开发布'})
    await opener.click()
    const overlay = page.locator('.af-publish-overlay')
    const dialog = page.getByRole('dialog', {name: '发布应用'})
    const area = await page.locator('main').boundingBox()
    expect(await overlay.boundingBox()).toEqual(area)
    const box = await dialog.boundingBox()
    expect(box.x).toBeGreaterThan(area.x)
    expect(box.x + box.width).toBeLessThan(area.x + area.width)
    expect(box.y).toBeGreaterThan(area.y)
    expect(box.y + box.height).toBeLessThan(area.y + area.height)
    const appearance = () => dialog.evaluate((el: HTMLDialogElement) => ({
      color: getComputedStyle(el).backgroundColor, scheme: getComputedStyle(el).colorScheme,
      columns: getComputedStyle(el.querySelector('.af-publish-library')!).gridTemplateColumns.split(' ').length
    }))
    expect(await appearance()).toEqual({color: 'rgb(255, 255, 255)', scheme: 'light', columns: 6})
    const palette = dialog.getByRole('group', {name: '图标库', exact: true})
    const idleGlyph = palette.getByRole('button', {name: '公章'}).locator('i')
    expect(await idleGlyph.evaluate((el: HTMLElement) => {
      const style = getComputedStyle(el)
      return [style.width, style.height, style.opacity, style.backgroundColor]
    })).toEqual(['28px', '28px', '0.6', 'rgb(21, 24, 27)'])
    await page.evaluate(() => { document.documentElement.style.colorScheme = 'dark' })
    expect(await appearance()).toEqual({color: 'rgb(40, 40, 43)', scheme: 'dark', columns: 6})
    expect(await idleGlyph.evaluate((el: HTMLElement) => getComputedStyle(el).backgroundColor)).toBe('rgb(255, 255, 255)')
    expect(await palette.evaluate((el: HTMLElement) => el.scrollHeight > el.clientHeight && el.scrollWidth === el.clientWidth)).toBe(true)
    const lastIcon = palette.getByRole('button').last()
    await lastIcon.click()
    expect(await lastIcon.getAttribute('aria-pressed')).toBe('true')
    await page.getByRole('button', {name: '左侧栏'}).click()
    await page.getByLabel('右侧对话').fill('继续对话')
    expect(await dialog.isVisible()).toBe(true)
    await page.getByLabel('应用名称').press('Escape')
    expect(await dialog.count()).toBe(0)
    expect(await opener.evaluate((el: HTMLElement) => el === document.activeElement)).toBe(true)
    await opener.click()
    await page.getByRole('button', {name: 'AI 生成'}).click()
    await page.getByRole('button', {name: '生成图标'}).click()
    await page.getByRole('button', {name: '发布', exact: true}).click()
    await dialog.waitFor({state: 'detached'})
  } finally { await browser.close() }
})
