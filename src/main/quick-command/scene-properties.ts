import { layoutTransition,verifyConditions,type Condition } from './scene-condition'
import type { InterfaceSnapshot } from '../../shared/command-interface'
import type { ClientControl } from '../../shared/command-navigation'
import {splitConstraint,politeStart,type Property} from './scene-constraints'
import { isolatedOrder } from './interface-shell'
import { pagePanels, requestedCollapse } from './interface-series'
import {sameLabel} from './interface-sounds'

type Scheme = NonNullable<InterfaceSnapshot['appearance']>
const colors = new Map<string, Scheme>([
  ['深色', 'dark'],
  ['暗色', 'dark'],
  ['浅色', 'light'],
  ['亮色', 'light'],
])
const spoken = (raw: string) => raw.normalize('NFKC').replace(/[\s,。!]/gu, '')
// A theme is global. A color alone may belong to the active slide,
// sheet or canvas. Require the full utterance to bind the client role.
export function appearanceRequest(raw: string) {
  if (raw.length > 64 || !/主题|模式|客户端|界面|外观/u.test(raw)) return
  const parsed = splitConstraint(
    raw.replace(
      /[,，]?(?:只|就)(?:改|动|调整?|换)(?:一下)?(?:界面|客户端)?(?:主题|外观)(?:就行|就好|即可)?[。！!]?$/u,
      '',
    ),
  )
  const locked = parsed ? preserve(parsed.keep, ['appearance']) : undefined
  if (parsed && !locked) return
  const text = spoken(parsed?.body ?? raw)
    .replace(/(主题|外观)从(深色|暗色|浅色|亮色)/u, '$2$1')
    .replace(/^(?:请你?|帮我|给我|麻烦你?|先|把|将|现在|这个|当前的?){0,7}/u, '')
    .replace(/(?:一下|就行|就好|吧|呗|哈|呀|啊|哦|[被背]$){1,2}$/u, '')
  const target =
    /^(客户端|界面|奥德赛|页面)?的?(深色|暗色|浅色|亮色)?(主题|外观|模式)?(?:给我|帮我)?(?:切换?|改|换|调|设(?:置)?)(?:到|成|为|回)(深色|暗色|浅色|亮色)的?(主题|外观|模式)?$/u.exec(
      text,
    )
  if (!target || !(target[1] || target[3] || target[5])) return
  const from = colors.get(target[2] ?? ''),
    to = colors.get(target[4]!)!
  if (from === to || (target[1]==='页面' && !locked)) return
  return { from, to,locked }
}

type Edge = 'left' | 'right' | 'bottom'
type Setting = Extract<ClientControl, { kind: 'panel' | 'tab' | 'order' }>
type Resident = Extract<Setting, {kind:'tab'}>['tab']
type Program = { scope?:string; required?:Condition; actions: Setting[]; keep: Edge[]; from?: Resident; retain?: Resident[];locked?:Locks;source?:{field:Edge|'recent';value:boolean} }
const panes = {
  left: ['左侧', '左边', '左手边', '左栏'],
  right: ['右侧', '右边', '右手边', '右栏', '右屏'],
  bottom: ['底部', '底下', '下方', '下面', '下边'],
} as const
const resident = { 知识库: 'knowledge', 工作: 'work', 对话: 'work', 文件: 'files' } as const
const join = /^(?:先|一起|再|把|将|同时|还有|顺便|然后|接着|并且|也|帮我|请你?|给我|麻烦你?|替我){0,5}/u
const end = /(?:就好|就行|吧|呗|哈|啊|一下|呀|哦){1,3}$/u
const apply = /^(展开|打开|显示|收起来|收起|折叠|隐藏|关闭|合上|收回去)/u
const steady = /^(?:先|就|暂时|继续){0,3}(?:别动|不动|不变|照旧|保持原样|保持不变|不要动|不用动)/u
function edge(text: string) {
  for (const side of Object.keys(panes) as Edge[]) {
    const alias = panes[side].find((k) => text.startsWith(k))
    if (!alias) continue
    const head = text.slice(alias.length).replace(/^(?:的|这|那|一|个|块|儿){0,4}/u, '')
    const role = side==='bottom'&&head.startsWith('控制栏')?'控制栏':
      /^(侧边栏|侧栏|侧屏|边栏|面板|抽屉|栏|屏)/u.exec(head)?.[0]
    // Speech sometimes joins a demonstrative and its noun. Phonetic
    // matching is confined to this slot after a literal edge. Verbs,
    // constraints and sides must still parse word for word.
    const pair = !role && ['那栏', '这栏', '面板'].some((label) => sameLabel(head.slice(0, 2), label))
    return { side, rest: head.slice(role?.length ?? (pair ? 2 : sameLabel(head.slice(0, 1), '栏') ? 1 : 0)) }
  }
}

// These are properties of their parent panel. Separate the observed
// source, the desired value and any invariants before considering a click.
function panelProperties(text:string): Program | undefined {
  const body=text.replace(join,'')
  const lead=apply.exec(body)?.[0]
  const parent=edge(body.slice(lead?.length??0))
  if(!parent)return
  let rest=parent.rest.replace(/^(?:给我|帮我|的|先|设置?为|设置?成|调成|改成|保持){0,4}/u,'')
  if(parent.side==='right'&&!lead){
    const transition=/^(?:从|把|将)?(?:当前|原来|现在)?(?:打开|选中|显示|所在)?的?(工作|对话|文件|知识库)(?:这个|那个)?(?:页签|标签页|选项卡|页)?(?:切换?|转|换|改|跳)(?:成|到|回|为)(工作|对话|文件|知识库)(?:这|那)?(?:一?个)?(?:页签|标签页|选项卡|页)?$/u.exec(rest)
    if(transition){
      const [from,tab]=[transition[1],transition[2]].map(n=>resident[n as keyof typeof resident])
      if(!from||!tab||from===tab)return
      return {actions:[{kind:'tab',tab}],keep:[],from}
    }
  }
  const verb=lead??apply.exec(rest)?.[0]
  if(!verb||!/^(展开|打开|显示)$/u.test(verb))return
  if(!lead)rest=rest.slice(verb.length)
  rest=rest.replace(join,'')
  const show:Setting={kind:'panel',panel:parent.side,open:true}
  if(parent.side==='left'){
    const order=/^(?:让|把|将)?(?:会话|项目)?(?:列表)?(?:的)?(?:显示方式|排列方式|顺序)?(?:按|按照|显示|切到|切换到|改成|改为|用)(?:按|按照)?(最近使用|时间|工作区|目录)(?:时间)?(?:的|来)?(?:排序|排列|显示|分组|项目|会话|列表|视图){0,2}$/u.exec(rest)
    if(order&&!/最近使用分组|时间分组/u.test(rest))return {actions:[show,{kind:'order',recent:/最近|时间/u.test(order[1]!)}],keep:[]}
  }
  if(parent.side==='right'){
    const retain=/^(?:保留|留着|留下|把|让)?((?:工作|对话|文件|知识库)(?:(?:、|和|跟|以及|与)?(?:工作|对话|文件|知识库)){0,2})(?:这[一两三1-3]个)?(?:页签|标签页|选项卡)(?:也|都|全|继续){0,2}(?:留着|保留|留下|保持打开|不要关|别关|别动|不动)$/u.exec(rest)
    if(retain){
      const tabs=retain[1]!.match(/工作|对话|文件|知识库/gu)!.map(n=>resident[n as keyof typeof resident])
      if(tabs.length===new Set(tabs).size)return {actions:[show],keep:[],retain:tabs}
    }
  }
}

type ShellField = Edge | 'appearance' | 'recent' | 'tab' | 'tabs'
type Locks = { compare: ShellField[]; required: ShellField[] }
const fields: ShellField[] = ['left', 'right', 'bottom', 'appearance', 'recent', 'tab', 'tabs']

// Only complete assignments with explicit targets can carry restrictions.
// Expanding "other" here binds it to the visible shell, never document data.
function preserve(keep: Property[], touched: ShellField[]): Locks | undefined {
  const locked = new Set<ShellField>()
  const required: ShellField[] = []
  for (const p of keep) {
    if (p === 'other') {
      for (const k of fields) if (!touched.includes(k)) locked.add(k)
      continue
    }
    const field = fields.find(k => k === p)
    if (!field) return
    required.push(field)
    const all: ShellField[] =
      p === 'left' ? ['left', 'recent'] : p === 'right' ? ['right', 'tabs', 'tab'] : [field]
    if (all.some((k) => touched.includes(k))) return
    for (const k of all) locked.add(k)
  }
  return { compare: [...locked].sort(), required }
}

export function preserveSnapshot(view: InterfaceSnapshot, locked?: Locks) {
  if (!locked?.compare.length) return
  // Hidden lists expose no active tab/order. For "everything else" compare
  // presence as well as values. A named role must itself be observable.
  const values = (v: InterfaceSnapshot) =>
    locked.compare.map((k) => {
      const value = k === 'appearance' ? v.appearance : v.shell?.[k]
      if (v.surface !== view.surface || (value === undefined && locked.required.includes(k)))
        throw Error('无法核实要保留的界面状态，已停止')
      return value
    })
  const before = JSON.stringify(values(view))
  return (next: InterfaceSnapshot) => {
    if (before !== JSON.stringify(values(next))) throw Error('要保留的界面状态已变化，已停止后续操作')
  }
}

function guardedLayout(raw: string): Program | undefined {
  // A stated origin is itself a precondition, even when no other
  // property was mentioned. Ordinary commands use the standard parser.
  const parsed = splitConstraint(raw)
  if (!parsed && (!raw.includes('从') || raw.length > 90)) return
  const body = (parsed?.body ?? spoken(raw).replace(end, '')).replace(politeStart, '')
  const subject = edge(body)
  const setting = (action: Setting, touched: ShellField[], source?: Program['source']) => {
    if (!parsed && !source) return
    const locked = preserve(parsed?.keep ?? [], touched)
    if (locked) return { actions: [action], keep: [], locked, source }
  }
  const orderOnly = isolatedOrder(raw)
  if (orderOnly && parsed?.keep.length === 1 && parsed.keep[0] === 'other') return setting(orderOnly, ['recent'])
  if (subject) {
    const { side, rest } = subject
    const visibility =
      /^(?:(?:(?:从)?(收起|展开|折叠|打开|隐藏|关闭)(?:状态)?)?(?:切换?|改|调整?|换|设置?)(?:到|成|为|回))?(展开|打开|显示|收起|折叠|隐藏|关闭)$/u.exec(
        rest,
      )
    if (visibility) {
      const opened = (s: string) => /展开|打开|显示/u.test(s)
      const open = opened(visibility[2]!)
      const from = visibility[1] === undefined ? undefined : opened(visibility[1])
      if (from === open) return
      return setting(
        { kind: 'panel', panel: side, open },
        [side],
        from === undefined ? undefined : { field: side, value: from },
      )
    }
    if (side === 'left') {
      const order =
        /^(?:会话|项目)?(?:列表)?的?(?:显示方式|排列方式|顺序|排序)?(?:(?:从)?(?:按)?(最近使用|工作区|目录|时间)(?:显示|分组|排列|排序)?)?(?:切换?|换|调(?:整)?|改|设(?:置)?)(?:成|到|为|回)(?:按(?:照)?)?(最近使用|工作区|目录|时间)(?:来)?(?:显示|分组|排序|排列|视图)?$/u.exec(
          rest,
        )
      if (order && !/(?:时间|最近使用)分组/u.test(rest)) {
        const recent = /最近|时间/u.test(order[2]!)
        const from = order[1] === undefined ? undefined : /最近|时间/u.test(order[1])
        if (from === recent) return
        return setting(
          { kind: 'order', recent },
          ['recent'],
          from === undefined ? undefined : { field: 'recent', value: from },
        )
      }
    }
  }
  // A qualified resident page is a right-panel tab. A bare app name
  // still belongs to navigation and must not become a tab assignment.
  const residentPage = /^(?:切换?|换|转|跳)(?:去|到|回)(工作|对话|知识库|文件)(?:页签|标签页|选项卡|页)$/u.exec(body)
  if (residentPage && parsed)
    return setting({ kind: 'tab', tab: resident[residentPage[1] as keyof typeof resident] }, ['right', 'tab'])
  const target =
    /^(?:(?:切换?|换|转|跳)(?:到|回|成)右[侧边](?:栏|屏|面板)?的?|右[侧边](?:栏|屏|面板)?(?:切换?|换|转|跳)(?:到|回|成))(工作|对话|知识库|文件)(?:标签页?|页签|选项卡)$/u.exec(
      body,
    )
  if (target) return setting({ kind: 'tab', tab: resident[target[1] as keyof typeof resident] }, ['right', 'tab'])
}

// Parse effects as assignments to independent properties. No unknown
// words, unnamed negations or repeated subjects are dropped. A resident
// tab also owns the right edge, so it cannot satisfy "keep right".
export function layoutProgram(raw: string): Program | undefined {
  const close=requestedCollapse(raw)
  if(close)return {actions:[close],keep:[]}
  const scoped=pagePanels(raw)
  if(scoped)return scoped
  const transition=layoutTransition(raw)
  if(transition)return transition
  if (/[左右底下]/u.test(raw)) {
    const guarded = guardedLayout(raw)
    if (guarded) return guarded
  }
  if (
    raw.length > 100 ||
    !/[左右底下]/u.test(raw) ||
    !/(?:别动|不动|不变|照旧|保持|不要动|不用动|文件|知识库|工作|对话|最近使用|时间|目录)/u.test(raw)
  )
    return
  let rest = spoken(raw).replace(end, '')
  const properties=panelProperties(rest)
  if(properties)return properties
  const actions: Setting[] = [],
    keep: Edge[] = [],
    used = new Set<Edge>()
  while (rest && used.size < 3) {
    const body = rest.replace(join, '')
    const prefix = apply.exec(body)?.[0]
    const subject = edge(body.slice(prefix?.length ?? 0))
    if (!subject || used.has(subject.side)) return
    const { side } = subject
    used.add(side)
    rest = subject.rest
    if (!prefix) {
      const guard = steady.exec(rest)?.[0]
      if (guard) {
        keep.push(side)
        rest = rest.slice(guard.length)
        continue
      }
      rest = rest.replace(/^(?:给我|给|再|也|先|帮我|替我){0,4}/u, '')
      if (side === 'right') {
        const tab =
          /^(?:切换?|换|调|转)(?:到|回|成|为)(知识库|文件|工作|对话)(?:这|那)?(?:一?个)?(?:页签|标签页|页)?/u.exec(rest)
        if (tab) {
          actions.push({ kind: 'tab', tab: resident[tab[1] as keyof typeof resident] })
          rest = rest.slice(tab[0].length)
          continue
        }
      }
    }
    const verb = prefix ?? apply.exec(rest)?.[0]
    if (!verb) return
    if (!prefix) rest = rest.slice(verb.length)
    actions.push({ kind: 'panel', panel: side, open: /^(展开|打开|显示)$/u.test(verb) })
  }
  if (rest || used.size < 2 || !actions.length) return
  return { actions, keep }
}

// Only hold a pending restriction after a separate, complete assignment.
// Completion is checked again against the full local final before upload.
export function pendingLayoutGuard(text: string) {
  const boundary = /(?:别|不|不要|不用|保持|保持原|保持不|照)$/u.exec(text)
  if (!boundary) return false
  const trial = text.slice(0, boundary.index) + '别动'
  return !!layoutProgram(trial)?.keep.length
}

export function watchLayout(raw: string, local: string | undefined, view: InterfaceSnapshot) {
  const a = layoutProgram(raw),
    b = local ? layoutProgram(local) : a
  if (!a && !b) return
  if (!a || !b || JSON.stringify(a) !== JSON.stringify(b)) throw Error('未确认要保留的面板或操作，未调整布局')
  if(a.scope && (!local || a.scope!==view.surface || view.busy))throw Error('请先切换到指定的页面，再调整面板')
  if(a.source && view.shell?.[a.source.field]!==a.source.value)throw Error('当前界面和起点不一致，未切换')
  const required=a.required
  const reconfirm=(next:InterfaceSnapshot)=>{
    if(a.scope && (next.surface!==a.scope || next.busy))throw Error('页面已变化，已停止调整面板')
    if(!required)return
    if(view.surface!==next.surface||a.actions.some(act=>act.kind==='tab'&&!next.shell?.tabs?.includes(act.tab)))throw Error('没能确认同一页面和目标页签，已停止调整')
    verifyConditions(required,next)
  }
  reconfirm(view)
  const check=preserveSnapshot(view,a.locked)
  const values = (v: InterfaceSnapshot) =>
    a.keep.map((key) => {
      if (v.surface !== view.surface || v.shell?.[key] === undefined)
        throw Error('无法核实要保留的面板，已停止调整布局')
      const shell = v.shell
      return key === 'right'
        ? [shell.right, shell.tab, v.facts.tabs]
        : key === 'left'
          ? [shell.left, shell.recent]
          : [shell.bottom]
    })
  for (const act of a.actions) {
    const subject = act.kind === 'tab' ? 'right' : act.kind==='order'?'left':act.panel
    if (view.shell?.[subject] === undefined) throw Error('没有看到所有要调整的面板，已停止操作')
  }
  if (a.from && (view.shell?.right !== true || view.shell?.tab !== a.from)) throw Error('当前页签和起点不一致，未切换')
  const tabsPresent = (v: InterfaceSnapshot) => a.retain?.every((tab) => v.shell?.tabs?.includes(tab))
  if (a.retain && !tabsPresent(view)) throw Error('没看到全部要保留的页签，未切换')
  const before = JSON.stringify(values(view))
  return {
    reconfirm:required||a.scope?reconfirm:undefined,
    steps: a.actions.map((go) => ({ go })),
    facts:a.retain?['tabs' as const]:[],
    verify(v: InterfaceSnapshot) {
      if(a.scope)reconfirm(v)
      check?.(v)
      if(a.retain&&!tabsPresent(v))throw Error('未能确认所有页签仍打开，已停止调整')
      if (JSON.stringify(values(v)) !== before) throw Error('要保留的面板已发生变化，已停止后续操作')
    },
  }
}
