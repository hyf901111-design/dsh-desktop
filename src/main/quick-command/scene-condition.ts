import type { ClientControl } from '../../shared/command-navigation'
import type { InterfaceSnapshot } from '../../shared/command-interface'

type Edge = 'left' | 'right' | 'bottom'
type Target = Extract<ClientControl, { kind: 'panel' | 'tab' | 'order' }>
type Tab = Extract<Target, { kind: 'tab' }>['tab']
export type Condition = Partial<Record<Edge | 'recent', boolean>> & { appearance?: 'light' | 'dark'; tab?: Tab }
const tabs = { 工作: 'work', 对话: 'work', 知识库: 'knowledge', 文件: 'files' } as const
const position = (s: string): Edge => (s.startsWith('左') ? 'left' : s.startsWith('右') ? 'right' : 'bottom')
const open = (s: string) => /^(展开|打开|显示|开着)$/u.test(s)
const recent = (s: string) => s.startsWith('最近')
const polite = /^(?:先|请你?|给我|麻烦你?|替我|帮我|把|将|现在|当前|页面|客户端|的){0,6}/u
const visibility = '(展开|打开|显示|收起|收起来|折叠|合上|隐藏|关闭)'
const panel = '(左侧(?:边?栏)?|左边栏?|右侧(?:边?栏|屏)?|右边栏?|底部|底下|下方)'
const transition = new RegExp(
  '^' + panel + '(?:的)?(?:' + visibility + '的)?(?:控制栏|面板|侧边栏|栏|屏)?(?:给我|帮我)?' + visibility + '$',
  'u',
)
const state = new RegExp(
  '^' + panel + '?(?:面板|控制栏|侧边栏)?(?:当前|现在|还|是|已|已经|正|仍|处于){0,4}' + visibility + '(?:着|了|状态)?$',
  'u',
)

// Closed, observable layout properties only. No free-form condition may
// delegate a request, grant permission or authorize a second operation.
function condition(clause: string, target: Target): Condition | undefined {
  const s = clause.replace(/^(?:当前|现在|客户端|界面|页面|还是|还){0,4}/u, '')
  const theme = /^(?:主题|外观)(?:当前|现在|仍然|还|是|为){0,4}(暗色|深色|浅色|亮色)(?:主题|模式)?$/u.exec(s)
  if (theme) return { appearance: /暗|深/u.test(theme[1]!) ? 'dark' : 'light' }
  const order =
    /^(?:左侧(?:边?栏)?|左边栏?|会话列表|会话|侧边栏)?(?:的会话列表|会话列表)?(?:排序|显示方式)?(?:当前|现在|还|是|按|为){0,4}(最近使用|工作区|目录)(?:排序|分组|显示|排|排列)?$/u.exec(
      s,
    )
  if (order) return { recent: recent(order[1]!) }
  const tab = /^(?:右侧|右屏|右边)?(?:当前|现在)?(?:页签|标签页|选项卡)(?:是|为|还在)(工作|对话|文件|知识库)$/u.exec(s)
  if (tab) return { tab: tabs[tab[1] as keyof typeof tabs] }
  const m = state.exec(s)
  if (m && (m[1] || target.kind === 'panel'))
    return { [m[1] ? position(m[1]) : (target as Extract<Target, { kind: 'panel' }>).panel]: open(m[2]!) }
}

function action(s: string): { target: Target; initial?: Condition } | undefined {
  const words = s.replace(polite, '').replace(/(?:一下|呀|啊|吧|呗|哈|哦){0,2}$/u, '')
  const m = transition.exec(words)
  if (m) {
    const side = position(m[1]!)
    if (side === 'bottom' && !/控制栏|面板|栏/u.test(words)) return
    if (side !== 'bottom' && words.includes('控制栏')) return
    return {
      target: { kind: 'panel', panel: side, open: open(m[3]!) },
      initial: m[2] ? { [side]: open(m[2]) } : undefined,
    }
  }
  const group =
    /^(?:左侧(?:边?栏)?的?)?(?:会话|会话列表)(?:的)?(?:排序|显示方式)?(?:换|改|调|设|切换)(?:为|成|到)(?:按)?(工作区|目录|最近使用)(?:分组|排序|来排|排|显示|排列)?$/u.exec(
      words,
    )
  if (group) return { target: { kind: 'order', recent: recent(group[1]!) } }
  const tab =
    /^右(?:侧|边|屏)(?:屏|栏|面板)?的?(?:当前|现在)?(?:页签|标签页|选项卡)(?:切换?|调|换|改)(?:到|为|成|回)(工作|对话|知识库|文件)$/u.exec(
      words,
    )
  if (tab) return { target: { kind: 'tab', tab: tabs[tab[1] as keyof typeof tabs] } }
}

// A trailing reason may explain a simple layout change. It cannot
// contain a second client command, another destination or a reversal.
export function layoutTransition(raw: string) {
  if (raw.length > 100 || !/(?:如果|要是|只要|方便|便于|的控制栏|的面板|当前页签)/u.test(raw)) return
  const input = raw
    .normalize('NFKC')
    .replace(/\s+/gu, '')
    .replace(/[。!]+$/u, '')
  const reason =
    /,?(?:方便|便于)(?:我|我们|大家)?(?:查看|看|阅读|核对|整理|对比|浏览|检查)([\p{Script=Han}]{1,16})$/u.exec(input)
  if (
    reason &&
    /删除|改|写|操作|加|用|调整|点|开|(?<!相)关|藏|收|切|传|移|发|搜|复制|记得|算|停|暂|别|撤|不|再|先|后|请|帮|换|把|让|顺便|然后|等|去|弄|给|想|说|待|取|要|密码|微信|门户|网站|浏览器/u.test(
      reason[1]!,
    )
  )
    return
  const words = reason ? input.slice(0, reason.index) : input
  const gate = /^(?:如果|要是|只要)(.{2,50}?)(?:,?那?就)(.+)$/u.exec(words)
  const move = action(gate?.[2] ?? words)
  if (!move) return
  const required: Condition = { ...move.initial }
  if (gate) {
    const clauses = gate[1]!.split(
      /,?(?:并且|而且|同时|且|还有|(?<=色|视图|分组|排序|模式)还(?=展开着|收起|开着|关着|打开着))(?:,?)/u,
    )
    if (!clauses.length || clauses.length > 3) return
    for (const clause of clauses) {
      const test = condition(clause, move.target)
      if (!test || Object.keys(test).some((k) => Object.hasOwn(required, k))) return
      Object.assign(required, test)
    }
  }
  if (!gate && !reason && !move.initial && move.target.kind !== 'tab') return
  return { actions: [move.target], keep: [] as Edge[], required }
}
export function verifyConditions(required: Condition, view: InterfaceSnapshot) {
  if (view.busy || !view.shell) throw Error('界面状态不可用，未执行条件操作')
  for (const name of Object.keys(required) as (keyof Condition)[]) {
    const actual = name === 'appearance' ? view.appearance : view.shell[name]
    if (actual === undefined || required[name] !== actual || (name === 'tab' && !view.shell.right))
      throw Error('当前界面没有满足指定条件，未调整布局')
  }
}
