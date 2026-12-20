import type {
  CanvasInspection as Board,
  CanvasNodeSummary as Card,
} from '../../../packages/dsh-research-task-runtime/canvas-actions.js'
import { sameLabel } from './interface-sounds'
import { sameBinding, type WorkBinding } from './workspace-intent'

type Axis = 'width' | 'height'
type Receipt = { id: string; at: number } & (
  | { field: Axis; before: number; after: number }
  | { field: 'title'; before: string; after: string }
)
type Journal = { revision: string; actionId: string; binding: WorkBinding; notes: Receipt[] }
const normalize = (value: string) => value.normalize('NFKC').replace(/\s+/gu, '').toLowerCase()

// Keep the identifiers and changed field values, never the canvas or
// node contents. Only a contiguous sequence of verified single-field
// edits can be used as conversational context. Native undo is separate.
export class BoardHistory {
  private journal?: Journal
  clear() {
    this.journal = undefined
  }
  synchronize(binding: WorkBinding, view: Board) {
    const j = this.journal
    if (!j) return
    if (!sameBinding(binding, j.binding) || j.revision !== view.revision || view.undoActionId !== j.actionId)
      return this.clear()
    j.notes = j.notes.filter((r) => Date.now() - r.at < 90_000)
  }
  remember(
    binding: WorkBinding,
    before: Board,
    view: Board,
    actionId: string | undefined,
    id: string | undefined,
    fields: string[],
  ) {
    this.synchronize(binding, before)
    const from = before.nodes.find((n) => n.id === id),
      to = view.nodes.find((n) => n.id === id)
    if (!actionId || actionId !== view.undoActionId || !id || !from || !to || fields.length !== 1) return this.clear()
    const at = Date.now(),
      field = fields[0]
    let note: Receipt
    if (field === 'title' && from.title && to.title) note = { at, id, field, before: from.title, after: to.title }
    else if (field === 'width' || field === 'height')
      note = { at, id, field, before: from.bounds[field], after: to.bounds[field] }
    else return this.clear()
    if (note.before === note.after) return this.clear()
    this.journal = {
      binding,
      revision: view.revision,
      actionId,
      notes: [...(this.journal?.notes ?? []).slice(-7), note],
    }
  }

  // A former name is read-only. Even a literal match is ambiguous if
  // another card now owns it. A fragment cannot name a previous title.
  observedTitle(view: Board, key: string): Card | undefined {
    const ids = new Set(view.nodes.filter((n) => n.title && normalize(n.title) === normalize(key)).map((n) => n.id))
    for (const r of this.journal?.notes ?? [])
      if (r.field === 'title' && normalize(r.before) === normalize(key)) ids.add(r.id)
    if (ids.size > 1) throw Error('这个名称对应多张卡片，请用当前标题或位置来区分')
    if (ids.size) return view.nodes.find((n) => ids.has(n.id))
  }
  restore(view: Board, field: Axis, value: number) {
    const notes = this.journal?.notes ?? []
    const matches = notes.filter((r) => r.field === field && r.after === value)
    const note = matches.length === 1 && matches[0]
    const current = note && view.nodes.find((n) => n.id === note.id)
    if (
      !note ||
      note.field === 'title' ||
      !current ||
      current.bounds[field] !== value ||
      notes.slice(notes.indexOf(note) + 1).some((r) => r.id === note.id && r.field === field)
    ) {
      throw Error('没有唯一且仍生效的尺寸修改记录，已保留当前看板')
    }
    return { current, field, original: note.before }
  }
}

// Allow an abbreviated title only when the operator explicitly points
// at one selected card. A plain fragment can never authorize a change.
export function pointedCard(view: Board, subject: string) {
  const address =
    /^(?:请你?|麻烦你?|帮我|给我|把|将|先|再){0,6}(?:这(?:个|张|块)|(?:当前|我|已|刚才|现在){0,3}(?:选中|圈选)的(?:这[个张块])?)([\p{L}\p{N}]{2,32}?)(?:这张|那个|这个|的)?(?:卡片|卡块|组件)的?$/u.exec(
      subject,
    )
  if (!address || view.selectedIds.length !== 1) return
  const fragment = normalize(address[1]!)
  const matches = view.nodes.filter((n) => n.title && normalize(n.title).includes(fragment))
  const node = matches[0]
  if (!node || matches.length !== 1 || node.id !== view.selectedIds[0])
    throw Error('口述名称和选中项没有唯一对应，未更改卡片')
  return { matches: [node], selection: [node.id] }
}

const comparison =
  /^(?:请你?|给我|帮我|对比(?:一下)?|看[看下]|比较(?:一下)?|报一下|算算){0,5}(.{2,42}?)(?:和|与|跟|比|相比)(.{2,42}?)(?:两个|两张|这两个|这两张|二者)?的?(?:(?:谁|哪张|哪个)更)?(宽度?|高度?|尺寸|大小|宽高)(?:相?差(?:了|是|有)?多少|差距(?:是|有)?多大|差值(?:是多少|呢)?|有什么区别|分别是多少)(?:个?像素)?[啊呢呀吧]?$/u
const dimensions =
  /^(?:请你?|帮我|替我|给我|看[看下]|看一下|比较(?:一下)?|核对(?:一下|下)?|确认(?:一下|下)?|说说|报一下|念一下){0,5}(.{2,42}?)(?:和|与|跟|以及)(.{2,42}?)(?:各自|分别|两者|各)的?(宽度?|高度?|尺寸|大小|宽高)(?:是多少|是多少像素|有多少|是啥|多大|说一下)?[呗啊呀哈呢吧]?$/u
const compact = (text: string) => text.normalize('NFKC').replace(/[\s，,。？！!?]/gu, '')
const clean = (s: string) =>
  s.replace(/(?:的?那[张个块]|这[张个块])?(?:卡片|组件|卡块)$/u, '').replace(/^[“「《"]|[”」》"]$/gu, '')
export const comparesCards = (text: string) =>
  text.length < 120 &&
  !/表格|文件|幻灯片|窗口|面板|屏幕|草稿|工作表|主题/u.test(
    text,
  ) &&
  ((/差|区别/u.test(text)&&comparison.test(compact(text))) || (!/[左右][上下]|第[一二两三四五六七八九十0-9]|选中|最[左右宽窄高矮]/u.test(text)&&(dimensions.test(compact(text))||comparison.test(compact(text)))))
export function compareCards(view: Board, raw: string, local: string | undefined, history: BoardHistory,address:(phrase:string)=>Card[],label:(card:Card)=>string) {
  const parse = (text: string, expected?: string) => {
    const words = compact(text)
    // Only corroborate the already identified axis of a question.
    // The two names still resolve independently in the live view.
    const body =
      expected?.length === 2
        ? words.replace(/\p{Script=Han}{2}(?=(?:相?差|有什|分别是))/gu, (end) =>
            sameLabel(end, expected) ? expected : end,
          )
        : words
    if (!comparesCards(body)) return
    const match = comparison.exec(body) ?? dimensions.exec(body)!
    const resolve = (phrase: string) => {
      const key = clean(phrase)
      // Spatial, ordinal and selection roles use the very same visual
      // order, live IDs and tie rules as the single-card inspector.
      if (
        /^(?:[左右][上下]|倒数|第[一二两三四五六七八九十0-9]|最后|最[上下左右宽窄高矮])|选中|选的|圈选/u.test(key) &&
        !/^["“《「]/u.test(phrase)
      ) {
        const cards = address(phrase)
        if (cards.length !== 1) throw Error('请分别指定两张可以唯一定位的卡片')
        return cards[0]!
      }
      if (key.length >= 2) {
        const exact = history.observedTitle(view, key)
        if (exact) return exact
        const related = view.nodes.filter((n) => n.title && normalize(n.title).includes(normalize(key)))
        if (related.length === 1) return related[0]!
      }
      throw Error('请分别说出要比较的两张卡片名称')
    }
    return { left: resolve(match[1]!), right: resolve(match[2]!), field: match[3]! }
  }
  const a = parse(raw)
  if (!a) return
  const b = local ? parse(local, a.field) : a
  if (!b || a.left === a.right || a.left !== b.left || a.right !== b.right || a.field !== b.field)
    throw Error('未能确认要比较的卡片及尺寸')
  const { left, right, field } = a
  const values = (n: Card) => label(n) + ' 宽 ' + n.bounds.width + '、高 ' + n.bounds.height
  const diff = (f: Axis) => Math.abs(left.bounds[f] - right.bounds[f])
  const describe = (f: Axis, name: string) => {
    const delta = diff(f)
    const larger = left.bounds[f] > right.bounds[f] ? left : right
    return (
      name +
      '度相差 ' +
      delta +
      ' 像素' +
      (delta
        ? '，' + (label(left) === label(right) ? (larger === left ? '前一张' : '后一张') : label(larger)) + '更' + name
        : '，两张等' + name)
    )
  }
  const answer = []
  if (!/^高度?$/u.test(field)) answer.push(describe('width','宽'))
  if (!/^宽度?$/u.test(field)) answer.push(describe('height','高'))
  return values(left) + '。' + values(right) + '。' + answer.join('，')
}
