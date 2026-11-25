import { ipcRenderer } from 'electron'
import { readFactoryBoardAsset, type FactoryBoardData } from './board'

export type FactoryModelAttachment =
  | { kind: 'image'; name: string; mime: 'image/jpeg' | 'image/png'; data: string }
  | { kind: 'document'; name: string; text: string }

const binaryLimit = 25 * 1024 * 1024
const textLimit = 12000
const maximumAssets = 8

export async function readFactoryDocument(blob: Blob, name: string, limit: number): Promise<{ text: string; truncated: boolean }> {
  if (/\.(docx|xlsx|pptx|pdf)$/iu.test(name)) {
    if (blob.size > binaryLimit) throw Error('文件超过 25 MB，未提取正文。')
    const bytes = new Uint8Array(await blob.arrayBuffer())
    const result = await ipcRenderer.invoke('app-factory:extract-document', name, bytes) as { text: string; truncated: boolean } | undefined
    if (!result?.text.trim()) throw Error(name.toLowerCase().endsWith('.pdf') ? 'PDF 没有可提取的文字，可能为扫描件。' : '未提取到正文。')
    return { text: result.text.slice(0, limit), truncated: result.truncated || result.text.length > limit }
  }
  if (!blob.type.startsWith('text/') && !/\.(md|markdown|mdx|txt|csv|tsv|json|ya?ml|log|xml|html?|css|[cm]?[jt]sx?|py)$/iu.test(name)) {
    throw Error('该格式暂不支持正文提取。')
  }
  const chunk = blob.slice(0, (limit + 1) * 4)
  const text = await chunk.text()
  return { text: text.slice(0, limit), truncated: chunk.size < blob.size || text.length > limit }
}

async function encodeImage(blob: Blob, budget: number): Promise<string> {
  if (blob.size > binaryLimit) throw Error('图片超过 25 MB，未发送图像。')
  const url = URL.createObjectURL(blob)
  try {
    const img = document.createElement('img')
    img.src = url
    await img.decode()
    const canvas = document.createElement('canvas')
    const ratio = Math.min(1, 1024 / Math.max(img.naturalWidth, img.naturalHeight))
    canvas.width = Math.max(1, Math.round(img.naturalWidth * ratio))
    canvas.height = Math.max(1, Math.round(img.naturalHeight * ratio))
    const ctx = canvas.getContext('2d')
    if (!ctx) throw Error('图片解码失败。')
    // Preserve thin lines on transparent screenshots when encoding as JPEG.
    for (;;) {
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
      const data = canvas.toDataURL('image/jpeg', .82).split(',')[1]
      if (data && data.length <= budget) return data
      if (Math.max(canvas.width, canvas.height) < 100) throw Error('本轮图像容量已满。')
      canvas.width = Math.max(1, Math.round(canvas.width * .72))
      canvas.height = Math.max(1, Math.round(canvas.height * .72))
    }
  } finally { URL.revokeObjectURL(url) }
}

export async function getFactoryAttachments(board: FactoryBoardData): Promise<FactoryModelAttachment[]> {
  const result: FactoryModelAttachment[] = []
  const seen = new Set<string>()
  const assets = board.items.flatMap(item => {
    if (!('asset' in item) || seen.has(item.asset.id)) return []
    seen.add(item.asset.id)
    return [item]
  })
  let imageBudget = 900000, textBudget = 48000
  const included = assets.length > maximumAssets ? maximumAssets - 1 : maximumAssets
  for (const item of assets.slice(0, included)) {
    const name = item.asset.name.slice(0, 256)
    // Reserve room for status notes from subsequent files if a limit is reached.
    const remainingNotes = 200 * (Math.min(assets.length, maximumAssets) - result.length - 1)
    try {
      const blob = await readFactoryBoardAsset(item.asset.id)
      if (!blob) throw Error('本地附件不可用。')
      if (item.kind === 'image') {
        if (imageBudget < 3000) throw Error('本轮图像容量已满。')
        const data = await encodeImage(blob, Math.min(240000, imageBudget))
        imageBudget -= data.length
        result.push({ kind: 'image', name, mime: 'image/jpeg', data })
      } else {
        if (textBudget - remainingNotes < 100) throw Error('本轮正文容量已满。')
        const limit = Math.min(textLimit, textBudget - remainingNotes)
        const suffix = '\n[正文已截断]'
        const { text, truncated } = await readFactoryDocument(blob, name, limit)
        const body = truncated ? text.slice(0, limit - suffix.length) + suffix : text
        result.push({ kind: 'document', name, text: body })
        textBudget -= body.length
      }
    } catch (error) {
      const detail = error instanceof Error ? error.message.replace(/^Error invoking remote method[^:]*:.*?Error:\s*/, '') : ''
      const note = '[附件未读取] ' + (detail || '文件无法解码。').slice(-160)
      result.push({ kind: 'document', name, text: note })
      textBudget -= note.length
    }
  }
  if (assets.length > included) result.push({ kind: 'document', name: '其他画板附件',
    text: '本轮未读取另外 ' + (assets.length - included) + ' 个附件。' })
  return result
}
