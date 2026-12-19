import { clientCommands, type ClientControl } from '../../shared/command-navigation'
import type { InterfaceSnapshot } from '../../shared/command-interface'
import { splitReadback } from './interface-clauses'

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
  const words = raw.replace(/^(?:麻烦你?|请你?|先|再|帮我|给我|把|将|现在){0,6}/u, '')
  const verb = '(?:改|切换?|调整?|换|设(?:置)?)(?:成|回|为|到)?'
  const scope = '(?:左[侧边](?:边?栏)?(?:的)?(?:会话(?:列表)?)?|侧边栏(?:的会话)?|会话(?:栏|列表)?)'
  const assignment = words.match(
    new RegExp(
      '^(?:' + scope + '(?:的)?(?:显示方式|排列方式|模式)?' + verb + '|' + verb + scope + '(?:到|为|成)?)(.+)$',
      'u',
    ),
  )
  if (!assignment) return
  const mode = assignment[1]!.replace(/(?:的)?(?:模式|视图|方式)$/u, '')
  if (
    /^(?:按(?:照)?)?(?:工作区|目录|项目)?分组(?:显示|排列|展示)?$|^(?:按(?:照)?)?(?:工作区|目录)(?:显示|排列|展示)?$/u.test(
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
    .split(/(?:[,，。;；]?(?:然后|接着|并且|再(?=把|将|展|收|调|切|换|打开|关闭|改))[,，。]?|[,，。;；])/u)
    .map((part) => part.trim().replace(/(?:一下|吧|啊|呀|哦|哈|呗|啦){0,2}$/u, ''))
  if (!parts.length || parts.length > 4 || !parts.some(sessionOrder)) return
  const result: Control[] = []
  for (const part of parts) {
    const setting = sessionOrder(part)
    if (setting) {
      result.push(setting)
      continue
    }
    const steps = clientCommands(part, true, { list: 'projects' })
    if (steps?.length !== 1 || !shellControl(steps[0]!.target)) return []
    result.push(steps[0]!.target)
  }
  return result
}

// A shell operation changes a known presentation state in the current
// window. A page change, row click, input or document operation requires
// a different owner. Never silently drop one from a compound request.
export function shellSequence(text: string) {
  if (text.length > 162 || !/侧|屏|栏|底|页签|会话|两[边侧]|左边|右边/u.test(text)) return
  const turn = splitReadback(text)
  const head = turn?.head ?? text
  if (/要是|哪|还是|或者|好像|上次|有人|确认|请问|是不是|是否|只读|查看|先看|看一下|告诉|[?？吗呢]/u.test(head)) return
  const layouts = displaySeries(head)
  if (layouts && !layouts.length) return { targets: [], report: '', conflicts: true }
  let actions = clientCommands(head, true, { list: 'projects' })
  if (!actions) {
    // Two coordinated subjects with a shared predicate. Do not read
    // "都" in an unrelated sentence as an implicit request to operate.
    const coordinated =
      /^(?:麻烦你?|请你?|帮我|给我|把|将|先|再){0,5}(?:左右)?两[侧边](?:的)?(?:边栏|栏|面板|侧栏)?(?:都|一块儿?|一起|同时|麻烦|给我|先|再){0,4}(收起(?:来)?|折叠(?:起来)?|收了|展开|打开)(?:一下|吧|哈|[，,。!！])*$/u.exec(
        head.replace(/\s+/gu, ''),
      )
    if (coordinated)
      actions = clientCommands(
        /展开|打开/u.test(coordinated[1]!) ? '展开左侧栏，再展开右侧屏' : '收起左侧栏，再收起右侧屏',
        true,
      )
  }
  const targets = layouts ?? actions?.map((step) => step.target)
  if (
    !targets?.length ||
    targets.length > 4 ||
    !targets.every(shellControl) ||
    (targets.length === 1 && !turn && !layouts)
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
