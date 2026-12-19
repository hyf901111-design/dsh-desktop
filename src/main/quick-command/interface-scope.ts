import { interfaceFields, type InterfaceSnapshot } from '../../shared/command-interface'
import { groupLabels, taskFacets } from './interface-facets'
import { interfaceLabels } from './interface-speech'

const words = (s: string) => interfaceLabels(s.normalize('NFKC').replace(/[\s，,。]/gu, '')).toUpperCase()
const count = /几[个条项份种]|多少|总数|数量|条数|数清|数一?下|总共|一共/u
const read =
  /[?？]|哪|有没|叫|什么|咋|啥|吗|呢|是不是|怎么|开着|关着|开关|状态|念|读|报[出一下给]|看[一看下]|查[一查下]|告诉|核对|确认|列出|名字|名称|标题|各自|分别|序号|第[一二三四五六七八九十\d]/u
const write =
  /切[去到回换]|[换改设调转][成到为回]|挪到|回到|进[去入]|去到|(?:再|请|先|帮我|你|麻烦|想)去|点[一选开下]|打开(?!的|着|没|了[吗么没])|只(?:想)?[留看要显]|仅(?:显|留|看)|重置|清[掉空除]|去掉|过滤出|筛选?[出成到]|筛一下|搜[索一下]|查找|分组|恢复|关闭(?!的|了[吗没])|新建|刷新|撤[回销]|添加|移除|关掉|帮我[开关]|选中|设置|记住|只保留/u
const labels = Object.entries(interfaceFields.category)

function categories(text: string) {
  const subject = text.replace(
    /插件中心|应用中心|应用程序|客户端应用|这个应用|当前应用|应用内|应用模式|插件管理页/gu,
    '',
  )
  return labels.filter(([, label]) => subject.includes(label))
}

// Tab badges are counts of the entire category. Rows and switch states
// belong to just the currently displayed category, possibly filtered.
// Never satisfy a failed navigation by reporting an unrelated list.
function categoryRead(view: InterfaceSnapshot, text: string, witness?: string) {
  const selected = view.selected?.category
  if (!selected || !Object.hasOwn(interfaceFields.category, selected)) return
  const current = interfaceFields.category[selected as keyof typeof interfaceFields.category]
  const matches = categories(text)
  if (matches.length !== 1) return
  const [key, label] = matches[0]!
  const mentioned = witness ? categories(witness) : []
  if (mentioned.length && mentioned.every(([id]) => id !== key)) throw Error('两次识别的分类不同，请指定一个分类')
  if (key === selected) return
  const total = view.groups?.['category.' + key]?.count
  const otherColumns =
    /启用|停用|开[着的没关]|关[着的]|是[开关]|开启|状态|禁用|关闭|名字|名称|叫什么|列出|读|念|分别|哪些|查[一查下]|有没|结果|筛选|搜索|匹配|关键词|(?:第|前|后|倒数)[一二三四五六七八九十两0-9]|占[比了]|百分|比例|可用|运行|安装/u
  if (total !== undefined && count.test(text) && !otherColumns.test(text)) {
    return label + '分类共 ' + total + ' 项（当前显示' + current + '）'
  }
  throw Error('当前显示的是' + current + '分类，请先切到' + label + '再核对明细')
}

type Exclusion = { base: string; omit: string; title: string; all: boolean }
const states = Object.keys(interfaceFields.status)
function excluded(raw: string): Exclusion | undefined {
  const all = /所有任务|全(?:部|部的)任务|筛选前|过滤前|未筛选时/u.test(raw)
  const text = raw.replace(/有没有|是不是|对不对/gu, '')
  const hit =
    /(?:除了?|排除|除去)(?:已)?(完成|暂停|开启|全局|组件)(?:的)?(?:任务)?(?:以外|之外)?|(?:还?没(?:有)?|未)(完成|做完|办完|执行完|暂停|开启)/u.exec(
      text,
    )
  if (!hit) return
  const omitted = taskFacets(hit[1] ?? hit[2]!)
  const key = omitted.types[0] ?? omitted.states[0]
  if (!key) return
  const rest = taskFacets(text.slice(0, hit.index) + text.slice(hit.index + hit[0].length))
  const isState = states.includes(key)
  if ((isState ? rest.states : rest.types).length || rest.states.length + rest.types.length > 1)
    throw Error('请分别说明要排除的范围')
  const base = rest.states[0] ?? rest.types[0] ?? 'results'
  const omit = base === 'results' ? key : isState ? key + '.' + base : base + '.' + key
  return {
    base,
    omit,
    title: (groupLabels[base] ?? '') + (key === 'completed' ? '未完成' : '排除' + groupLabels[key] + '后'),
    all,
  }
}

function complement(view: InterfaceSnapshot, text: string, witness?: string) {
  const target = excluded(text)
  if (!target) return
  if (witness && JSON.stringify(excluded(witness)) !== JSON.stringify(target)) throw Error('未听清要排除的范围')
  const { base, omit, all, title } = target
  const source = view.groups?.[base],
    remove = view.groups?.[omit]
  const population = all ? view.taskTotals?.[base] : source?.count
  const except = all ? view.taskTotals?.[omit] : remove?.count
  if (
    !source ||
    !remove ||
    population === undefined ||
    except === undefined ||
    !Number.isSafeInteger(except) ||
    !Number.isSafeInteger(population) ||
    except < 0 ||
    except > population ||
    remove.count > source.count
  )
    throw Error('无法核实这个范围的任务数')
  const visible = source.count - remove.count
  const n = population - except
  if (visible > n) throw Error('任务列表已变化，请重新核对')
  const heading = (all ? '全部任务中，' : view.facts.filters ? view.facts.filters + '。' : '') + title + ' ' + n + ' 条'
  const names = /叫|哪些|哪几|列出|读|念|名称|名字|标题|说一?下.{0,6}哪/u.test(text)
  if (all && visible !== n)
    return heading + '（当前筛选内 ' + visible + ' 条）' + (names ? '。当前筛选隐藏了部分名称' : '')
  if (!n || !names) return heading
  if (source.names.length !== source.count || source.attributes?.length !== source.count)
    throw Error(heading + '。请缩小范围以核对名称')
  const labels = source.names.filter(
    (_, i) => !omit.split('.').every((id) => source.attributes?.[i]?.some((tag) => tag === id)),
  )
  if (labels.length !== n || labels.length > 6) throw Error(heading + '。请缩小范围以核对名称')
  return heading + '，分别为' + labels.join('、')
}

// Handle population boundaries before generic matching, only for reads.
// A negative predicate never expands into a new list filter.
export function scopedListReading(view: InterfaceSnapshot, raw: string, local?: string) {
  if (!['scheduled', 'integrations'].includes(view.surface)) return
  const text = words(raw),
    witness = local && words(local)
  if (write.test(text) || (witness && write.test(witness)) || (!read.test(text) && !count.test(text))) return
  if (view.busy) throw Error('列表仍在加载，请稍后再查')
  if (view.surface === 'integrations') return categoryRead(view, text, witness)
  return complement(view, text, witness)
}
