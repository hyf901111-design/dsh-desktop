import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { expect, it } from 'vitest'
import { digitalEfundAppId } from '../src/shared/builtin-workspace-apps'

it('keeps pinned apps outside the glass, including overflowed pins and a trusted return to the same town', async () => {
  const pw = await import(process.env.PLAYWRIGHT_MODULE_PATH
    ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
  const bundle = await build({
    stdin: { resolveDir: process.cwd(), contents: `
      import { mountNavigationShortcuts } from './src/preload/navigation-shortcuts'
      import { townComputerChrome } from './src/preload/app-factory/town-computer-chrome'
      const app = document.querySelector('[data-sidebar-home]')
      const opened = window.opened = []
      app.onclick = () => opened.push('home')
      const nav = window.manager = mountNavigationShortcuts(document, {
        read: () => ({side: ['${digitalEfundAppId}', 'note', 'browser', 'knowledge'], messagingIndex: 1}),
        save: () => true, open: app => opened.push(app)
      })
      const screen = window.screenView = townComputerChrome(document, () => {
        opened.push('exit')
        screen.hide()
      })
      screen.show('晨星', 1)
    ` },
    bundle: true, write: false, format: 'iife', loader: { '.svg': 'dataurl', '.css': 'text' }
  })
  const browser = await pw.chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH })
  try {
    const tab = await browser.newPage({ viewport: { width: 1380, height: 900 } })
    tab.setDefaultTimeout(5000)
    const errors: string[] = []
    tab.on('pageerror', (error: Error) => errors.push(error.message))
    await tab.setContent(`<!doctype html><style>
      body{margin:0}#root{background:white}aside{width:220px}
      .hHd-Xa_newSessionGroup{display:flex;align-items:center}
      [data-sidebar-home]{width:36px;height:36px}
    </style><body data-messaging-unread="8"><div id="root">
      <aside data-dsh-sidebar-root data-dsh-sidebar-wide="true"><div class="hHd-Xa_newSessionGroup">
        <button data-sidebar-home aria-label="主页"></button></div></aside>
      <main class="pI_x6G_centerCol"><div class="wSkVaW_root" data-odyssey-page="home"></div></main>
    </div></body>`)
    await tab.addScriptTag({ content: bundle.outputFiles[0]!.text })
    const rail = tab.locator('#town-computer-rail')
    const button = (app: string) => rail.locator('[data-town-action="' + app + '"]')
    const opened = () => tab.evaluate(() => (window as any).opened)
    await rail.waitFor()
    expect(await rail.locator('button').evaluateAll((buttons: HTMLElement[]) => buttons.map(b => b.dataset.townAction)))
      .toEqual(['home', digitalEfundAppId, 'messaging', 'note', 'browser', 'knowledge'])
    expect(await button('messaging').getAttribute('data-count')).toBe('8')
    expect(await tab.locator('[data-navigation-app="knowledge"]').isVisible()).toBe(false)
    await button('knowledge').click()
    await button('messaging').click()
    await button('home').click()
    expect(await opened()).toEqual(['knowledge', 'messaging', 'home'])
    await tab.evaluate(() => {
      document.body.dataset.messagingUnread = '0'
      ;(window as any).manager.unpinSidebar('note')
      ;(window as any).screenView.show('远山', 2)
    })
    await button('note').waitFor({ state: 'detached' })
    expect(await button('messaging').getAttribute('data-count')).toBeNull()
    expect(await rail.count()).toBe(1)
    for (const width of [1380, 720]) {
      await tab.setViewportSize({ width, height: 720 })
      const left = await rail.boundingBox()
      expect(left.width).toBeGreaterThanOrEqual(36)
      expect(left.x + left.width).toBeLessThan((await tab.locator('[data-town-monitor="1"]').boundingBox()).x)
      expect(await button('knowledge').evaluate((b: HTMLElement) => {
        const r = b.getBoundingClientRect()
        return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === b
      })).toBe(true)
    }
    await button(digitalEfundAppId).evaluate((el: HTMLElement) => el.click())
    expect(await rail.isVisible()).toBe(true)
    await button(digitalEfundAppId).click()
    await rail.waitFor({ state: 'detached' })
    expect(await opened()).toEqual(['knowledge', 'messaging', 'home', 'exit'])
    expect(await tab.locator('[data-sidebar-home]').isVisible()).toBe(true)
    expect(errors).toEqual([])
  } finally {
    await browser.close()
  }
}, 120000)
