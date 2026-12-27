import { clientCommands, type ClientControl } from '../../shared/command-navigation'
import type { InterfaceSnapshot } from '../../shared/command-interface'
import { adjacentLabel, sameLabel } from './interface-sounds'
import { splitReadback } from './interface-clauses'
import { isolatedOrder, panelLocation, shellChanges } from './interface-shell'

type Control = Extract<ClientControl, { kind: 'panel' | 'order' | 'tab' }>
const shellControl = (value: unknown): value is Control =>
  !!value &&
  typeof value === 'object' &&
  'kind' in value &&
  (value.kind === 'panel' || value.kind === 'order' || value.kind === 'tab')

// A visibility verb can also belong to a layout name ("分组显示").
// Parse the whole property assignment before treating 显示 as expansion.
// The sidebar owns only the recency and workspace views. A calendar,
// spreadsheet or arbitrary group-by field must never inherit this target.
function sessionOrder(raw: string): Control | undefined {
  const words = raw
    .replace(/^(?:麻烦你?|请你?|先|再|帮我|给我|把|将|现在){0,6}/u, '')
    .replace(/^(左[边侧]边?栏的?)(..)(?=(?:列表)?(?:排列|排序|显示|分组|展示))/u, (all, edge, role) =>
      sameLabel(role, '会话') ? edge + '会话' : all,
    )
  const verb = '(?:改|切换?|调整?|换|设(?:置)?)(?:成|回|为|到)?'
  const scope = '(?:左[侧边](?:边?栏)?(?:的)?(?:会话(?:列表)?|列表)?|侧边栏(?:的会话)?|会话(?:栏|列表)?)'
  const grouped = words.match(
    new RegExp(
      '^' + scope + '(?:的)?(?:按|按照|照)(工作区|目录|时间|最近(?:使用)?)(?:来|进行)?(?:分组|展示|显示|排[列序]?)$',
      'u',
    ),
  )
  if (grouped) {
    const recent = /时间|最近/u.test(grouped[1]!)
    if (recent && words.endsWith('分组')) return
    return { kind: 'order', recent }
  }
  const assignment = words.match(
    new RegExp(
      '^(?:' +
        scope +
        '(?:的)?(?:(?:显示|展示|排列|排序|分组)(?:方式|模式)?|模式)?' +
        verb +
        '|' +
        verb +
        scope +
        '(?:到|为|成)?)(.+)$',
      'u',
    ),
  )
  if (!assignment) return
  const mode = assignment[1]!.replace(/(?:的)?(?:模式|视图|方式)$/u, '')
  if (
    /^(?:按(?:照)?)?(?:工作区?|目录|项目)?分组(?:显示|排列|展示)?$|^(?:按(?:照)?)?(?:工作区|目录)(?:显示|排列|展示)?$/u.test(
      mode,
    )
  )
    return { kind: 'order', recent: false }
  if (/^(?:按(?:照)?)?(?:最近(?:使用)?|时间)(?:的)?(?:会话)?(?:顺序|排序|排列|显示|展示)?$/u.test(mode))
    return { kind: 'order', recent: true }
}

function displaySeries(text: string) {
  if (!/分组|目录|最近|工作区/u.test(text) || /搜索|查找|输入|填入|[“「"《]/u.test(text)) return
  const parts = text
    .replace(/[。!！]*$/u, '')
    .replace(/[,，]?(?:麻烦你?了?|谢谢你?)$/u, '')
    // Streaming transcripts often omit punctuation. Recover a boundary
    // only between a complete property and the next panel subject. Each
    // side must still resolve to exactly one closed shell control.
    .replace(/(排[序列]?|分组|显示)(?=(?:把|将)?(?:左[侧边]|右[侧边]|会话列表|底[部下]))/gu, '$1,')
    .replace(
      /((?:右[边侧]|底[部下])(?:栏|屏|面板)?(?:先|再)?(?:展开|打开|收起(?:来)?|折叠(?:起来)?))(?=(?:把|将)?(?:左[侧边]|会话列表))/gu,
      '$1,',
    )
    .split(
      /(?:[,，。;；]?(?:然后|接着|并且|还有(?=(?:把|将)?(?:左[侧边]|右[侧边]|底[部下]|会话))|再(?=把|将|展|收|调|切|换|打开|关闭|改))[,，。]?|[,，。;；])/u,
    )
    .map((part) => part.trim().replace(/(?:一下|吧|啊|呀|哦|哈|呗|啦){0,2}$/u, ''))
  if (!parts.length || parts.length > 4 || !parts.some(sessionOrder)) return
  const result: Control[] = []
  for (const part of parts) {
    const setting = sessionOrder(part)
    if (setting) {
      result.push(setting)
      continue
    }
    // A final 了 can describe an existing state. Accept it as part of a
    // second imperative only with an explicit request to act for the user.
    const command = part.replace(/((?:给我|帮我|替我)(?:展开|收起|打开|折叠|关掉|合上))了$/u, '$1')
    const changes = shellChanges(command)
    if (changes?.length === 1) {
      result.push(changes[0]!)
      continue
    }
    const steps = clientCommands(command, true, { list: 'projects' })
    if (steps?.length !== 1 || !shellControl(steps[0]!.target)) return []
    result.push(steps[0]!.target)
  }
  return result
}

type Edge = Extract<Control, { kind: 'panel' }>['panel']
const panelNames = { left: '左侧栏', right: '右侧屏', bottom: '底部面板' } as const

// Urgency belongs to the whole command only after both sides and all
// actions resolve. Never strip a question, postponement or veto.
const immediate = /(?:[，,。])?(?:(?:现在就|立刻|马上|立即|赶紧)(?:做|办|执行|操作|处理)|快点儿?|赶快)[吧呗]?[。!！]?$/u

// A shared predicate applies only to an exhaustive list of client
// panels. Never infer an unmentioned edge, a tab or a document.
function panelList(raw: string): Control[] | undefined {
  // “左右都能看到” describes a goal, never a request by itself. Accept
  // only an explicit two-sidebar expansion consistent with that goal.
  if (raw.length <= 56 && !/[\r\n?？]/u.test(raw)) {
    const goal = /^(?:我(?:想|要|希望|得))?让?左右(?:两边|两侧)?都(?:看得[见到]|能看[见到])[，,]?/u
    const words = raw.replace(/\s+/gu,'')
    const rest = words.replace(goal, '')
    if (rest !== words &&
        /^(?:请你?|麻烦你?|帮我|给我|把|将){0,3}(?:两|2)个(?:边栏|侧栏|侧边栏)(?:都|全|一起|同时|一并)(?:给我|帮我|替我)?(?:打开|展开|显示出来)(?:一下)?(?:吧|呗|就好)?[。!！]?$/u.test(rest)) {
      return [{kind:'panel',panel:'left',open:true},{kind:'panel',panel:'right',open:true}]
    }
  }
  const text = raw.replace(/\s+/gu, '')
    .replace(/^(?:麻烦你?|请你?|帮我|给我|把|将|先|再){0,5}/u, '')
    .replace(immediate, '')
  const tail =
    /(?:都|全|一并|一块儿?|一起|同时|麻烦|给我|先|再){0,4}(收起(?:来)?|折叠(?:起来)?|折起来|收了|收一下|收一收|展开(?:出来|来)?|打开)(?:一下|吧|呗|哈|嘛|[，,。!！])*$/u.exec(
      text,
    )
  if (!tail) return
  const subject = text.slice(0, tail.index)
  const open = tail[1]!.startsWith('展开') || tail[1] === '打开'
  const edges: Edge[] = []
  // Both sides can share a single noun as well as one verb. Require
  // the collective predicate and the complete pane noun. Never infer
  // an unmentioned side, reorder the two changes, or accept a correction.
  const pair = /^([左右])(?:边|侧)(?:和|与|跟|以及|、)([左右])(?:边|侧)的?(?:侧边栏|侧栏|边栏|面板|栏)$/u.exec(subject)
  if (pair) {
    if (pair[1] === pair[2] || !/^(?:都|全|一并|一起|同时|一块儿?)/u.test(text.slice(tail.index))) return
    edges.push(pair[1] === '左' ? 'left' : 'right', pair[2] === '左' ? 'left' : 'right')
  } else if (/^(?:左右)?两[侧边](?:的)?(?:侧?边栏|栏|面板|侧栏)?$/u.test(subject)) edges.push('left', 'right')
  else {
    const parts = subject.split(/还有|以及|跟|和|与|、|，|,/u)
    if (parts.length < 2 || parts.length > 3) return
    for (const part of parts) {
      if (/^左(?:(?:边|侧)的?(?:栏|面板)|(?:边的?)?(?:侧栏|侧边栏|边栏|栏|侧面板))$/u.test(part)) edges.push('left')
      else if (/^右(?:(?:边|侧)的?(?:栏|面板)|(?:边的?)?(?:侧屏|侧边栏|侧栏|边栏|屏|侧面板))$/u.test(part)) edges.push('right')
      else if (/^(?:底部|底下|下方)(?:的)?面板$/u.test(part)) edges.push('bottom')
      else return
    }
  }
  return edges.map((panel) => ({ kind: 'panel', panel, open }))
}

function bothSides(controls: Control[] | undefined) {
  return controls?.length === 2 &&
    controls.some(c => c.kind === 'panel' && c.panel === 'left') &&
    controls.some(c => c.kind === 'panel' && c.panel === 'right')
}

// The omitted noun in “左边的收起来，右边的赶紧展开” is scoped
// to a complete, opposite pair. Keep this out of the single-pane
// fallback. A location, a document name or a third action invalidates it.
const sideRole = '([左右])(?:手边|边|侧)的?(?:(?:(?:这|那)(?:一|1)?(?:个|块)?)?(?:侧边栏|侧栏|边栏|面板|栏|侧屏|(?<=侧)屏))?'
const sideAction = '(展开来?|打开|显示出来|显示|收起来?|折叠(?:起来)?|合上|隐藏|拉出来|拉开|收进去|收回去|合起来)'
const sideUrgency = '(?:先|也|快点?|赶快|赶紧|马上|立即|立刻|尽快|直接|给我|帮我|替我|请你?)?'
const sideBefore = new RegExp('^[把将]?' + sideRole + sideUrgency + sideAction,'u')
const sideAfter = new RegExp('^' + sideUrgency + sideAction + '(?:一下)?' + sideRole,'u')

function opposingPanels(raw: string): Control[] | undefined {
  if (raw.length > 64 || !raw.includes('左') || !raw.includes('右') || /[\r\n?？]/u.test(raw)) return
  let words = raw.normalize('NFKC').replace(/[\s,。!]/gu,'')
    .replace(/^(?:你好|那个|哎呀|[嘿喂嗨哎诶欸好嗯啊唉])?(?:搭档|小?助手)?/u,'')
    .replace(/^(?:(?:你?(?:赶紧|赶快|快点?|马上|立即|立刻|现在就|尽快|直接|帮我|替我|给我)|请你?|麻烦(?:你|帮忙)?|劳驾|现在|先|你(?=[把将]))){0,4}/u,'')
    .replace(/现在做$/u,'现在就做')
    .replace(immediate,'')
    // A fronted role applies only to the pair. Never turn an incomplete
    // instruction or just one edge into a single visibility toggle.
    .replace(/^[把将]?(?:(?:左右|两侧)的?)?(?:侧边栏|边栏|侧栏)(?:改|调|设置?)[成为]/u,'')
    // Bind “把它展开” to the immediately preceding, explicitly named
    // sidebar. “收了” on its own would be an observation, not a request.
    .replace(/^我(?:想|得|要)看([左右](?:边|侧|侧边)栏)把它(?:展开|打开)(?:吧|呗)?(?=[左右])/u,'$1展开')
    .replace(/^([左右](?:边|侧|侧边)栏)我(?:得|要)用(?=(?:展开|打开))/u,'$1')
    .replace(/(栏|面板|屏)(?:就|帮我|给我)收了[吧呗]$/u,'$1收起')
    .replace(/([左右](?:边|侧|侧边)栏(?:给我|帮我|替我)?)收一下/gu,'$1收起')
    .replace(/([左右](?:边|侧|侧边)栏(?:给我|帮我|替我))收了/gu,'$1收起')
    .replace(/(?:一下|吧|呗|哈|啊|呀|就好|就行|就现在|谢谢|麻烦了){0,2}$/u,'')
  const targets: Control[] = []
  for (let index=0; index<2; index++) {
    if (index) words = words.replace(/^(?:一下)?、?(?:然后|接着|接下来|同时|并且|还有|另外|并)?(?:再|也)?(?:顺手|顺便)?/u,'')
    const first = sideBefore.exec(words)
    const part = first ?? sideAfter.exec(words)
    if (!part || (!first && part[0].endsWith('的'))) return
    const edge = part[first ? 1 : 2]
    const verb = part[first ? 2 : 1]!
    // A bare directional “拉开” can refer to arbitrary objects. Require
    // a named panel in that very clause, even when its peer is explicit.
    if(/^(?:拉|收进去|收回去|合起来)/u.test(verb)&&!/栏|屏|面板/u.test(part[0]))return
    targets.push({kind:'panel', panel:edge==='左'?'left':'right', open:/^(?:打开|展开|显示|拉)/u.test(verb)})
    words = words.slice(part[0].length)
  }
  if (!words && bothSides(targets)) return targets
}

// A request may start with an address or put urgency after a noun. Only
// let it qualify two explicit opposite edges. Keep every other clause,
// including a withdrawal, a location or an unfinished second action.
function addressedSidebars(raw: string) {
  const pair = opposingPanels(raw)
  if (pair) return pair
  if (raw.length > 60 || !/两[侧边]|左.*右|右.*左/u.test(raw) || /[\r\n?？了]/u.test(raw)) return
  const text = raw.replace(/\s+/gu, '')
  const body = text
    .replace(/^(?:嘿|喂|嗨|哎|诶|欸)[，,、]?/u,'')
    .replace(/^(?:请)?(?:搭档|小?助手)[，,、]?/u,'')
    .replace(/^(?:(?:请你?|麻烦你?|劳驾|现在|顺手|你?(?:帮我|替我|给我|赶紧|赶快|快点?|马上|立刻))[，,]?){1,5}/u,'')
    .replace(/([左右](?:侧边?|边边?)栏)(?:马上|立刻|赶紧)(?=收起|折叠|展开|打开|显示|隐藏)/gu,'$1')
  if (body === text) return
  const controls = shellChanges(body) ?? panelList(body)
  if (bothSides(controls)) return controls
}

// A general one-step shortcut must not execute a clipped first
// clause. This is veto-only: even an unparseable introduction cannot
// hide the fact that the other transcript names two different edges.
export function lostSidebarScope(a: string, b: string) {
  if (a === b || !/[左右两]/u.test(a+b)) return false
  const sides = (raw: string) => {
    const s = raw.replace(/[\s，,。!！]/gu,'')
    if (!/收起|展开|折叠|合上|隐藏|显示|打开|关闭|关掉|收好|收回|收进去|合起来|拉出来|拉开|收一下|收一收|收了/u.test(s)) return 0
    if (/(?:左右|两)(?:侧|边|手边)(?:的|都|各|栏|面板|收起|展开|折叠)|左右都|(?:两|2)个(?:边栏|侧边栏|侧栏)/u.test(s)) return 3
    return (/左(?:手边|边|侧|栏|屏|面板)/u.test(s) ? 1 : 0) |
      (/右(?:手边|边|侧|栏|屏|面板)/u.test(s) ? 2 : 0)
  }
  const left = sides(a), right = sides(b)
  return left !== right && (left === 3 || right === 3)
}

// Eligibility only. Use the exhaustive local grammars, never the
// general navigation fallback or a model. The ordinary interface planner
// still has to resolve both settings against the current window.
export function fixedSidebars(raw: string): boolean {
  if (opposingPanels(raw)) return true
  if (raw.length > 60 || !/栏|侧屏|面板/u.test(raw) || /[\r\n?？了]|来着|会话|最近|恢复/u.test(raw)) return false
  return bothSides(shellChanges(raw) ?? panelList(raw) ?? addressedSidebars(raw))
}

// A goal such as a less crowded workspace supplies no assignment.
// Offer one fully spelled-out command, only for panels already open.
// It must go through normal recognition as a new command.
export function layoutSuggestion(text: string, view: InterfaceSnapshot) {
  if (
    !view.shell ||
    text.length > 95 ||
    /调整?到|怎么|刚才|是不是|是否|还原|恢复|已经|打开|展开|收起|折叠|隐藏|(?:之前|刚刚)|搜索|筛选|新建|分组|排序/u.test(
      text,
    )
  )
    return
  const both = /左右两[边侧]|两[侧边]的?(?:面板|侧栏|栏)/u.test(text)
  const edges: Edge[] = []
  if (both || /左[侧边]|左栏/u.test(text)) edges.push('left')
  if (both || /右[侧边]|右屏/u.test(text)) edges.push('right')
  if (/底部|下方面板|底下面板/u.test(text)) edges.push('bottom')
  if (edges.length < 2 || !/腾|空间|清爽|太挤|整[理顿]|布局|调整|同时调/u.test(text)) return
  const active = edges.filter((edge) => view.shell![edge] === true)
  const status = edges
    .map((edge) => view.facts[edge])
    .filter(Boolean)
    .join('。')
  if (!active.length) return
  return (
    '未调整界面。' +
    (status ? status + '。' : '') +
    '想给中间留出空间，可以说“' +
    active.map((edge) => '收起' + panelNames[edge]).join('，再') +
    '”'
  )
}

// A shell operation changes a known presentation state in the current
// window. A page change, row click, input or document operation requires
// a different owner. Never silently drop one from a compound request.
export function shellSequence(text: string) {
  if (text.length > 162 || !/侧|屏|栏|底|页签|会话|两[边侧]|左边|右边/u.test(text)) return
  const alone = isolatedOrder(text)
  if (alone) return { targets: [alone], report: '', conflicts: false }
  const turn = splitReadback(text)
  const body = turn?.head ?? text
  const polite = body.replace(/[,，]?(?:行不|可以不|好不|成不)[。?!？!！]*$/u, '')
  const head = polite !== body && shellChanges(polite)?.length ? polite : body
  if (/要是|哪|还是|或者|好像|上次|有人|确认|请问|是不是|是否|只读|查看|先看|看一下|告诉|[?？吗呢]/u.test(head)) return
  const layouts = displaySeries(head)
  if (layouts && !layouts.length) return { targets: [], report: '', conflicts: true }
  const parsed = shellChanges(head) ?? addressedSidebars(head)
  // Never reduce an unresolved “显示在…” location to a single
  // visibility toggle in the general navigation fallback.
  if (!parsed && panelLocation(head)) return { targets: [], report: '', conflicts: true }
  const targets =
    layouts ?? parsed ?? panelList(head) ?? clientCommands(head, true, { list: 'projects' })?.map((step) => step.target)
  if (
    !targets?.length ||
    targets.length > 4 ||
    !targets.every(shellControl) ||
    (targets.length === 1 && !turn && !layouts && !parsed)
  )
    return
  const keys = targets.map((target) => (target.kind === 'panel' ? target.panel : target.kind))
  const closes = (key: 'left' | 'right') => targets.some((t) => t.kind === 'panel' && t.panel === key && !t.open)
  const conflicts =
    keys.length !== new Set(keys).size ||
    (keys.includes('tab') && closes('right')) ||
    (keys.includes('order') && closes('left'))
  return { targets, report: turn?.report ?? '', conflicts }
}

const pageNames = new Map([
  ['定时任务','scheduled'], ['任务列表','scheduled'], ['插件中心','integrations'], ['知识库','knowledge'],
  ['工作首页','home'], ['研究看板','research'],
])
const pagePattern = [...pageNames.keys()].join('|')
const beforePanels = new RegExp('^(?:请你?|帮我|麻烦你?)?(?:在)?(' + pagePattern +
  ')(?:页面?|列表)?(?:这边|里(?:面)?|的|上)[，,]?', 'u')
const afterPanels = new RegExp('[，,]?(?:我)?(?:现在|当前)(?:在|开着|打开的是)(' + pagePattern + ')(?:页面?)?$', 'u')

// “在知识库里” is a constraint, not a step to open the library. Only
// accept a complete panel program. A read, a tab or a second unrelated
// instruction cannot be turned into a visibility action.
export function panelScope(raw:string){
  if(raw.length>84||!/[左右底]/u.test(raw)||!/(?:边栏|侧栏|侧屏|面板|抽屉)/u.test(raw))return
  const words=raw.trim().replace(/ /gu,'').replace(/[。!！]$/u,'')
  const start=beforePanels.exec(words)
  const end=afterPanels.exec(words)
  const page=start?.[1]??end?.[1]
  if(!page)return
  const clause=start?words.slice(start[0].length):words.slice(0,end!.index)
  return {scope:pageNames.get(page)!,clause,ambiguous:!!(start&&end)}
}

export function pagePanels(raw:string){
  const context=panelScope(raw)
  if(!context||context.ambiguous)return
  const {scope,clause}=context
  const body=clause.replace(/[，,]?(?:行吗|好吗|可以吗)[?？]?$/u,'')
    .replace(/([左右])侧侧边栏/gu,'$1侧边栏')
    .replace(/([左右](?:侧边?栏|边栏|面板))[，,]?快显出来/gu,'$1显示出来')
  if((body.includes('了') && !(/(?:给我|帮我|把|将)/u.test(body)&&/收了[，,]?(?:行吗|好吗|可以吗)[?？]?$/u.test(clause))) ||
     /[?？吗呢没不别说想问]|知道|已经|怎么|是否|如果|告诉|当前|之前|刚才|还是|算了|取消|等下|确认|要是|建议|时候|为什么|可以|[“”"「」]/u.test(body))return
  const series=shellSequence(body)
  if(series?.conflicts||series?.report)return
  const targets=series?.targets??clientCommands(body,true)?.map(s=>s.target)
  if(!targets?.length || targets.length>3 || !targets.every(shellControl) ||
     !targets.every(t=>t.kind==='panel') || new Set(targets.map(t=>t.panel)).size!==targets.length)return
  return {scope,actions:targets,keep:[]}
}

// Match the typed observation made by the renderer. Do not parse a
// localized receipt or assume a navigation callback changed the screen.
export function observed(view: InterfaceSnapshot, target: Control): boolean | undefined {
  const actual = view.shell
  if (!actual) return
  if (target.kind === 'panel')
    return actual[target.panel] === undefined ? undefined : actual[target.panel] === target.open
  if (target.kind === 'order') return actual.recent === undefined ? undefined : actual.recent === target.recent
  return actual.tab === undefined ? undefined : actual.tab === target.tab
}

// A final 了 can also report a past event. Require a 把/将 instruction,
// a named panel, a closing verb and no unparsed remainder.
export function requestedCollapse(raw: string) {
  if (raw.length > 64 || /[\r\n]/u.test(raw) || !raw.includes('了')) return
  const text=raw.normalize('NFKC').replace(/[\s,。!]/gu,'')
  const prefix=/^(?:请你?|帮我|给我|替我|麻烦你?|现在|先|赶紧|快点?|马上|立刻){0,4}(?:把|将)/u.exec(text)
  if(!prefix)return
  const panel=/^([左右](?:(?:手边|侧|边)的?面板|手边的?侧栏|侧边?栏|边栏|侧屏)|(?:底部|底下|下方)的?(?:控制栏|面板|抽屉))/u.exec(text.slice(prefix[0].length))
  if(!panel)return
  const action=/^(?:先|给我|帮我|直接|赶紧){0,3}(?:收|关|合上|藏|折叠|收起)了/u.exec(text.slice(prefix[0].length+panel[0].length))
  if(!action)return
  const tail=text.slice(prefix[0].length+panel[0].length+action[0].length)
  if(!/^(?:吧|呗|哈|就行|就好|谢谢|辛苦了|(?:现在|马上|立即|立刻)就?(?:做|执行|操作)|我(?:马上|现在|这就)要?(?:工作|干活|开会)了?){0,2}$/u.test(tail))return
  return {kind:'panel',panel:panel[0].startsWith('左')?'left':panel[0].startsWith('右')?'right':'bottom',open:false} as const
}

// Align only the panel noun. Every action and direction must match in
// both readings and the normal grammar must account for every clause.
function panelSubject(plain: string, noisy: string) {
  // A single edge is explicit only if the entire request and action
  // precede the final panel noun. Do not turn 左边来 into a subject.
  if (/[来蓝兰拦]$/u.test(noisy) && noisy.slice(0,-1) + '栏' === plain &&
      /^(?:请你?|(?:能不能|可不可以)?(?:帮我|给我|替我)|麻烦你?)(?:展开|收起|折叠|显示|隐藏)(?:一下|下)?[左右](?:侧边?|边)栏$/u.test(plain)) {
    const steps = clientCommands(plain, true)
    const target = steps?.length === 1 && steps[0]?.target
    if (target && typeof target === 'object' && target.kind === 'panel') return plain
  }
  // A pair, or an explicit 把/将 request, may lose the final nasal.
  // One complete reading must bind every edge and verb. The witness
  // may differ at exactly one 栏, never in direction, action or scope.
  if (plain.length === noisy.length && /[左右](?:侧边?|边)[蓝兰拦来]/u.test(noisy) && (fixedSidebars(plain) || requestedCollapse(plain))) {
    for (const edge of plain.matchAll(/[左右](?:侧边?|边)栏/gu)) {
      const i = edge.index + edge[0].length - 1
      if (/[蓝兰拦来]/u.test(noisy[i]!) && plain === noisy.slice(0,i) + '栏' + noisy.slice(i+1)) return plain
    }
  }
  const edge =
    /^(?:请你?|先|帮我|把|将){0,4}([左右](?:边|侧))(屏|栏|面板|侧边栏)(?=(?:换|切|改|调|恢复|打开|关闭|收起|展开))/u.exec(
      plain,
    )
  if (edge && plain.length === noisy.length && plain !== noisy) {
    const role = edge[2]!,
      p = edge[0].length - role.length
    // Keep the direction, action, page and all later clauses identical.
    if (
      plain.slice(0, p) === noisy.slice(0, p) &&
      plain.slice(p + role.length) === noisy.slice(p + role.length) &&
      sameLabel(role, noisy.slice(p, p + role.length)) &&
      shellChanges(plain)?.length
    )
      return plain
  }
  const head =
    /^(?:把|将)(?:[左右][侧边]|底[部下]|下[方面])(?:的)?(?:这|那)?(?=一?块|侧栏|边栏|栏|面板|抽屉|屏|窗口)/u.exec(
      plain,
    )?.[0]
  if (!head || plain.length !== noisy.length || !noisy.endsWith(plain.slice(head.length))) return
  const heard = noisy.slice(0, head.length)
  if (/[别没停等不莫让问谁说吗呢请仿像改写删发勿退]/u.test(heard) || !adjacentLabel(head, heard)) return
  const direction = /[左右上下底]/u.exec(heard)?.[0]
  if (direction && !head.includes(direction)) return
  const anchors = shellChanges(plain)
  if (anchors?.every((c) => c.kind === 'panel')) return plain
  const commands = clientCommands(plain, true)
  if (
    !commands?.length ||
    commands.length > 3 ||
    commands.some((step) => typeof step.target === 'string' || step.target.kind !== 'panel')
  )
    return
  return plain
}

// Only literal, single-edge visibility commands are eligible. The
// spelling below is a candidate for comparison, never a command on
// its own. The hosted reading AND an independent full-audio pass must
// both supply the literal verb and noun, with the exact same side.
export function sidebarWords(raw:string) {
  if(!raw||raw.length>48||/[\r\n?？]/u.test(raw))return ''
  return raw.trim().replace(/ /gu,'').replace(/[。.!！]$/u,'')
}
const sidebarVerb='(?:展开|收起|折叠|隐藏|显示)(?:一下|下)?'
const sidebarObject='[左右](?:侧边?|边边?)栏'
const explicitSidebar=new RegExp('^(?:请你?|麻烦你?|帮我|替我|给我|先){0,3}(?:'+
  '(?:把|将)'+sidebarObject+sidebarVerb+'|'+sidebarVerb+sidebarObject+')(?:吧|呗)?$','u')

export function sidebarTarget(raw:string) {
  const text=sidebarWords(raw)
  if(!explicitSidebar.test(text))return
  const commands=clientCommands(text,true)
  const target=commands?.length===1&&commands[0]!.target
  if(target&&typeof target!=='string'&&target.kind==='panel'&&target.panel!=='bottom')return target
}

export function sidebarCandidate(raw:string) {
  const device=sidebarWords(raw)
  if(!device||!/[左右]/u.test(device))return
  // A local recognizer may retract the first syllable only at final
  // commit. 想开 is never a command or sufficient evidence by itself.
  if(device.startsWith('想开')){
    const prior='展开'+device.slice(2)
    if(sidebarTarget(prior)&&!clientCommands(device,true)?.length)return prior
    return
  }
  if(!/(?:收集|[侧边]来)/u.test(device))return
  // An uncertain noun must occur between a 把/将 and a literal verb.
  // Keep a final 来, extra syllables, titles and object phrases out.
  const literal=device.includes('收集')?device.replace('收集','收起'):
    device.replace(/([把将][左右](?:侧边?|边))来(?=展开|收起|折叠|隐藏|显示)/u,'$1栏')
  if(literal===device||!sidebarTarget(literal)||clientCommands(device,true)?.length)return
  return literal
}

// A recognizer can turn a conjunction into a pause. Require an
// unambiguous list on one side and both complete nouns, in the same
// order, and the same collective verb on the other. No fuzzy verbs.
function sharedVisibility(raw:string) {
  const phrase=raw.replace(/[\s。!！]+$/u,'').replace(/ /gu,'')
  const match=/^((?:请你?|麻烦你?|帮我|给我|把|将|先){0,4})([左右](?:侧边?|边)栏)(和|跟|与|以及|、|，|,|汉|韩)?([左右](?:侧边?|边)栏)((?:都|一并|一起|同时)(?:展开来?|打开|收起来?|折叠(?:起来)?)(?:一下|吧|呗){0,2})$/u.exec(phrase)
  if(!match||match[2]![0]===match[4]![0])return
  const canonical=match[1]!+match[2]!+'和'+match[4]!+match[5]!
  return {canonical,explicit:!!match[3]&&!/^[汉韩]$/u.test(match[3])}
}

// Keep the request to show a single named pane distinct from asking
// whether it is visible. Punctuation after a redundant polite ending
// may differ; neither recognizer may omit the action or the edge.
function showMeSidebar(raw:string) {
  const match=/^(?:请你?|麻烦你?|帮我|给我|把|将|先){0,4}([左右])(?:手边|边|侧)的?(?:[这那]一?[个块])?(?:侧边栏|侧栏|边栏|栏)(?:帮我|给我)?(?:展开来?|打开|显示出来)(?:一下|下)?[，,]?(?:让我|给我)(?:看一?看|看一下|瞧一?瞧)(?:呗|吧|啊|呀)[。.!！?？]?$/u.exec(raw.trim())
  if(match)return '展开'+match[1]+'侧边栏'
}

// A single gesture needs a named pane, including after a counter such
// as 那条. A goal by itself supplies neither the side nor the gesture.
// Preserve the modal and final 不 together: “收了不” alone asks for state.
const namedPane = '([左右])(?:手边|边|侧)的?(?:[这那]一?(?:个|条|块)?)?(?:侧边栏|边栏|侧栏|栏|面板|侧屏)'
const politeFold = new RegExp('^能(?:帮我|给我|替我)?[把将]' + namedPane +
  '(?:先|帮我|给我)?(?:收|收起|折叠|合上)了不$','u')
const directedFold = new RegExp('^(?:我?(?:要|想|得)(?:看全|看完整个)(?:主界面|画布|中间的?内容|工作区))?' +
  '(?:请你?|帮忙|帮我|替我|给我|麻烦你?|先|现在|赶紧){0,3}[把将]?' + namedPane +
  '(?:先|请|现在|帮我|给我|替我|直接|赶紧){0,2}(?:折回去|折起来|缩起来|合起来|收回去|收起来)' +
  '(?:吧|呗|就好|就行)?(?:(?:现在|立即|立刻|马上)就?(?:收|做|执行))?$','u')
// With a final 了, require a second, immediate imperative after
// the particle. A past event or a question alone supplies no action.
const immediatePane = new RegExp('^(?:请(?:搭档|助手|搭子|你)?|麻烦你?|帮我|给我|替我)?' +
  '(?:赶紧|快点儿?|马上|立刻|现在)?[把将]' + namedPane +
  '(?:给我?|帮我|替我)?(展开|打开|收起|折叠|隐藏)了(?:吧|呗)(?:现在就|马上|立刻|立即)(?:做|办|执行|处理)$','u')
function pairedDirection(cloud:string,local:string){
  if(!/[左右]/u.test(cloud)||!/缩|折|合|收|展开|打开|隐藏/u.test(cloud))return
  const body=(s:string)=>s.normalize('NFKC').replace(/[ ,]/gu,'').replace(/[。!.?]$/u,'')
  // The hosted recognizer may punctuate 吧 or 呗 before a second imperative.
  // Keep a terminal question or an objection on either side as a veto.
  const reading=cloud.replace(/([吧呗])[?？](?=(?:现在|马上|立刻|立即)就?(?:做|办|执行|处理)[。！!]?$)/u,'$1')
  const words=body(reading)
  if(words!==body(local))return
  const clear=!/[?？]/u.test(reading+local)
  const immediate=clear&&immediatePane.exec(words)
  if(immediate)return (/^(展开|打开)$/u.test(immediate[2]!)?'展开':'收起')+immediate[1]+'侧边栏'
  const match=politeFold.exec(words)??(clear&&directedFold.exec(words))
  if(match)return '收起'+match[1]+'侧边栏'
}

export function pairedPanel(cloud: string, local: string) {
  if (cloud.length <= 66 && local.length <= 66 && !/[\n\r]/u.test(local+cloud)) {
    const direction=pairedDirection(cloud,local)
    if(direction&&sidebarTarget(direction))return direction
    if(cloud===local)return
    // A pause after the polite particle may be punctuated as a question.
    // Require the following imperative, both literal edges and the same
    // complete words in the uninterrupted reading. A final question stays a read.
    if (/[吧呗][?？](?=(?:现在就|马上|立刻|立即)(?:做|办|执行|处理)[。!！]?$)/u.test(cloud) &&
        !/[?？]/u.test(local)) {
      const clean=(s:string)=>s.replace(/[ ，,]/gu,'').replace(/[。!！]$/u,'')
      const words=clean(local)
      if (words===clean(cloud.replace(/[?？]/u,'')) && fixedSidebars(words)) return words
    }
    const list=sharedVisibility(cloud)
    if(list){
      const witness=sharedVisibility(local)
      if(witness?.canonical===list.canonical&&(list.explicit||witness.explicit)&&fixedSidebars(list.canonical))return list.canonical
    }
    const show=showMeSidebar(cloud)
    if(show&&showMeSidebar(local)===show&&sidebarTarget(show))return show
  }
  if (
    cloud === local ||
    cloud.length > 66 ||
    local.length > 66 ||
    /[?？“”"「」]|如果|算了|不对|取消|先停|不要|别|我说|[他她]说|要不|或者|重来|能否/u.test(local + cloud)
  )
    return
  const clean = (text: string) => text.replace(/[\s,，。!！]/gu, '').replace(/块儿/gu, '块')
  const a = clean(cloud).replace(/^来(?=[把巴将])/u, ''),
    b = clean(local).replace(/^来(?=[把巴将])/u, '')
  if (a === b) return
  // The second reading must supply both intact gestures. Only an
  // echoed final syllable of one verb before 一下 may differ.
  const [plain,echo] = a.length < b.length ? [a,b] : [b,a]
  if (echo.length === plain.length+1 && /栏|面板|侧屏/u.test(plain) &&
      echo.replace(/(展开|打开|收起|折叠)([开起叠])(?=一下)/u,
        (word,verb:string,syllable:string)=>verb.endsWith(syllable) ? verb : word) === plain &&
      opposingPanels(plain)) return plain
  // A disagreement confined to the salutation is immaterial only
  // with two identical explicit panel assignments after that address.
  if (/^请搭档(?:帮我|替我|给我)/u.test(a) && b==='请大胆'+a.slice(3) && fixedSidebars(a)) return a
  return panelSubject(a, b) ?? panelSubject(b, a)
}
