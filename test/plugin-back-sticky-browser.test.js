import { beforeAll, afterAll, it, expect } from 'vitest'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'

const evidence = process.env.SHERLOCK_PLUGIN_BACK_EVIDENCE || '/tmp/plugin-back-sticky-20261027'
let browser, script, sharedStyles
beforeAll(async () => {
  await mkdir(evidence, { recursive: true })
  sharedStyles = (await Promise.all(['figma-refinements.css', 'navigation-shortcuts.css'].map(name => readFile('src/preload/' + name, 'utf8')))).join('\n')
  const result = await build({ entryPoints: ['test/fixtures/plugin-back-sticky-browser.ts'], bundle: true, write: false,
    format: 'iife', platform: 'browser', loader: { '.svg': 'dataurl', '.css':'text' }, logLevel: 'silent', define: { 'process.env.NODE_ENV': '"production"' } })
  script = result.outputFiles[0].text
  const { chromium } = await import(pathToFileURL(process.env.SHERLOCK_TEST_PLAYWRIGHT || '/Users/heyafeng/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.js').href)
  browser = await chromium.launch({ headless: true,
    executablePath: process.env.SHERLOCK_TEST_CHROMIUM || '/Users/heyafeng/Library/Caches/ms-playwright/chromium_headless_shell-1223/chrome-headless-shell-mac-arm64/chrome-headless-shell' })
}, 40000)
afterAll(async () => browser?.close())

async function fixture({ dark = false, width = 1280, sidebar = 280, right = 0 } = {}) {
  const page = await browser.newPage({ viewport: { width, height: 800 } }), errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
  await page.route('**/*', route => route.abort())
  await page.setContent(`<html data-navigation-sidebar-only style="--odyssey-right-occupancy:${right}px;--fixture-sidebar:${sidebar}px"><head><title>Plugin workspace native fixture</title><style>
    html,body{margin:0;height:100%;overflow:hidden}body{background:${dark ? '#0d0e0e' : '#e9e9e9'};color:${dark ? '#eee' : '#222'}}
    .pI_x6G_frame{position:fixed;inset:0;backdrop-filter:blur(1px)}
    [data-dsh-sidebar-root]{position:fixed;inset:0 auto 0 0;width:var(--fixture-sidebar)}
    .pI_x6G_centerCol{position:fixed;inset:10px calc(10px + var(--odyssey-right-occupancy)) 10px var(--fixture-sidebar)}
    [data-odyssey-panel-entry=right]{position:fixed;top:18px;right:calc(18px + var(--odyssey-right-occupancy));z-index:901;width:28px;height:28px}
    ${sharedStyles}</style></head><body ${dark ? 'data-ds-dark-theme' : ''}><div class="pI_x6G_frame">
    <aside data-dsh-sidebar-root aria-label="侧栏"></aside><main class="pI_x6G_centerCol"><textarea>保留的会话草稿</textarea></main>
    </div><aside data-dsh-panel-host data-odyssey-panel-right="${right ? 'open' : 'closed'}">
      <button data-odyssey-panel-entry="right" aria-label="展开右侧屏">▣</button>
    </aside></body></html>`)
  await page.addScriptTag({ content: script })
  await page.locator('.ig-row').first().waitFor()
  await expect.poll(() => page.locator('.ig-root').getAttribute('data-dark')).toBe(String(dark))
  return { page, errors }
}
async function geometry(page) {
  return page.evaluate(() => {
    const root = document.querySelector('.ig-root'), back = root.querySelector('.workspace-back-button'), heading = root.querySelector('.ig-heading'), scroll = root.querySelector('.ig-scroll') || root
    const box = element => { const r = element.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height } }
    const track = document.querySelector('.odyssey-scroll-track[data-workspace-surface=integrations]:not([hidden])')
    const title = box(root.querySelector('.ig-chrome [data-workspace-app=plugin]'))
    return { title, root: box(root), chrome: box(root.querySelector('.ig-chrome')), scroll: box(scroll), back: back && box(back), expand: box(document.querySelector('[data-odyssey-panel-entry=right]')), heading: box(heading), scrollTop: scroll.scrollTop, rootScrollTop: root.scrollTop,
      track: track && box(track), thumb: track && box(track.firstElementChild),
      titleVisible: !!document.elementFromPoint(title.x + 10, title.y + title.height / 2)?.closest('.ig-chrome') }
  })
}
async function leavePluginList(page) {
  expect(await page.locator('.ig-chrome .workspace-back-button').count()).toBe(0)
  // Top-level app pages leave via the host's sidebar navigation.
  await page.evaluate(() => window.pluginBackFixture.host.back())
  await expect.poll(() => page.locator('.ig-root').isVisible()).toBe(false)
  expect(await page.locator('.pI_x6G_centerCol').evaluate(element => element.inert)).toBe(false)
  expect(await page.locator('.pI_x6G_centerCol textarea:visible').inputValue()).toBe('保留的会话草稿')
}

async function scrollTo(page, value) {
  await page.locator('.ig-scroll').evaluate((scroll, value) => scroll.scrollTop = value, value)
  await page.waitForTimeout(40)
}

for (const dark of [false, true]) for (const sidebar of [88, 280]) {
  it(`keeps aligned plugin controls above the shared scrollbar while only content scrolls (${dark ? 'dark' : 'light'}, sidebar ${sidebar})`, async () => {
    const { page, errors } = await fixture({ dark, sidebar })
    try {
      expect(await page.title()).toBe('Plugin workspace native fixture')
      expect(await page.locator('.ig-chrome .workspace-app-title').textContent()).toBe('插件')
      const before = await geometry(page)
      expect(before.chrome.height).toBe(44)
      expect(before.back).toBeNull()
      expect(before.title.y + before.title.height / 2).toBe(before.expand.y + before.expand.height / 2)
      expect(before.scroll.y).toBe(before.chrome.y + before.chrome.height)
      expect(before.track?.y).toBe(before.scroll.y)
      expect(before.thumb?.width).toBe(4)
      await page.screenshot({ path: `${evidence}/${dark ? 'dark' : 'light'}-${sidebar}-before.png` })
      await page.mouse.move(before.scroll.x + before.scroll.width / 2, before.scroll.y + 120)
      await page.mouse.wheel(0, 320)
      await expect.poll(() => page.locator('.ig-scroll').evaluate(scroll => scroll.scrollTop)).toBe(320)
      await scrollTo(page, 700)
      const after = await geometry(page)
      await page.screenshot({ path: `${evidence}/${dark ? 'dark' : 'light'}-${sidebar}-scrolled.png` })
      expect(after.scrollTop).toBe(700)
      expect(after.rootScrollTop).toBe(0)
      expect(after.track.y).toBe(before.track.y)
      expect(after.back).toBeNull()
      expect(after.title).toEqual(before.title)
      expect(before.heading.y - after.heading.y).toBe(700)
      expect(after.titleVisible).toBe(true)
      await page.evaluate(() => window.pluginBackFixture.view.refresh(true))
      await expect.poll(() => page.locator('.ig-scroll').evaluate(scroll => scroll.scrollTop)).toBe(700)
      await expect.poll(() => page.locator('.odyssey-scroll-track[data-workspace-surface=integrations]:not([hidden])').count()).toBe(1)
      const thumb = page.locator('.odyssey-scroll-track[data-workspace-surface=integrations]:not([hidden]) .odyssey-scroll-thumb'), thumbBox = await thumb.boundingBox()
      await page.mouse.move(thumbBox.x + 2, thumbBox.y + 16)
      await page.mouse.down(); await page.mouse.move(thumbBox.x + 2, thumbBox.y + 86, { steps: 4 }); await page.mouse.up()
      await expect.poll(() => page.locator('.ig-scroll').evaluate(scroll => scroll.scrollTop)).toBeGreaterThan(700)
      const maximum = await page.locator('.ig-scroll').evaluate(scroll => scroll.scrollHeight - scroll.clientHeight)
      await scrollTo(page, maximum)
      const bottom = await geometry(page)
      expect(bottom.scrollTop).toBe(maximum)
      expect(bottom.back).toEqual(before.back)
      expect(bottom.title).toEqual(before.title)
      expect(bottom.titleVisible).toBe(true)
      await writeFile(`${evidence}/${dark ? 'dark' : 'light'}-${sidebar}.json`, JSON.stringify({ before, after, bottom }, null, 2))
      await page.getByRole('button', { name: '展开右侧屏', exact: true }).click()
      expect(await page.evaluate(() => window.pluginBackFixture.paneClicks)).toBe(1)
      await leavePluginList(page)
      expect(errors).toEqual([])
    } finally { await page.evaluate(() => window.pluginBackFixture.dispose()); await page.close() }
  })
}

it('tracks sidebar and right-pane resizing without moving the app title vertically or pinning page headings', async () => {
  const { page, errors } = await fixture({ width: 1050, sidebar: 280, dark: true })
  try {
    await scrollTo(page, 400)
    const before = await geometry(page)
    await page.evaluate(() => { window.pluginBackFixture.setSidebar(88); window.pluginBackFixture.setRight(280) })
    await expect.poll(() => page.locator('.ig-root').evaluate(root => root.getBoundingClientRect().x)).toBe(88)
    await page.setViewportSize({ width: 720, height: 700 })
    await expect.poll(async () => (await geometry(page)).root.width).toBe(342)
    const after = await geometry(page)
    expect(after.back).toBeNull()
    expect(after.title.x - after.root.x).toBe(before.title.x - before.root.x)
    expect(after.title.y + after.title.height / 2).toBe(after.expand.y + after.expand.height / 2)
    expect(after.track.y).toBe(after.chrome.y + after.chrome.height)
    expect(after.title.y).toBe(before.title.y)
    expect(after.heading.y).toBeLessThan(after.root.y)
    await page.getByRole('button', { name: '展开右侧屏', exact: true }).click()
    expect(await page.evaluate(() => window.pluginBackFixture.paneClicks)).toBe(1)
    await page.screenshot({ path: `${evidence}/narrow-right-pane.png` })
    expect(errors).toEqual([])
  } finally { await page.evaluate(() => window.pluginBackFixture.dispose()); await page.close() }
})

it('preserves real nested-route back navigation and skill-document scrolling', async () => {
  const { page, errors } = await fixture()
  try {
    const search = page.getByRole('textbox', {name:'搜索插件'})
    await search.fill('资料插件')
    await scrollTo(page, 370)
    const openingRow = page.locator('[data-detail="plugin-12"]')
    await openingRow.scrollIntoViewIfNeeded()
    const originScroll = await page.locator('.ig-scroll').evaluate(el => el.scrollTop)
    await openingRow.click()
    await expect.poll(() => page.locator('.ig-heading h1').textContent()).toBe('插件详情')
    await page.getByRole('button', { name: '返回上一页', exact: true }).click()
    await expect.poll(() => page.locator('.ig-row').count()).toBe(36)
    expect(await search.inputValue()).toBe('资料插件')
    expect(await page.locator('.ig-scroll').evaluate(el => el.scrollTop)).toBe(originScroll)
    await page.locator('[data-tab=skills]').click()
    await page.locator('.ig-row-main').first().click()
    await page.locator('.ig-skill-document h2').first().waitFor()
    const before = await geometry(page)
    await page.locator('.ig-skill-document').evaluate(element => element.scrollTop = 600)
    const after = await geometry(page)
    expect(before.back).toMatchObject({ y: before.expand.y, width: 28, height: 28 })
    expect(after.back).toEqual(before.back)
    expect(await page.locator('.ig-skill-document').evaluate(element => element.scrollTop)).toBe(600)
    await page.getByRole('button', { name: '返回上一页', exact: true }).click()
    await expect.poll(() => page.locator('.ig-row-main').textContent()).toContain('研究写作技能')
    expect(errors).toEqual([])
  } finally { await page.evaluate(() => window.pluginBackFixture.dispose()); await page.close() }
})

it('goes back from a marketplace item through its category to the filtered installed list', async () => {
  const { page, errors } = await fixture({dark:true, sidebar:88})
  try {
    const back = page.getByRole('button', {name:'返回上一页', exact:true})
    const filter = page.getByRole('textbox', {name:'搜索插件'})
    await filter.fill('资料插件 12')
    await page.getByRole('button', {name:'插件市场', exact:true}).click()
    const category = page.getByRole('button', {name:'开发工具', exact:true})
    await category.click()
    await page.getByRole('button', {name:'查看电脑控制'}).click()
    await page.getByRole('heading', {name:'电脑控制'}).waitFor()
    expect(await back.evaluate(el => el.nextElementSibling?.dataset.workspaceApp)).toBe('plugin')
    await back.click()
    expect(await category.getAttribute('aria-pressed')).toBe('true')
    expect(await page.locator('[data-market-entry]').count()).toBe(1)
    await back.click()
    expect(await filter.inputValue()).toBe('资料插件 12')
    expect(await page.locator('.ig-row').count()).toBe(1)
    await leavePluginList(page)
    expect(errors).toEqual([])
  } finally { await page.evaluate(() => window.pluginBackFixture.dispose()); await page.close() }
})

it('keeps scrolled list controls and their menus clickable below the app header', async () => {
  const { page, errors } = await fixture({ width: 720, sidebar: 88, right: 280, dark: true })
  try {
    const filter = page.getByRole('textbox', {name:'搜索插件'})
    await filter.fill('资料插件')
    const maximum = await page.locator('.ig-scroll').evaluate(scroll => scroll.scrollHeight - scroll.clientHeight)
    await scrollTo(page, maximum)
    await page.getByRole('button', { name: '研究资料插件 36的更多操作', exact: true }).click()
    await page.getByRole('menu').waitFor({state:'visible',timeout:2500})
    await page.mouse.move(200, 500); await page.mouse.wheel(0, -120)
    await expect.poll(() => page.getByRole('menu').count()).toBe(0)
    await scrollTo(page, maximum)
    await page.getByRole('button', { name: '研究资料插件 36的更多操作', exact: true }).click()
    await page.getByRole('menuitem', { name: '查看详情', exact: true }).click()
    await expect.poll(() => page.locator('.ig-heading h1').textContent()).toBe('插件详情')
    const back = page.getByRole('button', { name: '返回上一页', exact: true })
    expect(await back.evaluate(el => el.nextElementSibling?.dataset.workspaceApp)).toBe('plugin')
    await back.press('Enter')
    expect(await filter.inputValue()).toBe('资料插件')
    await expect.poll(() => page.locator('.ig-scroll').evaluate(scroll => scroll.scrollTop)).toBe(maximum)
    await leavePluginList(page)
    expect(errors).toEqual([])
  } finally { await page.evaluate(() => window.pluginBackFixture.dispose()); await page.close() }
})
