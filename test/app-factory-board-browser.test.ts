import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { expect, it } from 'vitest'
import type { FactoryBoardData } from '../src/preload/app-factory/board'

it('draws, edits, moves, zooms and restores prototype objects and dropped files', async () => {
  const playwright = await import(process.env.PLAYWRIGHT_MODULE_PATH
    ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
  const entry = await build({
    entryPoints: ['src/preload/app-factory/board.ts'], bundle: true, write: false, format: 'iife',
    globalName: 'factoryBoard',
    plugins: [{ name: 'raw-css', setup(ctx) {
      ctx.onResolve({ filter: /\.css\?raw$/ }, args => ({ path: resolve(args.resolveDir, args.path.replace(/\?raw$/, '')), namespace: 'raw' }))
      ctx.onLoad({ filter: /.*/, namespace: 'raw' }, async args => ({ loader: 'text', contents: await readFile(args.path, 'utf8') }))
    } }]
  })
  const browser = await playwright.chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH })
  try {
    const page = await browser.newPage({ viewport: { width: 1000, height: 760 } })
    await page.route('http://localhost/**', (route: any) => route.fulfill({ contentType: 'text/html',
      body: '<body style="margin:0"><main style="width:1000px;height:640px"></main></body>' }))
    async function mount() {
      await page.goto('http://localhost/')
      await page.addScriptTag({ content: entry.outputFiles[0]!.text })
      await page.evaluate(() => {
        const scope = window as any
        scope.factoryBoard.configureFactoryAssetStorage(scope.factoryBoard.createBrowserFactoryAssetStorage())
        const model = JSON.parse(localStorage.getItem('board') || 'null') || scope.factoryBoard.emptyFactoryBoard()
        scope.release = scope.factoryBoard.mountFactoryBoard(document.querySelector('main'), model,
          (value: FactoryBoardData) => localStorage.setItem('board', JSON.stringify(value)))
      })
    }
    await mount()
    const model = () => page.evaluate(() => JSON.parse(localStorage.getItem('board') || '{}') as FactoryBoardData)
    const item = (kind: string) => page.locator('[data-kind="' + kind + '"]')
    const action = (name: string) => page.locator('[data-action="' + name + '"]').click()
    async function drag(x: number, y: number, endX: number, endY: number) {
      await page.mouse.move(x, y)
      await page.mouse.down()
      await page.mouse.move(endX, endY, { steps: 4 })
      await page.mouse.up()
    }
    await action('frame')
    await drag(80, 100, 550, 430)
    await action('rect')
    await drag(140, 160, 240, 230)
    await drag(171, 180, 192, 195)
    expect((await model()).items[1]).toMatchObject({ kind: 'rect', x: 161, width: 100, height: 70 })
    const handle = await item('rect').locator('[data-resize]').boundingBox()
    await drag(handle.x + handle.width / 2, handle.y + handle.height / 2, handle.x + 34, handle.y + 24)
    expect((await model()).items[1].width).toBeCloseTo(130, 0)
    await action('text')
    await page.mouse.click(300, 188)
    await page.getByRole('textbox').fill('首页标题')
    await page.getByRole('textbox').press('Control+Enter')
    expect(await item('text').innerText()).toBe('首页标题')
    await item('text').dblclick()
    await page.getByRole('textbox').fill('产品首页')
    await page.getByRole('textbox').press('Control+Enter')
    for (const kind of ['pen', 'arrow']) {
      await action(kind)
      await drag(385, 300, 320, 240)
      expect(await item(kind).locator('polyline').getAttribute('points')).toContain('0,0')
    }
    await action('undo')
    expect(await item('arrow').count()).toBe(0)
    await action('redo')
    expect(await item('arrow').count()).toBe(1)
    await action('pan')
    await drag(730, 490, 760, 510)
    expect((await model()).viewport.x).toBe(30)
    await action('plus')
    expect((await model()).viewport.zoom).toBe(1.25)
    await action('select')
    await page.evaluate(() => {
      const data = new DataTransfer()
      data.items.add(new File(['表单需要姓名和编号'], '需求.md', { type: 'text/markdown' }))
      document.querySelector('.af-board-stage')!.dispatchEvent(new DragEvent('drop', {
        dataTransfer: data, bubbles: true, cancelable: true, clientX: 560, clientY: 280
      }))
    })
    await item('document').waitFor()
    expect(await item('document').innerText()).toContain('表单需要姓名和编号')
    await page.locator('input[type=file]').setInputFiles({
      name: 'icon.png', mimeType: 'image/png',
      buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64')
    })
    await item('image').waitFor()
    const saved = await model()
    expect(JSON.stringify(saved)).not.toContain('base64')
    await mount()
    expect(await item('text').innerText()).toBe('产品首页')
    await expect.poll(() => item('image').locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1)
    await item('document').dblclick()
    expect(await page.locator('dialog pre').innerText()).toBe('表单需要姓名和编号')
    await page.getByRole('button', { name: '关闭预览' }).click()
    const description = await page.evaluate(() => (window as any).factoryBoard.describeFactoryBoard(JSON.parse(localStorage.getItem('board')!)))
    expect(description).toMatch(/文字〔画框 1 内〕[^\n]+产品首页/u)
    expect(description).toMatch(/文档〔跨画框边界〕[^\n]+需求.md/u)
    expect(description).toContain('需求.md')
    expect(description).toContain('表单需要姓名和编号')
    expect(await model()).toEqual(saved)
  } finally { await browser.close() }
}, 30000)
