import {
  interfaceFields,
  type InterfaceChange,
  type InterfaceSnapshot,
  type CategoryId,
} from '../../shared/command-interface'

import { listSelection, selectedPlan } from './list-selection'

// A guard is never an instruction. Parse the whole request into an effect,
// preconditions and exclusions, independently in each transcript. A label in
// a row, a query or a model response cannot figure in this permission.
type Protected = 'category' | 'search' | 'status' | 'type' | 'switch' | 'records' | 'others'
type Action = 'reset' | 'clear' | 'select'
type Envelope = {
  action: Action
  category?: CategoryId
  resident?: CategoryId
  only?: 'category' | 'search'
  keep: Protected[]
}
const categories = Object.entries(interfaceFields.category) as [CategoryId, string][]
const category = (name: string) => categories.find(([, label]) => name.toUpperCase() === label)?.[0]
const plain = (s: string) => s.normalize('NFKC').replace(/[\s,。!、]/gu, '')
const linker =
  /^(?:就行|就好|即可|请你?|麻烦你?|帮我|替我|给我|再|也|就|先|把|将|然后|同时|还要|另外|这次|现在|当前|这里|这些|那些|那|的|吧|啊|呀|哈|哦|呗){0,8}/u
const resetFields = '(?:筛选(?:条件|项)?|过滤(?:条件|项)?)'
const queryField = '(?:搜索(?:[框栏](?:[里中]的?(?:内容|文字|关键[词字]))?|词|内容|条件|关键[词字])?|关键[词字])'
const targets =
  '(?:' +
  resetFields +
  '(?:和|及|跟|与)?' +
  queryField +
  '|' +
  queryField +
  '(?:和|及|跟|与)?' +
  resetFields +
  '|' +
  queryField +
  ')'
const remove = '(?:清空|清掉|清除|清干净|重置|去掉)'
const clearing = new RegExp(
  '^(?:(' +
    targets +
    ')(?:都|全部|一起|全都)?(?:给我)?' +
    remove +
    '|' +
    remove +
    '(?:这些|当前|现在|所有|全部|的){0,3}(' +
    targets +
    '))',
  'u',
)
const showAll = /^(?:恢复|还原|切回|回到)(?:成|到|为)?(?:完整|全部|所有)(?:的)?任务(?:清单|列表)?/u
const pick =
  /^(?:(?:分类|类别|栏目|页签)(?:给我)?)?(?:切换?[到回成]|转到|换[成到回]|改[到成回]|选[到回择]|调[到回成]|设为)(插件|应用|技能|MCP)(?:这|那)?(?:[一1]?[个页栏]|分类|类别|页签|栏目){0,2}(?:下|里|中)?/iu
const stay =
  /^(?:继续|仍然|还)?(?:停在|留在|保持在|待在)(插件|应用|技能|MCP)(?:这|那)?(?:[一1]?[个页栏]|分类|类别|页签|栏目){0,2}(?:下|里|中)?/iu
const restrict =
  /^(?:只|仅|光)(?:切换?|换|改动?|调整|动|清空)(?:这[个项])?(分类|类别|页签|搜索框|搜索词|搜索内容|关键词)/u
const exclusions: Record<Protected, readonly string[]> = {
  category: ['分类', '页签', '页面', '地方', '栏目', '类别'],
  search: ['搜索词', '搜索框', '关键词', '搜索内容'],
  status: ['任务状态', '状态筛选'],
  type: ['任务类型', '类型筛选'],
  switch: ['开关', '开关状态', '启用状态', '插件开关', '任何开关', '实际开关'],
  records: ['任务本身', '任务内容', '实际任务', '任务数据', '原始任务', '任务设置'],
  others: ['其他条件', '其他筛选', '其他选项', '其余条件', '别的条件', '其它条件', '其他设置'],
}
const prohibitions = ['别', '不要', '不用']
const verbs = ['变动', '改动', '修改', '改变', '换', '切换', '动', '碰', '改']
const objects = Object.keys(exclusions) as Protected[]
const names = objects
  .flatMap((key) => exclusions[key].map((label) => ({ label, key })))
  .sort((a, b) => b.label.length - a.label.length)
const noun = '(' + names.map((n) => n.label).join('|') + ')'
const ban = '(?:' + prohibitions.join('|') + ')(?:' + verbs.join('|') + ')'
const preserve = new RegExp(
  '^(?:' +
    ban +
    '(?:当前的?|原来的?|现有的?)?' +
    noun +
    '|' +
    noun +
    '(?:都|先|也)?(?:' +
    ban +
    '|不动|不变|保持原样|保持不变|照旧))',
  'u',
)

export function listEnvelope(raw: string) {
  return parse(raw, false) ?? listSelection(raw)
}

function parse(raw: string, prefix: boolean): Envelope | undefined {
  if (!raw || raw.length > 96) return
  let text = plain(raw)
  const keep = new Set<Protected>()
  let action: Action | undefined
  let tab: CategoryId | undefined, resident: CategoryId | undefined, only: Envelope['only']
  let complete = false
  for (let n = 0; n < 7 && text; n++) {
    // Retain trailing conjunctions, which may introduce another action.
    if (/(?:前提|如果|过后|再|然后|还要|另外|同时|再把|帮我|给我|请|先|把|将|只要|也)$/u.test(text)) return
    text = text.replace(linker, '')
    if (!text) break
    const change = pick.exec(text),
      clear = clearing.exec(text),
      rest = showAll.exec(text)
    const current = stay.exec(text),
      limit = restrict.exec(text),
      protectedField = preserve.exec(text)
    const part = change ?? clear ?? rest ?? current ?? limit ?? protectedField
    if (!part) return
    text = text.slice(part[0].length)
    if (change || clear) {
      if (action) return
      if (change) {
        tab = category(change[1]!)
        if (!tab) return
        action = 'select'
      } else {
        action = /筛选|过滤/u.test(clear![0]) ? 'reset' : 'clear'
        if (action === 'clear' && /清干净|搜索[框栏][里中]/u.test(clear![0])) only = 'search'
      }
    } else if (rest) {
      if (complete) return
      complete = true
    } else if (current) {
      if (resident) return
      resident = category(current[1]!)
      if (!resident) return
      keep.add('category')
    } else if (limit) {
      if (only) return
      only = /^搜|关键/u.test(limit[1]!) ? 'search' : 'category'
      if (/清空/u.test(limit[0]) && only === 'category') return
    } else if (protectedField) {
      const id = names.find((n) => n.label === (protectedField[1] ?? protectedField[2]))?.key
      if (!id) return
      keep.add(id)
    }
  }
  if (text || !action || (!prefix && !only && !keep.size && !complete && action !== 'reset')) return
  if (complete && action !== 'reset') return
  if (only && action !== (only === 'search' ? 'clear' : 'select')) return
  if (
    (action === 'reset' && [...keep].some((k) => k !== 'records')) ||
    (action === 'select' && keep.has('category')) ||
    (action !== 'select' && keep.has('search'))
  )
    return
  if (action === 'select' && (keep.has('records') || keep.has('status') || keep.has('type'))) return
  if ((keep.has('switch') || keep.has('category')) && (keep.has('records') || keep.has('status') || keep.has('type')))
    return
  return { action, category: tab, resident, only, keep: [...keep].sort() }
}

// Only identify unfinished restrictions. No partial ever grants permission.
// Every prefix must be followed by a complete, independently parsed
// statement, including the protected target and its verb.
const edge = /^(.*?)(别|不要|不用|不)([^别不]{0,9})$/u
const restrictions = names.map((n) => n.label)
export function pendingListGuard(raw: string) {
  if (!raw || raw.length > 96) return
  const body = plain(raw)
  const m = edge.exec(body)
  // The complete action must belong to a list. A common verb such as
  // “改回” in an office edit cannot latch a list-specific guard.
  if (!m || (!parse(m[1]!, true) && !parse(m[1]! + '别动', true))) return
  const suffix = m[3]!
  if (!suffix) return body
  for (const verb of verbs) {
    if (verb.startsWith(suffix)) return body
    if (!suffix.startsWith(verb)) continue
    const word = suffix.slice(verb.length)
    if (restrictions.some((name) => name.startsWith(word))) return body
  }
}

export function finishesListGuard(short: string, long: string) {
  const prefix = pendingListGuard(short)
  return !!prefix && plain(long).startsWith(prefix) && !!listEnvelope(long)?.keep.length
}

const rejected = '没有确认同一组可改动和须保留的条件，已保留原列表'
export function envelopePlan(raw: string, local: string | undefined, view: InterfaceSnapshot) {
  const plan = listEnvelope(raw),
    peer = local ? listEnvelope(local) : plan
  if (!plan && !peer) return
  if (!plan || !peer || JSON.stringify(plan) !== JSON.stringify(peer) || view.busy) throw Error(rejected)
  if(plan.action==='scoped')return selectedPlan(plan,view)
  const { action, keep, resident, category: tab } = plan
  const plugins = view.surface === 'integrations',
    tasks = view.surface === 'scheduled'
  if (
    (!plugins && !tasks) ||
    (!plugins && (keep.includes('switch') || keep.includes('category'))) ||
    (!tasks && (keep.includes('records') || keep.includes('status') || keep.includes('type')))
  )
    throw Error(rejected)
  if (resident && (view.selected?.category !== resident || !view.fields.category?.includes(resident)))
    throw Error('当前分类和要求保留的分类不同，已保留原列表')
  const steps: InterfaceChange[] = []
  if (action === 'select') {
    if (!plugins || !tab || !view.fields.category?.includes(tab)) throw Error(rejected)
    // The integrations controller clears its input on a tab change. A
    // restricted effect must not silently accept a second change.
    if (view.facts.search !== '搜索框为空' && view.selected?.category !== tab)
      throw Error('切换分类会清空当前搜索词，请先确认是否清空')
    steps.push({ field: 'category', value: tab })
  } else {
    if (!view.fields.search) throw Error(rejected)
    if (action === 'reset') {
      if (!tasks || !view.fields.status?.includes('all') || !view.fields.type?.includes('all')) throw Error(rejected)
      steps.push({ field: 'status', value: 'all' }, { field: 'type', value: 'all' })
    }
    steps.push({ field: 'search', value: '' })
  }
  return { steps }
}
