import { interfaceFields, type CategoryId, type InterfaceSnapshot } from '../../shared/command-interface'
import { groupLabels, taskFacets } from './interface-facets'
import { listReceipt } from './interface-list-receipt'
import { interfaceLabels } from './interface-speech'

const words = (s: string) =>
  interfaceLabels(s.normalize('NFKC').replace(/[\s，,。]/gu, ''))
    .toUpperCase()
    .replace(/M\.?C\.?P/gu, 'MCP')
const count = /几[个条项份种]|多少|总数|数量|条数|数清|数一?下|总共|一共/u
const read =
  /[?？]|哪|有没|叫|什么|咋|啥|吗|呢|是不是|怎么|对吧|没错吧|开着|关着|开关|状态|念|读|报[出一下给]|看[一看下]|查[一查下]|告诉|核对|确认|列出|名字|名称|标题|各自|分别|序号|第[一二三四五六七八九十\d]/u
const write =
  /切[去到回换]|[换改设调转][成到为回]|挪到|回到|进[去入到]|跳到|去到|(?:再|请|先|帮我|你|麻烦|想)去|点[一选开下]|打开(?!的|着|没|了[吗么没])|只(?:想)?[留看要显]|仅(?:显|留|看)|重置|清[掉空除]|去掉|过滤出|筛选?[出成到]|筛一下|搜[索一下]|查找|分组|恢复|关闭(?!的|了[吗没])|新建|刷新|撤[回销]|添加|移除|关掉|帮我[开关]|选中|设置|记住|只保留/u
const labels = Object.entries(interfaceFields.category)

function categories(text: string) {
  const subject = text.replace(
    /插件中心|应用中心|应用程序|客户端应用|这个应用|当前应用|应用内|应用模式|插件管理页/gu,
    '',
  )
  // A status-modified noun under a demonstrative refers to a row of
  // the visible list, even when the noun is also the name of a tab.
  // "…的插件" may describe an MCP tool. "插件里…" names the other tab.
  // Resolve this before requesting any data from a non-current category.
  const pointed =
    /^(?:那|这[个些里页边]|当前|现在|刚才的|目前|上面|这里|接着|其中|这批|这些|本页)/u.test(subject) ||
    /(?:这|当前|本|现在|眼前|该)(?:一?个|一|的|选中的)?(?:分类|类别|列表|结果|页签|栏目|标签页|页)/u.test(subject) ||
    labels.some(([key, label]) => key !== 'plugins' && subject.includes(label))
  const scoped = pointed
    ? subject.replace(
        /((?:没(?:有)?启用|未启用|已启用|启用|开着|关着|停用|禁用|开启|关闭)的)(插件)(?!中心|管理|分类|类别|栏|页|里|下|中|标签)/gu,
        '$1条目',
      )
    : subject
  return labels.filter(([, label]) => scoped.includes(label))
}

const otherColumns =
  /启用|停用|开[着的没关]|关[着的]|是[开关]|开启|状态|禁用|关闭|名字|名称|叫什么|列出|读|念|分别|哪些|哪几|有啥|有什么|列一下|第|排在|查[一查下]|有没|结果|筛选|搜索|匹配|关键词|(?:第|前|后|倒数)[一二三四五六七八九十两0-9]|占[比了]|百分|比例|可用|运行|安装/u

function inspectionScope(raw: string) {
  const text = words(raw)
  if (
    raw.length > 100 ||
    write.test(text) ||
    (!read.test(text) && !count.test(text)) ||
    !otherColumns.test(text) ||
    /搜索|筛选|关键词|匹配|过滤|结果/u.test(text)
  )
    return
  const named = categories(text)
  return named.length === 1 ? (named[0]![0] as CategoryId) : undefined
}

// The request itself must name one category. No off-tab search,
// speculative prefetch or interpretation of a hidden control.
export function readCategory(raw: string, local?: string) {
  const id = inspectionScope(raw)
  return id && (!local || inspectionScope(local) === id) ? id : undefined
}

function projectCategory(view: InterfaceSnapshot, key: string, total?: number): InterfaceSnapshot | undefined {
  const preview = view.categoryPreview
  if (!preview || preview.id !== key || preview.results.count !== total || !view.fields.category?.includes(key)) return
  const { results, enabled } = preview
  if (
    !Number.isSafeInteger(enabled) ||
    enabled < 0 ||
    enabled > total ||
    results.names.length !== Math.min(6, total) ||
    results.attributes?.length !== results.names.length
  )
    return
  const group = (state: 'on' | 'off', count: number) => {
    const names = results.names.filter((_, i) => results.attributes![i]?.[0] === state)
    return { count, names, attributes: names.map(() => [state]) }
  }
  const facts: InterfaceSnapshot['facts'] = {
    count: '共 ' + total + ' 项',
    breakdown: '已启用 ' + enabled + ' 项，未启用 ' + (total - enabled) + ' 项',
  }
  if (results.names.length) facts.names = (total > 6 ? '前 6 项为' : '名称为') + results.names.join('、')
  return {
    token: view.token,
    surface: view.surface,
    fields: {},
    facts,
    groups: { results, on: group('on', enabled), off: group('off', total - enabled) },
  }
}

// Badges count the entire tab. A separate list projection can answer
// off-tab questions but must not inherit the active tab's text filter.
function categoryRead(view: InterfaceSnapshot, text: string, witness?: string) {
  const selected = view.selected?.category
  if (!selected || !Object.hasOwn(interfaceFields.category, selected)) return
  const current = interfaceFields.category[selected as keyof typeof interfaceFields.category]
  const matches = categories(text)
  // Directory totals and row states have different populations. A request
  // for both is answered in two parts. Never project unseen row switches
  // from a tab badge, or silently activate each tab to collect them.
  if (
    !matches.length &&
    view.facts.choices &&
    /(?:所有|全部|各个|每个)(?:分类|类别|栏目)/u.test(text) &&
    /工具|条目|开关/u.test(text) &&
    /状态|开关|启用/u.test(text) &&
    !/多少|几个|几项|哪[个些]|占比|比较|最多|最少/u.test(text)
  ) {
    return view.facts.choices + '。以下开关仅限当前列表。' + listReceipt(view, text)
  }
  if (matches.length !== 1) return
  const [key, label] = matches[0]!
  const mentioned = witness ? categories(witness) : []
  if (mentioned.length && mentioned.every(([id]) => id !== key)) throw Error('两次识别的分类不同，请指定一个分类')
  if (key === selected) return
  const total = view.groups?.['category.' + key]?.count
  if (total !== undefined && count.test(text) && !otherColumns.test(text)) {
    return label + '分类共 ' + total + ' 项（当前显示' + current + '）'
  }
  const projection = projectCategory(view, key, total)
  if (
    projection &&
    readCategory(text, witness) === key &&
    !/比[率例较]|百分|占[比了]|安装|运行|可用性|更多|更少|多几|少几/u.test(text)
  ) {
    return { projection, prefix: label + '分类（当前显示' + current + '）。', text, witness }
  }
  throw Error('当前显示的是' + current + '分类，请先切到' + label + '再核对明细')
}

type Exclusion = { base: string; omit: string; title: string; all: boolean }
const states = Object.keys(interfaceFields.status)
export function excluded(raw: string): Exclusion | undefined {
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
  const byStatus = /状态|执行情况|运行情况/u.test(text)
  const byType = /类型|种类/u.test(text)
  const names = byStatus || byType || /叫|哪[些几条个项]|列出|读|念|名称|名字|标题|说一?下.{0,6}哪/u.test(text)
  if (all && visible !== n)
    return heading + '（当前筛选内 ' + visible + ' 条）' + (names ? '。当前筛选隐藏了部分名称' : '')
  if (!n || !names) return heading
  if (source.names.length !== source.count || source.attributes?.length !== source.count)
    throw Error(heading + '。请缩小范围以核对名称')
  // Preserve the original row index. Names are not unique, and excluding
  // a completed task must not shift the status of the next task.
  const labels = source.names.flatMap((name, i) => {
    const tags = source.attributes![i] ?? []
    if (omit.split('.').every((id) => tags.some((tag) => tag === id))) return []
    const details: string[] = []
    for (const field of [...(byType ? [interfaceFields.type] : []), ...(byStatus ? [interfaceFields.status] : [])]) {
      const found = tags.filter((tag) => Object.hasOwn(field, tag))
      if (found.length !== 1 || !groupLabels[found[0]!]) throw Error('无法核实每条任务的属性')
      details.push(groupLabels[found[0]!]!)
    }
    return [details.length ? name + '（' + details.join('、') + '）' : name]
  })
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
