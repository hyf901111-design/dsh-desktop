import { isDeepStrictEqual } from 'node:util'
import { percentageChange, percentages, replacePercentage } from './slide-percentage'
import { spokenOrdinal } from '../../shared/command-navigation'
import type { TextAdjustment } from '../presentation/voice-format'
import { formatProperties, spokenTypeface } from '../presentation/voice-format'
import { adjacentLabel, sameLabel } from './interface-sounds'
import { alignCoverAddress, describesRewrite, sourceFragment, countTokens, replaceCount, spokenCount } from './workspace-fields'
import type { WorkDocument } from './workspace-document'

type Role = 'heading' | 'body' | 'title' | 'subtitle'
type Address = { page: string; side?: 'left' | 'right'; role: Role; heading?: string }
type Format = TextAdjustment & { relative?: number }
export type SlideAdjustment = Address & {
  format: Format
  replacement?: string
  source?: string
  witness?: string
  count?: { from: number; to: number; unique: boolean; percent?: true }
}

const address =
  /^(?:嗯|那|再|先|现在|然后|请你?|麻烦你?|帮我|给我|给|把|将|在|,){0,8}(第[一二三四五六七八九十两百\d]{1,3}页|当前页|这页|本页|封面|首页|末页|最后一页)(?:上|里)?的?(?:把|将)?,?(.+)$/u
const role = /^(主标题|大标题|副标题|标题|小标题|栏标题|正文|内文)(.+)$/u
const style =
  /(?:[,，]?(?:并且|顺便|同时|然后|并|还要|再|给我|加上|加个|加一条|加|把|用|设为|改为|设置为|调成|变成|做成|改成|换成|设置成|设成|射成){0,4})(加粗|粗体|斜体|写体|下[划画]线|居中|[左右]对齐|(?:字号|字体大小|字体|文字|字)(?:调|改|设|调整|设置|放|变|弄)?(?:到|成|至|为)?(?:[大小](?:一?点|一?些|[一二两三四五\d]磅)?|[一二两三四五六七八九十\d]{1,3}磅))(?:样式|格式)?(?:一下)?$/u
const change =
  /^(?:里(?:面)?|中)的?[「“"]?([^“”「」"]{1,28}?)[」”"]?[,，]?(?:改成|改为|替换成|替换为|换成|换为|写成)(.+)$/u
const assign = /^,?(?:改成|改为|替换成|替换为|换成|换为|写成)(.+)$/u
const deny =
  /\r|\n|[;?!？吗呢]|可以|能否|假如|如果|撤回|询问|确认|有人|说|同事|建议|可能|核对|先别|算了|别动|停下|不要|不要了|不必|不想|不许|暂停|怎么|是否|还是|或者|取消|删除|复制|粘贴|点[击按]|上传|发送|导出|保存|提交|转账|授权|隐私|密码|新建|打开|图表|链接|https?:|选中|选区|鼠标|光标|参考|比如|需要|这个词吗/u
const fragments =
  /别改|别碰|不要改|别动|标题|正文|不用|别|不改|不碰|保留|按原|其他|其余|一起|同时|顺便|然后|另外|加粗|粗体|斜体|下划线|字号|对齐|居中|格式|字体|原样|加上|加个|改[成为]|换成|写成|再把|第.{1,4}[条页项]|还要|字以内|字左右|缩短|扩写|精简|润色|重写|撤销|移动|新增|插入|字数|再加|改一下|错了|讲稿|备注/u

function parseStyle(raw: string): Format | undefined {
  if (/^下[划画]线$/u.test(raw)) return { underline: true }
  if (raw === '斜体' || raw === '写体') return { italic: true }
  if (raw === '加粗' || raw === '粗体') return { bold: true }
  if (raw === '居中') return { align: 'center' }
  if (raw === '左对齐' || raw === '右对齐') return { align: raw === '左对齐' ? 'left' : 'right' }
  const n = /([一二两三四五六七八九十\d]+)磅$/u.exec(raw)
  const size = n ? spokenOrdinal(n[1]!) : 1
  if (!size) return
  const delta = /[大小](?=(?:一?点|一?些|[一二两三四五\d]磅)?$)/u.exec(raw.replace(/^字体大小/u, '字号'))
  if (delta && size <= 5) return { relative: delta[0] === '大' ? size : -size }
  if (!delta && n && size >= 5 && size <= 96) return { pt: size }
}
function split(raw: string) {
  if (!raw || raw.length > 116 || deny.test(raw) || /[a-z]\s+[a-z]/iu.test(raw)) return
  const words = raw
    .normalize('NFKC')
    .replace(/\s+/gu, '')
    .replace(/,?[。!呀啊哈啦哦吧]+$/u, '')
  const m = address.exec(words)
  if (!m) return
  const page = m[1]!
  let text = m[2]!
  const format: Format = {}
  while (text) {
    const tail = style.exec(text)
    if (!tail) {
      const family = /(?:改[为成]|设[为成]|设置[为成]|换[成为]|用)(\p{Script=Han}{2,6})$/u.exec(text)
      const font = family && spokenTypeface(family[1]!)
      if (!font || !family || format.font) break
      format.font = font
      text = text.slice(0, family.index)
      continue
    }
    const properties = parseStyle(tail[1]!)
    if (
      !properties ||
      Object.keys(properties).some((k) => Object.hasOwn(format, k)) ||
      (properties.relative && format.pt) ||
      (properties.pt && format.relative)
    )
      return
    Object.assign(format, properties)
    text = text.slice(0, tail.index).replace(/,$/u, '')
  }
  const region = text.slice(0, 2)
  const column = ['左栏', '右栏', '左侧', '右侧', '左边', '右边', '左列', '右列'].find(
    (c) => c === region || sameLabel(c, region) || adjacentLabel(c, region),
  )
  const side = column ? (column[0] === '左' ? 'left' : 'right') : undefined
  let heading: string | undefined
  if (column) {
    text = text.slice(2).replace(/^的/u, '')
    const name = /^(?:(?:这|那|娜|纳)(?:一|1)?(?:行|项|个|块|列))?([\p{L}\d]{2,18})的(?=正文|内文)/u.exec(text)
    if (name && !/正文|标题|改|换|或|和|、|与|所有|全部|不要|别/u.test(name[1]!)) {
      heading = name[1]!
      text = text.slice(name[0].length)
    }
  }
  if (Object.keys(format).length)
    text = text.replace(/((?:主|副|小|大|栏)?标题|正文|内文)的?(?:文字|文本|字体|字)$/u, '$1')
  const hit = role.exec(text)
  const label = hit?.[1] ?? text
  if (!/^(?:主标题|大标题|副标题|标题|小标题|栏标题|正文|内文)$/u.test(label) || (side && /主|副|大/u.test(label)))
    return
  const field: Role =
    label === '副标题'
      ? 'subtitle'
      : label.endsWith('标题')
        ? side || /[小栏]/u.test(label)
          ? 'heading'
          : 'title'
        : 'body'
  const target: Address = {
    page: page.startsWith('第') ? '第' + spokenOrdinal(page.slice(1, -1)) + '页' : page,
    side,
    role: field,
    heading,
  }
  const body = hit?.[2] ?? ''
  const number =
    /^(?:里(?:面)?的?|中的?|的)([\d一二两三四五六七八九十]{1,3}),?(?:改[为成到]|替换[为成]|换[为成]|调[成到]|写成)([\d一二两三四五六七八九十]{1,3})$/u.exec(
      body,
    )
  const percent = percentageChange(body)
  if (number || percent) {
    const from = percent?.from ?? spokenCount(number![1]!),
      to = percent?.to ?? spokenCount(number![2]!)
    if (from === undefined || to === undefined || from === to) return
    return {
      target,
      format,
      count: { from, to, ...(percent && {percent: true as const}) },
      exactSide: !column || region[0] === column[0],
      phoneticSide: !column || sameLabel(column, region),
      exactFormat: !/下画线|射成|写体/u.test(words),
    }
  }
  const direct = assign.exec(body)
  const replace = direct ? undefined : change.exec(body)
  const replacement = (direct?.[1] ?? replace?.[2])
    ?.replace(/^[:，,]/u, '')
    .replace(/^(?:“([^“”]+)”|「([^「」]+)」|"([^"]+)")$/u, (_m, a, b, c) => a ?? b ?? c)
  const source = replace?.[1]
  if (!Object.keys(format).length && !source && !heading) return
  // Leave quoted or quantified snippets to the existing token-aware
  // editor. Never allow a polite prefix or protected suffix into a value.
  if (source && /^(?:请|麻烦|帮我|把|将|给)|[这那](?:几个字|个词|句话|一行|段话)|修改|替换|[\d%十百千万]/u.test(source))
    return
  if ((body && !replacement) || (!replacement && !Object.keys(format).length)) return
  if (source && (!/^[\p{L}\d·%.-]{2,28}$/u.test(source) || fragments.test(source))) return
  if (
    replacement &&
    (!/^[\p{L}\d·%.-]{1,52}$/u.test(replacement) || fragments.test(replacement) || describesRewrite(replacement))
  )
    return
  return {
    target,
    format,
    replacement,
    source,
    exactSide: !column || region[0] === column[0],
    exactFormat: !/下画线|射成|写体/u.test(words),
  }
}

export function adjustmentCue(raw: string) {
  return !!split(raw)
}
export function pairedAdjustment(cloud: string, local: string): SlideAdjustment | undefined {
  const a = split(cloud)
  // Only the cover address can be corroborated phonetically. The new copy and formatting must still agree.
  const b = split(a?.replacement && Object.keys(a.format).length ? alignCoverAddress(cloud, local) : local)
  if (
    !a ||
    !b ||
    !isDeepStrictEqual(a.target, b.target) ||
    !isDeepStrictEqual(a.format, b.format) ||
    (!a.exactSide && !b.exactSide && !a.target.heading && !(a.count && a.phoneticSide && b.phoneticSide)) ||
    (!a.exactFormat && !b.exactFormat)
  )
    return
  if (!isDeepStrictEqual(a.count, b.count)) return
  if (a.count) return { ...a.target, format: a.format, count: { ...a.count, unique: !a.exactSide && !b.exactSide } }
  if (a.source !== b.source && (!a.source || !b.source || !sameLabel(a.source, b.source))) return
  if (a.replacement !== b.replacement) return
  return {
    ...a.target,
    format: a.format,
    source: a.source,
    witness: b.source,
    replacement: a.replacement,
  }
}

export function planAdjustment(doc: WorkDocument, query: SlideAdjustment) {
  const missing = '没能在指定位置唯一匹配到原文和样式，请补充页码、栏目或原句'
  if (doc.mode !== 'presentation' || doc.pages.size !== 1) throw Error(missing)
  const [slideId, page] = [...doc.pages][0]!
  const targets = page.elements
    .map((field, index) => ({ field, index }))
    .filter(({ field: f }) => f.role === query.role && (!query.side || f.area === query.side))
  const hit = targets[0]
  if (
    !hit ||
    targets.length !== 1 ||
    page.design?.legal ||
    hit.field.locked ||
    !hit.field.style ||
    !hit.field.text ||
    hit.field.selectedText
  )
    throw Error(missing)
  if (query.heading) {
    const headers = page.elements.filter((f) => f.role === 'heading' && f.area === hit.field.area)
    if (headers.length !== 1 || headers[0]!.text.replace(/\s+/gu, '') !== query.heading) throw Error(missing)
  }
  const previous: string = hit.field.text
  let text = query.replacement ?? previous
  if (query.count) {
    const { from, to, unique, percent } = query.count
    const tokens = percent ? percentages : countTokens
    if (
      unique &&
      page.elements.some((e, i) => i !== hit.index && e.role === query.role && tokens(e.text, from).length > 0)
    )
      throw Error(missing)
    const updated = (percent ? replacePercentage : replaceCount)(previous, from, to)
    if (!updated) throw Error(missing)
    text = updated
  }
  if (query.source) {
    const candidates = [...new Set([query.source, query.witness!])].filter((s) => previous.includes(s))
    if (candidates.length !== 1 || !query.replacement) throw Error(missing)
    const fragment = sourceFragment(previous, candidates[0]!, query.replacement)
    if (!fragment || fragment.multiple) throw Error(missing)
    text = fragment.text
  }
  const { relative, ...adjust } = query.format
  if (relative) {
    if (!Number.isFinite(hit.field.style.pt)) throw Error(missing)
    adjust.pt = Math.round((hit.field.style.pt + relative) * 10) / 10
  }
  if (Object.keys(adjust).length) formatProperties(adjust)
  return { operations: [{ op: 'text', slideId, elementId: slideId + 'E' + (hit.index + 1), text }], adjust }
}
