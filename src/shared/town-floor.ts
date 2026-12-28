// Coordinates are relative cells in the ground floor. The desk/library,
// entrance and resident must remain usable at every house level.
export const columns = 16,
  rows = 12,
  maxPieces = 40,
  caseSize = 6
export const furnishings = {
  cabinet: ['荣誉陈列柜', 6, 2],
  sofa: ['三人沙发', 6, 2],
  table: ['圆茶几', 2, 2],
  seat: ['单人椅', 2, 2],
  sideboard: ['矮柜', 4, 1],
  dining: ['小餐桌', 4, 3],
  bed: ['双人床', 4, 5],
  fig: ['琴叶榕', 2, 2],
  lamp: ['落地灯', 1, 1],
  desk: ['工作台', 4, 3],
  books: ['置物架', 3, 1],
  kitchen: ['料理台', 5, 2],
  wall: ['实体墙', 4, 1],
  panel: ['短墙', 2, 1],
  lattice: ['木格栅', 3, 1],
  glass: ['玻璃隔断', 4, 1],
  door: ['门洞墙', 4, 1],
  piano: ['立式钢琴', 4, 3],
  vinyl: ['唱片柜', 3, 2],
  easel: ['画架', 3, 2],
  bust: ['石膏像', 2, 2],
  bench: ['长工作桌', 6, 3],
  files: ['档案柜', 3, 1],
} as const
export type Furnishing = keyof typeof furnishings
export const kits: Record<string, readonly Furnishing[]> = {
  concert: ['piano', 'vinyl'],
  atelier: ['easel', 'bust'],
  office: ['bench', 'files'],
}
export const kitOf = (kind: Furnishing) => Object.keys(kits).find((s) => kits[s]!.includes(kind))
export type Piece = { kind: Furnishing; x: number; y: number; turn: number }
export type Honor = { title: string; period: string; kind: 'cup' | 'certificate' | 'medal'; note: string }
export type Award = Honor & { id: string }
export type Exhibit =
  | { slot: number; grant: string; personal?: never }
  | { slot: number; personal: Honor; grant?: never }
export type FloorPlan = { pieces: Piece[]; display: Exhibit[] }

export function footprint(p: Piece) {
  const [, w, h] = furnishings[p.kind]
  return p.turn % 2 ? { w: h, h: w } : { w, h }
}
export function reservedCell(x: number, y: number) {
  return x < 8 && y < 6 ? '书房' : x >= 7 && x < 9 && y >= 8 ? '入口' : ''
}
export function fits(piece: Piece, others: Piece[], except = -1) {
  const { x, y, kind, turn } = piece
  if (![x, y, turn].every(Number.isSafeInteger) || x < 0 || y < 0 || turn < 0 || turn > 3) return false
  const { w, h } = footprint(piece)
  if (x + w > columns || y + h > rows || (x < 8 && y < 6) || (x < 9 && x + w > 7 && y + h > 8)) return false
  return others.every((p, i) => {
    if (i === except) return true
    if (kind === 'cabinet' && p.kind === kind) return false
    const size = footprint(p)
    return p.x >= x + w || p.y >= y + h || x >= p.x + size.w || y >= p.y + size.h
  })
}
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const oneLine = (v: unknown, n: number): v is string =>
  typeof v === 'string' && v.length <= n && !/[\u0000-\u001f\u007f<>\u202a-\u202e\u2066-\u2069]/u.test(v)
const grantId = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f-]{36}$/.test(v)
export function readHonor(value: unknown): Honor | undefined {
  if (!record(value)) return
  const { title, kind, period, note } = value
  if (
    !oneLine(title, 40) ||
    !title.trim() ||
    !oneLine(note, 120) ||
    typeof period !== 'string' ||
    !/^(?:19|20)\d\d(?:-(?:0[1-9]|1[0-2]))?$/.test(period) ||
    (kind !== 'cup' && kind !== 'certificate' && kind !== 'medal')
  )
    return
  return { title: title.trim(), kind, period, note: note.trim() }
}
export function readAwards(value: unknown): Award[] | undefined {
  if (!Array.isArray(value) || value.length > 256) return
  const out: Award[] = []
  for (const item of value) {
    const award = readHonor(item)
    if (!award || !grantId(item.id) || out.some((a) => a.id === item.id)) return
    out.push({ ...award, id: item.id })
  }
  return out
}
export function readFloor(value: unknown): FloorPlan | undefined {
  if (!record(value) || Object.keys(value).length !== 2) return
  const { pieces, display } = value
  if (!Array.isArray(pieces) || pieces.length > maxPieces || !Array.isArray(display) || display.length > caseSize)
    return
  const plan: FloorPlan = { pieces: [], display: [] }
  for (const piece of pieces) {
    if (
      !piece ||
      typeof piece.kind !== 'string' ||
      !Object.hasOwn(furnishings, piece.kind) ||
      Object.keys(piece).length !== 4
    )
      return
    const { kind, x, y, turn } = piece
    const p = { kind, x, y, turn }
    if (!fits(p, plan.pieces)) return
    plan.pieces.push(p)
  }
  if (display.length && !pieces.some((p) => p.kind === 'cabinet')) return
  for (const pin of display) {
    if (
      !pin ||
      Object.keys(pin).length !== 2 ||
      !Number.isInteger(pin.slot) ||
      pin.slot < 0 ||
      pin.slot >= caseSize ||
      plan.display.some((e) => e.slot === pin.slot)
    )
      return
    const { slot, grant } = pin
    if (grant !== undefined) {
      if (!grantId(grant) || plan.display.some((e) => e.grant === grant)) return
      plan.display.push({ slot, grant })
    } else {
      const personal = readHonor(pin.personal)
      if (!personal || Object.keys(pin.personal).length !== 4) return
      plan.display.push({ slot, personal })
    }
  }
  return plan
}
export function exhibitHonor(pin: Exhibit, awards?: readonly Award[]) {
  return pin.personal ?? awards?.find((a) => a.id === pin.grant)
}

export const layouts = ['会客厅', '一室一厅', '开放办公', '清空布置'] as const
// Membership permission is outside the resident's editable layout. Hiding
// a wall never changes the placement of any other furniture.
export function withoutHonorWall(plan: FloorPlan): FloorPlan {
  return { pieces: plan.pieces.filter((p) => p.kind !== 'cabinet'), display: [] }
}
export function starterFloor(index = 0, honorWall = false): FloorPlan {
  const piece = (kind: Furnishing, x: number, y: number, turn = 0) => ({ kind, x, y, turn })
  const cabinet = piece('cabinet', 9, 0)
  const pieces =
    index === 0
      ? [
          cabinet,
          piece('lattice', 8, 0, 1),
          piece('fig', 14, 2),
          piece('desk', 9, 3),
          piece('lamp', 15, 0),
          piece('sofa', 0, 6),
          piece('table', 2, 9),
          piece('seat', 5, 9, 3),
          piece('lamp', 0, 9),
          piece('dining', 11, 8),
          piece('sideboard', 12, 11, 2),
        ]
      : index === 1
        ? [
            piece('bed', 12, 0),
            piece('panel', 11, 0, 1),
            piece('lattice', 11, 2, 1),
            piece('wall', 12, 5),
            piece('fig', 8, 0),
            piece('seat', 8, 3),
            piece('sofa', 0, 6),
            piece('table', 2, 9),
            piece('lamp', 6, 6),
            piece('cabinet', 10, 6),
            piece('seat', 12, 9, 2),
          ]
        : index === 2
          ? [
              cabinet,
              piece('glass', 3, 6),
              piece('door', 7, 6),
              piece('panel', 11, 6),
              piece('desk', 8, 2),
              piece('desk', 12, 2),
              piece('fig', 0, 6),
              piece('dining', 1, 8),
              piece('sofa', 14, 6, 3),
              piece('table', 11, 8),
              piece('seat', 9, 8, 1),
              piece('lamp', 13, 6),
            ]
          : []
  return { pieces: honorWall ? pieces : pieces.filter((p) => p.kind !== 'cabinet'), display: [] }
}
