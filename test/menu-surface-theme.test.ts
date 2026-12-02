import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { integrationStyles } from '../src/preload/integrations/style'
import { scheduledStyles } from '../src/preload/scheduled/style'
import { noteMenuDocumentHtml } from '../src/main/notes/native-menu'

let mountMenuMaterial: string
let browser: any
beforeAll(async () => {
  const bundle = await build({
    stdin: { resolveDir: process.cwd(), contents: `
      import { mountDesktopMenuMaterial } from './src/preload/desktop-menu-material'
      mountDesktopMenuMaterial(document)
    ` },
    bundle: true, write: false, loader: { '.css': 'text' }
  })
  mountMenuMaterial = bundle.outputFiles[0]!.text
  const path = process.env.SHERLOCK_TEST_PLAYWRIGHT || '/Users/heyafeng/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.js'
  const { chromium } = await import(/* @vite-ignore */ pathToFileURL(path).href)
  browser = await chromium.launch({
    headless: true,
    executablePath: process.env.SHERLOCK_TEST_CHROMIUM || '/Users/heyafeng/Library/Caches/ms-playwright/chromium_headless_shell-1223/chrome-headless-shell-mac-arm64/chrome-headless-shell'
  })
})
afterAll(async () => browser?.close())

for (const dark of [false, true]) {
  const theme = dark ? 'dark' : 'light'
  const background = dark ? 'rgba(43, 43, 43, 0.68)' : 'rgba(255, 255, 255, 0.78)'
  const blur = 'blur(36px) saturate(1.2)'
  const attribute = dark ? 'data-ds-dark-theme' : ''

  it(`applies the shared ${theme} material without the Odyssey shell styles`, async () => {
    const page = await browser.newPage()
    try {
      await page.setContent(`<style>${integrationStyles}${scheduledStyles}</style><body ${attribute}>
        <div role="menu" id="workspace"><input class="odyssey-workspace-search"></div>
        <div class="sherlock-account-menu" id="account"></div>
        <div class="st-menu" id="more"></div>
        <section class="ig-root"><div class="ig-menu" id="plugin"></div></section>
        <div data-odyssey-tab-overflow-menu role="menu" id="overflow"></div>
        <dialog class="srb-session-search" id="search" open></dialog>
        <div class="rScV5Q_contextMenu" id="context"></div>
      </body>`)
      await page.addScriptTag({ content: mountMenuMaterial })
      for (const id of ['workspace', 'account', 'more', 'plugin', 'overflow', 'search', 'context']) {
        const css = await page.locator('#' + id).evaluate((element: HTMLElement) => {
          const style = getComputedStyle(element)
          return { background: style.backgroundColor, blur: style.backdropFilter }
        })
        expect(css, id).toEqual({ background, blur })
      }
    } finally { await page.close() }
  })
}

it('keeps the native Notes popup on the same neutral material', async () => {
  const page = await browser.newPage()
  try {
    await page.setContent(noteMenuDocumentHtml)
    await page.locator('main').evaluate((main: HTMLElement) => {
      main.innerHTML = '<section class="menu"><a>段落</a></section>'
    })
    for (const dark of [false, true]) {
      await page.locator('body').evaluate((body: HTMLElement, value: boolean) => body.classList.toggle('dark', value), dark)
      const css = await page.locator('.menu').evaluate((menu: HTMLElement) => {
        const style = getComputedStyle(menu)
        return { background: style.backgroundColor, blur: style.backdropFilter }
      })
      expect(css).toEqual({
        background: dark ? 'rgba(43, 43, 43, 0.68)' : 'rgba(255, 255, 255, 0.78)',
        blur: 'blur(36px) saturate(1.2)'
      })
    }
  } finally { await page.close() }
})
