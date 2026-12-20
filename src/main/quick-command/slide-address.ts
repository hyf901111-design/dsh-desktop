import { pinyin } from 'pinyin-pro'
import { spokenOrdinal } from '../../shared/command-navigation'

const prefix =
  /^(?:(?:请你?|你?帮我|给我|替我|麻烦你?|顺便|劳驾|先|再|那|接着|查(?:一?下|查)?|看(?:一?下|看)?|核对(?:一下)?|告诉我|把|将|在|给|[，, ]){0,8})/u
const reading = /^(?:念|读)(?:出|给我听|一遍|一下|下|一读|一念)?[，, ]*/u
// A classifier is a selector only at the leading address, directly
// followed by a field, list item or request about the addressed slide.
const selector =
  /^(?:(倒数)?第([一二三四五六七八九十两\d]{1,3})[，, ]*(张(?:幻灯片|演示页)?|页|[\p{Script=Han}])|([上下这])(?:一|1)?(?:页|张(?:幻灯片)?)|最后(?:那|这)?(?:一|1)?(?:页|张(?:幻灯片)?)|当前(?:这张幻灯片|页)|本页|首页|末页|封底|封面页?|[\p{Script=Han}]{2})[，, ]*(?:上|里)?的?[，, ]*/u
const subject =
  /^(?:[把将]|[左右上下](?:边|栏|侧|列|手|半|方|面)|(?:[大小主副页]|栏目|图表?)?标题|题目|图注|正文|内文|[署签]名|落款|日期|备注|讲者|演讲|第[一二三四五六七八九十两\d]+[条项点])/u
const secondPage = /(?:第.{1,4}|[上下这](?:一|1)?|最后一?)[页张]|封面|封底|本页|末页/u
const address = (raw: string) => {
  if (raw.length > 210) return
  // Discourse markers live outside the address. A precise page and
  // field still have to follow; never rewrite text after the verb.
  raw = raw.replace(/^(?:嗯+|好[的吧]?|行|那(?:么|就)?|对了|接下来|接着|然后|另外|最后|现在|顺带|顺便|还有|[，, ]){1,7}(?=请|麻烦|把|将|再|帮我|给我|替我|先|查|看|读|念|核对|确认)/u, '')
  const lead = prefix.exec(raw)![0]
  const read = reading.exec(raw.slice(lead.length))?.[0]
  const rest = raw.slice(lead.length + (read?.length ?? 0))
  const part = selector.exec(rest)
  if (!part) return
  let tail = rest.slice(part[0].length)
  if (!subject.test(tail)) return
  let page = part[0].replace(/[，, ]/gu, '').replace(/(?:上|里)?的?$/u, '')
  let exact = true
  let offset: -1 | 1 | undefined
  if (part[2]) {
    const n = spokenOrdinal(part[2])
    if (!n) return
    exact = /^(?:页|张)/u.test(part[3]!)
    if (!exact && pinyin(part[3]!, { toneType: 'num' }) !== 'ye4') return
    page = (part[1] ?? '') + '第' + n + '页'
  } else if (part[4]) {
    if (part[4] !== '这') offset = part[4] === '上' ? -1 : 1
    page = '本页'
  } else if (/^(最后|末页)/u.test(page)) page = '最后一页'
  else if (/^(?:当前|本页)/u.test(page)) page = '本页'
  else if (page === '首页') page = '第1页'
  else if (page !== '封底') {
    exact = page === '封面' || page === '封面页'
    if (!exact && pinyin(page, { toneType: 'num' }) !== 'feng1 mian4') return
    page = '封面'
  }
  // Canonicalise the side, never any word in the replacement.
  if (read || /^[左右](?:手边|半边|边|栏|侧|列)的?[这那]/u.test(tail))
    tail = tail.replace(
      /^([左右])(?:手边|半边|边|栏|侧|列)的?(?:[这那](?:一|1)?[个块行段栏]的?)?[，, ]*(?=(?:栏目|小)?标题|正文|内文)/u,
      '$1栏',
    )
  if (read) {
    if (!/^(?:[左右]栏)?(?:小标题|栏目标题|[主副页]?标题|正文|日期|落款)(?:的内容|的原文)?[。?!？！ ]*$/u.test(tail))
      return
    tail = tail.replace(/(?:的内容|的原文)?[。?!？！ ]*$/u, '是什么？')
  }
  const text = (read ? '看一下' : lead) + page + tail
  return { text, page, exact, offset, usesSlide: part[0].includes('张'), another: secondPage.test(tail) }
}

// Require independent agreement about the relative frame too. A relative
// selector is resolved later from the live page list, never the old cursor.
export function slideAddress(text: string, local?: string) {
  const a = address(text),
    b = address(local ?? text)
  if (!a && !b) return
  if (a && b && !a.exact && !b.exact && a.page === b.page && a.page.startsWith('第')) return // legacy paired ordinal proof
  if (!a || !b || a.page !== b.page || a.offset !== b.offset || (!a.exact && !b.exact)) {
    if (a?.offset || b?.offset || a?.usesSlide || b?.usesSlide || (a && b) || (a && !a.exact) || (b && !b.exact))
      throw Error('页码或方向不一致，请重新指定页面')
    return
  }
  if (a.offset && (a.another || b.another)) throw Error('请只指定一个相邻页面')
  return { text: a.text, local: local ? b.text : undefined, offset: a.offset }
}
