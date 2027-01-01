import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { expect, it } from 'vitest'

it('keeps one toolbar gap between town points and the collapsed panel toggle', async () => {
  const pw = await import(process.env.PLAYWRIGHT_MODULE_PATH
    ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
  const source = await build({
    stdin: { resolveDir: process.cwd(), contents: `
      import { mountTownPoints } from './src/preload/app-factory/town-points'
      import { mountWorkspaceTopbarStyles } from './src/preload/workspace-topbar'
      import factory from './src/preload/app-factory/workspace.css?raw'
      import messaging from './src/preload/messaging/workspace.css?raw'
      import panels from './src/preload/figma-panels.css?raw'
      const style = document.createElement('style')
      style.textContent = panels + factory + messaging
      document.head.append(style)
      mountWorkspaceTopbarStyles(document)
      const points = mountTownPoints(document.querySelector('header'), () => {})
      window.showBalance = balance => points.update({ balance, today: 0, level: 1 })
    ` },
    bundle: true, write: false, format: 'iife', loader: { '.css': 'text', '.svg': 'dataurl' },
  })
  const browser = await pw.chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH })
  try {
    const page = await browser.newPage()
    await page.setContent(`
      <style>
        .od-app-factory { inset: 10px 10px 10px 80px }
        [data-dsh-panel-host] { position: fixed; inset: 0; pointer-events: none }
        .t8lSSG_toggleCluster { position: absolute; display: flex; pointer-events: auto }
        .t8lSSG_toggleButton { width: 28px; height: 28px }
      </style>
      <body data-workspace-surface="app-factory">
        <main class="od-app-factory"><header class="af-header workspace-app-topbar" data-office-sessions="town">
          <span>易方达小镇</span><button class="workspace-session-add"></button><button class="im-office-twin"></button>
        </header></main>
        <aside data-dsh-panel-host data-odyssey-panel-right="closed"><div class="t8lSSG_toggleCluster">
          <button class="t8lSSG_toggleButton" data-odyssey-panel-entry="right"></button>
        </div></aside>
      </body>`)
    await page.addScriptTag({ content: source.outputFiles[0]!.text })
    const panel = page.locator('[data-dsh-panel-host]')
    const header = page.locator('header')
    for (const [width, balance] of [[1280, 0], [640, 123456]]) {
      await page.setViewportSize({ width, height: 640 })
      await page.evaluate((value: number) => (window as any).showBalance(value), balance)
      const gap = await page.evaluate(() =>
        document.querySelector('[data-odyssey-panel-entry="right"]')!.getBoundingClientRect().left -
        document.querySelector('.im-office-points')!.getBoundingClientRect().right)
      expect(gap).toBe(8)
      await page.locator('.im-office-points').click({ trial: true, timeout: 1500 })
      await page.locator('[data-odyssey-panel-entry="right"]').click({ trial: true, timeout: 1500 })
      await panel.evaluate((node: HTMLElement) => { node.dataset.odysseyPanelRight = 'open' })
      await expect.poll(() => header.evaluate((node: HTMLElement) => getComputedStyle(node).paddingInlineEnd)).toBe('12px')
      await panel.evaluate((node: HTMLElement) => { node.dataset.odysseyPanelRight = 'closed' })
    }
  } finally { await browser.close() }
}, 15000)

it('explains town points on hover or keyboard focus without changing either Market shortcut', async () => {
  const pw = await import(process.env.PLAYWRIGHT_MODULE_PATH
    ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
  const source = await build({
    stdin: { resolveDir: process.cwd(), contents: `
      import { mountTownPoints } from './src/preload/app-factory/town-points'
      import { mountFloatingSurfaces } from './src/preload/floating-surfaces'
      import { hillControls } from './packages/digital-efund/src/hills-controls'
      import messaging from './src/preload/messaging/workspace.css?raw'
      import hills from './packages/digital-efund/src/hills.css?raw'
      const style = document.createElement('style')
      style.textContent = messaging + hills
      document.head.append(style)
      mountFloatingSurfaces(document)
      window.entries = 0
      const market = () => window.entries++
      window.points = mountTownPoints(document.querySelector('header'), market)
      window.standalone = () => {
        const modal = document.querySelector('dialog')
        hillControls(modal, { market }).show({ homes: [], organizations: [], wallet: { balance: 30, today: 3, level: 1 } })
        modal.showModal()
      }
    ` },
    bundle: true, write: false, format: 'iife', loader: { '.css': 'text', '.svg': 'dataurl' },
  })
  const browser = await pw.chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH })
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 320 } })
    page.setDefaultTimeout(2000)
    await page.setContent(`
      <style>
        .od-app-factory .af-header { position: fixed; top: 10px; right: 10px; overflow: hidden }
        #hills-view { --controls: 1; --town-pill: 999px }
        html[data-odyssey-theme=dark] body { background: #242528; --af-text: white }
      </style>
      <main class="od-app-factory"><header class="af-header"></header></main><dialog id="hills-view" data-ready data-level="map"></dialog>`)
    await page.addScriptTag({ content: source.outputFiles[0]!.text })
    const balance = page.locator('.im-office-points')
    const hint = page.locator('.town-points-hint[role=tooltip]:popover-open')
    const update = (today: number) => page.evaluate((value: number) =>
      (window as any).points.update({ balance: 20, level: 1, today: value }), today)
    await update(2)
    await balance.hover()
    expect(await balance.getAttribute('title')).toBeNull()
    expect(await balance.getAttribute('aria-describedby')).toBe(await hint.getAttribute('id'))
    expect(await hint.innerText()).toContain('今日 2/10 份')
    expect(await hint.innerText()).toContain('知识库')
    expect(await hint.innerText()).toContain('10 积分')
    expect(await hint.innerText()).toContain('同一账号的相同内容只计一次')
    expect(await hint.innerText()).toContain('北京时间零点重置')
    expect(await hint.evaluate((el: HTMLElement) => el.getBoundingClientRect().right)).toBeLessThan(390)
    if (process.env.OFFICE_CAPTURE) await page.screenshot({ path: process.env.OFFICE_CAPTURE + '/points-zh.png' })
    await update(10)
    expect(await hint.innerText()).toContain('今日 10/10 份')
    await update(11)
    expect(await hint.innerText()).not.toContain('今日')
    expect(await balance.textContent()).toBe('—')
    await page.mouse.move(5, 220)
    expect(await hint.count()).toBe(0)
    await update(0)
    await page.keyboard.press('Tab')
    expect(await hint.innerText()).toContain('今日 0/10 份')
    await page.evaluate(() => {
      document.documentElement.dataset.odysseyTheme = 'dark'
      document.documentElement.dataset.odysseyLocale = 'en'
    })
    expect(await hint.innerText()).toContain('Knowledge Base')
    expect(await hint.innerText()).toContain('Today 0/10')
    if (process.env.OFFICE_CAPTURE) await page.screenshot({ path: process.env.OFFICE_CAPTURE + '/points-en.png' })
    await page.keyboard.press('Escape')
    expect(await hint.count()).toBe(0)
    await balance.evaluate((button: HTMLButtonElement) => button.click())
    expect(await page.evaluate(() => (window as any).entries)).toBe(0)
    await balance.click()
    expect(await page.evaluate(() => (window as any).entries)).toBe(1)
    expect(await hint.count()).toBe(0)
    await page.mouse.move(5, 220)
    await balance.hover()
    await hint.waitFor()
    await page.evaluate(() => {
      const town = window as any
      town.points.dispose()
      document.documentElement.dataset.odysseyLocale = 'zh'
      town.standalone()
    })
    expect(await hint.count()).toBe(0)
    const fallback = page.locator('button[data-market]')
    await fallback.hover()
    expect(await fallback.getAttribute('title')).toBeNull()
    expect(await hint.innerText()).toContain('今日 3/10 份')
    if (process.env.OFFICE_CAPTURE) await page.screenshot({ path: process.env.OFFICE_CAPTURE + '/points-standalone.png' })
    await page.keyboard.press('Escape')
    expect(await hint.count()).toBe(0)
    expect(await page.locator('dialog').isVisible()).toBe(true)
    await fallback.click()
    expect(await page.evaluate(() => (window as any).entries)).toBe(2)
  } finally { await browser.close() }
}, 15000)
