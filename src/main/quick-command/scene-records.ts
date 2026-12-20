import { isDeepStrictEqual } from 'node:util'
import type { InterfaceSnapshot } from '../../shared/command-interface'
import { groupLabels } from './interface-facets'
import { syllables } from './interface-sounds'
import { sceneObjects } from './scene-objects'

const inspect = /类型|种类|类别|状态|完成情况|进度|启用情况|开关|运行情况|是[否不]|有没|还在|还是|启用[的了]?吗/u
const action =
  /搜|检索|查询框|过滤|切回|保留|清[掉了]|只看|筛[选出]|只显示|切换|打开|新建|设为|改成|切到|暂停一下|停用|恢复|删除|清空|清除|执行一下|点击|帮我(?:开|关|暂停)|帮我把/u
const prelude =
  /^(?:请你?|帮我|麻烦你?|给我|先|再|那|嗯|现在|目前|看看?|查查?|确认|核实|核对|告诉我|读|说说|念|一下|下|我想知道|问一下|那个|这个|任务|插件|技能){0,9}/u
const nouns =
  /^(?:◉(?:(?:这个|这条|那个|那条)?(?:定时任务|任务|插件|应用|技能|条目|工具))?(?:(?:和|跟|与|还有|以及)?(?=◉))?){1,5}/u
const attributes = /任务类型|启用情况|完成情况|运行情况|类型|种类|类别|状态|进度|开关|开启|启用|关闭|运行|暂停|完成/gu
function fields(frame: string) {
  const s = frame.replace(prelude, '')
  const head = nouns.exec(s)?.[0]
  if (!head) return
  const part = s.slice(head.length)
  const fields = part.match(attributes)
  if (
    !fields ||
    part
      .replace(attributes, '')
      .replace(
        /它们?|各自|分别|现在|目前|当前|具体|到底|还有|以及|有没有|是否|是不是|还是|对吧|对不对|什么|如何|怎么样?|怎样|一样|相同|一致|麻烦|告诉我|帮我|给我|一下|[的都是和跟与已未啥报说读看念查下哈呢吗呀啊吧了着?]/gu,
        '',
      )
  )
    return
  return fields
}
// A missing subject cannot be satisfied by showing totals for the
// whole list. Never choose a row from a fuzzy match, even for a read.
function requestedTitle(text: string) {
  const subject =
    /^([\p{L}\p{N}]{2,35}?)(?:这个|那条|这条|那个)?(?:插件|任务|技能)?的(?:任务|插件|技能)?(?:类型|类别|状态|完成情况|启用情况|运行情况|开关)/u.exec(
      text,
    )?.[1]
  if (
    subject &&
    fields('◉' + text.slice(subject.length)) &&
    !/这俩|那俩|这些|那个|当前|这批|匹配|过滤|列表|分类|结果|这页|里面|筛|剩|顺序|总|全部|所有|它|那几|刚才|上次|多少|哪|什么|分别|几个|前|后|第|个|条|项|^任务$|^插件$|^技能$|^工具$|全局|组件|暂停|完成|启用|开启|定时|每一?|不同|各|都有|默认|展示|显示|页面|上述/u.test(
      subject,
    )
  )
    return subject
}
function decline(name: string, labels: string[]) {
  const near = labels.filter(
    (s) =>
      s.length >= 2 &&
      (syllables(s) === syllables(name) || s.endsWith(name.slice(-2)) || s.startsWith(name.slice(0, 2))),
  )
  throw Error(
    '当前列表里没能确认「' +
      name +
      '」。' +
      (near.length === 1 ? '你指的是「' + near[0] + '」吗？' : '') +
      '请说完整名称或序号',
  )
}

export function recordDetails(view: InterfaceSnapshot, raw: string, local?: string) {
  const group = view.groups?.results
  if (
    !group?.attributes ||
    view.busy ||
    !['integrations', 'scheduled'].includes(view.surface) ||
    raw.length > 108 ||
    /(?:倒数)?第[一二三四五六七八九十0-9两]+|(?:最后|最前|前面|后面)[一二三四五六两0-9]?个/u.test(raw) ||
    !inspect.test(raw) ||
    action.test(raw) ||
    (local && action.test(local))
  )
    return
  const labels = group.names
  const entries = labels.map((name, i) => ({ name, i }))
  const scene = sceneObjects(entries, (entry) => entry.name)
  const a = scene.resolve(raw)
  const b = local ? scene.resolve(local, a) : a
  const clean = (s: string) =>
    s
      .normalize('NFKC')
      .replace(/[\s,。!「」“”]/gu, '')
      .replace(prelude, '')
  const keys = a && fields(a.frame),
    peer = b && fields(b.frame)
  if (!keys && !peer) {
    const name = requestedTitle(clean(raw))
    if (name && !a && !b) decline(name, labels)
    return
  }
  if (
    !a ||
    !b ||
    !keys ||
    !peer ||
    !isDeepStrictEqual(a.subjects, b.subjects) ||
    !isDeepStrictEqual(keys, peer) ||
    new Set(a.subjects).size !== a.subjects.length
  )
    throw Error('两次识别没能确认同一组条目和字段，请再说一下名称或序号')
  if (group.count !== labels.length || group.attributes.length !== group.count)
    throw Error('预览没有包含所有项目，请先缩小范围')
  const lines = a.subjects.map(({ i, name }) => {
    const attrs = group.attributes![i]
    if (!attrs?.length || !attrs.every((k) => Object.hasOwn(groupLabels, k))) throw Error('列表中缺少这一项的状态')
    return '第 ' + (i + 1) + ' 项' + name + '，' + attrs.map((k) => groupLabels[k]).join('、')
  })
  return {
    answer: (view.facts.filters ? view.facts.filters + '。' : '') + lines.join('。'),
    positions: a.subjects.map((n) => n.i),
  }
}
