import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist'
import { knowledgeFormat } from '../../shared/knowledge-library'
import type { TheaterCollection, TheaterMaterial } from '../../shared/theater-sources'
import { workspaceColorScheme } from '../workspace-surface-host'
import { drawLayers, type ImageLayer } from '../image-factory/layers'
import { drawAiWatermark } from '../image-factory/watermark'
import { encode, loadRaster } from '../image-factory/raster'
import { textBook, type TheaterBook } from './theater-pages'

async function pdfBook(doc: Document, material: Extract<TheaterMaterial, {kind:'pdf'}>): Promise<TheaterBook> {
  // The client already ships the worker, CMaps and standard fonts for the
  // sidebar. Run the worker in the host, never loosen the venue's offline CSP.
  const url = (path: string) => new URL('/sherlock-pdfjs/' + path, doc.baseURI).href
  GlobalWorkerOptions.workerSrc = url('pdf.worker.min.js')
  const loading = getDocument({
    data: material.bytes,
    cMapUrl: url('cmaps/'),
    cMapPacked: true,
    standardFontDataUrl: url('standard_fonts/'),
    isEvalSupported: false,
    useSystemFonts: true,
    maxImageSize: 48_000_000,
    canvasMaxAreaInBytes: 96_000_000,
  })
  let closed = false
  const cache = new Map<number, Blob>()
  function close() {
    if (closed) return
    closed = true
    cache.clear()
    void loading.destroy().catch(() => {})
  }
  try {
    const pdf = await loading.promise
    // PowerPoint renderers may omit hidden pages. Never shift a private
    // script onto an unrelated slide if the exported pagination differs.
    const notes = [material.notes, material.visibleNotes].find(list => list?.length === pdf.numPages)
    return {
      count: pdf.numPages,
      cue: index => notes?.[index],
      close,
      async render(index) {
        const cached = cache.get(index)
        if (cached) return cached
        const page = await pdf.getPage(index + 1)
        const natural = page.getViewport({ scale: 1 })
        const viewport = page.getViewport({ scale: 2304 / Math.max(natural.width, natural.height) })
        const canvas = doc.createElement('canvas')
        canvas.width = Math.ceil(viewport.width)
        canvas.height = Math.ceil(viewport.height)
        try {
          await page.render({ canvasContext: canvas.getContext('2d')!, viewport, background: 'white' }).promise
          const blob = await encode(canvas)
          if (!closed) {
            cache.set(index, blob)
            if (cache.size > 3) cache.delete(cache.keys().next().value!)
          }
          return blob
        } finally {
          canvas.width = canvas.height = 1
          page.cleanup()
        }
      },
    }
  } catch (error) {
    close()
    throw Error(
      (error as Error)?.name === 'PasswordException'
        ? '此 PDF 已加密，请先解除保护。'
        : 'PDF 页面读取失败，请检查文件。',
    )
  }
}

async function imageBook(
  doc: Document,
  { content }: Extract<TheaterMaterial, { kind: 'image-factory' }>,
): Promise<TheaterBook> {
  const { canvas: scene, image } = content
  if (!scene) throw Error('这个会话还没有保存画板。')
  const layer = scene.layers.find((l) => l.kind === 'image')
  let restored: ImageLayer | undefined
  const canvas = doc.createElement('canvas')
  try {
    if (layer) {
      if (!image) throw Error('画板原图已不可用。')
      const data = Uint8Array.from(image.data)
      restored = { ...layer, data, raster: await loadRaster(doc, new Blob([data], { type: layer.mediaType })) }
    }
    const scale = Math.min(1, 2304 / Math.max(scene.width, scene.height))
    canvas.width = Math.max(1, Math.round(scene.width * scale))
    canvas.height = Math.max(1, Math.round(scene.height * scale))
    const ctx = canvas.getContext('2d')!
    ctx.scale(canvas.width / scene.width, canvas.height / scene.height)
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, scene.width, scene.height)
    await drawLayers(ctx, { ...scene, layers: scene.layers.map((l) => (l.kind === 'image' ? restored! : l)) })
    if (scene.aiWatermark) drawAiWatermark(ctx, scene)
    const blob = await encode(canvas)
    return { count: 1, render: async () => blob, close() {} }
  } finally {
    if (restored) URL.revokeObjectURL(restored.raster.url)
    canvas.width = canvas.height = 1
  }
}

export async function openTheaterBook(
  doc: Document,
  title: string,
  group: string,
  material: TheaterMaterial,
  board?: TheaterCollection['board'],
): Promise<TheaterBook | File> {
  if (material.kind === 'research') {
    if (!board) throw Error('无法打开研究看板。')
    const { token, count } = material
    const close = () => { void board(token, { type:'close' }).catch(() => {}) }
    const raster = (bytes: Uint8Array) => new Blob([Uint8Array.from(bytes)], { type:'image/jpeg' })
    try {
      const first = await board(token, { type:'start', dark: workspaceColorScheme(doc) === 'dark' })
      if (!first?.jpeg) throw Error('看板画面未就绪。')
      const page = raster(first.jpeg)
      return {
        count, close, render: async () => page,
        board: {
          position: first.position,
          async update(gesture) {
            const frame = await board(token, gesture)
            if (!frame) throw Error('看板已关闭。')
            return { position: frame.position, page: frame.jpeg && raster(frame.jpeg) }
          },
        },
      }
    } catch (error) {
      close()
      throw error
    }
  }
  if (material.kind === 'document') return textBook(doc, title, group, material.blocks)
  if (material.kind === 'image-factory') return imageBook(doc, material)
  if (material.kind === 'pdf') return pdfBook(doc, material)
  const file = new File([Uint8Array.from(material.bytes)], material.name)
  if (knowledgeFormat(file.name) === 'image') {
    const mime = file.name.toLowerCase().split('.').pop()!.replace(/^jpg$/, 'jpeg').replace(/^svg$/, 'svg+xml')
    const image = file.slice(0, file.size, 'image/' + mime)
    return { count: 1, render: async () => image, close() {} }
  }
  return file
}
