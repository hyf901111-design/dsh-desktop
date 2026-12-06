import { build } from 'esbuild'
import { readFile } from 'node:fs/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { expect, it } from 'vitest'
import { renderDocumentCompare } from '../scripts/build-document-compare.mjs'

it('starts empty and compares files from the picker, knowledge panel, local drop and paste', async () => {
  const playwright = await import(process.env.PLAYWRIGHT_MODULE_PATH
    ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
  const preview = await build({
    stdin: { resolveDir: process.cwd(), contents: `
      import { mountAppFactoryPreview } from './src/preload/app-factory/runtime'
      import { documentComparePreviewLayout } from './src/preload/app-factory/document-compare/preview-layout'
      import { mountKnowledgePointerDrag } from './src/preload/knowledge/pointer-drag'
      import { KNOWLEDGE_FILE_DRAG_TYPE } from './src/shared/knowledge-drag'
      mountKnowledgePointerDrag(document)
      document.querySelectorAll('[data-knowledge-file-id]').forEach(row => {
        row.ondragstart = event => event.dataTransfer.setData(KNOWLEDGE_FILE_DRAG_TYPE,
          JSON.stringify({ id: row.dataset.knowledgeFileId, label: row.querySelector('span').title }))
      })
      window.openPreview = html => mountAppFactoryPreview(document.querySelector('main'), documentComparePreviewLayout(html),
        undefined, undefined, undefined, undefined, true, {
          async completeAi(prompt) {
            window.lastComparePrompt = prompt
            return { text: '留存期需要更新。', model: '测试模型', requestId: 'fixture' }
          },
          async readCompareKnowledgeFile(id) {
            const row = document.querySelector('[data-knowledge-file-id="' + id + '"]')
            if (!row) throw Error('Missing fixture source')
            return { name: row.querySelector('span').title, bytes: new TextEncoder().encode(row.dataset.text) }
          }
        })
    ` }, bundle: true, write: false, format: 'iife', loader: { '.css': 'text', '.svg': 'text' }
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
    const template = await renderDocumentCompare()
    const published = template.replace(/<style id="document-compare-export-toolbar">[^]*?<\/style>/u, `<style>
      .review-actions #export { background: var(--primary); color: var(--on-primary); margin-inline-start: 4px; }
      .review-actions #export .icon { width: 14px; height: 14px; }
      @media (max-width: 620px) {
        .review-actions #export { width: 28px; padding-inline: 0; }
        .review-actions #export .export-label { display: none; }
      }
    </style>`)
    await page.evaluate((html: string) => {
      document.querySelector('main')!.style.width = '470px'
      Reflect.get(window, 'openPreview')(html)
    }, published)
    const app = page.frameLocator('iframe')
    await app.getByRole('main', { name: '文档比对' }).waitFor()
    expect(await app.locator('.app-header').count()).toBe(0)
    const toolbar = app.locator('.review-toolbar')
    const exportButton = toolbar.getByRole('button', { name: '导出差异 CSV' })
    const label = exportButton.locator('.export-label')
    await label.waitFor()
    expect(await label.innerText()).toBe('导出差异 CSV')
    const measureButtons = () => toolbar.evaluate((node: HTMLElement) => {
      const view = node.ownerDocument.defaultView!
      const measure = (selector: string) => {
        const button = node.querySelector(selector)!
        const style = view.getComputedStyle(button)
        return {
          height: button.getBoundingClientRect().height,
          radius: style.borderRadius,
          background: style.backgroundColor,
          color: style.color,
          iconWidth: button.querySelector('svg')!.getBoundingClientRect().width,
        }
      }
      return { export: measure('#export'), swap: measure('#swap'), overflow: node.scrollWidth > node.clientWidth }
    })
    const narrow = await measureButtons()
    expect(narrow.export).toEqual(narrow.swap)
    expect(narrow.export.height).toBe(28)
    expect(narrow.overflow).toBe(false)
    await page.locator('main').evaluate((main: HTMLElement) => main.style.removeProperty('width'))
    expect(await label.isVisible()).toBe(true)
    await app.getByRole('heading', { name: '添加旧稿' }).waitFor()
    await app.getByRole('heading', { name: '添加新稿' }).waitFor()
    expect(await app.getByRole('button', { name: '导出差异 CSV' }).isDisabled()).toBe(true)
    expect(await app.getByRole('button', { name: 'AI 解读差异' }).isDisabled()).toBe(true)
    expect(await app.getByRole('searchbox', { name: '搜索差异内容' }).isDisabled()).toBe(true)
    const backgroundDownload = page.waitForEvent('download', { timeout: 500 }).catch(() => null)
    await app.locator('body').evaluate((body: HTMLElement) => {
      body.ownerDocument.dispatchEvent(new CustomEvent('odyssey:compare-export-csv', {
        cancelable: true, detail: '编号,类型\r\n1,修改'
      }))
    })
    expect(await backgroundDownload).toBeNull()
    await app.getByRole('tab', { name: 'AI 解读' }).click()
    expect(await app.getByRole('button', { name: '总结全部差异' }).isDisabled()).toBe(true)
    await app.getByRole('tab', { name: '差异' }).click()

    for (const [version, title, side] of [['old', '旧稿', 'left'], ['new', '新稿', 'right']]) {
      const chosen = page.waitForEvent('filechooser')
      await app.getByRole('button', { name: `选择${title}`, exact: true }).click()
      const pdf = fileURLToPath(new URL(`../src/preload/app-factory/document-compare/sample-${version}.pdf`, import.meta.url))
      await (await chosen).setFiles(pdf)
      await app.locator(`[data-side=${side}] .filename`).getByText(`sample-${version}.pdf`).waitFor()
      if (side === 'left') {
        const firstPdf = app.getByRole('region', { name: '旧稿 PDF 原页' })
        await firstPdf.locator('.pdf-sheet canvas').first().waitFor()
        expect(await firstPdf.locator('.pdf-sheet').count()).toBe(2)
        await app.getByRole('heading', { name: '添加新稿' }).waitFor()
        expect(await app.getByRole('button', { name: '导出差异 CSV' }).isDisabled()).toBe(true)
        expect(await app.locator('#difference-list .difference-item').count()).toBe(0)
      }
    }
    await app.getByRole('tab', { name: 'PDF 原页' }).click()
    const oldPdf = app.getByRole('region', { name: '旧稿 PDF 原页' })
    const newPdf = app.getByRole('region', { name: '新稿 PDF 原页' })
    const oldScroll = oldPdf.locator('.pdf-scroll')
    const synchronized = app.getByRole('checkbox', { name: '同步滚动' })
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
    await newPdf.getByText('2 / 2', { exact: true }).waitFor()
    await synchronized.uncheck()
    await oldScroll.press('Home')
    await oldPdf.getByText('1 / 2', { exact: true }).waitFor()
    expect(await newPdf.getByText('2 / 2', { exact: true }).isVisible()).toBe(true)
    await synchronized.check()
    await app.getByRole('button', { name: /180 → 365/ }).click()
    await oldPdf.getByText('2 / 2', { exact: true }).waitFor()
    await newPdf.getByText('2 / 2', { exact: true }).waitFor()
    await oldPdf.getByRole('button', { name: '旧稿第 3 处差异', exact: true }).waitFor()
    const readingPosition = () => oldScroll.evaluate((scroller: HTMLElement) => {
      const sheet = scroller.children[1] as HTMLElement
      return (scroller.scrollTop - sheet.offsetTop) / sheet.offsetHeight
    })
    await oldScroll.evaluate((scroller: HTMLElement) => {
      const sheet = scroller.children[1] as HTMLElement
      scroller.scrollTop = sheet.offsetTop + sheet.offsetHeight / 4
    })
    const beforeZoom = await readingPosition()
    await app.getByRole('button', { name: '放大', exact: true }).click()
    expect(await readingPosition()).toBeCloseTo(beforeZoom, 2)
    await app.getByRole('button', { name: '适应宽度', exact: true }).click()
    expect(await readingPosition()).toBeCloseTo(beforeZoom, 2)
    const drag = async (source: string, side: 'left' | 'right') => {
      const row = await page.getByRole('button', { name: source }).boundingBox()
      const area = await app.locator('#comparison-drop-area').boundingBox()
      const x = area!.x + area!.width * (side === 'left' ? .25 : .75)
      const y = area!.y + area!.height * .55
      await page.mouse.move(row!.x + 7, row!.y + 9)
      await page.mouse.down()
      await page.mouse.move(row!.x + 37, row!.y + 9, { steps: 4 })
      const other = side === 'left' ? 'right' : 'left'
      await page.mouse.move(area!.x + area!.width * (side === 'left' ? .75 : .25), y)
      await page.locator(`[data-document-compare-drop=${other}][data-over]`).waitFor({ timeout: 3000 })
      if (side === 'left') {
        const hit = page.locator('[data-document-compare-drop=right]')
        const before = (await hit.boundingBox())!.width
        await page.locator('main').evaluate((main: HTMLElement) => { main.style.width = '950px' })
        await expect.poll(async () => (await hit.boundingBox())?.width ?? before).toBeLessThan(before)
      }
      await page.mouse.move(x, y, { steps: 12 })
      await page.locator(`[data-document-compare-drop=${side}][data-over]`).waitFor({ timeout: 3000 })
      expect(await page.locator('[data-document-compare-drop][data-over]').count()).toBe(1)
      await page.mouse.move(row!.x + 7, row!.y + 9)
      expect(await page.locator('[data-document-compare-drop][data-over]').count()).toBe(0)
      await page.mouse.move(x, y, { steps: 5 })
      await page.mouse.up()
      await page.locator('main').evaluate((main: HTMLElement) => main.style.removeProperty('width'))
    }
    await drag('知识库旧稿', 'left')
    await app.locator('[data-side=left] .filename').getByText('知识库旧稿.txt').waitFor()
    await drag('知识库新稿', 'right')
    await app.locator('#difference-list').getByText('30 → 90').waitFor()
    const selectedText = app.locator('.document-cell.selected .document-text').first()
    expect(await selectedText.evaluate((el: HTMLElement) => getComputedStyle(el).borderLeftWidth)).toBe('0px')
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
    await app.getByRole('button', { name: '粘贴新稿' }).click()
    await app.getByRole('dialog', { name: '粘贴新稿' }).getByRole('textbox', { name: '文档正文' }).fill('留存180天。')
    await app.getByRole('button', { name: '应用文档' }).click()
    await app.locator('#difference-list').getByText('60 → 180').waitFor()

    await app.getByRole('button', { name: 'AI 解读差异' }).click()
    await app.getByRole('button', { name: '总结全部差异' }).click()
    await app.getByText('留存期需要更新。').waitFor()
    const prompt = await page.evaluate(() => Reflect.get(window, 'lastComparePrompt'))
    expect(prompt).toContain('留存60天。')
    expect(prompt).toContain('留存180天。')

    expect(await exportButton.locator('use').getAttribute('href')).toBe('#compare-icon-export')
    const syntheticDownload = page.waitForEvent('download', { timeout: 500 }).catch(() => null)
    await exportButton.evaluate((node: HTMLButtonElement) => node.click())
    expect(await syntheticDownload).toBeNull()
    const downloaded = page.waitForEvent('download')
    await exportButton.click()
    const csv = await downloaded
    expect(csv.suggestedFilename()).toBe('文档比对－差异清单.csv')
    const content = await readFile((await csv.path())!, 'utf8')
    expect(content).toContain('"留存60天。"')
    expect(content).toContain('"留存180天。"')
    await app.getByRole('button', { name: '移除旧稿', exact: true }).click()
    await app.getByRole('heading', { name: '添加旧稿' }).waitFor()
    expect(await app.locator('[data-side=right] .filename').innerText()).toBe('粘贴的新稿')
    await app.locator('.document-scroll').getByText('留存180天。').waitFor()
    expect(await app.getByRole('button', { name: '导出差异 CSV' }).isDisabled()).toBe(true)

    await page.route('http://localhost/compare-demo', (route: { fulfill(value: { contentType: string; body: string }): Promise<void> }) => route.fulfill({
      contentType: 'text/html; charset=utf-8', body: template
    }))
    await page.goto('http://localhost/compare-demo#pdf')
    await page.getByRole('region', { name: '旧稿 PDF 原页' }).waitFor()
    await page.getByRole('region', { name: '新稿 PDF 原页' }).waitFor()
  } finally {
    await browser.close()
  }
}, 25000)
