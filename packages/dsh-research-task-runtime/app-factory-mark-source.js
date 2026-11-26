import {load} from 'cheerio'

const normalized = text => text.replace(/\s+/gu, ' ').trim()
const escapeText = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

/** Use parser offsets so changing one visible label preserves every other byte of the authored document. */
export function editFactoryMarkText(html, target, text) {
  if (typeof text !== 'string' || text.length > 2000 || text.includes('\0')) throw Error('标记文案须为 2000 字以内的文本。')
  const $ = load(html, {sourceCodeLocationInfo: true})
  const unavailable = () => { throw Error('标记未对应唯一的静态文案。请用 read_source 定位生成该控件的源码，再用 patch 仅调整标记位置。') }
  let element
  try { element = $(target.selector) } catch { unavailable() }
  if (element.length !== 1 || element[0].name !== target.tag || element.closest('head,script,style,svg,template').length ||
      element.is('html,body,canvas,select')) unavailable()

  const tag = target.tag, type = (element.attr('type') || 'text').toLowerCase()
  let attribute
  if (tag === 'input' && ['checkbox','radio'].includes(type)) {
    const id = element.attr('id')
    const labels = $('label').filter((_, label) => $(label).attr('for') !== undefined
      ? Boolean(id) && $(label).attr('for') === id
      : $(label).find('button,input,meter,output,progress,select,textarea').first()[0] === element[0])
    if (labels.length !== 1) unavailable()
    element = labels
  } else if (tag === 'input') {
    if (['button','submit','reset'].includes(type)) attribute = 'value'
    else if (['text','search','email','url','tel','password','number'].includes(type)) attribute = 'placeholder'
    else unavailable()
  } else if (tag === 'textarea') attribute = 'placeholder'
  else if (tag === 'img') attribute = 'alt'

  const captured = normalized(target.text)
  if (!attribute) {
    const leaves = []
    function visit(node) {
      if (node.type === 'text') {
        if (normalized(node.data)) leaves.push(node)
      } else if (node.children && !$(node).is('svg,script,style,template,[hidden],[aria-hidden="true"]')) {
        node.children.forEach(visit)
      }
    }
    element[0].children.forEach(visit)
    if (leaves.length === 1) {
      const node = leaves[0], location = node.sourceCodeLocation
      if (!location) unavailable()
      if (normalized(node.data) === normalized(text)) return html
      if (captured && normalized(node.data).slice(0,180) !== captured) unavailable()
      const {startOffset, endOffset} = location
      const original = html.slice(startOffset, endOffset)
      const replacement = original.match(/^\s*/u)[0] + escapeText(text) + original.match(/\s*$/u)[0]
      return html.slice(0,startOffset) + replacement + html.slice(endOffset)
    }
    if (leaves.length) unavailable()
    attribute = 'aria-label'
  }

  const location = element[0].sourceCodeLocation?.attrs?.[attribute]
  const existing = element.attr(attribute)
  if (!location || existing === undefined) unavailable()
  if (existing === text) return html
  if (captured && normalized(existing).slice(0,180) !== captured) unavailable()
  const replacement = attribute + '="' + escapeText(text).replaceAll('"','&quot;') + '"'
  return html.slice(0,location.startOffset) + replacement + html.slice(location.endOffset)
}
