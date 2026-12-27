import { isDeepStrictEqual } from 'node:util'
import type {
  CanvasInspection as Board,
  CanvasNodeSummary as Card,
} from '../../../packages/dsh-research-task-runtime/canvas-actions.js'
import { canvasIntent, type Address, type CanvasIntent } from './canvas-intent'
import type { BoardEdit } from './interface-board'
import { LiteralQuestion } from './literal-question'
import type { WorkBinding } from './workspace-intent'
import { namedAddress, validateProposed } from './interface-spatial'

const ambiguous = '没有确认唯一的卡片范围，请重新选择卡片或说出完整标题'
const conflict = '两次识别的目标、操作或数值不一致，已保留当前画布'
const names = (s: string) => s.normalize('NFKC').replace(/\s+/gu, '').toLowerCase()
const caption = (item: Card) => item.title?.trim().replace(/\s+/gu, ' ').slice(0, 90) || '未命名组件'
type Band = Extract<Address, { kind: 'edge' }>['side']

// Use coordinates in document space. The outside row/column has to occupy
// one common interval, be separated from all other rows/columns and have
// disjoint members. No inferred grid size or insertion order.
function band(nodes: Card[], side: Band) {
  const along = side === '左' || side === '右'
  const start = (n: Card) => (along ? n.bounds.x : n.bounds.y)
  const length = (n: Card) => (along ? n.bounds.width : n.bounds.height)
  const end = (n: Card) => start(n) + length(n)
  const edge = (n: Card) => (side === '右' || side === '下' ? -end(n) : start(n))
  const lane = (n: Card) => (along ? n.bounds.y : n.bounds.x)
  if (!nodes.length) throw Error(ambiguous)
  const outer = nodes.reduce((a, b) => (edge(a) <= edge(b) ? a : b))
  const overlap = (a: Card, b: Card) => Math.min(end(a), end(b)) - Math.max(start(a), start(b))
  const active = nodes.filter((n) => overlap(n, outer) > 0).sort((a, b) => lane(a) - lane(b))
  const low = Math.max(...active.map(start)),
    high = Math.min(...active.map(end))
  if (
    active.length > 8 ||
    high - low < Math.max(...active.map(length)) * 0.45 ||
    active.some(
      (n, i) =>
        i > 0 && lane(n) < lane(active[i - 1]!) + (along ? active[i - 1]!.bounds.height : active[i - 1]!.bounds.width),
    ) ||
    nodes.some((n) => !active.includes(n) && active.some((other) => overlap(n, other) > 0))
  )
    throw Error(ambiguous)
  return active
}

function locate({ nodes, selectedIds }: Board, address: Address, origin?: Card, previous?: Last, readOnly=false): Card[] {
  let rows: Card[]
  switch (address.kind) {
    case 'receipt': {
      // A selection can stay elsewhere throughout a voice edit. Only an
      // acknowledged change at this exact board revision can bind "刚改过…".
      if (
        !previous?.fresh ||
        previous.fields.length !== 1 ||
        previous.fields[0] !== address.field ||
        previous.originals.size !== address.count
      )
        throw Error('没有对应的上一步变更，请明确说出卡片位置或重新选择')
      rows = nodes.filter((n) => previous.originals.has(n.id))
      break
    }
    case 'all':
      rows = nodes
      break
    case 'name': {
      rows = nodes.filter((n) => n.title && names(n.title) === names(address.name))
      if(!rows.length && readOnly && !address.side&&!address.selected&&names(address.name).length>=2)
        rows = nodes.filter((n) => n.title && names(n.title).startsWith(names(address.name)))
      if (rows.length !== 1) throw Error(ambiguous)
      if (address.selected && (selectedIds.length !== 1 || rows[0]!.id !== selectedIds[0]))
        throw Error('卡片名称和当前选区不一致，未执行操作')
      if (
        address.labelWithRole &&
        names(address.name) !== names(address.labelWithRole) &&
        nodes.some((n) => n.title && names(n.title) === names(address.labelWithRole!))
      )
        throw Error(ambiguous)
      if (address.side) {
        if (!origin) throw Error(ambiguous)
        const a = origin.bounds,
          b = rows[0]!.bounds
        const valid =
          address.side === '上'
            ? b.y + b.height <= a.y
            : address.side === '下'
              ? b.y >= a.y + a.height
              : address.side === '左'
                ? b.x + b.width <= a.x
                : b.x >= a.x + a.width
        if (!valid) throw Error(ambiguous)
      }
      break
    }
    case 'selection':
      rows = nodes.filter((n) => selectedIds.includes(n.id))
      if (rows.length !== selectedIds.length || rows.length !== (address.count ?? 1)) throw Error(ambiguous)
      break
    case 'corner': {
      const column = band(nodes, address.x),
        row = band(nodes, address.y)
      rows = column.filter((n) => row.includes(n))
      if (rows.length !== 1) throw Error(ambiguous)
      break
    }
    case 'edge':
      rows = band(nodes, address.side)
      break
  }
  if (
    !rows.length ||
    rows.length > 8 ||
    ('count' in address && address.count !== undefined && rows.length !== address.count)
  )
    throw Error(ambiguous)
  return rows
}
type Last = { fresh: boolean; fields: string[]; originals: Map<string, Card> }
type Resolution = { read: string; ids: string[]; excerptId?:string; corroboration?:string } | { step: BoardEdit }
const one = (cards: Card[]) => {
  if (cards.length !== 1) throw Error(ambiguous)
  return cards[0]!
}

function resolve(board: Board, intent: CanvasIntent, number: (raw: string) => number, previous?: Last): Resolution {
  if (intent.op === 'revertNamed') {
    // Resolve the target from a verified undo receipt. A qualifier can
    // veto it; a fragment must never select an object to modify.
    if (
      !previous?.fresh ||
      previous.originals.size !== 1 ||
      previous.fields.length !== 1 ||
      !['height', 'width'].includes(previous.fields[0]!)
    )
      throw Error('没有与上一步相符的单张尺寸修改')
    const old = one([...previous.originals.values()])
    const key = names(intent.qualifier)
    const matches = board.nodes.filter((n) => n.title && names(n.title).startsWith(key))
    if (key.length < 2 || matches.length !== 1 || matches[0]!.id !== old.id || matches[0]!.title !== old.title)
      throw Error('上一次修改和口述卡片不一致，未撤销')
    const field = previous.fields[0] as 'width' | 'height'
    if (
      !isDeepStrictEqual(matches[0]!.bounds, { ...old.bounds, [field]: matches[0]!.bounds[field] }) ||
      matches[0]!.bounds[field] === old.bounds[field]
    )
      throw Error('卡片尺寸已变化，未撤销')
    return { step: { op: 'undo', id: old.id } }
  }
  if (intent.op === 'revert') {
    const { field, direction } = intent
    if (!previous || previous.fields.length !== 1 || previous.fields[0] !== field || !previous.originals.size)
      throw Error('上一次操作不是指定的单项尺寸变更，未执行撤销')
    for (const [id, old] of previous.originals) {
      const current = board.nodes.find((n) => n.id === id)
      if (
        !current ||
        Math.sign(current.bounds[field] - old.bounds[field]) !== direction ||
        current.title !== old.title ||
        !isDeepStrictEqual(current.bounds, { ...old.bounds, [field]: current.bounds[field] })
      )
        throw Error('当前尺寸或变更方向与要撤回的操作不一致')
    }
    // BoardControls also requires an identical revision, session and undo ID.
    return { step: { op: 'undo', id: previous.originals.size === 1 ? [...previous.originals.keys()][0] : undefined } }
  }
  const group = locate(board, intent.subject, undefined, previous,intent.op==='compare')
  if (intent.op === 'excerpt') {
    const { id } = one(group)
    return { read: '', excerptId: id, ids: [id] }
  }
  if (intent.op === 'within') {
    const { field } = intent
    const ranges = group.map((node) => {
      const spec = node.capabilities?.fields?.[field]
      const min = spec?.minimum,
        max = spec?.maximum
      if (
        spec?.type !== 'number' ||
        typeof min !== 'number' ||
        typeof max !== 'number' ||
        !Number.isFinite(min) ||
        !Number.isFinite(max) ||
        min > max
      )
        throw Error('卡片没有完整的尺寸限制，未能核实范围')
      return { node, inside: node.bounds[field] >= min && node.bounds[field] <= max, min, max }
    })
    const outside = ranges.filter((r) => !r.inside)
    const axis = field === 'height' ? '高度' : '宽度'
    const same = ranges.every((r) => r.min === ranges[0]!.min && r.max === ranges[0]!.max)
    const summary = outside.length
      ? outside.length +
        ' 张卡片' +
        axis +
        '超出范围，' +
        outside.map((r) => caption(r.node) + ' ' + r.node.bounds[field] + ' 像素').join('、')
      : group.length + ' 张卡片' + axis + '均在允许范围内'
    const interval = same ? '（' + ranges[0]!.min + ' 至 ' + ranges[0]!.max + ' 像素）' : ''
    return { read: summary + interval, ids: group.map((n) => n.id) }
  }
  if (intent.op === 'history') {
    const field = intent.field
    const dimension = field === 'width' ? '宽度' : '高度'
    return {
      ids:group.map(n=>n.id),
      read: group
        .map((n) => {
          const original = previous?.originals.get(n.id)
          if (!original || original.bounds[field] === n.bounds[field]) throw Error(ambiguous)
          return (
            caption(n) +
            '，当前' +
            dimension +
            ' ' +
            n.bounds[field] +
            ' 像素，调整前' +
            dimension +
            ' ' +
            original.bounds[field] +
            ' 像素'
          )
        })
        .join('。'),
    }
  }
  if (intent.op === 'compare' || intent.op === 'inspect') {
    if (intent.op === 'compare') {
      const other = one(locate(board, intent.other, one(group), previous,true))
      if (group.includes(other)) throw Error(ambiguous)
      group.push(other)
    }
    if (intent.op==='inspect' && intent.titleOnly) return {read:group.map(caption).join('、'),ids:group.map(n=>n.id)}
    const field = intent.field
    const details = group
      .map((n) => caption(n) + '，宽 ' + n.bounds.width + '、高 ' + n.bounds.height + ' 像素')
      .join('。')
    if (!field || group.length < 2) return { read: details,ids:group.map(n=>n.id) }
    const ranked = [...group].sort((a, b) => b.bounds[field] - a.bounds[field])
    const delta = ranked[0]!.bounds[field] - ranked[ranked.length - 1]!.bounds[field]
    const leader = ranked
      .filter((n) => n.bounds[field] === ranked[0]!.bounds[field])
      .map(caption)
      .join('、')
    return {
      ids:group.map(n=>n.id),
      read:
        details +
        '。' +
        (delta
          ? leader + (field === 'width' ? '最宽' : '最高') + '，相差 ' + delta + ' 像素'
          : (field === 'width' ? '宽度' : '高度') + '一致，都是 ' + ranked[0]!.bounds[field] + ' 像素'),
    }
  }
  if (intent.op === 'rename') {
    const node = one(group)
    const schema = node.capabilities?.fields?.title
    if (schema?.type !== 'string' || intent.value.length > Math.min(90, schema.maxLength ?? 90))
      throw Error('当前卡片不支持这个标题')
    return { step: { op: 'update', id: node.id, selection: [...board.selectedIds], fields: { title: intent.value } } }
  }
  const { field } = intent
  if (intent.op === 'nudge') {
    const node = one(group)
    const schema = node.capabilities?.fields?.[field]
    const min = schema?.minimum,
      max = schema?.maximum
    const size = node.bounds[field]
    if (
      schema?.type !== 'number' ||
      typeof min !== 'number' ||
      typeof max !== 'number' ||
      !Number.isFinite(min) ||
      !Number.isFinite(max) ||
      size < min ||
      size > max
    )
      throw Error('未能核实该卡片的尺寸限制')
    const delta = Math.max(8, Math.min(48, Math.round(size / 10)))
    const value = Math.max(min, Math.min(max, size + intent.direction * delta))
    if (value === size) throw Error('卡片已到尺寸限制，未改动')
    return {
      step: {
        op: 'dimensions',
        changes: validateProposed(board, [{ id: node.id, fields: { [field]: value } }]),
        selection: [...board.selectedIds],
      },
    }
  }
  const ref = intent.op === 'match' ? one(locate(board, intent.other, undefined, previous)) : undefined
  if (ref && group.includes(ref)) throw Error('参照卡片也在修改范围内，请重新指定范围')
  const shift = intent.op === 'delta' ? intent.direction * number(intent.amount) : 0
  if (intent.op === 'delta' && (!Number.isInteger(shift) || !shift)) throw Error('请说清要增减的像素数')
  const changes = group.map((node) => {
    const schema = node.capabilities?.fields?.[field]
    const value = intent.op === 'set' ? number(intent.amount) : ref ? ref.bounds[field] : node.bounds[field] + shift
    if(intent.op==='set' && intent.direction && (value-node.bounds[field])*intent.direction<0)
      throw Error('目标尺寸和调整方向冲突，未改动画布')
    if (
      schema?.type !== 'number' ||
      !Number.isInteger(value) ||
      value < (schema.minimum ?? 80) ||
      value > (schema.maximum ?? 4096)
    )
      throw Error('目标尺寸超出卡片支持范围，未改动画布')
    return { id: node.id, fields: { [field]: value } }
  })
  if (intent.op === 'set' && intent.preview) {
    validateProposed(board, changes)
    const dimension = field === 'width' ? '宽度' : '高度'
    return {
      ids: group.map((n) => n.id),
      read:
        group.map(caption).join('、') +
        '的' +
        dimension +
        '设为 ' +
        number(intent.amount) +
        ' 像素符合当前尺寸和布局限制，尚未修改',
    }
  }
  const dependsOnSelection =
    intent.subject.kind === 'selection' || (intent.subject.kind === 'name' && intent.subject.selected) || (intent.op === 'match' && intent.other.kind === 'selection')
  return {
    step: {
      op: 'dimensions',
      changes: validateProposed(board, changes),
      selection: dependsOnSelection ? [...board.selectedIds] : undefined,
      reference: ref ? { id: ref.id, selected: board.selectedIds.includes(ref.id) } : undefined,
    },
  }
}

// Both the object grammar and the general canvas editor can resolve
// selected-card renames. Offer a choice only for the exact same sole
// selection, never when the two readings picked different controls.
export function clarifySelectedTitle(board:Board, ask:WorkBinding, a:BoardEdit, b:BoardEdit, text:string, local:string){
  if (a.op!=='update'||b.op!=='update'||a.id!==b.id||board.selectedIds.length!==1||board.selectedIds[0]!==a.id||
      !isDeepStrictEqual(a.selection,board.selectedIds)||!isDeepStrictEqual(b.selection,board.selectedIds)||
      Object.keys(a.fields).length!==1||Object.keys(b.fields).length!==1||!a.fields.title||!b.fields.title||
      !LiteralQuestion.literals(a.fields.title,b.fields.title)) return
  throw new LiteralQuestion(ask, {field:'canvas.title',revision:board.revision,id:a.id},[text,local],[a.fields.title,b.fields.title])
}

// “月度汇总那块儿” can name a literal card or a card plus a
// classifier. Drop only the optional 儿 from the classifier when
// comparing readings. Never shorten a title to disambiguate a write.
function namedBlock(board: Board, intent: CanvasIntent | undefined): CanvasIntent | undefined {
  // A proposed size is a question even when it starts with 把. Preserve
  // the entire phrase for comparison and require an unambiguous name.
  if (intent?.op === 'set' && intent.preview && intent.subject.kind === 'name' &&
      intent.subject.labelWithRole && !intent.subject.side) {
    const explicit = namedAddress.exec(intent.subject.labelWithRole)
    if (explicit) {
      const [,intro,title,joining,role] = explicit
      const aliases = [intro! + title, title! + joining + role, intent.subject.labelWithRole].map(names)
      if (board.nodes.some(n => n.title && aliases.includes(names(n.title)))) throw Error(ambiguous)
      return { ...intent, subject: { ...intent.subject, name: title! } }
    }
  }
  if (intent?.op !== 'set' || intent.subject.kind !== 'name' ||
      intent.subject.side || intent.subject.selected || intent.subject.labelWithRole) return intent
  const match = /^([\p{L}\d]{2,30}?)([这那]一?块)儿?$/u.exec(intent.subject.name)
  if (!match || /^(?:这|那|第|刚才|刚刚|现在|之前|上次|当时|它|他|她)|选中|[左右上下]角/u.test(match[1]!)) return intent
  const name = match[1]!, label = name + match[2]!
  const titles = board.nodes.map(n => names(n.title ?? ''))
  const key = names(name), full = names(label) + '儿'
  if (!titles.includes(key)) return intent
  if (titles.some(t => t !== key && (t.startsWith(key) && full.startsWith(t) ||
      /^[把将]/u.test(t) && t.slice(1).startsWith(key) && full.startsWith(t.slice(1))))) throw Error(ambiguous)
  return { ...intent, subject: { kind: 'name', name, labelWithRole: label } }
}

export function resolveCanvas(
  board: Board,
  text: string,
  local: string | undefined,
  number: (raw: string) => number,
  previous?: Last,
  ask?: WorkBinding,
) {
  const primary = namedBlock(board, canvasIntent(text)),
    secondary = local ? namedBlock(board, canvasIntent(local)) : primary
  if (!primary && !secondary) return
  if (!primary || !secondary || primary.op !== secondary.op || primary.witnessOnly && secondary.witnessOnly) throw Error(conflict)
  const resolved = resolve(board, primary, number, previous)
  if (local) {
    const witness = resolve(board, secondary, number, previous)
    if (ask && primary.op==='rename' && secondary.op==='rename' && isDeepStrictEqual(primary.subject,secondary.subject) &&
        'step' in resolved && 'step' in witness)
      clarifySelectedTitle(board,ask,resolved.step,witness.step,text,local)
    // Equivalent numbers are permitted, implicit changes of field,
    // reference or direction are not, even when two cards have equal sizes.
    const normalize = ({witnessOnly: _witness, ...i}: CanvasIntent) =>
      i.op === 'delta' || i.op === 'set' ? { ...i, amount: number(i.amount) } : i
    if (!isDeepStrictEqual(normalize(primary), normalize(secondary)) || !isDeepStrictEqual(resolved, witness))
      throw Error(conflict)
  }
  return resolved
}
