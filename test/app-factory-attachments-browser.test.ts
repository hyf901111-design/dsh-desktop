import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { Document, Packer, Paragraph } from 'docx'
import { expect, it } from 'vitest'
import { KnowledgeContent } from '../src/main/knowledge/content'
import { researchPdfModules } from '../src/main/research/research-pdf-navigation'
import type { FactoryModelAttachment } from '../src/preload/app-factory/attachments'

it('prepares actual image pixels, PDF and Office text from persisted files and identifies truncated or unreadable material', async () => {
  const playwright = await import(process.env.PLAYWRIGHT_MODULE_PATH
    ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
  const code = await build({
    stdin: { contents: "export * from './attachments';export {configureFactoryAssetStorage,createBrowserFactoryAssetStorage} from './board'",
      resolveDir: resolve('src/preload/app-factory'), loader: 'ts' }, write: false, bundle: true, format: 'iife',
    globalName: 'factoryAttachments', plugins: [{ name: 'test-preload', setup(ctx) {
      ctx.onResolve({ filter: /^electron$/ }, () => ({ path: 'electron', namespace: 'bridge' }))
      ctx.onLoad({ filter: /.*/, namespace: 'bridge' }, () => ({
        contents: 'export const ipcRenderer={invoke:(channel,name,data)=>window.extract(channel,name,Array.from(data))}'
      }))
      ctx.onResolve({ filter: /\.css\?raw$/ }, args => ({ path: args.path, namespace: 'raw-css' }))
      ctx.onLoad({ filter: /.*/, namespace: 'raw-css' }, () => ({ loader: 'text', contents: '' }))
    } }]
  })
  const browser = await playwright.chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH })
  try {
    const page = await browser.newPage()
    const content = new KnowledgeContent(() => researchPdfModules({ packaged: false, resourcesPath: '', appPath: process.cwd() }))
    await page.exposeFunction('extract', async (channel: string, name: string, bytes: number[]) => {
      expect(channel).toBe('app-factory:extract-document')
      return content.read({ name, size: bytes.length }, Buffer.from(bytes))
    })
    await page.route('http://localhost/**', (route: any) => route.fulfill({
      contentType: 'text/html', body: '<h1>Approval flow specification</h1>'
    }))
    await page.goto('http://localhost')
    const pdf = await page.pdf()
    const docx = await Packer.toBuffer(new Document({ sections: [{ children: [new Paragraph('真实报销申请表字段')] }] }))
    await page.addScriptTag({ content: code.outputFiles[0]!.text })
    const attachments: FactoryModelAttachment[] = await page.evaluate(async (fixtures: number[][]) => {
      ;(window as any).factoryAttachments.configureFactoryAssetStorage((window as any).factoryAttachments.createBrowserFactoryAssetStorage())
      const canvas = document.createElement('canvas')
      canvas.width = 1800; canvas.height = 1100
      const ctx = canvas.getContext('2d')!
      ctx.fillStyle = '#de3022'
      ctx.fillRect(40, 40, 1500, 900)
      const png = await new Promise<Blob>(resolve => canvas.toBlob(data => resolve(data!)))
      const files = [
        new File([png], 'prototype.png', { type: 'image/png' }),
        new File([new Uint8Array(fixtures[0]!)], 'spec.pdf', { type: 'application/pdf' }),
        new File([new Uint8Array(fixtures[1]!)], 'fields.docx'),
        new File(['x'.repeat(20000)], 'long.txt', { type: 'text/plain' }),
        new File(['binary'], 'unreadable.bin')
      ]
      const db = await new Promise<IDBDatabase>(resolve => {
        const open = indexedDB.open('odyssey-app-factory-assets', 1)
        open.onupgradeneeded = () => open.result.createObjectStore('blobs')
        open.onsuccess = () => resolve(open.result)
      })
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction('blobs', 'readwrite')
        for (const file of files) tx.objectStore('blobs').put(file, file.name)
        tx.oncomplete = () => resolve()
        tx.onabort = () => reject(tx.error)
      })
      db.close()
      const items = files.map(file => ({ id: file.name, kind: file.type.startsWith('image/') ? 'image' : 'document',
        x: 0, y: 0, width: 100, height: 80, asset: { id: file.name, name: file.name, size: file.size, mime: file.type } }))
      const output: FactoryModelAttachment[] = await (window as any).factoryAttachments.getFactoryAttachments({ items: [items[0], ...items] })
      const first = output[0]!
      if (first.kind !== 'image') throw Error('missing image')
      const image = document.createElement('img')
      image.src = 'data:' + first.mime + ';base64,' + first.data
      await image.decode()
      if (image.naturalWidth !== 1024) throw Error('image was not resized')
      return output
    }, [Array.from(pdf), Array.from(docx)])
    expect(attachments).toHaveLength(5)
    expect(attachments[0]).toMatchObject({ kind: 'image', name: 'prototype.png', mime: 'image/jpeg' })
    expect(attachments[1]).toMatchObject({ name: 'spec.pdf', text: expect.stringMatching(/Approval\s+fl\s*ow\s+speci\s*fi\s*cation/) })
    expect(attachments[2]).toMatchObject({ name: 'fields.docx', text: expect.stringContaining('真实报销申请表字段') })
    expect(attachments[3]).toMatchObject({ name: 'long.txt', text: expect.stringContaining('[正文已截断]') })
    expect(attachments[4]).toMatchObject({ name: 'unreadable.bin', text: expect.stringContaining('暂不支持') })
  } finally { await browser.close() }
}, 30000)
