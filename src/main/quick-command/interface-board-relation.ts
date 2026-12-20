import type { CanvasInspection, CanvasNodeSummary } from '../../../packages/dsh-research-task-runtime/canvas-actions.js'
import { validateProposed } from './interface-spatial'

// A relation names two distinct live objects. Both observations must agree
// on their roles, even when two potential sources happen to have equal sizes.
type Axis = 'width' | 'height'
type Relation = { source: string; target: string; axes: Axis[]; checked: string }
type Address = (raw: string) => { matches: CanvasNodeSummary[]; selection?: string[] }

const metric = '(宽高|尺寸|大小|宽度?|高度?|大)'
const subject = '(.{2,42}?)'
const edit = '(?:改|调|调整|设|设置|改动|修改)(?:成|到|为|得)?'
const same = '(?:一[样致]|相同|相等|同(?=[宽高]))'
const reference = new RegExp(
  `^(?:按(?:照)?|照着|参考|参照|以)${subject}的?${metric}(?:为准|为标准|来|作为参照)?(?:给我|帮我)?(?:把|将|让)?${subject}${edit}${same}的?${metric}?$`,
  'u',
)
const destination = new RegExp(
  `^(?:把|将|让)?${subject}的?${metric}?${edit}(?:跟|和|与|像)${subject}(?:的?${metric})?${same}的?${metric}?$`,
  'u',
)
// A bare "A and B" with a shared edit after both nouns has no
// distinguished reference. Only one-way alignment belongs here.
const align = new RegExp(
  `^(?:把|让|将)${subject}的?${metric}?(?:跟|和|与|向)${subject}(?:的?${metric})?(?:保持)?${same}的?${metric}?$`,
  'u',
)
const preserve =
  /(?:而|另外|同时)?(宽度?|高度?)(?:请|你|就|先|给我)?(?:照旧|别动|留着|保持(?:原样|不变)?|不动|不变|不用动|不要改动?)$/u
const axis = (label: string): Axis[] =>
  /^宽度?$/u.test(label) ? ['width'] : /^高度?$/u.test(label) ? ['height'] : ['width', 'height']

export function sizeRelation(raw: string): Relation | undefined {
  if (
    raw.length > 135 ||
    /[?？吗呢]|(?:位置|格式|正文|文本框|表格|图片|幻灯|文件|窗口|菜单|模板|网页|面板|按钮|侧栏|草稿|标签|页面|字体|字号|标题|名字|颜色)/u.test(
      raw,
    )
  )
    return
  const full = raw
    .normalize('NFKC')
    .replace(/[\s,。!]/gu, '')
    .replace(/^(?:请你?|帮我|麻烦你?|替我|给我|我想|再|先|就|只|现在){0,5}/u, '')
    .replace(/(?:哈|吧|哦|呗|呀|啊|就好|谢谢|就行了?)$/u, '')
  const protectedMetric = preserve.exec(full)
  const text = protectedMetric ? full.slice(0, protectedMetric.index) : full
  if (
    !/(?:一样|一致|相等|相同|同[宽高])/u.test(text) ||
    /别|不|没|刚才|说|问|想|之前|假如|如果|还是|等一|撤|算了|取消|删除|复制|改名|命名|提交|发给|发送|密码|转账|支付|打开|切换|以及|然后|再把|并且|同时|其他|怎么|建议|是否|能否/u.test(
      text,
    )
  )
    return
  const from = reference.exec(text)
  const to = from ? null : (destination.exec(text) ?? align.exec(text))
  if (!from && !to) return
  const [source, target, ...fields] = from
    ? [from[1]!, from[3]!, from[2], from[4]]
    : [to![3]!, to![1]!, to![2], to![4], to![5]]
  if (
    !source ||
    !target ||
    [source, target].some((key) =>
      /宽度|高度|尺寸|[与跟和]|调[成为到]|设置|改[成为到]|设为|改变|原样|另一个|新建|[+-]\d/u.test(key),
    )
  )
    return
  const metrics = fields.filter((v): v is string => !!v).map(axis)
  const axes = metrics[0]
  if (
    !axes ||
    metrics.some((value) => value.join() !== axes.join()) ||
    (protectedMetric && axes.includes(axis(protectedMetric[1]!)[0]!))
  )
    return
  return { source, target, axes, checked: text }
}

export function matchSize(view: CanvasInspection, { source, target, axes }: Relation, address: Address) {
  const from = address(source),
    to = address(target)
  const origin = from.matches[0],
    node = to.matches[0]
  if (from.matches.length !== 1 || to.matches.length !== 1 || !node || !origin || origin.id === node.id)
    throw Error('请分别指定一张参照卡片和一张要调整的卡片')
  for(const [key,card] of [[source,origin],[target,node]] as const){
    const bare=key.replace(/(?:那张|这张|的|卡片|组件|卡块)+$/u,'')
    if(view.nodes.some(n=>n!==card&&n.title&&(n.title===key||n.title===bare)))
      throw Error('卡片名称与位置有歧义，请另选一种指代方式')
  }
  const fields: Partial<Record<Axis, number>> = {}
  for (const key of axes) {
    const schema = node.capabilities?.fields?.[key]
    const value = origin.bounds[key]
    if (
      schema?.type !== 'number' ||
      !Number.isInteger(value) ||
      value < (schema.minimum ?? 80) ||
      value > (schema.maximum ?? 4096)
    )
      throw Error('这张卡片无法使用参照尺寸，已保留原样')
    fields[key] = value
  }
  return {
    changes: validateProposed(view, [{ id: node.id, fields }]),
    selection: from.selection ?? to.selection,
    reference: { id: origin.id, selected: !!from.selection },
  }
}
