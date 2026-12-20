import { spokenOrdinal } from '../../shared/command-navigation'
import type { WorkDocument } from './workspace-document'

export type TextReceipt = {
  slideId: string
  elementId: string
  role?: string
  from?: number
  expires: number
  selection?: number
}
const keys = {
  字号: 'pt',
  字体: 'font',
  字色: 'color',
  文字颜色: 'color',
  行距: 'lineHeight',
  行间距: 'lineHeight',
  对齐方式: 'align',
} as const
type Style = keyof typeof keys
export type TextCheck = { property: Style; points?: number; role?: string }

// Only a closed property question. A previous reply, model guess, or
// currently highlighted text cannot supply an address.
export function recentText(raw: string, secondary = false): TextCheck | undefined {
  if (!raw || raw.length > 70 || !raw.includes('刚')) return
  const s = raw
    .normalize('NFKC')
    .replace(/\s+/gu, '')
    .replace(/[?。!啊呀呢吗吧]+$/u, '')
  const match =
    /^(?:请你?|麻烦你?|帮我|那|再|确认一下|看看|核对一下|查一下|查查|看一下){0,3}(?:你)?刚(?:刚|才)?(?:你)?(?:改|修改|换|替换|写)(?:好|过|完|掉|成)?的(?:这|那)?(?:一|1)?(行字?|型|句(?:话)?|段(?:文字)?|处|个文本框|个字段|个?(?:大标题|主标题|副标题|小标题|栏目名|标题|正文))(?:的)?[,，]?(.+)$/u.exec(
      s,
    )
  if (!match || (match[1] === '型' && !secondary)) return
  const role = (
    {
      大标题: 'title',
      主标题: 'title',
      副标题: 'subtitle',
      小标题: 'heading',
      栏目名: 'heading',
      标题: 'anyTitle',
      正文: 'body',
    } as Record<string, string>
  )[match[1]!.replace(/^个/u, '')]
  const constraint = role ? { role } : {}
  const body = match[2]!
  const size = /^(?:现在)?(?:字号)?(?:还有|还是|是|有)([一二两三四五六七八九十\d]{1,3})(?:磅|pt)$/iu.exec(body)
  if (size) {
    const points = spokenOrdinal(size[1]!)
    if (points) return { property: '字号', points, ...constraint }
  }
  const property =
    /^(?:现在)?(字号|字体|字色|文字颜色|对齐方式|行距|行间距)(?:是|有|用的|用的是)?(?:多少|多大|什么|几磅|啥|哪个)$/u.exec(
      body,
    )?.[1] as Style | undefined
  if (property) return { property, ...constraint }
  const reversed =
    /^(?:现在)?(?:是|有|用的|用的是)?(?:多大|多少|什么|啥|哪个)(字号|字体|字色|文字颜色|对齐方式|行距|行间距)$/u.exec(
      body,
    )
  if (reversed) return { property: reversed[1] as Style, ...constraint }
}
export function receiptText(doc: WorkDocument, ref: TextReceipt, query: TextCheck) {
  if (
    query.role &&
    !(query.role === 'anyTitle' ? ['title', 'heading', 'subtitle'].includes(ref.role ?? '') : query.role === ref.role)
  )
    throw Error('上次修改的字段与问题不符，请说出页码和字段名')
  const page = Array.from(doc.pages.values()).find((p) => p.id === ref.slideId)
  const hits = page?.elements.filter(
    (e) =>
      e.id === ref.elementId &&
      (!ref.role || ref.role === e.role) &&
      (ref.from === undefined || ref.from === e.section?.from),
  )
  if (!hits || hits.length !== 1 || Date.now() >= ref.expires) throw Error('刚修改的文本框已变化，请说出页码和字段名')
  const value = hits[0]!.style?.[keys[query.property]]
  if (
    !(
      (typeof value === 'string' && value.trim().length) ||
      (typeof value === 'number' && Number.isFinite(value) && value > 0)
    )
  )
    throw Error('未读到该字段统一的' + query.property)
  const comparison = query.points === undefined ? '' : value === query.points ? '是，' : '不是，'
  const units = keys[query.property] === 'pt' ? ' 磅' : keys[query.property] === 'lineHeight' ? ' 倍' : ''
  return { answer: comparison + '刚修改的文字' + query.property + '为 ' + value + units }
}
