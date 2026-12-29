import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { expect, it } from 'vitest'

it('dismisses sidebar More across the shell and sandbox while delivering the original action', async () => {
  const playwright = await import(process.env.PLAYWRIGHT_MODULE_PATH
    ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
  const bundle = await build({
    stdin: { resolveDir: process.cwd(), contents: `
      import { ScheduledTaskView } from './src/preload/scheduled/view'
      import { mountAppFactoryPreview } from './src/preload/app-factory/runtime'
      import editingStyles from './src/preload/navigation-shortcuts.css'
      const editingStyle = document.createElement('style')
      editingStyle.textContent = editingStyles
      document.head.append(editingStyle)
      const status = document.getElementById('status')
      const view = new ScheduledTaskView(document, {}, undefined, undefined, {
        newNote: async () => { status.textContent = '已创建笔记' },
        newPresentation: async () => {},
        pinApp: app => { status.textContent = '已置顶 ' + app }
      })
      view.mount()
      const preview = mountAppFactoryPreview(document.querySelector('main'), [
        '<button>增加</button><button onpointerdown="event.preventDefault()">保留焦点并增加</button><output>0</output>',
        '<script>document.onclick = e => { if (e.target.matches("button")) document.querySelector("output").value++ }</script>'
      ].join(''))
      window.observePreview = preview.observe
      document.getElementById('outside').onclick = () => { status.textContent = '已执行外部操作' }
    ` },
    bundle: true, write: false, format: 'iife', loader: { '.svg': 'dataurl', '.css': 'text' }
  })
  const browser = await playwright.chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH })
  try {
    for (const wide of [false, true]) {
      const page = await browser.newPage({ viewport: { width: wide ? 1100 : 720, height: 700 } })
      page.setDefaultTimeout(3500)
      const errors: string[] = []
      page.on('pageerror', (error: Error) => errors.push(error.message))
      await page.route('https://sidebar.test/', (route: any) => route.fulfill({
        contentType: 'text/html', body: `<!doctype html><html lang="zh"><meta charset="utf-8"><title>侧栏和应用预览</title>
          <style>aside{width:${wide ? 180 : 55}px} main, section{margin-left:270px}main{height:240px}</style>
          <div id="root"><aside data-dsh-sidebar-root data-dsh-sidebar-wide="${wide}"><div class="hHd-Xa_newSessionGroup"></div></aside></div>
          <main></main><section><button id="outside">外部操作</button><output id="status"></output>
          <iframe title="编辑器" sandbox srcdoc="<button>编辑</button>"></iframe></section></html>`
      }))
      await page.route('https://sidebar.test/figma-check.svg', (route: any) =>
        route.fulfill({ contentType: 'image/svg+xml', path: 'build/brand/figma-check.svg' }))
      await page.goto('https://sidebar.test/')
      expect(await page.title()).toBe('侧栏和应用预览')
      await page.addScriptTag({ content: bundle.outputFiles[0]!.text })
      const more = page.getByRole('button', { name: '更多', exact: true })
      const menu = page.getByRole('menu')
      const frame = page.frameLocator('iframe[title="应用预览"]')
      const outside = page.getByRole('button', { name: '外部操作' })
      const status = page.locator('#status')
      const open = async () => {
        await more.click()
        await menu.waitFor()
        expect(await more.getAttribute('aria-expanded')).toBe('true')
      }
      const closed = async (action = 'outside or menu action') => {
        await expect.poll(() => menu.count(), { message: `${wide ? 'Wide' : 'Narrow'} sidebar after ${action}` }).toBe(0)
        expect(await more.getAttribute('aria-expanded')).toBe('false')
      }

      const setApp = (app: string) => page.evaluate((id: string) => {
        if (id) document.documentElement.dataset.sidebarFilter = id
        else delete document.documentElement.dataset.sidebarFilter
        document.dispatchEvent(new Event('sherlock:sidebar-filter'))
      }, app)
      await setApp('presentation')
      await open()
      const current = menu.locator('[aria-current="page"]')
      expect(await current.allTextContents()).toEqual(['演示'])
      expect(await current.getAttribute('data-active')).toBe('true')
      expect(await current.evaluate((el: HTMLElement) => document.activeElement === el)).toBe(true)
      await page.mouse.move(500, 400)
      expect(await current.evaluate((el: HTMLElement) => {
        const mark = getComputedStyle(el, '::after')
        return getComputedStyle(el).backgroundColor !== 'rgba(0, 0, 0, 0)' &&
          mark.content === '""' && mark.maskImage.includes('figma-check.svg')
      })).toBe(true)
      expect(await menu.locator('[data-st-menu-pin][aria-current]').count()).toBe(0)
      await setApp('note')
      expect(await current.allTextContents()).toEqual(['笔记'])
      await setApp('')
      expect(await menu.locator('[aria-current], [data-active=true]').count()).toBe(0)
      await frame.locator('button').first().evaluate((el: HTMLElement) => {
        el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
        parent.postMessage({ channel: 'odyssey:app-preview-pointer', nonce: 'invalid' }, '*')
      })
      await page.evaluate(() => (window as unknown as { observePreview(): Promise<unknown> }).observePreview())
      expect(await menu.isVisible()).toBe(true)
      await more.click()
      await closed('More toggle')
      let count = 0
      for (const name of ['增加', '增加', '保留焦点并增加']) {
        await open()
        await frame.getByRole('button', { name, exact: true }).click()
        expect(await frame.locator('output').textContent()).toBe(String(++count))
        await closed(name)
      }
      await frame.locator('body').evaluate(() => location.reload())
      await frame.getByText('0', { exact: true }).waitFor()
      await open()
      await frame.getByRole('button', { name: '保留焦点并增加' }).click()
      await closed('first press after sandbox reload')
      expect(await frame.locator('output').textContent()).toBe('1')
      await open()
      await outside.click()
      await closed()
      expect(await status.textContent()).toBe('已执行外部操作')
      expect(await outside.evaluate((el: HTMLElement) => document.activeElement === el)).toBe(true)
      await open()
      await outside.evaluate((el: HTMLElement) => el.click())
      await closed('click without pointerdown')
      await open()
      await outside.focus()
      await closed()
      await open()
      await page.frameLocator('iframe[title="编辑器"]').getByRole('button').click()
      await closed('focus inside an independent iframe')

      await open()
      await menu.getByRole('menuitem', { name: '笔记', exact: true }).click()
      await closed()
      expect(await status.textContent()).toBe('已创建笔记')
      await open()
      await menu.getByRole('menuitem', { name: '置顶笔记到侧栏', exact: true }).click()
      await closed()
      expect(await status.textContent()).toBe('已置顶 note')
      await open()
      await page.keyboard.press('Escape')
      await closed()
      expect(await more.evaluate((el: HTMLElement) => document.activeElement === el)).toBe(true)

      await open()
      const pin = menu.getByRole('menuitem', { name: '置顶笔记到侧栏', exact: true })
      const topLayer = await pin.evaluate((el: HTMLElement) => {
        document.body.setAttribute('data-navigation-editing', '')
        const layer = document.createElement('div')
        layer.setAttribute('data-navigation-deletes', '')
        const badge = document.createElement('button')
        badge.setAttribute('data-navigation-delete', '')
        const { x, y, width, height } = el.getBoundingClientRect()
        const centerX = x + width / 2, centerY = y + height / 2
        badge.style.left = `${centerX - 10}px`
        badge.style.top = `${centerY - 10}px`
        layer.append(badge)
        document.body.append(layer)
        return document.elementFromPoint(centerX, centerY)?.closest('button') === el
      })
      expect(topLayer, 'The menu pin, not the remove badge underneath, receives the click').toBe(true)
      await pin.click()
      await closed('pin with sidebar editing active')
      expect(await status.textContent()).toBe('已置顶 note')
      await page.addStyleTag({path:'src/preload/app-factory/town-computer-viewport.css'})
      await page.evaluate(() => {
        document.body.removeAttribute('data-navigation-editing')
        document.querySelector('[data-navigation-deletes]')?.remove()
        document.documentElement.dataset.townDepth = '3'
        document.documentElement.style.setProperty('--town-scale', '.625')
      })
      await open()
      const glass = (await page.locator('#root').boundingBox())!
      const box = (await menu.boundingBox())!
      expect(box.width).toBeCloseTo(await menu.evaluate((el:HTMLElement) => el.offsetWidth * .625), 0)
      expect(box.x).toBeGreaterThan(glass.x)
      expect(box.y).toBeGreaterThan(glass.y)
      expect(box.x + box.width).toBeLessThan(glass.x + glass.width)
      expect(box.y + box.height).toBeLessThan(glass.y + glass.height)
      await menu.getByRole('menuitem', { name: '笔记', exact: true }).click()
      await closed('nested menu')
      expect(await status.textContent()).toBe('已创建笔记')
      expect(errors).toEqual([])
      await page.close()
    }
  } finally { await browser.close() }
}, 30000)
