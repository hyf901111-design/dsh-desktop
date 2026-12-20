import {
  interfaceFields,
  safeInterfaceQuery,
  type InterfaceChange,
  type InterfaceSnapshot,
} from '../../shared/command-interface'
import type { KnowledgeFilter } from '../../shared/knowledge-library'
import { formFilter, relativeOrder, spokenFields } from './interface-form'
import { sameLabel } from './interface-sounds'

// One constraint per field. A requirement to keep a value is a precondition,
// never a request to select that value. A literal belongs only to search.
// Neither a model nor a row name can introduce a field, a verb or an option.
type Cell = { field: string; id: string; direction?: string; keep?: true }
type Atom = { cell: Cell; exact: boolean; label?: string; sounds?: ('limit' | 'link')[] }
const noScope = '没有确认全部条件，已保留原来的列表'
const glue = /然后|之后再|接着|同时|并且|顺便|下一步|再帮我|再把|另外|再加(?:上)?(?:一?个)?条件/u
const start = /^(?:哎|嗯|好|哦|那|请你?|现在|当前|麻烦你?|帮我|给我|替我|先|再|继续|把|将|就|这边|这个|在这里){0,9}/u
const tail = /(?:就行|就好|[啊呀哦吧哈呗]){1,3}$/u
const switchField =
  /^(?:(任务类型|任务状态|类型|状态|类别|分类|栏目|标签页|选项卡|页签|文件来源|来源|文件格式|格式|当前列表|列表|当前结果|结果)(?:都|也|先)?)?(切换?[到回成]|换[成回到]|改[成回为]|调整?[到成为回]|设(?:置)?[成为]|选[到回择]|限定[成为到在]|限制[成为到在]|只[看留]|只显示|仅显示|筛选出?|保留|保持|沿用)(.+)$/u
const statusWords: Record<string, string> = {
  已启用: 'enabled',
  正在运行: 'enabled',
  开启: 'enabled',
  运行中: 'enabled',
  启动: 'enabled',
  正在启动: 'enabled',
  暂停: 'paused',
  暂停中: 'paused',
  完成: 'completed',
  已经完成: 'completed',
  已结束: 'completed',
}
function option(text: string, surface: string): Atom | undefined {
  const schema = spokenFields(surface)
  if (!schema) return
  // Treat a common sound-alike as a witness only. The action must be present
  // literally in at least one complete reading.
  let found = switchField.exec(text)
  const explicit = !!found
  if (!found) {
    const prefix = /^(?:当前列表|当前结果|列表|结果|类型|状态|分类|类别)?/u.exec(text)![0]
    const head = text.slice(prefix.length, prefix.length + 2)
    const verb = ['切到', '切回', '改成', '改为', '调到', '选到', '限定', '限制'].find((w) => sameLabel(w, head))
    if (verb) found = switchField.exec(prefix + verb + text.slice(prefix.length + 2))
  }
  if (!found) return
  const [, role, verb, spoken] = found
  const keep = /^(?:保持|保留|沿用)$/u.test(verb!)
  if (keep && !role) return
  const actualRole = role?.replace(/^类别$/u, '分类').replace(/^任务状态$/u, '状态')
  const generic = !actualRole || /^(?:当前)?(?:列表|结果)$/u.test(actualRole)
  const matches: Atom[] = []
  for (const [field, definition] of Object.entries(schema)) {
    if (field === 'sort' || (!generic && !definition.roles.includes(actualRole!))) continue
    let value = spoken!
    if (field === 'status') value = value.replace(/的?任务$/u, '')
    if (field === 'type') value = value.replace(/^(全部|所有)状态$/u, '$1')
    if (field === 'category') value = value.replace(/(?:这|那)?一?(?:类|栏|分类|页签|选项卡)$/u, '')
    if (field === 'formats' || field === 'sources') value = value.replace(/的?(?:文件|资料|文档)$/u, '')
    if (field === 'sources') value = value.replace(/^(?:用户|我)?(?:自己|亲自|手动)(?=上传$)/u, '手动')
    if (field === 'status' && Object.hasOwn(statusWords, value))
      value = interfaceFields.status[statusWords[value]! as keyof typeof interfaceFields.status]
    for (const { name, id } of definition.values) {
      if (id === 'all' && generic) continue
      const exact = value.toUpperCase() === name.toUpperCase()
      const closed = !generic && id !== 'all' && name.length >= 2 && sameLabel(value, name)
      if (!exact && !closed) continue
      matches.push({
        cell: { field, id, ...(keep && { keep: true as const }) },
        exact: explicit && exact,
        ...(explicit && !exact && closed && { label: value }),
      })
    }
  }
  if (
    !matches.length ||
    matches.some((m) => m.cell.field !== matches[0]!.cell.field || m.cell.id !== matches[0]!.cell.id)
  )
    return
  return matches.find((m) => m.exact) ?? matches[0]
}

const box = '(?:搜索|检索|查询|查找)(?:框|栏|条件|内容|范围|词|关键[词字])?|关键[词字]'
const clear = new RegExp('^(?:(?:清空|清除|清掉|清理)(?:' + box + ')|(?:' + box + ')(?:清空|清除|清掉|清理))$', 'u')
const query = new RegExp('^(?:' + box + ')(?:设为|设成|改成|限定[在为到成]|限制[在为到成])(.+)$', 'u')
function search(text: string): Atom | undefined {
  if (clear.test(text)) return { cell: { field: 'search', id: '' }, exact: true }
  const scope = query.exec(text)
  const related = /^(.)显示(.)(.+?)(?:有关|相关)的(?:项目|结果|条目|任务|工具|文件)$/u.exec(text)
  if (
    related &&
    (!['只', '仅'].some((k) => sameLabel(k, related[1]!)) || !['与', '跟', '和'].some((k) => sameLabel(k, related[2]!)))
  )
    return
  const ordinary = /^(?:搜(?:一搜|索)?|检索|查找)(?:一下|下)?(.+)$/u.exec(text)
  const raw = scope
    ? /(?:限定|限制)在.+上$/u.test(text)
      ? scope[1]!.slice(0, -1)
      : scope[1]
    : (related?.[3] ?? ordinary?.[1])
  if (!raw) return
  const named = /^(.+?)(?:这|那)?([一二两三四五六七八九十俩1-9])(?:个)?字$/u.exec(raw)
  const id = named?.[1] ?? raw
  if (
    named &&
    [...id].length !== ('一二三四五六七八九十'.indexOf(named[2]!.replace(/[两俩]/u, '二')) + 1 || Number(named[2]))
  )
    return
  if (
    !safeInterfaceQuery(id) ||
    !/^[a-zA-Z0-9\p{Script=Han}_-]{1,35}$/u.test(id) ||
    /筛选|切到|打开|选中|显示|搜|清除|重置|改成|限定|输入|点击|包含|名字|内容里|的文件|排序|执行|只看|还有|然后|继续|以及|再|不要|别|多少|几个|条目/u.test(
      id,
    )
  )
    return
  const sounds: ('limit' | 'link')[] = []
  if (related && !/[只仅]/u.test(related[1]!)) sounds.push('limit')
  if (related && !/[与跟和]/u.test(related[2]!)) sounds.push('link')
  return { cell: { field: 'search', id }, exact: !sounds.length, sounds }
}

function parseAtom(raw: string, surface: string): Atom | undefined {
  const body = raw.replace(start, '').replace(tail, '')
  if (!body) return
  if (surface === 'knowledge' && /^按/u.test(body)) {
    const result = relativeOrder(body.replace(/第[一1](?:个|位|项)?$/u, '最前'))
    if (result?.cells.length === 1) return { cell: result.cells[0]!, exact: result.exact }
    const sort =
      /^按(?:照)?(?:文件)?(大小|体积|更新日期|更新时间|名称|文件名)(?:进行)?(升序|降序)(?:排列|排序)?$/u.exec(body)
    if (sort)
      return {
        cell: {
          field: 'sort',
          id: /大小|体积/u.test(sort[1]!) ? 'size' : /日期|时间/u.test(sort[1]!) ? 'updatedAt' : 'name',
          direction: sort[2],
        },
        exact: true,
      }
  }
  return option(body, surface) ?? search(body)
}

function scan(raw: string, surface: string) {
  if (
    !spokenFields(surface) ||
    raw.length > 120 ||
    /[A-Za-z0-9]\s+[A-Za-z0-9]/u.test(raw) ||
    /[?？]|为什么|要不|要是|还是|或者|是否|可能|比如|如果|不[许要想用]|没让|算了|(?:同事|别人|[他她你我])说|下次|稍后|发送|关闭|新建|删除|执行|授权|[<>]/u.test(
      raw,
    )
  )
    return
  const joined = raw.normalize('NFKC').replace(/[\s,、。!;]+/gu, '')
  // ASR sometimes elides the pause between two assignments. Only split
  // before a complete field name plus operation, never at a file/row label.
  const text = joined
    .replace(start, '')
    .replace(
      /(?<=[\p{Script=Han}A-Za-z0-9])(?=(?:任务状态|任务类型|分类|文件格式|文件来源|搜索范围|查询范围|检索范围)(?:都|也)?(?:保留|保持|改[成回为]|切[到回]|限[制定]|设(?:置)?[为成]|调[到成]))/gu,
      '，',
    )
    .replace(/(?<=类|分类|一栏|页签)(?=.(?:显示)(?:.)(?:.+)(?:相关|有关)的)/gu, '，')
  const clauses = text
    .split(glue)
    .flatMap((part) => part.split('，'))
    .filter((part) => !!part.replace(start, ''))
  if (
    clauses.length < 2 ||
    clauses.length > 4 ||
    /(?:然后|之后再|接着|同时|并且|顺便|下一步|再帮我|再把|另外)$/u.test(joined)
  )
    return
  const steps = clauses.map((part) => parseAtom(part, surface))
  if (!steps.every((item): item is Atom => !!item)) {
    // A known first clause must not cause an unfinished second filter
    // to be silently dropped by a single-field fallback.
    if (
      steps.some(Boolean) &&
      clauses.some(
        (part, i) =>
          !steps[i] && /(?:限定|限制|[改切调换][回到成]|设[为成]|只看|只显示|清[空掉除]|保留|选到)/u.test(part),
      )
    )
      return 'incomplete'
    return
  }
  if (new Set(steps.map((x) => x.cell.field)).size !== steps.length) return 'incomplete'
  return steps
}

export function batchCandidate(text: string, surface: string) {
  return !!scan(text, surface)
}
function combine(raw: string, local: string | undefined, surface: string) {
  const a = scan(raw, surface)
  const b = local ? scan(local, surface) : a
  if (!a && !b) return
  if (!a || !b || a === 'incomplete' || b === 'incomplete' || a.length !== b.length) throw Error(noScope)
  for (const [i, { cell, exact, label, sounds }] of a.entries()) {
    const alt = b[i]!
    if (JSON.stringify(cell) !== JSON.stringify(alt.cell)) throw Error(noScope)
    // A spoken value may be a homophone in both streams. This is allowed
    // only for an explicit field + literal verb and a unique enum option.
    const complementary = sounds && alt.sounds && sounds.every((part) => !alt.sounds!.includes(part))
    if (!exact && !alt.exact && (!local || (!complementary && (!label || label !== alt.label)))) throw Error(noScope)
  }
  return a.map((atom) => atom.cell)
}

export function listBatch(raw: string, local: string | undefined, view: InterfaceSnapshot) {
  if (view.surface !== 'scheduled' && view.surface !== 'integrations') return
  const cells = combine(raw, local, view.surface)
  if (!cells) return
  if (view.busy) throw Error(noScope)
  // The integrations tab controller clears the previous query on tab
  // change. Do not submit a literal to the old category and then lose it.
  if (view.surface === 'integrations' && cells[0]?.field === 'search' && cells[0].id)
    throw Error('请先指定分类再给出搜索词，当前列表未改变')
  const steps: InterfaceChange[] = []
  for (const { field, id, keep } of cells) {
    if (field === 'search') {
      if (!view.fields.search || !safeInterfaceQuery(id)) throw Error(noScope)
      steps.push({ field, value: id })
      continue
    }
    if (
      (field !== 'category' && field !== 'status' && field !== 'type') ||
      !view.fields[field]?.includes(id) ||
      (keep && view.selected?.[field] !== id)
    )
      throw Error(noScope)
    // Include unchanged selections in the plan. The renderer observes a
    // matching value without a click and checks that the handle still exists.
    steps.push({ field, value: id } as InterfaceChange)
  }
  return steps
}

// A cell already satisfied on entry must remain satisfied while the others
// change. In particular, a "keep" clause may never become a repair write.
export function batchWitness(steps: InterfaceChange[], before: InterfaceSnapshot) {
  const verified = new Set(
    steps.filter((step) => step.field !== 'search' && before.selected?.[step.field] === step.value),
  )
  return (view: InterfaceSnapshot, step: InterfaceChange) => {
    verified.add(step)
    return (
      !view.busy &&
      Array.from(verified).every((want) =>
        want.field === 'search'
          ? view.facts.search === (want.value ? '已输入搜索词' : '搜索框为空')
          : view.selected?.[want.field] === want.value,
      )
    )
  }
}

export function libraryBatch(raw: string, local: string | undefined, base: KnowledgeFilter) {
  const cells = combine(raw, local, 'knowledge')
  if (!cells) return
  if (cells.some((c) => c.keep || !['formats', 'sources', 'sort', 'search'].includes(c.field))) throw Error(noScope)
  const filter = formFilter(
    base,
    cells.filter((c) => c.field !== 'search'),
  )
  const word = cells.find((c) => c.field === 'search')
  if (word) {
    if (word.id) filter.query = word.id
    else delete filter.query
  }
  return filter
}
