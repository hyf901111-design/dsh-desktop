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
