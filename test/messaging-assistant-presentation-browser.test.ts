import { pathToFileURL } from 'node:url'
import { unzipSync } from 'fflate'
import { it, expect } from 'vitest'
import { assistantPresentation } from '../src/main/presentation/assistant-presentation'
import { handleEditorAsset } from '../src/main/presentation/protocol'
import { readPptxContent } from '../src/main/pptx/content'

it('exports an assistant deck as editable PowerPoint slides with source notes', async () => {
  const deck = assistantPresentation({
    title: '项目汇报',
    slides: [
      { heading: '项目汇报', text: '' },
      { heading: '验收结果', text: '已完成原型走查。\n下一步核对导出文件。', sources: ['https://example.test/record'] }
    ]
  })
  const pw = await import(process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
  const browser = await pw.chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH })
  try {
    const page = await browser.newPage()
    await page.route('http://localhost/**', async (route: any) => {
      const path = new URL(route.request().url()).pathname
      const asset = await handleEditorAsset(process.cwd(), new Request('odyssey-presentation://editor' + path))
      await route.fulfill({ status: asset.status, headers: Object.fromEntries(asset.headers), body: Buffer.from(await asset.arrayBuffer()) })
    })
    await page.goto('http://localhost/index.html?archive')
    await page.waitForFunction(() => typeof (window as any).renderPresentationArchive === 'function')
    const bytes = Buffer.from(await page.evaluate(async (value: typeof deck) =>
      Array.from(new Uint8Array(await (window as any).renderPresentationArchive(value, 'pptx'))), deck))
    const { slides } = readPptxContent(bytes)
    expect(slides).toHaveLength(2)
    expect(slides[1]?.fields.map(field => field.text).join(' ')).toContain('已完成原型走查。')
    const parts = unzipSync(bytes)
    expect(Buffer.from(parts['ppt/notesSlides/notesSlide2.xml']!).toString()).toContain('https://example.test/record')
  } finally { await browser.close() }
})
