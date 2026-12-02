import type { FactoryBoardItem } from './board'
import type { ConnectorEnd } from './board-connections'

export const prototypeComponents = {
  button: { label: '按钮', text: '按钮', width: 112, height: 38 },
  input: { label: '输入框', text: '请输入内容', width: 204, height: 38 },
  checkbox: { label: '复选框', text: '选项', width: 128, height: 32 }
} as const

export const prototypeShapeSizes = {
  frame: { width: 320, height: 220 }, rect: { width: 140, height: 84 }, text: { width: 180, height: 36 },
  ...prototypeComponents
}

type PrototypeKind = keyof typeof prototypeShapeSizes
type PrototypeItem = Extract<FactoryBoardItem, { kind: PrototypeKind }>
const geometryFields = ['x', 'y', 'width', 'height'] as const
type Geometry = Pick<FactoryBoardItem, typeof geometryFields[number]>
const editableFields = [...geometryFields, 'text', 'checked']
const batchLimit = 40
const removalLimit = 10
const pageSize = 40
const textLimit = 1000

function isPrototypeKind(kind: unknown): kind is PrototypeKind {
  return typeof kind === 'string' && Object.hasOwn(prototypeShapeSizes, kind)
}

function isPrototypeItem(item: FactoryBoardItem): item is PrototypeItem {
  return isPrototypeKind(item.kind)
}

function mapPort(point: ConnectorEnd) {
  const { x, y, anchor } = point
  return { x, y, ...(anchor && { anchor: { itemId: anchor.itemId, side: anchor.side, fraction: anchor.fraction } }) }
}

export function readPrototypePage(items: FactoryBoardItem[], offset: number, visible: Geometry) {
  if (!Number.isSafeInteger(offset) || offset < 0) throw Error('原型画板分页位置无效。')
  const page = items.slice(offset, offset + pageSize).map(item => {
    const { id, kind, x, y, width, height } = item
    const textPreview = 'text' in item ? {
      text: item.text.slice(0, 320), ...(item.text.length > 320 && { textTruncated: true })
    } : {}
    return {
      id, kind, x, y, width, height, editable: isPrototypeItem(item), ...textPreview,
      ...(item.kind === 'checkbox' && { checked: item.checked }),
      ...('asset' in item && { name: item.asset.name.slice(0, 160) }),
      ...(item.kind === 'connector' && { style: item.style, start: mapPort(item.start), end: mapPort(item.end) })
    }
  })
  const next = offset + page.length
  return { items: page, total: items.length, ...(next < items.length && { nextOffset: next }), visible }
}

function makePrototypeItem(kind: PrototypeKind, id: string, geometry: Geometry, text?: string, checked?: boolean): PrototypeItem {
  const base = { id, ...geometry }
  switch (kind) {
    case 'rect': return { ...base, kind }
    case 'frame': return { ...base, kind, text: text ?? '画框' }
    case 'text': return { ...base, kind, text: text ?? '文字' }
    case 'checkbox': return { ...base, kind, text: text ?? prototypeComponents[kind].text, checked: checked ?? false }
    default: return { ...base, kind, text: text ?? prototypeComponents[kind].text }
  }
}

export function applyPrototypeChanges(items: FactoryBoardItem[], changes: unknown, newId: () => string) {
  if (!Array.isArray(changes) || changes.length < 1 || changes.length > batchLimit) {
    throw Error(`原型画板的一批修改需要包含 1–${batchLimit} 项操作。`)
  }
  const existing = new Map(items.map(item => [item.id, item]))
  const added: PrototypeItem[] = []
  const changed = new Map<string, PrototypeItem | null>()
  let updated = 0, removed = 0
  for (const [index, value] of changes.entries()) {
    const invalid = (reason: string) => Error(`原型画板第 ${index + 1} 项操作${reason}。`)
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalid('格式无效')
    const edit = value as Record<string, unknown>
    const action = edit.action
    if (action !== 'add' && action !== 'update' && action !== 'remove') throw invalid('类型无效')
    const allowed = action === 'remove' ? ['action', 'id']
      : ['action', 'kind', ...(action === 'update' ? ['id'] : []), ...editableFields]
    if (Object.keys(edit).some(key => !allowed.includes(key))) throw invalid('包含不适用的字段')

    let target: PrototypeItem | undefined
    if (action !== 'add') {
      const id = edit.id
      if (typeof id !== 'string' || !id.length || id.length > 128) throw invalid('缺少有效的图层 ID')
      const item = existing.get(id)
      if (!item || !isPrototypeItem(item)) throw invalid('引用的图层不存在或不可编辑')
      if (changed.has(id)) throw invalid('重复引用同一图层')
      target = item
      if (action === 'remove') {
        if (++removed > removalLimit) throw invalid(`超过每批最多移除 ${removalLimit} 个图层的限制`)
        changed.set(id, null)
        continue
      }
      if (Object.hasOwn(edit, 'kind') && edit.kind !== target.kind) throw invalid('不能更改现有图层类型')
      if (!editableFields.some(key => Object.hasOwn(edit, key))) throw invalid('没有指定要修改的字段')
    }

    const kind = target?.kind ?? edit.kind
    if (!isPrototypeKind(kind)) throw invalid('引用了不支持的图层类型')
    const geometry: Partial<Geometry> = {}
    for (const key of geometryFields) {
      if (!Object.hasOwn(edit, key)) continue
      const number = edit[key]
      const coordinate = key === 'x' || key === 'y'
      if (typeof number !== 'number' || !Number.isFinite(number) ||
          number < (coordinate ? -1_000_000 : 1) || number > (coordinate ? 1_000_000 : 10_000)) {
        throw invalid(`的 ${key} 数值无效`)
      }
      geometry[key] = number
    }
    const text = edit.text, checked = edit.checked
    if (Object.hasOwn(edit, 'text') && (kind === 'rect' || typeof text !== 'string' || text.length > textLimit)) {
      throw invalid('的文字内容无效')
    }
    if (Object.hasOwn(edit, 'checked') && (kind !== 'checkbox' || typeof checked !== 'boolean')) {
      throw invalid('的勾选状态无效')
    }

    if (target) {
      const next = { ...target, ...geometry }
      if ('text' in next && typeof text === 'string') next.text = text
      if (next.kind === 'checkbox' && typeof checked === 'boolean') next.checked = checked
      changed.set(target.id, next)
      updated++
    } else {
      const { x, y } = geometry
      if (x === undefined || y === undefined) throw invalid('需要指定新增图层的坐标')
      const size = prototypeShapeSizes[kind]
      added.push(makePrototypeItem(kind, newId(), { x, y, width: geometry.width ?? size.width,
        height: geometry.height ?? size.height }, typeof text === 'string' ? text : undefined,
        typeof checked === 'boolean' ? checked : undefined))
    }
  }
  const next = items.flatMap(item => {
    const change = changed.get(item.id)
    return change === null ? [] : [change ?? item]
  }).concat(added)
  return { next, created: added.map(item => item.id), updated, removed }
}
