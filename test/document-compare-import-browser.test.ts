import { build } from 'esbuild'
import { pathToFileURL } from 'node:url'
import { expect, it } from 'vitest'
import { renderDocumentCompare } from '../scripts/build-document-compare.mjs'

it('shows continuous PDF pages at full width and accepts knowledge and local file imports in either pane', async () => {
  const playwright = await import(process.env.PLAYWRIGHT_MODULE_PATH
    ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
  const preview = await build({
    stdin: { resolveDir: process.cwd(), contents: `
      import { mountAppFactoryPreview } from './src/preload/app-factory/runtime'
      import { mountKnowledgePointerDrag } from './src/preload/knowledge/pointer-drag'
      import { KNOWLEDGE_FILE_DRAG_TYPE } from './src/shared/knowledge-drag'
      mountKnowledgePointerDrag(document)
      document.querySelectorAll('[data-knowledge-file-id]').forEach(row => {
        row.ondragstart = event => event.dataTransfer.setData(KNOWLEDGE_FILE_DRAG_TYPE,
          JSON.stringify({ id: row.dataset.knowledgeFileId, label: row.querySelector('span').title }))
      })
      window.openPreview = html => mountAppFactoryPreview(document.querySelector('main'), html,
        undefined, undefined, undefined, undefined, true, { async readCompareKnowledgeFile(id) {
          const row = document.querySelector('[data-knowledge-file-id="' + id + '"]')
          if (!row) throw Error('Missing fixture source')
          return { name: row.querySelector('span').title, bytes: new TextEncoder().encode(row.dataset.text) }
        } })
    ` }, bundle: true, write: false, format: 'iife', loader: { '.css': 'text' }
  })
  const browser = await playwright.chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH })
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 760 } })
    page.setDefaultTimeout(4500)
    await page.route('http://localhost/**', (route: { fulfill(value: { contentType: string; body: string }): Promise<void> }) => route.fulfill({
      contentType: 'text/html; charset=utf-8',
      body: `<style>main{width:960px;height:720px}aside{position:absolute;right:14px;top:12px;width:260px}
        [draggable]{padding:10px}.knowledge-app-drop{position:fixed;z-index:99}</style><main></main>
        <aside id="odyssey-right-workspace-panel"><div data-knowledge-panel-host data-knowledge-panel-session="fixture">
        <div draggable="true" data-knowledge-file-id="e3cb5df3-65ab-4fad-9b85-1033a55a0b01" data-text="留存30天。"><button class="knowledge-panel-name"><span title="知识库旧稿.txt">知识库旧稿</span></button></div>
        <div draggable="true" data-knowledge-file-id="e3cb5df3-65ab-4fad-9b85-1033a55a0b02" data-text="留存90天。"><button class="knowledge-panel-name"><span title="知识库新稿.txt">知识库新稿</span></button></div>
        </div></aside>`
    }))
    await page.goto('http://localhost/')
    await page.addScriptTag({ content: preview.outputFiles[0]!.text })
    await page.evaluate((html: string) => (window as unknown as { openPreview(source: string): void }).openPreview(html), await renderDocumentCompare())
    const app = page.frameLocator('iframe')
    await app.getByRole('heading', { name: '文档比对' }).waitFor()
    await app.getByRole('button', { name: 'PDF 样例' }).click()
    const oldPdf = app.getByRole('region', { name: '旧稿 PDF 原页' })
    const newPdf = app.getByRole('region', { name: '新稿 PDF 原页' })
    const oldScroll = oldPdf.locator('.pdf-scroll')
    await oldPdf.locator('.pdf-sheet canvas').first().waitFor()
    expect(await oldPdf.locator('.pdf-sheet').count()).toBe(2)
    expect(await newPdf.locator('.pdf-sheet').count()).toBe(2)
    expect(await app.getByRole('button', { name: /旧稿(上一页|下一页)/ }).count()).toBe(0)
    const layout = await oldScroll.evaluate((scroller: HTMLElement) => {
      const first = scroller.children[0]!.getBoundingClientRect()
      const second = scroller.children[1]!.getBoundingClientRect()
      return { horizontalGap: scroller.clientWidth - first.width, verticalGap: second.top - first.bottom,
        content: scroller.scrollHeight, viewport: scroller.clientHeight }
    })
    expect(layout.horizontalGap).toBeCloseTo(0, 0)
    expect(layout.verticalGap).toBeCloseTo(0, 0)
    expect(layout.content).toBeGreaterThan(layout.viewport)
    await oldScroll.press('End')
    await oldPdf.getByText('2 / 2', { exact: true }).waitFor()
    await oldScroll.press('Home')
    await oldPdf.getByText('1 / 2', { exact: true }).waitFor()
    await app.getByRole('button', { name: /180 → 365/ }).click()
    await oldPdf.getByText('2 / 2', { exact: true }).waitFor()
    await newPdf.getByText('2 / 2', { exact: true }).waitFor()
    await oldPdf.getByRole('button', { name: '旧稿第 3 处差异', exact: true }).waitFor()
    const drag = async (source: string, side: 'left' | 'right') => {
      const row = await page.getByRole('button', { name: source }).boundingBox()
      const area = await app.locator('#comparison-drop-area').boundingBox()
      const x = area!.x + area!.width * (side === 'left' ? .25 : .75)
      const y = area!.y + area!.height * .55
      await page.mouse.move(row!.x + 7, row!.y + 9)
      await page.mouse.down()
      await page.mouse.move(row!.x + 37, row!.y + 9, { steps: 4 })
      await page.mouse.move(x, y, { steps: 12 })
      await page.locator(`[data-document-compare-drop=${side}][data-over]`).waitFor({ timeout: 3000 })
      await page.mouse.up()
    }
    await drag('知识库旧稿', 'left')
    await app.locator('[data-side=left] .filename').getByText('知识库旧稿.txt').waitFor()
    await drag('知识库新稿', 'right')
    await app.locator('#difference-list').getByText('30 → 90').waitFor()
    const chosen = page.waitForEvent('filechooser')
    await app.getByRole('button', { name: '替换新稿' }).click()
    await (await chosen).setFiles({ name: '本地新稿.txt', mimeType: 'text/plain', buffer: Buffer.from('留存120天。') })
    await app.locator('#difference-list').getByText('30 → 120').waitFor()
    await app.locator('#comparison-drop-area').evaluate((area: HTMLElement) => {
      const transfer = new DataTransfer()
      transfer.items.add(new File(['留存60天。'], '拖入的本地旧稿.txt'))
      const box = area.getBoundingClientRect()
      area.dispatchEvent(new DragEvent('drop', {
        bubbles: true, cancelable: true, dataTransfer: transfer, clientX: box.left + 20
      }))
    })
    await app.locator('#difference-list').getByText('60 → 120').waitFor()
    expect(await app.locator('[data-side=left] .filename').innerText()).toBe('拖入的本地旧稿.txt')
    expect(await app.locator('[data-side=right] .filename').innerText()).toBe('本地新稿.txt')
  } finally {
    await browser.close()
  }
}, 25000)
