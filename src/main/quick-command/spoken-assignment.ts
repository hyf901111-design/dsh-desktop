import { spokenOrdinal } from '../../shared/command-navigation'
import { withdrawnRequest } from '../../shared/spoken-navigation'
import { pairedCopy, type SpokenCopy } from './spoken-copy'

// Explicit parallel dictation. Bind each operand by order, using the same
// single-field grammar and live edit checks as an individual command.
// Do not let an ambiguous fragment fall through to a generative rewrite.
const structure =
  /^(?:麻烦你?|请你?|你?帮我|给我|替我|先|再|把|将|在|[,，]){0,6}(?:第([一二三四五六七八九十两\d]{1,3})页|封面|首页)的?([^，,。？！!?]{2,20}?)[，,]?(分别|依次|各自)?(改成|改为|换成|写成|修改为|替换为)[：:，,]?(.{2,100})$/u
function addressed(fields: string) {
  const sides =
    /^(左右|左(?:边|栏|侧|列)?(?:和|与|、)右(?:边|栏|侧|列)?|右(?:边|栏|侧|列)?(?:和|与|、)左(?:边|栏|侧|列)?|两)(?:两|2)?(?:个|边|栏|侧|列|段)?的?(小标题|正文|内文)$/u.exec(
      fields,
    )
  if (sides) return (sides[1]!.startsWith('右') ? ['右栏', '左栏'] : ['左栏', '右栏']).map((area) => area + sides[2])
  const distinct =
    /^(左栏|右栏|左侧|右侧|左边|右边|左列|右列)?的?(标题|主标题|大标题|小标题|正文|内文|副标题)(?:和|跟|与|及|、)(标题|主标题|大标题|小标题|正文|内文|副标题)$/u.exec(
      fields,
    )
  if (!distinct) return
  const [, area = '', a, b] = distinct
  if (area && ![a, b].every((s) => /^(小标题|正文|内文)$/u.test(s!))) return
  return [area + a, area + b]
}
function parts(raw: string) {
  if (!raw || raw.length > 150 || /\d\s+\d/u.test(raw)) return
  const m = structure.exec(raw.replace(/\s+/gu, '').replace(/[。!！]$/u, ''))
  if (!m) return
  const [, index, field, order, verb, values] = m
  const slots = addressed(field!)
  if (!slots || (!order && !/[左右]/u.test(field!) && field!.startsWith('两'))) return
  const page = index ? spokenOrdinal(index) : 1
  if (!page) return
  return { slots, verb, order, values: values!, page }
}
const tokenizer = new Intl.Segmenter('zh-CN', { granularity: 'word' })
function decode(payload: NonNullable<ReturnType<typeof parts>>) {
  const { page, slots, order, values, verb } = payload
  // Require a standalone conjunction, never a character inside either
  // dictated phrase. Ambiguous lists and follow-up actions are not pairs.
  const joins = [...values.matchAll(/以及|和|与|及|、/gu)]
  const split = joins[0]
  if (!split || joins.length !== 1) return
  if (split[0] !== '、') {
    const word = tokenizer.segment(values).containing(split.index!)
    if (word?.segment !== split[0]) return
  }
  const sideBySide = new Set(slots.map((s) => s[0]))
  if (sideBySide.has('左') && sideBySide.has('右') && !order) return
  const words = [values.slice(0, split.index), values.slice(split.index! + split[0].length)]
  const copies: SpokenCopy[] = []
  for (const [i, value] of words.entries()) {
    if (
      !/^[\p{Script=Han}\d]{2,40}$/u.test(value) ||
      withdrawnRequest(value) ||
      /不|别|确认|等下|删掉|清空|取消|再改|先改|稍后|暂缓|再做|之后再|密码|密钥|验证码|上传|授权|删除|提交|先等|等等|说错了|停|住手|然后|立刻|继续|发给|打开|发布|重做|上一页|说了|登录|如果|好像|顺手|还是|或者|你看|再给|并[把将改]|内容|间距|字号|检查|核对|正文|左栏|右栏|位置|第.+页|字数/u.test(
        value,
      )
    )
      return
    const sentence = '把第' + page + '页' + slots[i] + verb + value
    const copy = pairedCopy(sentence, sentence)
    if (!copy || copy.words !== value || copies.some((c) => c.role === copy.role && c.area === copy.area)) return
    copies.push(copy)
  }
  return { page, order, verb, copies }
}
export function assignmentProof(raw: string) {
  const input = parts(raw)
  const pair = input && decode(input)
  if (pair) return 'pair:' + JSON.stringify(pair)
}
export function parallelAssignments(raw: string, other: string) {
  const first = parts(raw),
    second = parts(other)
  if (!first && !second) return
  if (first && second) {
    const a = decode(first),
      b = decode(second)
    if (a && b && JSON.stringify(a) === JSON.stringify(b)) return a.copies
  }
  return null
}
