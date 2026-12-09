import { documentCompareExtension, documentCompareFileLimit, documentCompareFormatMessage } from '../../../shared/document-compare-files'
import { strFromU8, unzipSync } from 'fflate'
import { makeDocument, textDocument, type BlockDraft } from './compare'

const maximumXmlBytes = 4 * 1024 * 1024
const bodyPart = 'word/document.xml'
const tag = (element: Element) => element.localName
const elements = (parent: Element, name: string) => Array.from(parent.children).filter(child => tag(child) === name)

function readWord(data: Uint8Array, name: string) {
  const archive = unzipSync(data, { filter(entry) {
    if (entry.name !== bodyPart) return false
    if (entry.originalSize > maximumXmlBytes) throw Error('Word 正文超过本地比较上限。')
    return true
  } })
  if (!archive[bodyPart]) throw Error('Word 文档缺少可读取的正文。')
  const xml = strFromU8(archive[bodyPart])
  if (/<!DOCTYPE|<!ENTITY/iu.test(xml)) throw Error('Word 文档含有不支持的 XML 声明。')
  const document = new DOMParser().parseFromString(xml, 'application/xml')
  const body = elements(document.documentElement, 'body')[0]
  if (!body) throw Error('无法读取 Word 文档。')
  const textOf = (node: Element): string => {
    switch (tag(node)) {
      case 'del':
      case 'moveFrom': return ''
      case 't': return node.textContent ?? ''
      case 'tab': return '\t'
      case 'br':
      case 'cr': return '\n'
      default: return Array.from(node.children, textOf).join('') + (tag(node) === 'p' ? '\n' : '')
    }
  }
  const blocks: BlockDraft[] = []
  let tables = 0
  const visit = (container: Element, depth: number) => {
    if (depth > 16) throw Error('Word 正文结构过深，无法比较。')
    for (const child of container.children) {
      if (tag(child) === 'p') {
        const properties = elements(child, 'pPr')[0]
        const style = properties && elements(properties, 'pStyle')[0]
        const styleName = style && Array.from(style.attributes).find(attribute => attribute.localName === 'val')?.value
        const text = textOf(child).trim()
        const isTitle = !!styleName && /^title$|^标题$/iu.test(styleName)
        const isHeading = !!styleName && /^heading|^标题/iu.test(styleName) || /^[一二三四五六七八九十]+[、．]/u.test(text)
        blocks.push({ text, style: isTitle ? 'title' : isHeading ? 'heading' : 'paragraph' })
      } else if (tag(child) === 'tbl') {
        const tableNumber = ++tables
        elements(child, 'tr').forEach((row, index) => {
          const cells = elements(row, 'tc').map(cell => textOf(cell).trim())
          if (cells.some(Boolean)) blocks.push({
            text: cells.join('  │  '), style: 'table', location: `表 ${tableNumber} · 行 ${index + 1}`
          })
        })
      } else if (['sdt', 'sdtContent', 'customXml', 'ins', 'moveTo'].includes(tag(child))) {
        visit(child, depth + 1)
      }
    }
  }
  visit(body, 0)
  return makeDocument(name, blocks)
}

function decodeText(data: Uint8Array) {
  if (data[0] === 0xff && data[1] === 0xfe) return new TextDecoder('utf-16le', { fatal: true }).decode(data)
  if (data[0] === 0xfe && data[1] === 0xff) return new TextDecoder('utf-16be', { fatal: true }).decode(data)
  try { return new TextDecoder('utf-8', { fatal: true }).decode(data) }
  catch { return new TextDecoder('gb18030', { fatal: true }).decode(data) }
}

export async function readCompareFile(file: File) {
  if (file.size > documentCompareFileLimit) throw Error('单份文档最大支持 16 MB。')
  const extension = documentCompareExtension(file.name)
  if (!extension) throw Error(documentCompareFormatMessage)
  const data = new Uint8Array(await file.arrayBuffer())
  if (extension === 'docx') return readWord(data, file.name)
  if (extension === 'pdf') return (await import('./pdf-text')).readPdf(data, file.name)
  return textDocument(file.name, decodeText(data))
}
