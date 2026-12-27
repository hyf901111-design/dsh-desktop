import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { expect, it } from 'vitest'
import { digitalEfundAppId } from '../src/shared/builtin-workspace-apps'

it('drags pins and Chat in both orientations and restores hidden pins in order', async () => {
  const playwright = await import(process.env.PLAYWRIGHT_MODULE_PATH
    ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
  const bundle = await build({
    stdin: { resolveDir: process.cwd(), contents: `
      import { mountNavigationShortcuts } from './src/preload/navigation-shortcuts'
      import { ScheduledTaskView } from './src/preload/scheduled/view'
      import { WorkspaceSurfaceHost } from './src/preload/workspace-surface-host'
      window.opened = []
      window.saved = {side:['research','note','browser','knowledge','spreadsheet','image-factory']}
      const manager = window.manager = mountNavigationShortcuts(document, {
        read: () => window.saved,
        save: next => (window.saved = JSON.parse(JSON.stringify(next)), true),
        open: app => window.opened.push(app)
      })
      const view = new ScheduledTaskView(document, {}, new WorkspaceSurfaceHost(document), undefined, {
        newNote: async () => {}, newSpreadsheet: async () => {}, newPresentation: async () => {},
        pinnedApps: manager.pinnedRail, visibleApps: manager.visibleRail,
        pinApp: manager.pinSidebar, unpinApp: manager.unpinSidebar,
        openMessaging: () => manager.openSidebar('messaging'), openFactoryApp: () => {}
      })
      view.mount()
    ` },
    bundle: true, write: false, format: 'iife', loader: { '.svg': 'dataurl', '.css': 'text' }
  })
  const browser = await playwright.chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH })
  try {
    const page = await browser.newPage({ viewport: { width: 900, height: 720 } })
    page.setDefaultTimeout(3500)
    const errors: string[] = []
    page.on('pageerror', (error: Error) => errors.push(error.message))
    await page.route('https://sidebar.test/', (route: any) => route.fulfill({
      contentType: 'text/html', body: `<!doctype html><style>
        body{margin:0}aside{width:460px;display:flex;flex-direction:column;height:100vh}
        header{flex:none;height:50px}.hHd-Xa_newSessionGroup{display:flex;gap:8px;align-items:center;flex:none}
        [data-dsh-sidebar-wide=false]{width:70px}
        [data-dsh-sidebar-wide=false] .hHd-Xa_newSessionGroup{flex-direction:column}
        [data-sidebar-home]{width:36px;height:36px}.hHd-Xa_footArea{margin-top:auto;height:140px;flex:none}
      </style><body data-messaging-unread="8"><aside data-dsh-sidebar-root data-dsh-sidebar-wide="true">
        <header></header><div class="hHd-Xa_newSessionGroup"><button data-sidebar-home>家</button></div>
        <footer class="hHd-Xa_footArea"></footer></aside><main></main></body>`
    }))
    await page.goto('https://sidebar.test/')
    await page.addScriptTag({ content: bundle.outputFiles[0]!.text })
    const rail = page.locator('[data-navigation-rail]')
    const visible = () => rail.locator('button:visible').evaluateAll((buttons: HTMLElement[]) =>
      buttons.map(button => button.dataset.navigationApp || 'messaging'))
    const app = (name: string) => rail.locator(name === 'messaging' ? '[data-messaging-entry]' : '[data-navigation-app="' + name + '"]')
    const more = page.locator('button.st-more')
    const drag = async (from: string, to: string, cancel = false) => {
      const source = from.startsWith('menu-') ? page.locator('[data-st-menu-app="' + from.slice(5) + '"]') : app(from)
      const start = await source.boundingBox()
      const end = await app(to).boundingBox()
      await page.mouse.move(start.x + 16, start.y + 16)
      await page.mouse.down()
      await page.mouse.move(end.x + 16, end.y + 16, { steps: 12 })
      await page.locator('[data-navigation-ghost]').waitFor()
      if (cancel) await page.keyboard.press('Escape')
      await page.mouse.up()
      expect(await page.locator('[data-navigation-ghost],body[data-navigation-editing]').count()).toBe(0)
    }
    const original = ['messaging','research','note','browser','knowledge','spreadsheet','image-factory']
    await expect.poll(visible).toEqual(original)
    await drag('note', 'messaging', true)
    expect(await visible()).toEqual(original)
    await drag('browser', 'research')
    await drag('messaging', 'research')
    const order = ['browser','research','messaging','note','knowledge','spreadsheet','image-factory']
    expect(await visible()).toEqual(order)
    expect(await app('messaging').textContent()).toBe('8')
    await more.click()
    await page.locator('[data-st-menu-pin=presentation]').click()
    order.push('presentation')
    await expect.poll(visible).toEqual(order)
    await page.evaluate(() => { (window as any).manager.reload(); document.querySelector('aside')!.style.width = '215px' })
    await expect.poll(async () => (await visible()).length).toBeLessThan(4)
    const count = (await visible()).length
    expect(count).toBeGreaterThan(0)
    await more.click()
    const folded = await page.locator('[data-st-menu-app]').evaluateAll((rows: HTMLElement[]) => rows.map(row => row.dataset.stMenuApp))
    expect(folded.slice(0, order.length - count)).toEqual(order.slice(count))
    await page.locator('[data-st-menu-pin=presentation][aria-pressed=true]').click()
    order.pop()
    await more.click()
    await drag('menu-image-factory', 'browser')
    order.unshift(order.pop()!)
    await expect.poll(visible).toEqual(order.slice(0, count))
    await page.evaluate(() => {
      const aside = document.querySelector('aside')!
      aside.style.width = ''
      aside.dataset.dshSidebarWide = 'false'
    })
    await expect.poll(visible).toEqual(order)
    await drag('note', 'browser')
    order.splice(1, 0, ...order.splice(order.indexOf('note'), 1))
    expect(await visible()).toEqual(order)
    expect(await page.evaluate(() => (window as any).opened)).toEqual([])
    await page.setViewportSize({ width: 900, height: 430 })
    await expect.poll(async () => (await visible()).length).toBeLessThan(order.length)
    const bottom = await more.boundingBox()
    expect(bottom.y + bottom.height).toBeLessThanOrEqual(430 - 140)
    await page.setViewportSize({ width: 900, height: 800 })
    await expect.poll(visible).toEqual(order)
    await app('messaging').click()
    expect(await page.evaluate(() => (window as any).opened)).toEqual(['messaging'])
    await page.evaluate(() => {
      const w = window as any
      w.saved = undefined
      w.manager.reload()
    })
    await expect.poll(async () => (await visible()).slice(0, 3)).toEqual(['messaging', digitalEfundAppId, 'research'])
    await drag(digitalEfundAppId, 'research')
    await page.evaluate(() => (window as any).manager.reload())
    await expect.poll(async () => (await visible()).slice(0, 3)).toEqual(['messaging', 'research', digitalEfundAppId])
    expect(await page.evaluate(() => (window as any).opened)).toEqual(['messaging'])
    expect(errors).toEqual([])
  } finally { await browser.close() }
})
