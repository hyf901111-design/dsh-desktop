import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { expect, it } from 'vitest'
import type { FactoryBoardData } from '../src/preload/app-factory/board'

async function launchBoardBrowser() {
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
  return { browser, entry }
}

it('draws, edits, moves, zooms and restores prototype objects and dropped files', async () => {
  const { browser, entry } = await launchBoardBrowser()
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

it('selects across a frame, moves a mixed selection as one edit, and pans independently of the tools', async () => {
  const { browser, entry } = await launchBoardBrowser()
  try {
    const page = await browser.newPage({ viewport: { width: 1000, height: 650 } })
    await page.route('http://localhost/**', (route: any) => route.fulfill({ contentType: 'text/html',
      body: '<body style="margin:0"><main class="od-app-factory" data-dark="true" style="width:100%;height:600px"></main>' }))
    await page.goto('http://localhost/')
    await page.addScriptTag({ content: entry.outputFiles[0]!.text })
    const initial: FactoryBoardData = { viewport: { x: 0, y: 0, zoom: 1 }, items: [
      { id: 'frame', kind: 'frame', x: 20, y: 25, width: 410, height: 170, text: '原型' },
      { id: 'rect', kind: 'rect', x: 65, y: 70, width: 65, height: 38 },
      { id: 'text', kind: 'text', x: 160, y: 70, width: 70, height: 36, text: '标题' },
      { id: 'image', kind: 'image', x: 270, y: 70, width: 60, height: 40,
        asset: { id: 'picture', name: '示意图.svg', mime: 'image/svg+xml', size: 92 } },
      { id: 'doc', kind: 'document', x: 485, y: 60, width: 150, height: 80,
        asset: { id: 'brief', name: '说明.md', mime: 'text/markdown', size: 6, excerpt: '资料' } }
    ] }
    await page.evaluate((board: FactoryBoardData) => {
      const w = window as any
      w.factoryBoard.configureFactoryAssetStorage({ read: async () => undefined, write: async () => {} })
      w.board = board
      w.writes = 0
      w.factoryBoard.mountFactoryBoard(document.querySelector('main'), board,
        (next: FactoryBoardData) => { w.board = next; w.writes++ })
    }, initial)
    const stage = page.getByRole('region', { name: '原型画板' })
    const toolbar = page.getByRole('toolbar', { name: '原型画板工具' })
    const model = (): Promise<FactoryBoardData> => page.evaluate(() => (window as any).board)
    const writes = (): Promise<number> => page.evaluate(() => (window as any).writes)
    const selected = (): Promise<string[]> => stage.locator('[data-selected]').evaluateAll((nodes: HTMLElement[]) => nodes.map(n => n.dataset.item!))
    const pointer = async (x: number, y: number) => {
      const rect = await stage.boundingBox()
      const { viewport } = await model()
      await page.mouse.move(rect.x + viewport.x + x * viewport.zoom, rect.y + viewport.y + y * viewport.zoom)
    }
    async function drag(x: number, y: number, endX: number, endY: number) {
      await pointer(x, y)
      await page.mouse.down()
      await pointer(endX, endY)
    }
    const names = await toolbar.getByRole('button').allTextContents()
    expect(names).toEqual(['菜单', '选择', '平移', '画框', '矩形', '文字', '箭头', '画笔', '图片', '文档', '撤销', '重做', '缩小', '100%', '放大'])
    for (const [dark, background, active] of [['true','rgb(27, 27, 27)','rgb(72, 72, 72)'], ['false','rgb(248, 248, 248)','rgb(220, 220, 220)']]) {
      await page.locator('main').evaluate((el: HTMLElement, value: string) => { el.dataset.dark = value }, dark)
      expect(await stage.evaluate((el: HTMLElement) => getComputedStyle(el).backgroundColor)).toBe(background)
      expect(await toolbar.locator('[aria-pressed=true]').evaluate((el: HTMLElement) => getComputedStyle(el).backgroundColor)).toBe(active)
    }
    // Start on the empty interior of the frame. Its children, including a
    // partially intersected rectangle, are selectable independently of it.
    await drag(40, 55, 205, 95)
    const marquee = stage.locator('.af-board-marquee')
    expect(await marquee.isVisible()).toBe(true)
    expect(await marquee.evaluate((el: HTMLElement) => getComputedStyle(el).borderTopStyle)).toBe('dashed')
    expect(await selected()).toEqual([])
    await page.mouse.up()
    expect(await selected()).toEqual(['rect','text'])
    expect(await marquee.isVisible()).toBe(false)
    expect(await stage.locator('[data-item=rect]').evaluate((el: HTMLElement) => getComputedStyle(el).outline)).toBe('rgb(36, 155, 250) solid 2px')
    expect(await writes()).toBe(0)
    await page.keyboard.down('Shift')
    await stage.locator('[data-item=text]').click()
    expect(await selected()).toEqual(['rect'])
    await stage.locator('[data-item=text]').click()
    await stage.locator('[data-item=image]').click()
    await page.keyboard.up('Shift')
    expect(await selected()).toEqual(['rect','text','image'])
    await page.keyboard.down('Meta')
    await drag(247, 136, 154, 62)
    await page.mouse.up()
    await page.keyboard.up('Meta')
    expect(await selected()).toEqual(['rect','image'])
    await page.keyboard.down('Meta')
    await stage.locator('[data-item=image]').click()
    await page.keyboard.up('Meta')
    expect(await selected()).toEqual(['rect'])
    await page.keyboard.down('Shift')
    await drag(245, 147, 356, 65)
    await page.mouse.up()
    await stage.locator('[data-item=text]').click()
    await page.keyboard.up('Shift')
    expect(await selected()).toEqual(['rect','text','image'])

    await drag(85, 81, 111, 98)
    expect(await writes()).toBe(0)
    expect(await stage.locator('[data-item=image]').evaluate((el: HTMLElement) => el.style.translate)).toBe('26px 17px')
    await page.mouse.up()
    const moved = await model()
    for (const item of initial.items) {
      const moving = ['rect','text','image'].includes(item.id)
      expect(moved.items.find(i => i.id === item.id)).toEqual({ ...item, x: item.x + (moving ? 26 : 0), y: item.y + (moving ? 17 : 0) })
    }
    expect(await writes()).toBe(1)
    await page.keyboard.press('Control+z')
    expect((await model()).items).toEqual(initial.items)
    await page.keyboard.press('Control+Shift+z')
    expect((await model()).items).toEqual(moved.items)
    await page.keyboard.press('Control+d')
    const copies = (await model()).items.slice(initial.items.length)
    expect(copies.map(item => item.kind)).toEqual(['rect','text','image'])
    expect(copies.at(-1)).toMatchObject({ asset: { id: 'picture' } })
    expect(await selected()).toEqual(copies.map(item => item.id))
    await page.keyboard.press('Control+z')
    await page.keyboard.press('Delete')
    expect((await model()).items.map(item => item.id)).toEqual(['frame','doc'])
    await page.keyboard.press('Control+z')
    expect((await model()).items).toEqual(moved.items)
    expect(await selected()).toEqual(['rect','text','image'])

    const count = await writes()
    await drag(114, 104, 180, 150)
    await page.keyboard.press('Escape')
    await page.mouse.up()
    expect(await stage.locator('[data-item=image]').evaluate((el: HTMLElement) => el.style.translate)).toBe('')
    expect(await selected()).toEqual([])
    await drag(55, 57, 346, 145)
    await page.mouse.up()
    await page.keyboard.down('Shift')
    await drag(435, 210, 330, 119)
    await page.keyboard.press('Escape')
    await page.mouse.up()
    await page.keyboard.up('Shift')
    expect(await selected()).toEqual(['rect','text','image'])
    await drag(435, 210, 330, 119)
    await page.keyboard.press('Escape')
    await page.mouse.up()
    expect(await selected()).toEqual([])
    expect(await writes()).toBe(count)
    await page.keyboard.down('Space')
    await drag(114, 104, 145, 122)
    await page.mouse.up()
    await page.keyboard.up('Space')
    expect((await model()).viewport).toMatchObject({ x: 31, y: 18, zoom: 1 })
    await pointer(114, 104)
    await page.mouse.down({ button: 'middle' })
    await pointer(94, 95)
    await page.mouse.up({ button: 'middle' })
    expect((await model()).viewport).toMatchObject({ x: 11, y: 9, zoom: 1 })
    expect((await model()).items).toEqual(moved.items)
    await page.mouse.wheel(20, 30)
    await expect.poll(async () => (await model()).viewport).toMatchObject({ x: -9, y: -21, zoom: 1 })
    const anchor = { x: 360, y: 180 }
    await pointer(anchor.x, anchor.y)
    await page.keyboard.down('Meta')
    await page.mouse.wheel(0, -36)
    await page.keyboard.up('Meta')
    await expect.poll(async () => (await model()).viewport.zoom).toBeCloseTo(Math.exp(.072), 5)
    const zoomed = (await model()).viewport
    expect(zoomed.x + anchor.x * zoomed.zoom).toBeCloseTo(-9 + anchor.x, 4)
    expect(zoomed.y + anchor.y * zoomed.zoom).toBeCloseTo(-21 + anchor.y, 4)
    await page.keyboard.press('Control+a')
    expect(new Set(await selected())).toEqual(new Set(initial.items.map(item => item.id)))
    await page.keyboard.press('Escape')
    expect(await selected()).toEqual([])
    // After a pan and zoom, both the hit-test and the delta still use scene coordinates.
    await drag(55, 57, 346, 145)
    await page.mouse.up()
    expect(await selected()).toEqual(['rect','text','image'])

    await page.setViewportSize({ width: 335, height: 650 })
    const narrow = await toolbar.evaluate((el: HTMLElement) => ({
      width: el.clientWidth, content: el.scrollWidth, y: new Set([...el.querySelectorAll('button')].map(b => Math.round(b.getBoundingClientRect().top))).size
    }))
    expect(narrow.content).toBeGreaterThan(narrow.width)
    expect(narrow.y).toBe(1)
    await toolbar.hover()
    await page.mouse.wheel(0, 1200)
    await expect.poll(() => toolbar.evaluate((el: HTMLElement) => el.scrollLeft)).toBeGreaterThan(300)
    await toolbar.getByRole('button', { name: '放大' }).click()
    expect((await model()).viewport.zoom).toBeCloseTo(zoomed.zoom * 1.25)
  } finally { await browser.close() }
}, 30000)
