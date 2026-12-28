import { knowledgeFormats, knowledgeSources } from '../../shared/knowledge-library'
import { safeInterfaceQuery, interfaceFields } from '../../shared/command-interface'
import { withdrawnRequest } from '../../shared/spoken-navigation'
import { searchTail } from './interface-clauses'

// A repair has to fill the *same* slot twice inside a single final turn.
// In particular, never split on "不对" and run its unverified tail.
export type ListCorrection = {
  kind: 'term' | 'count'
  surface: 'list' | 'scheduled' | 'knowledge' | 'integrations'
  original: string
  text: string
}
const ban =
  /不|没|别|暂时|算了|停(?:一下|下|止|一停)|放弃|取消|撤销|打住|打断|手动操作|等(?:一?下|等)|说|好像|想过|[他她]让|他们|同事|建议|昨天|先别|之后|然后|还有|顺便|同时|再把|如果|还是|或者|能否|能不能|试试|先去|删除|点击|点开|指令|提交|转发|发送|打开|关闭|启用|执行|跳转|改[成为到]|切[到换回]|修改|新建|创建|选择|清空|搜索|查找|更改|密码|隐私|授权|验证码|密钥|支付|转账|保存|运行|脚本|先[去来]|等会|不是|反悔|别搜|别做|查一下|清[除掉]|要不|刚才|不想/u
const quoted = /^([“「‘"'])([\p{L}\d_.-]{1,24})([”」’"'])$/u
const pairs = new Map([
  ['“', '”'],
  ['「', '」'],
  ['‘', '’'],
  ['"', '"'],
  ["'", "'"],
])
function searchSlot(input: string) {
  const rest = searchTail(/^(?:请你?|帮我|给我|麻烦你?)?(?:搜(?:索)?|查找)(.*)$/u.exec(input)?.[1] ?? '')
  if (!rest || /[?？]/u.test(rest)) return
  const literal = /^(?:带有?|含有?|包含)(.+?)的(?:条目|结果)?$/u.exec(rest)?.[1] ?? rest
  const quote = quoted.exec(literal)
  const term = quote ? quote[2]! : literal
  if (quote && pairs.get(quote[1]!) !== quote[3]) return
  if (
    !/^[\p{L}\d_.-]{1,24}$/u.test(term) ||
    ban.test(term) ||
    /搜|输入|结果|选项|应用|插件|任务|[呢呀吗吧嘛]|[的了]$|就行/u.test(term) ||
    withdrawnRequest(input) ||
    !safeInterfaceQuery(term)
  )
    return
  return term
}

const counts = new Map<string, ListCorrection['surface']>([
  ...[interfaceFields.status, interfaceFields.type].flatMap((fields) =>
    Object.entries(fields)
      .filter(([id]) => id !== 'all')
      .map(([, k]) => [k, 'scheduled'] as const),
  ),
  ['已启用', 'integrations'],
  ['未启用', 'integrations'],
  ...[
    ...Object.values(knowledgeSources),
    ...Object.values(knowledgeFormats).filter((k) => k !== knowledgeFormats.other),
  ].map((k) => [k, 'knowledge'] as const),
])
export function listCorrection(raw: string): ListCorrection | undefined {
  if (!raw || raw.length > 100 || !/不对|说错了|口误/u.test(raw)) return
  const clauses = raw
    .trim()
    .replace(/[。！!]+$/u, '')
    .split(/[,，。]?(?:哦|啊|哎)?(?:不对|说错了|口误)[，,。]?/u)
  if (clauses.length !== 2) return
  const left = clauses[0]!.trim()
  const right = clauses[1]!.trim().replace(/(?:就行了?|就好|即可|谢谢)$/u, '')
  const original = searchSlot(left)
  if (original) {
    const final = searchSlot(right.replace(/^(?:我要|我是想|改成|改为|重新|应该是)/u, ''))
    if (!final || final === original || !raw.includes(final)) return
    return { kind: 'term', surface: 'list', original, text: '搜索“' + final + '”' }
  }

  // Count requests may narrow the population without changing a filter.
  // The qualifier is an enum. An action word or a second facet won't fit.
  const count =
    /^(?:等下[,，]?)?(?:本来|原本|刚才)?(?:问一?下|问|查一?下|看看|看一下|我想问)(.{2,10}?)的?(?:文件|资料)?(?:的)?(?:总数|数量|有多少|有几份|总共有几条)$/u.exec(
      left,
    )
  if (
    !count ||
    !/^(?:只|就|我是说|只算|只要|就看|我想问)?(?:当前|现在|这次)(?:的)?(?:筛的|筛选的|筛出来的|筛选结果(?:里|中)?|列表(?:里|中)?|显示的)(?:那些|这些|那部分|这部分)?[呢?？]?$/u.test(
      right,
    )
  )
    return
  const key = count[1]!
  const surface = counts.get(key)
  if (!surface) return
  const unit = surface === 'knowledge' ? '的文件有多少份' : surface === 'scheduled' ? '有几条' : '有几项'
  return { kind: 'count', surface, original: key, text: '当前列表里' + key + unit }
}
export function correctionApplies(c: ListCorrection, mode?: string) {
  return c.surface === 'list' ? mode === 'integrations' || mode === 'scheduled' : c.surface === mode
}
