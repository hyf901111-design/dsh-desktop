import { enclosed, onlyCourtesy } from './spoken-literal'
import type { WorkDocument } from './workspace-document'

type Page = WorkDocument['pages'] extends Map<string, infer P> ? P : never
type Field = Page['elements'][number]
type Item = { field: Field; id: string }
const roles = {
  主标题: 'title',
  页标题: 'title',
  标题: 'title',
  副标题: 'subtitle',
  小标题: 'heading',
  栏目标题: 'heading',
  正文: 'body',
  落款: 'byline',
  日期: 'date',
} as const
type Name = keyof typeof roles
const properties = {
  行距: 'lineHeight',
  行间距: 'lineHeight',
  字号: 'pt',
  字体: 'font',
  文字颜色: 'color',
  字色: 'color',
  对齐方式: 'align',
} as const
type Property = keyof typeof properties
type Address = { name: Name; side?: string; vertical?: string; anchor?: string; cover: boolean }
export type FieldCommand =
  | { kind: 'columnStyle'; name: Name; property: Property }
  | ({ kind: 'fieldText' } & Address)
  | ({ kind: 'fieldCopy'; from?: string; to: string } & Address)

const label = new RegExp('^(' + Object.keys(roles).join('|') + ')$', 'u')
const attr = new RegExp(
  '^(' +
    Object.keys(properties).join('|') +
    ')(?:是不是|是否|都)?(?:一样|相同|一致|不同|有区别|有差别|一样不|相同不|一致不|分别是(?:什么|多少))$',
  'u',
)
const place = /^([左右])(?:手边|侧|栏|列|边|半边)的?/u
const vertical = /^([上下])(?:面|方|边)的?/u
const change = /^(?:改成|改为|换成|写成|替换[为成]|修改[为成])[:：]?$/u
const nameOf = (v: string) => label.exec(v)?.[1] as Name | undefined
function fieldAddress(text: string): Address | undefined {
  const cover = text.startsWith('封面')
  text = text.replace(/^封面的?/u, '')
  const side = text.match(place)?.[1]
  text = text.replace(place, '')
  const v = text.match(vertical)?.[1]
  text = text.replace(vertical, '')
  const named = side ? /^([\p{Script=Han}A-Za-z\d]{2,16})的(正文|小标题|栏目标题)$/u.exec(text) : undefined
  const name = nameOf(named?.[2] ?? text)
  if (!name || (named && /(?:上面|下方|左|右|不要|如果|修改|删除|保留|最后|第一|每个)/u.test(named[1]!))) return
  return { name, side, vertical: v, anchor: named?.[1], cover }
}

// Parse only a complete, named field. Quoted copy never doubles as a
// page number, nearby heading, direction, politeness suffix or command.
export function fieldCommand(tail: string, raw: string, verb: string): FieldCommand | undefined {
  const text = tail.replace(/[!?？。呀吗啊呢吧哦]+$/u, '').replace(/[,，]/gu, '')
  const compare = /^(?:左右(?:两|2)?|两)(?:个|边|列|栏|侧)(?:的)?(.{2,4}?)的?(.+)$/u.exec(text)
  if (compare) {
    const name = nameOf(compare[1]!)
    const property = attr.exec(compare[2]!.replace(/的$/u, ''))?.[1] as Property | undefined
    if (name && property) return { kind: 'columnStyle', name, property }
  }
  const read =
    /^(.{2,28}?)(?:的?内容|写的|写着|具体内容|原文)?(?:是啥|是什么|叫啥|叫什么|都写了什么|写了啥|写了什么)(?:内容|文字)?$/u.exec(
      text,
    )
  if (read) {
    const address = fieldAddress(read[1]!)
    if (address) return { kind: 'fieldText', ...address }
  }
  if (/问|查|看|告诉|核对|是否|能否|可以|帮忙读/u.test(verb) || !/(?:把|将|帮我|替我|给我|请)/u.test(verb)) return
  const pieces = enclosed(raw)
  if (
    !pieces ||
    pieces.length > 2 ||
    pieces.some((p) => /[<>]|第.{1,5}[页行列]|封面|末页|最后一页|修改为|改成|换成|替换|保留|只读/u.test(p.value))
  )
    return
  const [source, dest] = pieces
  if (!source) return
  const tidy = (s: string) => s.normalize('NFKC').replace(/\s+/gu, '')
  const norm = tidy(tail)
  const last = dest ?? source
  const suffix = tidy(last.after)
  if (!onlyCourtesy(last.after) && !(dest && /^[?？]$/u.test(suffix))) return
  const open = norm.search(/[“‘「『"']/u)
  if (open <= 0) return
  const before = norm.slice(0, open).replace(/[,，]/gu, '')
  let address: Address | undefined
  if (dest) {
    if (!change.test(tidy(source.after).replaceAll(',', '')) || source.value === dest.value) return
    if (!/(?:里(?:面)?|当中|中)的?$/u.test(before)) return
    address = fieldAddress(before.replace(/(?:里(?:面)?|当中|中)的?$/u, ''))
  } else {
    const match = /^(.+?)(改成|改为|换成|写成|替换[为成]|修改[为成])[:：]?$/u.exec(before)
    if (!match) return
    address = fieldAddress(match[1]!)
    if (address && roles[address.name] === 'body') return
  }
  if (!address) return
  return { kind: 'fieldCopy', ...address, from: dest ? source.value : undefined, to: last.value }
}

const ambiguity = '没能核对唯一的栏目和文字，请指定页面、栏目与原文'
function resolveItem(c: Address, items: Item[], page: Page) {
  const targets = items.filter(({ field: f }) => f.role === roles[c.name])
  if (c.cover && page.design?.kind !== 'cover') throw Error('没有确认该页是封面，请核对页码')
  const area = c.side === '左' ? 'left' : c.side ? 'right' : undefined
  const matches = targets.filter(
    ({ field: f }) =>
      !area ||
      f.area === area ||
      (f.area === 'full' &&
        targets.length === 1 &&
        (area === 'left' ? f.style?.align === 'left' : f.style?.align === 'right')),
  )
  if (matches.length !== 1) throw Error(ambiguity)
  const hit = matches[0]!
  if (c.vertical) {
    const peer =
      hit.field.role === 'subtitle'
        ? 'title'
        : hit.field.role === 'body'
          ? 'heading'
          : hit.field.role === 'heading'
            ? 'body'
            : hit.field.role === 'title'
              ? 'subtitle'
              : ''
    const others = items.filter((o) => o.field.role === peer && o.field.area === hit.field.area)
    if (!peer || others.length !== 1) throw Error(ambiguity)
    const row = others[0]!.field
    const offset = row.id === hit.field.id ? hit.field.section?.from - row.section?.from : hit.field.top - row.top
    if (!(c.vertical === '下' ? offset > 0 : offset < 0)) throw Error(ambiguity)
  }
  if (c.anchor) {
    const headings = items.filter(({ field: f }) => f.area === area && f.role === 'heading')
    if (headings.length !== 1 || !(headings[0]!.field.text as string).includes(c.anchor)) throw Error(ambiguity)
  }
  return hit
}
export function resolveFieldCommand(page: Page, items: Item[], c: FieldCommand, slideId: string) {
  if (c.kind === 'columnStyle') {
    const key = properties[c.property]
    const [a, b] = ['left', 'right'].map((area) => {
      const found = items.filter(({ field: f }) => f.role === roles[c.name] && f.area === area)
      if (found.length !== 1) throw Error(ambiguity)
      const v = found[0]!.field.style?.[key]
      if (!((typeof v === 'string' && v.length) || (typeof v === 'number' && Number.isFinite(v) && v > 0)))
        throw Error('没有读到两栏明确的' + c.property + '，无法比较')
      return v
    })
    const show = (v: unknown) => String(v) + (key === 'lineHeight' ? ' 倍' : key === 'pt' ? ' 磅' : '')
    return {
      answer: c.name + c.property + (a === b ? '相同，都是 ' + show(a) : '不同，左栏 ' + show(a) + '，右栏 ' + show(b)),
    }
  }
  const hit = resolveItem(c, items, page)
  const original = hit.field.text as string
  if (c.kind === 'fieldText') return { answer: original.length > 220 ? original.slice(0, 219) + '…' : original }
  if (hit.field.locked || hit.field.rotated || !hit.field.style || page.design?.legal) throw Error('当前字段不能改写')
  if (c.from && original.split(c.from).length !== 2) throw Error('指定字段内没有唯一的这段原文，未修改')
  const text = c.from ? original.replace(c.from, () => c.to) : c.to
  if (text === original) return { answer: '该字段已是指定内容，未重复写入' }
  return { operations: [{ op: 'text' as const, slideId, elementId: hit.id, text }] }
}
