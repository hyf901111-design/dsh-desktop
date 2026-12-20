import type { InterfaceSnapshot } from '../../shared/command-interface'
import type { ClientControl } from '../../shared/command-navigation'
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
  const text = spoken(raw)
    .replace(/^(?:请你?|帮我|给我|麻烦你?|先|把|将|现在|这个|当前的?){0,7}/u, '')
    .replace(/(?:一下|就行|就好|吧|呗|哈|呀|啊|哦|[被背]$){1,2}$/u, '')
  const target =
    /^(客户端|界面|奥德赛)?的?(深色|暗色|浅色|亮色)?(主题|外观|模式)?(?:给我|帮我)?(?:切换?|改|换|调|设(?:置)?)(?:到|成|为|回)(深色|暗色|浅色|亮色)的?(主题|外观|模式)?$/u.exec(
      text,
    )
  if (!target || !(target[1] || target[3] || target[5])) return
  const from = colors.get(target[2] ?? ''),
    to = colors.get(target[4]!)!
  if (from === to) return
  return { from, to }
}

type Edge = 'left' | 'right' | 'bottom'
type Setting = Extract<ClientControl, { kind: 'panel' | 'tab' }>
type Program = { actions: Setting[]; keep: Edge[] }
const panes = {
  left: ['左侧', '左边', '左手边'],
  right: ['右侧', '右边', '右手边'],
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
    const role = /^(侧边栏|侧栏|侧屏|边栏|面板|抽屉|栏|屏)/u.exec(head)?.[0]
    // Speech sometimes joins a demonstrative and its noun. Phonetic
    // matching is confined to this slot after a literal edge. Verbs,
    // constraints and sides must still parse word for word.
    const pair = !role && ['那栏', '这栏', '面板'].some((label) => sameLabel(head.slice(0, 2), label))
    return { side, rest: head.slice(role?.length ?? (pair ? 2 : sameLabel(head.slice(0, 1), '栏') ? 1 : 0)) }
  }
}

// Parse effects as assignments to independent properties. No unknown
// words, unnamed negations or repeated subjects are dropped. A resident
// tab also owns the right edge, so it cannot satisfy "keep right".
export function layoutProgram(raw: string): Program | undefined {
  if (
    raw.length > 100 ||
    !/[左右底下]/u.test(raw) ||
    !/(?:别动|不动|不变|照旧|保持|不要动|不用动|文件|知识库|工作|对话)/u.test(raw)
  )
    return
  let rest = spoken(raw).replace(end, '')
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
    const subject = act.kind === 'tab' ? 'right' : act.panel
    if (view.shell?.[subject] === undefined) throw Error('没有看到所有要调整的面板，已停止操作')
  }
  const before = JSON.stringify(values(view))
  return {
    steps: a.actions.map((go) => ({ go })),
    verify(v: InterfaceSnapshot) {
      if (JSON.stringify(values(v)) !== before) throw Error('要保留的面板已发生变化，已停止后续操作')
    },
  }
}
