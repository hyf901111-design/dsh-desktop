import type {ControlLookup,GuideSlot,GuideReference} from './command-guide'

// Only trusted Odyssey controls have handles here. Never accept a selector,
// event name, URL or arbitrary DOM command from a transcript or a model.
export const interfaceFields = {
  status: { all:'全部', enabled:'已开启', paused:'已暂停', completed:'已完成' },
  type: { all:'全部类型', global:'全局任务', component:'组件任务' },
  category: { plugins:'插件', apps:'应用', mcp:'MCP', skills:'技能' },
  library: { files:'文件资料', memory:'经验记忆' }
} as const
export type InterfaceField = keyof typeof interfaceFields
export type InterfaceChange = { field: 'search'; value: string; matchedNames?:number } | {
  [K in InterfaceField]: { field: K; value: keyof typeof interfaceFields[K] } & (K extends 'category' ? { rememberSearch?: true } : {})
}[InterfaceField]

// A read is rendered from these facts locally. Their values, including any
// visible titles, are never instructions for the planner.
export const interfaceFacts = {
  page:'当前应用及页面', left:'左侧栏开合', right:'右侧屏开合', bottom:'底部面板开合',
  order:'会话显示方式', tab:'当前右侧页签', tabs:'已打开的右侧页签',
  filters:'当前分类及筛选条件', choices:'可选分类和各分类总数',
  count:'当前结果数量', breakdown:'当前结果按状态统计', names:'当前结果名称',
  search:'搜索框是否有关键词', theme:'客户端主题'
} as const
export type InterfaceFact = keyof typeof interfaceFacts
export type InterfaceAttribute = Exclude<keyof typeof interfaceFields.status | keyof typeof interfaceFields.type, 'all'> | 'on' | 'off'
export type InterfaceList = {
  count:number
  names:string[]
  // Aligned with names including any untitled rows, not inferred by title.
  attributes?: InterfaceAttribute[][]
}
export type CategoryId = keyof typeof interfaceFields.category
export type CategoryPreview = { id:CategoryId; results:InterfaceList; enabled:number }
// Only fixed UI enumeration IDs. No search strings, row names or DOM handles.
export type ControlSelection = { field:InterfaceField; selected:string; options:string[] }
export type NameMatch={count:number; visible:boolean; attributes?:InterfaceAttribute[]}
export type NameProjection={exact?: NameMatch;visibleExact?:number;total:number;count:number;names:string[];equivalent:boolean;hasQuery:boolean}
export type RowHint = {index:number;operation:'resume'|'pause'|'on'|'off'}
// A closed read on the loaded collection, distinct from an action on
// the current filtered rows. No record handles are returned.
export type InventoryQuery =
  | { kind: 'task'; name: string }
  | { kind: 'tool'; category: CategoryId; name: string }
  | { kind: 'counts'; categories: CategoryId[] }
  | { kind: 'uniqueTool'; name: string }
  | { kind: 'matchingTools'; name: string; enabled?: boolean }
  | { kind: 'members'; category: CategoryId; enabled: boolean }
export type InventoryResult =
  | { matchesByTab: { category: CategoryId; count: number; names: string[] }[] }
  | { matches: number; attributes?: InterfaceAttribute[]; category?: CategoryId }
  | { category: CategoryId; enabled: boolean; total: number; names: string[] }
  | { counts: { category: CategoryId; total: number; enabled: number }[] }
export type InterfaceSnapshot = {
  inventory?:InventoryResult
  matches?: GuideSlot[]
  indicatedRow?:RowHint
  matchedNames?:NameProjection
  token: string
  // List identity for conversational context only. Never a write token.
  listRevision?:string
  // Only returned on a request to locate or explain a control.
  targets?: GuideSlot[]
  referent?:number
  indicated?: GuideSlot
  control?:ControlSelection
  surface: string
  busy?: boolean
  appearance?: 'dark' | 'light'
  shell?: {
    left?: boolean
    right?: boolean
    bottom?: boolean
    recent?: boolean
    tab?: 'work' | 'files' | 'knowledge' | 'other'
    tabs?: ('work' | 'files' | 'knowledge' | 'other')[]
  }
  facts: Partial<Record<InterfaceFact, string>>
  groups?: Record<string, InterfaceList>
  // One named, already loaded category only. This is not a control.
  categoryPreview?: CategoryPreview
  taskTotals?: Readonly<Record<string, number>>
  // Only the explicitly requested group on the mounted task list.
  taskPreview?: { key: string; results: InterfaceList }
  usageVisible?: true
  fiveHourHint?: string
  // Only an explicit query can request the two visible, rounded meter readings.
  usage?: Readonly<Record<'fiveHour' | 'week', string>>
  // Present only for an attached, trusted list. Never includes search text.
  retainedSearchTabs?: CategoryId[]
  searchMatches?: boolean
  // Stable selection IDs only. Never expose the contents of the search input.
  selected?: Partial<Record<InterfaceField, string>>
  fields: Partial<Record<InterfaceField | 'search', readonly string[]>>
}
export type InterfaceRequest = { resolveControl?:ControlLookup; readInventory?:InventoryQuery; indicateRow?:RowHint; appearance?:'dark'|'light'; matchSearch?: string; readName?:string; describeName?:true; requirePoint?:GuideReference; readTargets?:true;reference?:GuideReference;indicate?:number;token?:string; change?:InterfaceChange; readCategory?:CategoryId; readUsage?:true; readTaskGroup?:string }
export type InterfaceProbe = (request:InterfaceRequest,signal:AbortSignal)=>Promise<InterfaceSnapshot>

export function safeInterfaceQuery(value:unknown):value is string {
  return typeof value==='string' && value.length<=80 && !/[\p{C}<>]|密码|验证码|私钥|密钥|令牌|身份证|银行卡|password|secret|api[ _-]?key/iu.test(value)
}
