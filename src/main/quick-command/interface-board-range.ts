import type { CanvasNodeSummary as Card } from '../../../packages/dsh-research-task-runtime/canvas-actions.js'
import { spokenOrdinal } from '../../shared/command-navigation'
import { sameLabel } from './interface-sounds'

const corners = ['左上', '左下', '右上', '右下']
const fold = (s: string) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s，,。！？!?]/gu, '')
const invalid = '卡片的位置、名称或选中状态不一致，请核对范围'
const place =
  /^(?:刚才|现在|刚刚|目前|帮我|麻烦|给我|请|确认|看看|核对|看一下|问下|在|这|画布上?|看板上?)*?(\p{Script=Han}{2})(?=角|方|那|这|已|的|当前|现在|还|是|宽|高|选中|被)/u
// A weak acoustic match can admit a question for inspection. It is not
// an address for plan(). Answer only if a second reading pins the corner.
export function possibleCorner(raw: string) {
  const text = fold(raw)
  if (
    !/(?:选中|宽度?|高度?|像素|尺寸|标题|名字|名称)/u.test(text) ||
    /调整?|修改|改[到成为名]|设[成定为]|命名|换成|重置|移动|排列|删除|撤回/u.test(text)
  )
    return
  const phrase = place.exec(text)?.[1]
  if (!phrase || corners.includes(phrase)) return
  const at = corners.find((label) => sameLabel(phrase, label))
  if (at) return { at, text: text.replace(phrase, at) }
}

export function readAddress(raw: string, witness?: string) {
  const weak = possibleCorner(raw)
  if (!weak) return raw
  const matches = witness ? fold(witness).match(/[左右][上下]/gu) : undefined
  if (matches?.length !== 1 || matches[0] !== weak.at) throw Error('没有听清卡片方位，请重新指定')
  return weak.text
}

const chosen = /(?:未|没(?:有)?|已经?|被)?(?:选中|选的|圈选)/u
const excluding = /(?:除了|除去|除开|排除)(.+?)(?:以外|之外|除外|其[他余它]|剩下|剩余)|^(.+?)(?:除外|以外|之外)/u
const unselected = /(?<!有)(?:未|没(?:有)?|不在)(?:被)?选中(?:的|那|这|卡|组|项|里|$)/u
const mark = /第[一二三四五六七八九十两\d]+(?:个|张|块|项)|[左右][上下]|最[左右上下宽窄高矮]/u

// A title, selection predicate and position in the same noun phrase
// constrain the same object. Conjunction creates a union of such sets.
// The complement is computed last over the inspected display order.
export function boardRange(
  raw: string,
  nodes: Card[],
  selectedIds: readonly string[],
  byPlace: (value: string) => Card[],
) {
  const text = fold(raw)
  const except = excluding.exec(text)
  const negative = unselected.test(text)
  const subject = except?.[1] ?? except?.[2] ?? text
  const dictionary = new Map<string, Card[]>()
  for (const node of nodes) {
    const name = fold(node.title ?? '')
    if (name.length >= 2 && subject.includes(name)) dictionary.set(name, [...(dictionary.get(name) ?? []), node])
  }
  if (!except && !negative && !(dictionary.size && mark.test(subject))) return
  if ((except && negative) || /(?:改[成到为]|改名|调整|删除|移动|调[到成]|重排|撤[销回]|改下|排版|更名)/u.test(text))
    throw Error(invalid)
  const detected = Array.from(dictionary.keys()).sort((a, b) => b.length - a.length)
  let hidden = subject.replace(/[〈〉]/gu, ' ')
  const used: Card[][] = []
  for (const name of detected) {
    if (!hidden.includes(name)) continue
    const marker = '〈' + used.length + '〉'
    hidden = hidden.replaceAll(name, marker)
    used.push(dictionary.get(name)!)
  }
  const excluded = new Set<string>()
  for (const part of hidden.split(/(?:以及|还有|和|跟|与|、)(?!宽|高|尺寸|名字|标题|名称|大小|选中状态)/u)) {
    if (!part) continue
    const constraints: Card[][] = []
    for (const group of part.matchAll(/〈(\d+)〉/gu)) {
      const title = used[Number(group[1])]
      if (!title) throw Error(invalid)
      constraints.push(title)
    }
    const places = part.match(new RegExp(mark.source, 'gu')) ?? []
    for (const address of places) constraints.push(byPlace(address))
    if (chosen.test(part.replace(/是否选中|选中(?:状态|情况|与否)/gu, '')))
      constraints.push(nodes.filter((n) => selectedIds.includes(n.id)))
    if (!constraints.length) throw Error(invalid)
    const matches = constraints.reduce((a, b) => a.filter((n) => b.includes(n)))
    if (!matches.length && !(negative && !selectedIds.length && constraints.length === 1)) throw Error(invalid)
    if (matches.length > 1 && (part.includes('〈') || /这张|那张|这块|那块/u.test(part))) throw Error(invalid)
    for (const card of matches) excluded.add(card.id)
  }
  const invert = !!except || negative
  const result = nodes.filter((n) => excluded.has(n.id) !== invert)
  const count = /(?:其[他余它]|剩下|剩余|未选中|没选中)(?:的)?([一二三四五六七八九十两\d]+)(?:张|块|项|个)/u.exec(
    text,
  )?.[1]
  if (count && spokenOrdinal(count) !== result.length) throw Error('实际卡片数与所说的不符，请核对范围')
  return result
}
