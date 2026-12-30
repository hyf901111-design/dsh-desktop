import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { expect, it } from 'vitest'
import { renderDocumentCompare } from '../scripts/build-document-compare.mjs'
import { FactoryProjectStore } from '../src/main/app-factory-projects'
import { compareAnalysisTab, compareDemoTurns, compareDraftTitle, compareReviewControls } from '../packages/dsh-research-task-runtime/document-compare-guide-copy.js'
import { documentCompareDraftIcon, documentComparePreviewLayout } from '../src/preload/app-factory/document-compare/preview-layout'
import { buildDocumentCompareDraft } from '../src/preload/app-factory/document-compare/demo-draft'
import { documentComparePrototype } from '../src/preload/app-factory/document-compare/demo-prototype'

it('moves the export command from the duplicate header in old document-compare previews', () => {
  const old = '<head></head><main class="compare-app"><header class="app-header"><h1>文档比对</h1><div class="header-actions">' +
    '<button id="export" class="button" type="button" disabled><span data-icon="download"></span>导出差异 CSV</button></div></header>' +
    '<div class="review-actions"><button id="swap">互换</button></div></main>'
  expect(documentComparePreviewLayout(old)).toBe(old)
  const preview = documentComparePreviewLayout('<!-- odyssey-document-compare-drop-v1 -->' + old)
  expect(preview).toContain('<svg class="icon" aria-hidden="true"')
  expect(preview).toContain('<div class="review-actions"><button id="swap">互换</button><button id="export"')
  expect(preview).not.toContain('<header class="app-header">')
  expect(preview).not.toContain('data-icon="download"')
})

async function compareBrowser() {
  const pw = await import(process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
  return pw.chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
}

it('keeps the prototype frames aligned with the actual preview grid across its breakpoints', async () => {
  const browser = await compareBrowser()
  try {
    const page = await browser.newPage({ javaScriptEnabled: false })
    await page.setContent(buildDocumentCompareDraft(await renderDocumentCompare()))
    for (const width of [420, 519, 520, 600, 740, 741, 950, 1040, 1041, 1280, 1520]) {
      const height = width === 420 ? 450 : 810
      await page.setViewportSize({ width, height })
      const preview = await page.locator('.file-slot, #inspector').evaluateAll((panes: Element[]) =>
        panes.map(pane => pane.getBoundingClientRect().toJSON()))
      const canvasHeight = height - 43 // The board toolbar sits outside the drawing surface.
      const { layout, controls, content } = documentComparePrototype(width, canvasHeight)
      const frames = layout.filter(item => item.kind === 'frame')
      expect(frames).toHaveLength(3)
      expect(preview).toHaveLength(3)
      frames.forEach((frame, index) => {
        const pane = preview[index]
        expect(Math.abs(frame.x - pane.x)).toBeLessThanOrEqual(10)
        expect(Math.abs(frame.x + frame.width - pane.right)).toBeLessThanOrEqual(10)
      })
      const [left, right, inspector] = frames
      expect(left!.height).toBe(right!.height)
      expect(inspector!.y + inspector!.height).toBeGreaterThan(canvasHeight - 12)
      if (preview[2].x === 0) {
        expect(left!.y + left!.height).toBeLessThan(inspector!.y)
        expect(Math.abs(inspector!.y + 43 - preview[2].y)).toBeLessThan(35)
      } else {
        expect(left!.height).toBeGreaterThan(canvasHeight * .9)
        expect(inspector!.y).toBeLessThan(left!.y)
      }
      for (const item of [...controls, ...content]) {
        expect(frames.some(frame => item.x >= frame.x && item.y >= frame.y &&
          item.x + item.width <= frame.x + frame.width && item.y + item.height <= frame.y + frame.height),
        width + 'px ' + item.text).toBe(true)
      }
    }
  } finally { await browser.close() }
}, 30_000)

it('plays the ninth demo in the native creator, sends two prompts, drops two library PDFs, and publishes', async () => {
  const [template, script] = await Promise.all([renderDocumentCompare(), build({
    stdin: { resolveDir: process.cwd(), contents: FIXTURE },
    bundle: true, format: 'iife', write: false, loader: { '.css': 'text' },
    plugins: [{
      name: 'demo-assets-and-ipc',
      setup(context) {
        context.onResolve({ filter: /\?(raw|inline)$/ }, args => ({
          path: resolve(args.resolveDir, args.path.split('?')[0]!), namespace: args.path.endsWith('?raw') ? 'raw' : 'inline',
        }))
        context.onLoad({ filter: /.*/, namespace: 'raw' }, async args => ({ contents: await readFile(args.path, 'utf8'), loader: 'text' }))
        context.onLoad({ filter: /.*/, namespace: 'inline' }, async args => ({
          contents: /\.(webp|png)$/.test(args.path)
            ? 'data:image/' + args.path.split('.').pop() + ';base64,' + (await readFile(args.path)).toString('base64')
            : 'data:image/svg+xml,' + encodeURIComponent(await readFile(args.path, 'utf8')), loader: 'text',
        }))
        context.onResolve({ filter: /^electron$/ }, () => ({ path: 'electron', namespace: 'ipc' }))
        context.onLoad({ filter: /.*/, namespace: 'ipc' }, () => ({
          contents: 'export const ipcRenderer={invoke:async(channel,...args)=>{const value=await window.factoryRequest(channel,...args);return channel==="knowledge:request"?{...value,bytes:new Uint8Array(value.bytes)}:value}}',
        }))
      },
    }],
  })])
  const browser = await compareBrowser()
  const dir = await mkdtemp(resolve(tmpdir(), 'ework-compare-demo-'))
  const store = new FactoryProjectStore(dir)
  try {
    const page = await browser.newPage({ viewport: { width: 1030, height: 850 }, reducedMotion: 'no-preference' })
    page.setDefaultTimeout(23_000)
    const ids = ['19692fd1-954d-4b77-a558-6c491f098b42', '19692fd1-954d-4b77-a558-6c491f098b43']
    const sources = await Promise.all(['old', 'new'].map(async (side, index) => ({
      fileId: ids[index], name: '文档比对演示－制度' + (index ? '新' : '旧') + '稿.pdf',
      bytes: [...await readFile('src/preload/app-factory/document-compare/sample-' + side + '.pdf')],
    })))
    const brand = (await readFile('src/preload/app-factory/document-compare/compare-brand.svg', 'utf8')).trim()
    const brandIcon = 'data:image/svg+xml,' + encodeURIComponent(brand)
    const errors: string[] = []
    const iconCalls: string[] = []
    const ipcFiles: string[] = []
    const analysisCalls: { owner: string; projectId: string; releaseId?: string; prompt: string }[] = []
    page.on('pageerror', (error: Error) => errors.push(error.message))
    await page.exposeFunction('factoryRequest', (channel: string, method: string | (typeof analysisCalls)[number], owner: string | { id: string }, id?: string, value?: unknown) => {
      if (channel === 'app-factory:document-compare-template') return template
      if (channel === 'app-factory:project' && typeof method === 'string' && typeof owner === 'string') return store.request(method, owner, id, value)
      if (channel === 'app-factory:ai-complete' && typeof method !== 'string') {
        analysisCalls.push(method)
        return { text: '新稿把档案留存时间延长了。', model: '测试模型', requestId: 'demo-ai' }
      }
      if (channel === 'knowledge:document-compare-guide-sources') return sources.map(({ name, fileId }) => ({ name, fileId }))
      if (channel === 'knowledge:request' && typeof owner === 'object') {
        ipcFiles.push(owner.id)
        return sources.find(source => source.fileId === owner.id)
      }
      throw Error('Unexpected desktop call: ' + channel)
    })
    let armed = 0
    const reports: string[] = []
    await page.route('http://localhost/sherlock/home-guide/document-compare', async (route: {
      request(): { postDataJSON(): { action: string; stage: string } }
      fulfill(response: { json: { ok: true } }): Promise<void>
    }) => {
      const { action, stage } = route.request().postDataJSON()
      if (action === 'arm') armed++
      if (action === 'report') reports.push(stage)
      if (action === 'accepted') {
        await page.waitForFunction((count: number) => Reflect.get(window, 'demoPrompts').length === count, armed)
        await new Promise(resolve => setTimeout(resolve, compareDemoTurns[armed - 1]!.initialReplyDelay))
      }
      await route.fulfill({ json: { ok: true } })
    })
    await page.route('http://localhost/sherlock/app-factory/icon', (route: {
      request(): { postDataJSON(): { description: string } }
      fulfill(response: { status: number; json: { error: string } }): Promise<void>
    }) => {
      iconCalls.push(route.request().postDataJSON().description)
      return route.fulfill({ status: 503, json: { error: '图标生成服务暂时不可用。' } })
    })
    await page.route('http://localhost/', (route: {
      fulfill(response: { contentType: string; body: string }): Promise<void>
    }) => route.fulfill({ contentType: 'text/html; charset=utf-8', body: PAGE }))
    await page.goto('http://localhost/')
    await page.evaluate((source: { name: string; fileId: string }[]) => Reflect.set(window, 'sampleDocuments', source), sources.map(({ name, fileId }) => ({ name, fileId })))
    await page.addScriptTag({ content: script.outputFiles[0]!.text })
    await page.getByRole('button', { name: '探索', exact: true }).click()
    const dots = page.locator('dialog.odyssey-explore .odyssey-operations-pagination > button')
    expect(await dots.count()).toBe(9)
    expect(await dots.nth(8).getAttribute('aria-label')).toBe('从0开始构建文档比对应用')
    await dots.nth(8).click()
    const card = page.locator('dialog.odyssey-explore .odyssey-operations-case-layer[data-case-kind="document-compare"]')
    await card.getByText('从0开始构建文档比对应用', { exact: true }).waitFor()
    expect(await card.locator('.odyssey-operations-title strong').textContent()).toBe('创建应用')
    expect(await card.locator('.odyssey-operations-description').textContent()).toBe('给原型加上筛选按钮，生成应用，再用两份 PDF 体验差异定位和 AI 分析。')
    const sentAt = Date.now()
    await page.locator('dialog.odyssey-explore .odyssey-operations-example-open').click()
    await page.getByRole('heading', { name: '创建新应用', exact: true }).waitFor()
    expect(await page.evaluate(() => Reflect.get(window, 'demoEntryClicks'))).toEqual(['close:released', 'create:released'])
    const leftRail = page.locator('[data-dsh-sidebar-root]')
    await expect.poll(() => leftRail.getAttribute('data-dsh-sidebar-wide')).toBe('false')
    expect(await page.evaluate(() => Reflect.get(window, 'demoSidebarToggles'))).toBe(1)
    const [closedAt, createdAt] = await page.evaluate(() => Reflect.get(window, 'demoEntryTimes'))
    expect(createdAt - closedAt).toBeGreaterThan(1100)
    expect(await page.getByRole('button', { name: '文档比对模板', exact: true }).count()).toBe(0)
    expect(await page.getByRole('region', { name: '文档比对演示' }).count()).toBe(0)
    await page.getByRole('tab', { name: '原型' }).waitFor()
    const draftGlyph = page.locator('.af-project-switch .af-plus')
    expect(await draftGlyph.getAttribute('style')).toContain(documentCompareDraftIcon)
    const board = page.locator('.af-editor-pane[aria-hidden="false"]')
    const glow = page.locator('.od-app-factory[data-workspace-distortion-wave=webgl] > [data-workspace-wave-layer]')
    const wave = page.locator('.od-app-factory > [data-workspace-wave-layer]')
    const stage = page.locator('.od-app-factory')
    await glow.waitFor()
    expect(await stage.getAttribute('data-factory-activity')).toBe('正在绘制应用原型')
    await stage.locator('.af-tools').getByRole('button', { name: '暂停演示' }).click()
    const resume = stage.locator('.af-tools').getByRole('button', { name: '继续播放演示' })
    await resume.waitFor()
    const setFocus = (focused: boolean) => page.evaluate((value: boolean) => {
      if (!value) Object.defineProperty(document, 'hasFocus', { configurable: true, value: () => false })
      else Reflect.deleteProperty(document, 'hasFocus')
      window.dispatchEvent(new Event(value ? 'focus' : 'blur'))
    }, focused)
    await setFocus(false)
    await setFocus(true)
    expect(await resume.isVisible()).toBe(true)
    await resume.click()
    await setFocus(false)
    await resume.waitFor()
    await setFocus(true)
    await stage.getByRole('button', { name: '暂停演示' }).waitFor()
    await page.keyboard.press('Escape')
    await resume.click()
    await board.getByText(compareDraftTitle, { exact: true }).waitFor()
    await board.getByText('选择旧稿', { exact: true }).waitFor()
    await board.getByText('选择新稿', { exact: true }).waitFor()
    await board.getByText('差异列表', { exact: true }).waitFor()
    await board.getByText(compareReviewControls.search, { exact: true }).waitFor()
    expect(await board.getByText(compareReviewControls.filter, { exact: true }).count()).toBe(0)
    const labelItem = board.locator('[data-item][data-kind=text]').filter({ hasText: '修改 · 保留期限' })
    const search = board.locator('[data-item][data-kind=input]').filter({ hasText: compareReviewControls.search })
    await labelItem.waitFor()
    const labelBefore = (await labelItem.boundingBox())!
    const searchBefore = (await search.boundingBox())!
    expect(labelBefore.y - (searchBefore.y + searchBefore.height)).toBeGreaterThan(32)
    await wave.waitFor({ state: 'detached' })
    await board.getByText(compareReviewControls.filter, { exact: true }).waitFor()
    const labelAfter = (await labelItem.boundingBox())!
    const filterButton = board.locator('[data-item][data-kind=button]').filter({ hasText: compareReviewControls.filter })
    const button = (await filterButton.boundingBox())!
    expect(labelAfter.y).toBeCloseTo(labelBefore.y, 0)
    expect(button.y).toBeGreaterThan(searchBefore.y + searchBefore.height)
    expect(button.y + button.height).toBeLessThan(labelAfter.y)
    expect(button.x).toBeCloseTo(searchBefore.x, 0)
    expect(button.width).toBeCloseTo(searchBefore.width, 0)
    expect(button.height).toBeCloseTo(searchBefore.height, 0)
    const frameBounds = await board.locator('[data-item][data-kind=frame]').evaluateAll((items: Element[]) =>
      items.map(item => item.getBoundingClientRect().toJSON()))
    const edits = await page.evaluate(() => Reflect.get(window, 'demoBoardEdits'))
    expect(edits.map((edit: { kind: string; value: string }) => [edit.kind, edit.value])).toEqual([
      ...Array.from(compareReviewControls.filter, (_, index) => ['type', compareReviewControls.filter.slice(0, index + 1)]),
    ])
    expect(edits.at(-1).time - edits[0].time).toBeGreaterThan(650)
    await page.getByRole('heading', { name: '正在创建应用', exact: true }).waitFor()
    await page.getByText('正在编写应用源码', { exact: true }).waitFor()
    const generation = stage.locator('.af-generation')
    await generation.getByRole('button', { name: '暂停演示' }).click()
    await generation.getByRole('button', { name: '继续播放演示' }).click()
    expect(await stage.getAttribute('data-factory-activity')).toBe('正在编写应用源码')
    await glow.waitFor()
    const codeStarted = Date.now()
    await page.locator('.af-generation-terminal code').filter({ hasText: compareDraftTitle }).waitFor()
    await page.getByText('正在检查应用预览', { exact: true }).waitFor({ timeout: 30_000 })
    const sourceDuration = Date.now() - codeStarted
    expect(sourceDuration).toBeGreaterThanOrEqual(4_000)
    expect(sourceDuration).toBeLessThan(15_000)
    const preview = page.frameLocator('.af-preview-frame iframe')
    await preview.getByRole('main', { name: compareDraftTitle, exact: true }).waitFor()
    expect(await draftGlyph.getAttribute('style')).toContain(brandIcon)
    expect(await page.evaluate(() => Reflect.get(window, 'demoStages'))).toContain('正在生成应用图标')
    expect(await preview.locator('.app-header').count()).toBe(0)
    const compareLayout = () => preview.locator('#workspace').evaluate((root: HTMLElement) => {
      return ['.file-slot[data-side=left]', '.file-slot[data-side=right]', '#inspector'].map(selector => {
        const { x, y, width, height } = root.querySelector(selector)!.getBoundingClientRect()
        return { x, y, width, height }
      })
    })
    const initialLayout = await compareLayout()
    const previewBox = (await page.locator('.af-preview-frame iframe').boundingBox())!
    expect(frameBounds).toHaveLength(3)
    frameBounds.forEach((frame: DOMRect, index: number) => {
      const column = initialLayout[index]!
      expect(Math.abs(frame.x - previewBox.x - column.x)).toBeLessThanOrEqual(10)
      expect(Math.abs(frame.width - column.width)).toBeLessThanOrEqual(14)
      expect(Math.abs(frame.bottom - previewBox.y - previewBox.height)).toBeLessThanOrEqual(10)
    })
    expect(initialLayout[1]!.x).toBeGreaterThan(initialLayout[0]!.x)
    expect(initialLayout[2]!.x).toBeGreaterThan(initialLayout[1]!.x)
    expect(initialLayout[2]!.y).toBeLessThan(initialLayout[0]!.y)
    const inspector = preview.getByRole('complementary', { name: '差异列表' })
    await inspector.getByRole('group', { name: '差异类型' }).waitFor()
    // The first preview includes both tabs without a second code-generation pass.
    expect(await page.evaluate(() => Reflect.get(window, 'demoStages'))).not.toContain('正在编写修改片段')
    expect(await preview.locator('#ai-panel').count()).toBe(1)
    expect(await preview.locator('#analyse').count()).toBe(0)
    await inspector.getByRole('tab', { name: compareAnalysisTab, exact: true }).waitFor()
    expect(await preview.locator('#export .export-label').innerText()).toBe('导出差异 CSV')
    expect(await preview.locator('#export .export-label').isVisible()).toBe(true)
    expect(await preview.locator('#export use').getAttribute('href')).toBe('#compare-icon-export')
    expect(await preview.locator('.review-toolbar #export').count()).toBe(1)
    expect(await inspector.getByRole('tab').allTextContents()).toEqual(['差异列表', compareAnalysisTab])
    expect(await preview.getByRole('button', { name: '审阅面板', exact: true }).getAttribute('aria-expanded')).toBe('true')
    await wave.waitFor({ state: 'detached' })
    expect(await stage.getAttribute('data-factory-activity')).toBeNull()
    await stage.getByRole('status').getByText('文档比对文件放置区尚未就绪。', { exact: true }).waitFor()
    expect(await page.locator('[data-document-compare-drop]').count()).toBe(0)
    expect(await page.evaluate(() => Reflect.get(window, 'demoPrompts').length)).toBe(2)
    await resume.click()
    try {
      await expect.poll(() => ipcFiles.length, { timeout: 20_000 }).toBe(2)
    } catch (error) {
      console.error('native status', await page.locator('.af-status').textContent())
      console.error('preview inputs', await preview.locator('.file-name').allTextContents(),
        'notice', await preview.locator('#notice').textContent())
      throw error
    }
    expect(ipcFiles).toEqual(ids)
    await preview.getByRole('tab', { name: 'PDF 原页' }).waitFor()
    await preview.getByRole('region', { name: '旧稿 PDF 原页' }).locator('.pdf-sheet canvas').first().waitFor()
    await preview.getByRole('region', { name: '新稿 PDF 原页' }).locator('.pdf-sheet canvas').first().waitFor()
    expect(await page.evaluate(() => Reflect.get(window, 'demoPrompts'))).toEqual(compareDemoTurns.map(turn => turn.prompt))
    expect(reports).toEqual(compareDemoTurns.map(turn => turn.id))
    const summary = preview.getByRole('tabpanel', { name: compareAnalysisTab })
    await preview.getByRole('tab', { name: compareAnalysisTab, selected: true }).waitFor()
    try {
      await summary.getByText('文档归档由 30 天延长至 90 天', { exact: false }).waitFor()
    } catch (error) {
      console.error('分析面板', await preview.locator('#ai-panel').textContent(),
        '工作区提示', await page.locator('.af-status').textContent())
      throw error
    }
    expect(await page.evaluate(() => Reflect.get(window, 'demoAnalysisPending'))).toBe(true)
    const analysis = await summary.locator('.ai-response').innerText()
    expect(analysis).toContain('操作日志由 180 天延长至 365 天')
    expect(analysis).toContain('临时访问权限由 14 天缩短至 7 天')
    expect(analysis).toContain('批量导出记录用途和审批编号')
    expect(analysis).toContain('删除了按季度汇总应急演练记录的要求')
    expect(analysisCalls).toHaveLength(0)
    expect(await page.evaluate(() => Reflect.get(window, 'factoryWire').map((turn: { html: number }) => turn.html))).toEqual([0, 0])
    const dialog = page.getByRole('dialog', { name: '发布应用', exact: true })
    expect(await dialog.isVisible()).toBe(false)
    await dialog.waitFor()
    expect(await dialog.getByRole('textbox', { name: '应用名称' }).inputValue()).toBe('文档比对')
    const iconPreview = dialog.locator('.af-publish-avatar i')
    expect(await iconPreview.getAttribute('style')).toContain(brandIcon)
    expect(await dialog.getByRole('button', { name: 'AI 生成', pressed: false }).isVisible()).toBe(true)
    expect(await dialog.getByRole('button', { name: '图标库', pressed: true }).isVisible()).toBe(true)
    expect(iconCalls).toHaveLength(0)
    await page.getByRole('button', { name: '打开应用', exact: true }).waitFor()
    expect(await page.evaluate(() => Reflect.get(window, 'demoPublishNameEdits'))).toEqual([])
    expect(await draftGlyph.getAttribute('style')).toContain(brandIcon)
    const elapsed = Date.now() - sentAt
    console.info('Ninth demo playback to publish:', elapsed, 'ms')
    expect(elapsed).toBeGreaterThanOrEqual(32_000)
    expect(elapsed).toBeLessThan(76_000)
    await page.getByRole('button', { name: '打开应用', exact: true }).click()
    const released = page.frameLocator('.af-content iframe')
    await released.getByRole('heading', { name: '添加旧稿', exact: true }).waitFor()
    await released.getByRole('heading', { name: '添加新稿', exact: true }).waitFor()
    expect(await released.locator('.app-header').count()).toBe(0)
    expect(await released.locator('.review-toolbar #export use').getAttribute('href')).toBe('#compare-icon-export')
    const listing = await page.evaluate(() => Reflect.get(window, 'demoListing')())
    expect(listing).toMatchObject({ name: '文档比对', releaseId: expect.any(String) })
    const snapshot = await store.request('version', 'demo-fixture', listing.id, listing.releaseId)
    expect(snapshot).toMatchObject({ name: '文档比对', icon: brandIcon })
    expect((snapshot as { html: string }).html).toContain('>导出差异 CSV</span></button>')
    for (const [side, days] of [['left', 30], ['right', 90]]) {
      await released.locator(`[data-side="${side}"] input[type=file]`).setInputFiles({
        name: `${side}.txt`, mimeType: 'text/plain', buffer: Buffer.from(`档案保留 ${days} 天。`),
      })
    }
    await released.getByRole('tab', { name: compareAnalysisTab }).click()
    await released.getByRole('button', { name: '总结全部差异' }).click()
    await released.getByText('新稿把档案留存时间延长了。').waitFor()
    expect(analysisCalls).toEqual([expect.objectContaining({
      owner: 'demo-fixture', projectId: listing.id, releaseId: listing.releaseId,
      prompt: expect.stringContaining('档案保留 90 天。'),
    })])
    const draft = await store.request('load', 'demo-fixture', listing.id) as {
      board: { items: { kind: string; text?: string; y?: number }[] }
    }
    expect(draft.board.items).toEqual(expect.arrayContaining([expect.objectContaining({ kind: 'text', text: compareDraftTitle })]))
    expect(draft.board.items).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: 'input', text: compareReviewControls.search }),
      expect.objectContaining({ kind: 'button', text: compareReviewControls.filter }),
    ]))
    expect(errors).toEqual([])
    const entries = [
      { source: 'explore', home: false, clicks: ['close', 'more', 'menu'] },
      { source: 'startup', home: true, clicks: ['create'] },
      { source: 'startup', home: false, clicks: ['more', 'menu'] },
      { source: 'about', home: true, clicks: ['settings', 'create'] },
      { source: 'about', home: false, clicks: ['settings', 'more', 'menu'] },
    ] as const
    for (const entry of entries) {
      await page.reload()
      armed = 0
      const initiallyExpanded = entry.home || entry.source === 'explore'
      await page.evaluate(({ source, home, expanded }: { source: string; home: boolean; expanded: boolean }) => {
        if (!home) document.querySelector<HTMLElement>('.wSkVaW_root')!.dataset.odysseyPage = 'chat'
        document.querySelector<HTMLElement>('[data-dsh-sidebar-root]')!.dataset.dshSidebarWide = String(expanded)
        Reflect.set(window, 'demoShowStartupIntro', source === 'startup')
      }, { ...entry, expanded: initiallyExpanded })
      await page.addScriptTag({ content: script.outputFiles[0]!.text })
      if (entry.source === 'explore') {
        await page.getByRole('button', { name: '探索', exact: true }).click()
        await dots.nth(8).click()
        await card.waitFor()
        await page.locator('dialog.odyssey-explore .odyssey-operations-example-open').click()
      } else {
        if (entry.source === 'about') {
          await page.evaluate(() => {
            const sidebar = document.createElement('div')
            sidebar.style.visibility = 'hidden'
            const settings = document.createElement('section')
            settings.className = 'VOzbGW_overlay'
            settings.style.cssText = 'position:fixed;inset:0;z-index:1000;background:white;padding:96px 16px;visibility:visible'
            const back = document.createElement('button')
            back.className = 'sherlock-settings-back'
            back.textContent = '返回应用'
            back.onclick = () => window.setTimeout(() => sidebar.remove(), 500)
            settings.append(back)
            sidebar.append(settings)
            document.body.append(sidebar)
            document.dispatchEvent(new Event('sherlock:replay-post-update-intro'))
          })
        }
        await page.getByRole('button', { name: '观看演示', exact: true }).click()
        if (entry.source === 'about') {
          await page.getByRole('button', { name: '返回应用', exact: true }).waitFor()
          expect(await page.evaluate(() => Reflect.get(window, 'demoEntryClicks'))).toEqual([])
        }
      }
      await page.getByRole('heading', { name: '创建新应用', exact: true }).waitFor()
      expect(await page.evaluate(() => Reflect.get(window, 'demoEntryClicks')), entry.source)
        .toEqual(entry.clicks.map(click => click + ':released'))
      if (entry.source === 'about') {
        const [returnedAt, nextAt] = await page.evaluate(() => Reflect.get(window, 'demoEntryTimes'))
        expect(nextAt - returnedAt).toBeGreaterThan(1600)
      }
      await stage.locator('.af-tools').getByRole('button', { name: '暂停演示' }).waitFor()
      expect(await leftRail.getAttribute('data-dsh-sidebar-wide')).toBe('false')
      expect(await page.evaluate(() => Reflect.get(window, 'demoSidebarToggles'))).toBe(initiallyExpanded ? 1 : 0)
      await expect.poll(() => page.evaluate(() => Reflect.get(window, 'demoPrompts')), { timeout: 15_000 })
        .toEqual([compareDemoTurns[0]!.prompt])
      await expect.poll(() => stage.getAttribute('data-factory-activity'), { timeout: 15_000 }).toBe('正在绘制应用原型')
    }
    expect(errors).toEqual([])
  } finally {
    await browser.close()
    store.close()
    await rm(dir, { recursive: true, force: true })
  }
}, 190_000)

const PAGE = '<style>body{margin:0}.pI_x6G_centerCol{position:absolute;inset:35px 350px 10px 80px}' +
  '#odyssey-right-workspace-panel{position:absolute;inset:35px 12px 10px auto;width:310px;background:white}' +
  '.odyssey-home-guide-pointer{pointer-events:none;position:fixed;z-index:9900}.knowledge-app-drop{position:fixed;z-index:9890}[data-knowledge-file-id]{padding:12px}</style>' +
  '<aside data-dsh-sidebar-root data-dsh-sidebar-wide="true"><button class="hHd-Xa_toggle">切换侧栏</button><button data-explore-trigger>探索</button><button class="st-more" aria-label="更多">…</button></aside>' +
  '<main class="pI_x6G_centerCol"><section class="wSkVaW_root" data-odyssey-page="home"><div class="wSkVaW_composerHero"><div class="uV2eYG_card"></div></div></section></main>' +
  '<aside id="odyssey-right-workspace-panel" hidden><div class="uV2eYG_root"><textarea data-odyssey-file-reference-session="session-c69d9ede-8294-41e6-8d56-a2acc7cf81a1"></textarea><button class="uV2eYG_primary">发送</button></div>' +
  '<output aria-label="应用对话记录"></output></aside>'

const FIXTURE = `
  import { mountExploreMenu } from './src/preload/explore-menu'
  import { getHomeThemeController, mountHomeThemes } from './src/preload/home-themes'
  import { listFactoryApps, setFactoryProfile, writeFactoryApp } from './src/preload/app-factory/catalog'
  import { mountAppFactory } from './src/preload/app-factory/workspace'
  import { documentCompareDemoIcon } from './src/preload/app-factory/document-compare-demo'
  import { WorkspaceSurfaceHost } from './src/preload/workspace-surface-host'
  import { mountHomeAppShortcuts } from './src/preload/home-app-shortcuts'
  import { KNOWLEDGE_FILE_DRAG_TYPE } from './src/shared/knowledge-drag'
  import { mountWorkspaceDistortionWave } from './src/preload/workspace-distortion-wave'
  import { mountPostUpdateIntro } from './src/preload/post-update-intro'
  import guideStyles from './src/preload/home-guides.css'
  import workspaceGlow from './src/preload/workspace-agent-activity.css'

  setFactoryProfile('demo-fixture')
  writeFactoryApp({ id: 'factory-app-0f412f5a-e180-48ee-b3a8-ec01bfe6c933', name: '先前的文档比对演示',
    description: '此前已发布的演示', icon: documentCompareDemoIcon })
  window.demoEntryClicks = []
  window.demoEntryTimes = []
  window.demoSidebarToggles = 0
  const sidebar = document.querySelector('[data-dsh-sidebar-root]')
  sidebar.querySelector('.hHd-Xa_toggle').onclick = () => {
    window.demoSidebarToggles++
    sidebar.dataset.dshSidebarWide = String(sidebar.dataset.dshSidebarWide !== 'true')
  }
  window.demoBoardEdits = []
  document.addEventListener('pointerdown', event => {
    const text = event.target.closest('.af-board-stage [data-item][data-kind=text]')
    if (text?.textContent.trim() === '修改 · 保留期限') {
      window.demoBoardEdits.push({ kind: 'move', value: text.textContent.trim(), time: performance.now() })
    }
  }, true)
  window.demoPublishNameEdits = []
  window.demoAnalysisPending = false
  window.addEventListener('message', event => {
    if (event.data?.channel === 'odyssey:app-preview-result' && event.data.observation?.text.includes('正在解读差异…'))
      window.demoAnalysisPending = true
  })
  document.addEventListener('input', event => {
    if (event.target.matches('dialog.af-publish input[name=name]'))
      window.demoPublishNameEdits.push(event.target.value)
    if (event.target.matches('.af-board-editor[data-kind=button]')) {
      window.demoBoardEdits.push({ kind: 'type', value: event.target.value, time: performance.now() })
    }
  })
  document.addEventListener('click', event => {
    const entry = event.target.closest('.sherlock-settings-back') ? 'settings' :
      event.target.closest('[data-explore-close]') ? 'close' :
      event.target.closest('[data-home-app="app-factory"]') ? 'create' :
      event.target.closest('button.st-more') ? 'more' :
      event.target.closest('[data-st-create-app]') ? 'menu' : ''
    if (entry) {
      window.demoEntryClicks.push(entry + ':' + document.querySelector('[data-home-guide-pointer]')?.dataset.state)
      window.demoEntryTimes.push(performance.now())
    }
  }, true)
  const surfaces = new WorkspaceSurfaceHost(document)
  const factory = mountAppFactory(document, surfaces, () => '')
  mountPostUpdateIntro(document, async () => window.demoShowStartupIntro ? 'app-factory' : false, origin => {
    void factory.playDocumentCompareDemo({ signal: new AbortController().signal, origin, revealComposer: async () => {} }, async () => {})
  }, () => { throw Error('unexpected game launch') })
  const stage = document.querySelector('.od-app-factory')
  window.demoStages = []
  new MutationObserver(() => {
    window.demoStages.push(stage.dataset.factoryActivity || '')
  }).observe(stage, { attributes: true, attributeFilter: ['data-factory-activity'] })
  document.head.append(Object.assign(document.createElement('style'), { textContent: workspaceGlow + guideStyles }))
  mountWorkspaceDistortionWave(document)
  const panel = document.querySelector('#odyssey-right-workspace-panel')
  const composer = panel.querySelector('.uV2eYG_root')
  const input = composer.querySelector('textarea')
  const guideSession = 'session-' + crypto.randomUUID()
  input.dataset.odysseyFileReferenceSession = guideSession
  const setScope = () => {
    if (surfaces.current()?.surface !== 'app-factory') return
    panel.hidden = false
    document.body.dataset.appFactoryChatSession = guideSession
  }
  document.addEventListener('sherlock:workspace-surface-change', setScope)
  document.addEventListener('sherlock:app-factory-chat-scope', setScope)
  mountHomeAppShortcuts(document, app => window.dispatchEvent(new CustomEvent('odyssey:open-app-factory', {
    detail: { create: app === 'app-factory', appId: app === 'app-factory' ? undefined : app },
  })))
  document.querySelector('button.st-more').onclick = () => {
    const menu = document.createElement('div')
    menu.className = 'st-menu'
    menu.dataset.sidebarMore = 'true'
    menu.innerHTML = '<button role="menuitem" data-st-create-app>创建新应用</button>'
    menu.querySelector('button').onclick = () => {
      menu.remove()
      window.dispatchEvent(new CustomEvent('odyssey:open-app-factory', { detail: { create: true } }))
    }
    document.querySelector('[data-dsh-sidebar-root]').append(menu)
  }
  let interruptFirstDrag = true
  document.addEventListener('sherlock:knowledge-library-open-tab', () => {
    composer.hidden = true
    const list = document.createElement('section')
    list.dataset.knowledgePanelHost = ''
    for (const { name, fileId } of window.sampleDocuments) {
      const row = document.createElement('div')
      row.draggable = true
      row.dataset.knowledgeFileId = fileId
      row.textContent = name
      row.addEventListener('dragstart', event => {
        event.dataTransfer.setData(KNOWLEDGE_FILE_DRAG_TYPE, JSON.stringify({ id: fileId, label: name }))
        if (interruptFirstDrag) { interruptFirstDrag = false; event.stopPropagation() }
      })
      list.append(row)
    }
    panel.append(list)
  })
  const nativeFetch = window.fetch.bind(window)
  window.factoryWire = []
  window.fetch = (url, init) => {
    if (url !== '/sherlock/app-factory/turn') return nativeFetch(url, init)
    const body = JSON.parse(init.body)
    if (body.op === 'open') {
      window.factoryWire.push({ html: body.context.html.length })
      if (body.context.html.length > 260000) return Promise.resolve(Response.json({ error: '应用上下文无效或文件过大。' }, { status: 400 }))
      return Promise.resolve(new Response('', { headers: { 'x-app-turn': crypto.randomUUID() } }))
    }
    return Promise.resolve(Response.json({ ok: true }))
  }
  window.demoPrompts = []
  composer.querySelector('button').onclick = async () => {
    const prompt = input.value
    try { await factory.prepare(guideSession, prompt) }
    catch (error) { panel.querySelector('output').textContent = String(error); return }
    window.demoPrompts.push(prompt)
    panel.querySelector('output').append(document.createTextNode(prompt))
    input.value = ''
  }
  mountHomeThemes(document)
  mountExploreMenu(document, {
    themeController: getHomeThemeController(document),
    onOpenApp: async () => {}, onToggleAppearance: async () => {}, onAction: async () => {},
    async onExample(kind, context) {
      if (kind !== 'document-compare') throw Error('Unexpected example: ' + kind)
      await factory.playDocumentCompareDemo(context, async () => {})
    },
  })
  document.querySelector('[data-explore-trigger]').onclick = () => window.dispatchEvent(new Event('sherlock:explore-open'))
  window.demoListing = () => listFactoryApps().find(app => app.name === '文档比对')
`
