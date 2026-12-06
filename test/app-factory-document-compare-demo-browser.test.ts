import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { expect, it } from 'vitest'
import { renderDocumentCompare } from '../scripts/build-document-compare.mjs'
import { FactoryProjectStore } from '../src/main/app-factory-projects'

it.each([true, false])('plays the ninth demo through publication (live icon service available: %s)', async iconService => {
  const pw = await import(process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
  const [template, script] = await Promise.all([renderDocumentCompare(), build({
    stdin: { resolveDir: process.cwd(), contents: FIXTURE },
    bundle: true, format: 'iife', write: false,
    plugins: [{
      name: 'demo-assets-and-ipc',
      setup(context) {
        context.onResolve({ filter: /\?(raw|inline)$/ }, args => ({
          path: resolve(args.resolveDir, args.path.split('?')[0]!), namespace: args.path.endsWith('?raw') ? 'raw' : 'inline',
        }))
        context.onLoad({ filter: /.*/, namespace: 'raw' }, async args => ({ contents: await readFile(args.path, 'utf8'), loader: 'text' }))
        context.onLoad({ filter: /.*/, namespace: 'inline' }, async args => ({
          contents: 'data:image/svg+xml,' + encodeURIComponent(await readFile(args.path, 'utf8')), loader: 'text',
        }))
        context.onResolve({ filter: /^electron$/ }, () => ({ path: 'electron', namespace: 'ipc' }))
        context.onLoad({ filter: /.*/, namespace: 'ipc' }, () => ({
          contents: 'export const ipcRenderer={invoke:(channel,...args)=>window.factoryRequest(channel,...args)}',
        }))
      },
    }],
  })])
  const browser = await pw.chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH })
  const dir = await mkdtemp(resolve(tmpdir(), 'ework-compare-demo-'))
  const store = new FactoryProjectStore(dir)
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 850 }, reducedMotion: 'reduce' })
    page.setDefaultTimeout(8000)
    await page.clock.install()
    const errors: string[] = []
    const iconCalls: string[] = []
    const icon = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M3 4h12v15H3zM17 7h4v14H7v-1h10z"/></svg>'
    page.on('pageerror', (error: Error) => errors.push(error.message))
    await page.exposeFunction('factoryRequest', (channel: string, method: string, owner: string, id?: string, value?: unknown) => {
      if (channel === 'app-factory:document-compare-template') return template
      if (channel === 'app-factory:project') return store.request(method, owner, id, value)
      throw Error('Unexpected desktop call: ' + channel)
    })
    await page.route('http://localhost/sherlock/app-factory/icon', (route: {
      request(): { postDataJSON(): { description: string } }
      fulfill(response: { status?: number; json: { svg: string; error?: string } }): Promise<void>
    }) => {
      iconCalls.push(route.request().postDataJSON().description)
      return iconService ? route.fulfill({ json: { svg: icon } }) :
        route.fulfill({ status: 503, json: { svg: '', error: '图标生成服务暂时不可用。' } })
    })
    await page.route('http://localhost/', (route: {
      fulfill(response: { contentType: string; body: string }): Promise<void>
    }) => route.fulfill({
      contentType: 'text/html; charset=utf-8',
      body: '<aside data-dsh-sidebar-root><button data-explore-trigger>探索</button></aside>' +
        '<main class="pI_x6G_centerCol" style="position:absolute;inset:10px 15px 10px 80px"><section class="wSkVaW_root" data-odyssey-page="home"><div class="wSkVaW_composerHero"></div></section></main>',
    }))
    await page.goto('http://localhost/')
    await page.addScriptTag({ content: script.outputFiles[0]!.text })
    await page.getByRole('button', { name: '探索', exact: true }).click()
    const dots = page.locator('dialog.odyssey-explore .odyssey-operations-pagination > button')
    expect(await dots.count()).toBe(9)
    expect(await dots.nth(8).getAttribute('aria-label')).toBe('文档比对')
    await dots.nth(8).click()
    await page.locator('dialog.odyssey-explore .odyssey-operations-example-open').click()
    const panel = page.getByRole('region', { name: '文档比对演示', exact: true })
    const next = panel.getByRole('button', { name: '下一步' })
    await panel.getByText('先生成可编辑的原型。', { exact: false }).waitFor()
    await panel.getByRole('button', { name: '暂停' }).click()
    await panel.getByRole('button', { name: '继续' }).waitFor()
    await panel.getByRole('button', { name: '继续' }).click()
    await next.click()
    await page.getByRole('tab', { name: '原型' }).waitFor()
    const board = page.locator('.af-editor-pane[aria-hidden="false"]')
    await board.getByText('导入旧稿', { exact: true }).waitFor()
    await board.getByText('差异列表', { exact: true }).waitFor()
    expect(await board.getByText('仅看差异', { exact: true }).count()).toBe(0)
    await next.click()
    await board.getByText('仅看差异', { exact: true }).waitFor()
    await next.click()
    const preview = page.frameLocator('.af-preview-frame iframe')
    await preview.getByRole('tab', { name: 'PDF 原页', selected: true }).waitFor()
    await preview.getByLabel('旧稿第 2 页', { exact: true }).waitFor()
    await preview.getByLabel('新稿第 2 页', { exact: true }).waitFor()
    await preview.locator('.difference-item[aria-current=true]').getByText('操作日志应保存', { exact: false }).waitFor()
    await preview.getByRole('tab', { name: '对齐文本' }).click()
    const selection = preview.locator('.document-cell.selected').first()
    const visual = await selection.evaluate((el: HTMLElement) => ({
      border: getComputedStyle(el.querySelector('.document-text')!).borderLeftWidth,
      gutter: el.querySelector('.change-hit')!.getBoundingClientRect().width,
      number: el.querySelector('.line-number')!.getBoundingClientRect().width,
    }))
    expect(visual.border).toBe('0px')
    expect(visual.gutter).toBe(visual.number)
    await next.click()
    const dialog = page.getByRole('dialog', { name: '发布应用', exact: true })
    await dialog.waitFor()
    expect(await dialog.getByRole('button', { name: 'AI 生成' }).getAttribute('aria-pressed')).toBe('true')
    await dialog.getByRole('button', { name: '用 AI 重新绘制' }).waitFor()
    expect(iconCalls).toHaveLength(1)
    expect(iconCalls[0]).toContain('两个错开的文档轮廓')
    expect(await dialog.getByText('本次演示使用预生成的 AI 图标', { exact: false }).count()).toBe(iconService ? 0 : 1)
    await page.clock.fastForward(10_000)
    await page.getByRole('button', { name: '打开应用', exact: true }).waitFor()
    await page.clock.fastForward(13_000)
    const released = page.frameLocator('.af-content iframe')
    await released.getByRole('heading', { name: '添加旧稿', exact: true }).waitFor()
    await released.getByRole('heading', { name: '添加新稿', exact: true }).waitFor()
    expect(await panel.count()).toBe(0)
    const listing = await page.evaluate(() => Reflect.get(window, 'demoListing')())
    expect(listing).toMatchObject({ name: '文档比对', releaseId: expect.any(String) })
    const snapshot = await store.request('version', 'demo-fixture', listing.id, listing.releaseId)
    expect(snapshot).toMatchObject({
      name: '文档比对', icon: expect.stringContaining(encodeURIComponent(iconService ? 'M3 4h12v15H3zM17 7h4v14H7v-1h10z' : 'M6 12h8v2H6z')),
    })
    expect((snapshot as { html: string }).html === template).toBe(true)
    expect(await store.request('load', 'demo-fixture', listing.id)).toMatchObject({
      board: { items: expect.arrayContaining([expect.objectContaining({ kind: 'checkbox', text: '仅看差异' })]) },
    })
    expect(errors).toEqual([])
  } finally {
    store.close()
    await browser.close()
    await rm(dir, { recursive: true, force: true })
  }
}, 35_000)

const FIXTURE = `
  import { mountExploreMenu } from './src/preload/explore-menu'
  import { getHomeThemeController, mountHomeThemes } from './src/preload/home-themes'
  import { listFactoryApps, setFactoryProfile } from './src/preload/app-factory/catalog'
  import { mountAppFactory } from './src/preload/app-factory/workspace'
  import { WorkspaceSurfaceHost } from './src/preload/workspace-surface-host'
  setFactoryProfile('demo-fixture')
  const factory = mountAppFactory(document, new WorkspaceSurfaceHost(document), () => '')
  mountHomeThemes(document)
  mountExploreMenu(document, {
    themeController: getHomeThemeController(document),
    onOpenApp: async () => {}, onToggleAppearance: async () => {}, onAction: async () => {},
    async onExample(kind, context) {
      if (kind !== 'document-compare') throw Error('Unexpected example: ' + kind)
      await context.revealComposer()
      await factory.playDocumentCompareDemo(context.signal)
    },
  })
  document.querySelector('[data-explore-trigger]').onclick = () => window.dispatchEvent(new Event('sherlock:explore-open'))
  window.demoListing = () => listFactoryApps().find(app => app.name === '文档比对')
`
