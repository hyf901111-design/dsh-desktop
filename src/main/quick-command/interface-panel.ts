import type { InterfaceSnapshot } from '../../shared/command-interface'
import { classify, type Interpret } from './interface-choice'
import { sameLabel } from './interface-sounds'

const edge = { 左: 'left', 右: 'right', 底: 'bottom', 下: 'bottom' } as const
const shape =
  /^(?:请你?|帮我|替我|给我|麻烦你?|再|先){0,4}(?:把|将)([左右下底])(?:方|部|侧|面|边|手边|下)?(?:的|这|那|块|个|一|整|大|小){0,6}(?:(?:还|现在|当前|原来|刚)?(折叠|收|藏|开|展|合|隐藏|关)(?:起|开|着|了|在|来)*的)?(?:侧边栏|侧栏|边栏|栏|面板|抽屉|侧屏|屏)(?:帮我|给我|替我|先|再){0,2}(\p{Script=Han}{2,6}?)(?:一?下|吧|哈|呀|呗|啊)*$/u
const noAction =
  /没|不|别|先|再|假|问|念|读|确认|知道|对吗|告诉|说|是否|哪个|什么|应该|能|可能|想|取消|等等|如果|算了|有没有|删除|点击|按下|发送|输入|查看|改|换|移动|复制|还原|保存|新建|重置|清空|移除|卸载|锁|转发|[吗呢么]|点开|左右|右边|左边|关闭程序/u
// The model may confirm the sense of a short directional verb only.
// Ownership, physical role, operation family and evidence of direction
// all have to be established locally, on both final readings.
export function panelPhrase(raw: string) {
  if (raw.length > 66) return
  const text = raw.normalize('NFKC').replace(/[\s,，。！!]/gu, '')
  const clause = shape.exec(text)
  if (!clause) return
  const panel = edge[clause[1] as keyof typeof edge]
  const verb = clause[3]!
  if (noAction.test(verb)) return
  const outward = /(?:开来?|开|出(?:来)?|出来|展现|露面|显示)$/u.test(verb)
  const inward = /(?:回去|回|起来|进去|合上|合拢|缩小|隐去|收好|藏好|收拢|折叠|隐藏)$/u.test(verb)
  if (outward === inward) return
  const was = clause[2]
  return { panel, verb, open: outward, prior: was ? was === '开' || was === '展' : undefined }
}
export async function confirmPanel(
  raw: string,
  local: string | undefined,
  view: InterfaceSnapshot,
  interpret: Interpret,
  signal: AbortSignal,
) {
  const a = panelPhrase(raw),
    b = local ? panelPhrase(local) : a
  if (!a && !b) return
  if (!a || !b || a.panel !== b.panel || a.open !== b.open || a.prior !== b.prior || !sameLabel(a.verb, b.verb))
    throw Error('两次识别的面板或动作不同，未调整界面')
  const state = view.shell?.[a.panel]
  if (state === undefined || (a.prior !== undefined && state !== a.prior))
    throw Error('这个面板的当前状态与描述不符，未调整界面')
  const response = await classify(
    interpret,
    '只判断给面板用的动词表示什么。只能返回 JSON 数组。展开显示返回 ["expand"]，收起隐藏返回 ["collapse"]。' +
      '其他功能、歧义、不通顺或无法确定时返回 []。' +
      JSON.stringify({ object: '客户端可折叠面板', verb: a.verb }),
    signal,
  )
  if (!Array.isArray(response) || response.length !== 1 || response[0] !== (a.open ? 'expand' : 'collapse'))
    throw Error('无法确认要展开还是收起面板')
  return { kind: 'panel' as const, panel: a.panel, open: a.open }
}
