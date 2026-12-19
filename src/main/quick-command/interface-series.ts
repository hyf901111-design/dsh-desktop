import { clientCommands, type ClientControl } from '../../shared/command-navigation'
import type { InterfaceSnapshot } from '../../shared/command-interface'
import { splitReadback } from './interface-clauses'

type Control = Extract<ClientControl, { kind: 'panel' | 'order' | 'tab' }>
const shellControl = (value: unknown): value is Control =>
  !!value &&
  typeof value === 'object' &&
  'kind' in value &&
  (value.kind === 'panel' || value.kind === 'order' || value.kind === 'tab')

// A shell operation changes a known presentation state in the current
// window. A page change, row click, input or document operation requires
// a different owner. Never silently drop one from a compound request.
export function shellSequence(text: string) {
  if (text.length > 162 || !/侧|屏|栏|底|页签|会话|两[边侧]|左边|右边/u.test(text)) return
  const turn = splitReadback(text)
  const head = turn?.head ?? text
  if (/要是|哪|还是|或者|好像|上次|有人|确认|请问|是不是|是否|只读|查看|先看|看一下|告诉|[?？吗呢]/u.test(head)) return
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
  const targets = actions?.map((step) => step.target)
  if (!targets?.length || targets.length > 4 || !targets.every(shellControl) || (targets.length === 1 && !turn)) return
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
