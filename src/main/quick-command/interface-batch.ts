import {
  interfaceFields,
  safeInterfaceQuery,
  type InterfaceChange,
  type InterfaceSnapshot,
} from '../../shared/command-interface'
import type { KnowledgeFilter } from '../../shared/knowledge-library'
import { splitConstraint,politeStart } from './scene-constraints'
import { lookupObject, repeatedSearchObject, searchWordEnding, spokenSearchEnd, spokenListLiteral } from './interface-clauses'
import { keywordConditions } from './interface-projection'
import { envelopePlan } from './list-envelope'
import { echoedTaskField, formFilter, urgentTaskChoice, literalFilter, literalListSwitch, literalTaskAssignments, spokenMenuEdits, relativeOrder, retainedOrder, spokenFields } from './interface-form'
import { sameLabel, syllables } from './interface-sounds'

// One constraint per field. A requirement to keep a value is a precondition,
// never a request to select that value. A literal belongs only to search.
// Neither a model nor a row name can introduce a field, a verb or an option.
type Cell = { field: string; id: string; direction?: string; keep?: true }
type Atom = { limitVerb?: string; cell: Cell; exact: boolean; label?: string; sounds?: ('limit' | 'link')[] }
const noScope = '没有确认全部条件，已保留原来的列表'
const glue = /然后|之后再|接着|同时|并且|顺便|下一步|再帮我|再把|另外|再加(?:上)?(?:一?个)?条件/u
const start = /^(?:哎|嗯|好|哦|那|请你?|现在|当前|麻烦你?|劳驾|顺手|帮忙|帮我|给我|替我|先|再|继续|把|将|就|这边|这个|在这里){0,9}/u
const tail = /(?:就行|就好|[啊呀哦吧哈呗]){1,3}$/u
const switchField =
  /^(?:(任务类型|任务状态|类型|状态|类别|分类|栏目|标签页|选项卡|页签|文件来源|来源|文件格式|格式|当前列表|列表|当前结果|结果)(?:都|也|先)?)?(切换?[到回成]|换[成回到]|改[成回为]|调整?[到成为回]|设(?:置)?[成为]|选[到回择]|限定[成为到在]|限制[成为到在]|只[看留]|只显示|仅显示|筛选出?|保留|保持|沿用|留着)(.+)$/u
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
  if(surface==='scheduled'&&/(?:状态|类型)(?:就用|先用|放在)/u.test(text)){
    const selected=literalListSwitch(text,'scheduled')
    if(selected?.field==='type'||selected?.field==='status')
      return {cell:{field:selected.field,id:selected.value},exact:true}
  }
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
  const keep = /^(?:保持|保留|沿用|留着)$/u.test(verb!)
  const actualRole = role?.replace(/^类别$/u, '分类').replace(/^任务状态$/u, '状态')
  const generic = !actualRole || /^(?:当前)?(?:列表|结果)$/u.test(actualRole)
  const matches: Atom[] = []
  for (const [field, definition] of Object.entries(schema)) {
    if (field === 'sort' || (!generic && !definition.roles.includes(actualRole!))) continue
    let value = spoken!
    if (field === 'status') value = value.replace(/(?:的?任务|的)$/u, '')
    if (field === 'type') value = value.replace(/^(全部|所有)状态$/u, '$1')
    if (field === 'category') value = value.replace(/(?:这|那)?一?(?:分类|类|栏|页签|选项卡)$/u, '')
    if ((field === 'formats' || field === 'sources') && !definition.values.some(item=>item.name===value))
      value = value.replace(/的?(?:文件|资料|文档)$/u, '')
    if (field === 'sources') value = value.replace(/^(?:用户|我)?(?:自己|亲自|手动)(?=上传$)/u, '手动')
    if (field === 'status' && Object.hasOwn(statusWords, value))
      value = interfaceFields.status[statusWords[value]! as keyof typeof interfaceFields.status]
    for (const { name, id } of definition.values) {
      if (id === 'all' && generic) continue
      const exact = value.toUpperCase() === name.toUpperCase()
      const closed =
        (!generic || (keep && field === 'category' && /分类$/u.test(spoken!)) ||
          (field==='type' && /^只显示$/u.test(verb!) && /任务$/u.test(spoken!))) &&
        id !== 'all' &&
        name.length >= 2 &&
        sameLabel(value, name)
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

const box = '(?:搜索|检索|查询|查找)(?:的?(?:框|栏|条件|内容|范围|词|关键[词字]))?|关键[词字]'
const queryContent = '(?:' + box + '|(?:搜索|查询|查找|检索)(?:框|栏)(?:里|中|内|里面)?(?:输入)?的(?:内容|文字|字|关键词))'
const clearPhrase = '(?:(?:清空|清除|清掉|清理|擦掉|抹掉)' + queryContent + '|' + queryContent + '(?:也|都|全|全都|全部)?(?:清空|清除|清掉|清理|擦掉|抹掉))'
const clear = new RegExp('^' + clearPhrase + '$', 'u')
const query = new RegExp('^(?:' + box + ')(?:设为|设成|改成|改为|换成|限定[在为到成]|限制[在为到成])(.+)$', 'u')
// During speech recognition the pause between two clauses can disappear.
// Never send action words captured by a greedy text slot to the search box,
// including when the general single-control planner handles the utterance.
const mixedQuery =
  /^(?:框|栏)(?:里面?|中|内)的|清[空除掉理]|保[持留]|沿用|不变|留着|只筛|限定|改[为成回]|设(?:置)?[为成]|任务类型|任务状态|(?:状态|类型|分类)(?:都|也|先|筛选|选到|切到|换成|调到)|^(?:内容|关键[词字]|词)(?:换成|改为|改成|设成)|^(?:条件|关键[词字]|范围)(?:就|先|再|都)/u
export function assertSearchLiteral(value: string) {
  if (mixedQuery.test(value)) throw Error(noScope)
}
export function plainListTerm(id: string) {
  return !(
    !safeInterfaceQuery(id) ||
    mixedQuery.test(id) ||
    !/^[a-zA-Z0-9\p{Script=Han}_-]{1,35}$/u.test(id) ||
    /筛选|切到|打开|选中|显示|搜|清除|重置|改成|限定|输入|点击|包含|名字|内容里|的文件|排序|执行|只看|还有|然后|继续|以及|再|不要|别|多少|几个|条目/u.test(
      id,
    )
  )
}
const statedSearch = /^(?:保持|保留|沿用|留着)(.+?)(?:这|那)?(?:一?个)?(?:关键[词字]|搜索词|检索词|查询词)(?:不动|不变)?$/u
const assertion = /(?:保持|保留|沿用|留着).{1,36}(?:关键[词字]|搜索词|检索词|查询词)|(?:关键[词字]|搜索词|查[询找]条件|检索词).{0,4}(?:不动|不变|照旧)/u
const held = new RegExp('^(.+?)的(?:' + box + ')(?:先|都)?(?:保持)?不变$', 'u')
function search(text: string): Atom | undefined {
  const assumed = held.exec(text) ?? statedSearch.exec(text)
  if (assumed) {
    // The utterance must actually give a literal, not just a pronoun.
    if(/^(?:当前|原来|之前|这|那|上次|那个|这个|原来的|上面的|刚才的)$/u.test(assumed[1]!))return
    const word = search('搜索' + assumed[1])
    if (word?.exact && word.cell.id === assumed[1]) return { cell: { ...word.cell, keep: true }, exact: true }
    return
  }
  // A named input owns this verb. Never send a truncated instruction
  // such as “栏里的内容清…” to the search box as a new literal.
  if (clear.test(text)||/^(?:搜索|检索)[框栏](?:里面?|中|内)的(?:内容|文字|字|关键[字词])清一下$/u.test(text))
    return { cell: { field: 'search', id: '' }, exact: true }
  const scope = query.exec(text)
  const related = /^(.)显示(.)(.+?)(?:有关|相关)的(?:项目|结果|条目|任务|工具|文件)$/u.exec(text)
  if (
    related &&
    (!['只', '仅'].some((k) => sameLabel(k, related[1]!)) || !['与', '跟', '和'].some((k) => sameLabel(k, related[2]!)))
  )
    return
  const ordinary = /^(?:只|仅)?(?:搜(?:一搜|索)?|检索|查找)(?:一下)?(.*)$/u.exec(text)
  if (!scope && ordinary && /^(?:下|一下|一搜)?$/u.test(ordinary[1]!)) return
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
  if (!plainListTerm(id)) return
  const sounds: ('limit' | 'link')[] = []
  if (related && !/[只仅]/u.test(related[1]!)) sounds.push('limit')
  if (related && !/[与跟和]/u.test(related[2]!)) sounds.push('link')
  return { cell: { field: 'search', id }, exact: !sounds.length, sounds }
}

function parseAtom(raw: string, surface: string, taskSearch = false): Atom | undefined {
  const clause = raw.replace(start, '')
  // Do not peel a chain of particles from a literal ending in 吧/呗.
  const literal = /^(?:只|仅)?(?:搜(?:一搜|索)?|检索|查找)(?:一下)?(.+[吧呗])$/u.exec(clause)
  const body = (literal ? clause.slice(0,-literal[1]!.length) + spokenSearchEnd(literal[1]!) : clause.replace(tail, ''))
      .replace(/^只筛选出/u,'筛选出')
  if (!body) return
  if (taskSearch) {
    // A list location modifies the verb, never the search term. Only
    // consume it inside a complete multi-clause request. Preserve 下 in
    // 下月 and refuse a dangling box name or a second action as data.
    const located = /^在?(?:当前|这个)?列表(?:里面|里|中|内)((?:搜索(?!框|栏|词|条件|内容)|搜一搜|搜(?!索)|查找|检索(?!框|栏|词))(.+))$/u.exec(clause)
    if (located) {
      if (clause !== body || /^(?:一下)?(?:下|一下)?$|先不|等一?下|取消|别|不动|帮我|看一下|多少|怎么办|[吗呢嘛啦]$/u.test(located[2]!)) return
      return search(located[1]!)
    }
    const assigned = literalTaskAssignments(body)
    if (assigned?.length === 1) return {cell:assigned[0]!,exact:true}
  }
  if (surface === 'knowledge' && /^按/u.test(body)) {
    const keyOnly = /^按(?:照)?(?:文件)?(大小|体积|更新日期|更新时间|名称|文件名)(?:进行)?(?:排列|排序|排)$/u.exec(body)
    if (keyOnly) {
      const id = /大小|体积/u.test(keyOnly[1]!) ? 'size' : /日期|时间/u.test(keyOnly[1]!) ? 'updatedAt' : 'name'
      return { cell: { field: 'sort', id }, exact: true }
    }
    // Normalize complete order clauses, including direction pairs.
    // Reject incompatible comparisons (for example sorting names by size).
    const natural =
      /^按(?:照)?(?:文件)?(大小|体积|更新日期|更新时间|名称|文件名)(?:进行)?(?:从|由)([大小新旧])到([大小新旧])(?:排列|排序|排)?$/u.exec(
        body,
      )
    if (natural) {
      const id = /大小|体积/u.test(natural[1]!) ? 'size' : /日期|时间/u.test(natural[1]!) ? 'updatedAt' : undefined
      const pair = natural[2]! + natural[3]!
      if (!id || !(id === 'size' ? ['大小', '小大'] : ['新旧', '旧新']).includes(pair)) return
      return { cell: { field: 'sort', id, direction: /小大|旧新/u.test(pair) ? '升序' : '降序' }, exact: true }
    }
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
  return option(body.replace(/^(?:改成|切到|换成)?[只仅]筛(?:选)?/u, '只看'), surface) ?? search(body)
}

// A spoken edit may carry requirements on other fields. Expand shared
// predicates before splitting options. In "全局任务状态…" the first 任务
// belongs to the selected type, not to the next field.
const fileConstraint = /^((?:请你?|帮我|给我|就|按|以|用|还是|在|保持|保留|继续|沿用){0,5})(?:刚才|之前|原来|当前|现在|上一次|上次)的?([a-zA-Z一-龥]{1,12}?)(?:这[个种])?(?:文件|格式|来源)?(?:筛选条件|条件|范围)(?:里|中|下|不变)?/u
// A file description can name several dimensions before the first verb.
// Split only when the whole noun group binds to closed schema entries.
// The actual values (including an ASR witness) still go through option().
function describedFiles(text:string): string|undefined{
 if(text.length>105||!/(?:找出|筛出|只看|只留|筛选|列出|只要|显示|找到)/u.test(text))return
 const parts=/^(?:[哎爱嗨诶嗯哦]|麻烦你?|帮我|给我|请你?|把|将|现在|先|就){0,6}(只看|只留|找出|筛出|筛选出?|列出|只要|显示|找到)?(?:文件)?(?:来源(?:是|为|属于))?(?:我|我自己|自己)?(.{4})的?(?:所有|全部)?([A-Za-z]{3,10}|演示文[稿档]|[\p{Script=Han}]{2,4}?)(?:文件|资料)?(找出来?|筛出来?|列出来?|显示出来|筛选出来)?(.*)$/u.exec(text)
 if(!parts||!parts[1]&&!parts[4])return
 const source=parts[2]!,format=parts[3]!.replace(/^演示(?:文稿|文档)?$/u,'PPT')
 if(!option('来源设为'+source,'knowledge')||!option('格式设为'+format,'knowledge'))return
 const rest=parts[5]!.replace(/^(?:再|然后|接着|同时|最后|并且|并|顺便)?(?:帮我|给我|把它们)?/u,'')
 if(rest&&!/^按/u.test(rest)&&!/^(?:就行|就好|吧|啊|哈)$/u.test(rest))return
 return '来源设为'+source+'，格式设为'+format+(/^按/u.test(rest)?'，'+rest:'')
}

function splitRequirements(text: string, surface: string) {
  if (surface === 'knowledge' && fileConstraint.test(text)) {
    return text
      .replace(fileConstraint, '保留$2，')
      .replace(
        /(?<=上传|生成|表格|文稿|文档|Excel|PDF|PPT)(?:的)?(?=按(?:照)?(?:文件)?(?:大小|体积|更新|名称|文件名))/giu,
        '，',
      )
  }
  if (surface === 'knowledge') {
    const natural = describedFiles(text)
    if (natural) return natural
    // A boundary is legal only between a complete facet and a complete
    // order clause. Neither a name literal nor a search term can split.
    const index = text.indexOf('按')
    if (index > 0 && !/名称|标题|搜索|查找|关键词|["“”]/u.test(text)) {
      const left = text.slice(0, index),
        right = text.slice(index)
      const field = parseAtom(left, surface)?.cell.field
      if ((field === 'sources' || field === 'formats') && parseAtom(right, surface)?.cell.field === 'sort')
        return left + '，' + right
    }
    return text
  }
  if (surface !== 'scheduled' && surface !== 'integrations') return text
  if (surface === 'scheduled')
    text = text.replace(/再(?=在(?:当前|这个)?列表(?:里面|里|中|内)(?:搜|查找|检索))/gu,'，')
  return (
    text
      // A search inside a named scope is a second operation. The preceding
      // scope and the entire literal must both parse before any tab changes.
      .replace(
        /(分类|页签|任务|一栏|列表)(?:还要|接下来|再|然后|顺便|并且|同时|接着)(?:在(?:这里|那边|里[头面]?|其中))?(?=搜|查找|检索)/gu,
        '$1，',
      )
      .replace(/(?<=哈|呀|哦|吧|呗)就(?:这么|这样)(?:办|做|弄|操作|就行)$/u, '')
      .replace(
        /((?:保持|保留|沿用|留着).{1,35}?(?:关键[词字]|搜索词|检索词|查询词)(?:不变|不动)?)(?:再|然后|就)?(?=(?:任务)?(?:类型|状态)|只[筛看显]|切到|改成|限定|筛选|换成|调回)/gu,
        '$1，',
      )
      .replace(
        /((?:任务)?(?:类型|状态)(?:调|换|切|改|调整)[回到成]全部(?:类型|状态)?)(?:再|然后|就)?(?=(?:[只知之仅])?(?:筛选|显示|看|筛))/gu,
        '$1，',
      )
      .replace(
        /(任务类型|类型|任务状态|状态)(?:和|跟|以及|与)(任务类型|类型|任务状态|状态)(?:都|也|先){0,3}(保留|保持|沿用)(全部|不限)(?:的?样子)?/gu,
        '，$1$3$4，$2$3$4',
      )
      .replace(/((?:[只仅]?搜(?:索)?|检索|查找)[\p{Script=Han}a-zA-Z0-9_-]+)的(?=，(?:任务)?(?:类型|状态))/gu, '$1')
      .replace(/(清空|清掉|清除|不变)(?:就|再|还)?(?=(?:保留|保持|沿用|留着|只筛|改成|切到|换成))/gu, '$1，')
      .replace(/((?:全局|组件)任务)(?=状态(?:保留|保持|沿用|改[成回为]|限[制定]|设(?:置)?[为成]|调[到成]))/gu, '$1，')
  )
}
// A standalone replacement must not consume a further instruction as
// data, even if ASR has dropped every pause. Keep the literal intact.
function replacement(raw: string) {
  if (raw.length > 110) return
  const words = raw.trim().replace(/[。！!]$/u, '').replace(/^[你您](?=把|将|给我|帮我)/u, '')
  const match = /^(?:我(?:想|要)(?:看到|看下)搜索结果[，,]?)?(?:(?:请你?|麻烦你?|帮我|替我|给我|再|就|先|接着|然后|立刻|赶紧|马上)[，,]?){0,4}(?:把|将)?(?:(?:当前|现在|这个|这里)的?)?(?:搜索词|关键[词字]|检索词|(?:搜索|检索)(?:框|栏)(?:里?的(?:内容|文字|字))?)(?:改[成为]|换成|设(?:置)?[成为]|填入|填上)[：:]?(.+)$/u.exec(words)
  if (!match) return
  return replacementTerm(match[1]!)
}

export function replacementTerm(term: string, spoken = false) {
  return plainListTerm(term) && !glue.test(term) &&
    (!/[吧呗]$/u.test(term) || (spoken && searchWordEnding.test(term))) &&
    !/取消|算了|等等|等一下|停下|切换|提交|删除|发送|安装|关闭|撤[回销]|还要|先不|选到|换成|填入|填上|改为|不动|还是|或者|给我|帮我|看看|告诉|一下|就[行好]|[吗呢啦呀啊哦嘛]$/u.test(term)
    ? term : false
}

// Assign a literal to the current list. The surrounding words must
// describe *one* list, search field and verb. Neither a general question
// nor a bare name can replace the previously entered search.
const listLocation = '(?:当前|这个|现在的|这边的)?列表'
const listHead = new RegExp(
  '^(?:(?:[诶哎嘿]|来吧?)[，,]?)?[你您]?((?:能不能|能否|可以|可不可以|能)?(?:请你?|麻烦你?|帮我|帮忙|替我|给我|赶紧|快|现在|马上|立刻|[，,]){0,4})' +
  '(?:[把将]' + listLocation + '(?:里面|里|中|内)?的?|(?:在|去)?' + listLocation + '(?:里面|里|中|内)[，,]?[把将])' +
  '(?:(?:[这那]个)?(?:检索词|搜索词|关键[字词]|查询词)|((?:搜(?:索)?|检索)的(?:[这那]个)?词))(?:改[成为]|换成|设(?:置)?[成为])', 'u')
// A completed “把 … 搜了” has its object before the verb. Do not
// fall back to searching for 了 or 出来 when either reading has this
// shape but lacks a valid term, scope, or imperative.
const listObject = new RegExp('^((?:[你您])?(?:请你?|麻烦你?|帮我|帮忙|替我|给我|赶紧|快|现在|马上|立刻|[，,]){0,4})' +
  '(?:在|去|给)?' + listLocation + '(?:里面|里|中|内)[，,]?[把将]', 'u')
function objectLookup(text:string) {
  const head = listObject.exec(text)
  // If the speaker reports a past search, no keyword follows 搜.
  // Keep failed parses away from the general verb-first fallback.
  if (!head) {
    if (/列表(?:里面|里|中|内)[，,]?[把将].{1,40}搜(?:索)?了/u.test(text) &&
        !/输入(?!框)|填写|键入|填入|粘贴/u.test(text)) return false
    return
  }
  const object = text.slice(head[0].length)
  if (!/搜|查找/u.test(object)) return
  const request = /^([a-zA-Z0-9_\p{Script=Han}-]{2,24}?)(给我?)?(?:搜(?:索|一搜)?|查找)(出来|一下|了)[吧呗]?(?:[，,]?现在就[做搜办])?$/u.exec(object)
  if (!request || (/^[你您]/u.test(head[1]!) && !/帮我|给我|替我|请|赶紧|现在|麻烦/u.test(head[1]!))) return false
  const term = request[1]!
  if (!replacementTerm(term) || /[我你他她谁哪这那它把将问说没不别吗呢和与跟]|刚才|之前|以前|已经|是不是|假如|如果|全部|所有|当前|列表|分类|怎么|确认|检查|先看|保留|打开|给$|[了过]$/u.test(term) ||
      (request[2] && /[补供配发转留送交还]$/u.test(term))) return false
  return {term,words:text.replace(/[，,]/gu,''),reference:false}
}
function listReplacement(raw: string) {
  if (raw.length > 96 || /[\r\n]/u.test(raw)) return
  // Keep the spoken noun intact. A request to find a named item must
  // explicitly refer to the current list and finish at the name.
  const sentence = raw.trim().replace(/[。！!]$/u,'')
  const named = /^(?:请你?|麻烦你?|帮我|给我|替我|先|再){0,3}(?:在)?(?:这(?:里[面头]?|边)|(?:这一个|这个|当前)?列表(?:里[头面]?|中|内))[，,]?(?:帮我|给我|替我)?找一?个(?:叫做?|名为)(.{2,35})的$/u.exec(sentence)
  if (named) {
    const term=named[1]!
    if (!replacementTerm(term)||/启用|停用|打开|点开|然后|运行|还是|不[要是]|别|算了|取消|先不|有没有|吗|什么/u.test(term)) return false
    return {term,words:sentence.replace(/[，,]/gu,''),reference:false}
  }
  // Re-target a search only after an explicit field address and verb.
  // A pause between them isn't permission to run the second half alone.
  const retarget = /^(?:请你?|麻烦你?|帮我|给我|替我|先|再){0,3}(?:改|换)(?:一?个|一下)(?:关键[词字]|检索词|搜索词|查询词)[，,]?(?:再|就|给我|帮我)?(?:查一[下查]|搜(?:索(?:一下)?|一[下搜])?|检索|查找|查询)(.*)$/u.exec(sentence)
  if (retarget) {
    const term = spokenSearchEnd(retarget[1]!)
    if (term.length < 2 || !replacementTerm(term,true) ||
        /刚才|之前|这个|那个|上次|什么|是不是|怎么|有没有|多少|几条|哪个|可以|能否|假如|如果|是否|或者|要是|还是|不|别|取消|先停|等下|先不|改查|再[查找]|重来|启用|停用|点开|运行|[了过没]$/u.test(term)) return false
    return {term,words:sentence.replace(/[，,]/gu,''),reference:true}
  }
  if (!sentence.includes('列表')) return
  // A full stop is admissible only inside the closed field address.
  // The two final transcripts must still agree on the complete command.
  const text = sentence.replace(/([把将在去]?(?:当前|这个|现在的|这边的)?列表)。(?=(?:里[面]?|中|内)的?(?:搜索词|检索词|关键[字词]|查询词)(?:改[成为]|换成|设(?:置)?[成为]))/u,'$1')
  // A statement of need can still be a plan. Keep every word in the
  // agreement key and require a separate, immediate instruction to act.
  const plan = /^我(?:得|需要)(?=[把将])/u.exec(text)?.[0]
  if (plan && !/现在就[改做办弄]$/u.test(text)) return
  // A first-person request must explicitly address the current list,
  // its search field and the new value. Keep the original words for
  // comparison, including the first-person clause.
  const wish = /^我想要?(?=在(?:这个|当前)列表(?:里面?|中|内)[，,]?[把将])/u.exec(text)?.[0]
  const request = text.slice(plan?.length ?? wish?.length ?? 0)
  const match = listHead.exec(request)
  if (!match) return plan || wish ? undefined : objectLookup(text)
  const lead = match[1]!
  const asking = /^(?:能|可以|可不可以)/u.test(lead)
  const addressed = /帮我|替我|给我|帮忙|麻烦|请/u.test(lead) || /^(?:能否|能不能|可不可以)/u.test(lead)
  const object = request.slice(match[0].length)
  const rest = asking ? object.replace(/([吗呢])[？?，,]?谢谢$/u,'$1').replace(/[？?]$/u,'') : object
  // A restatement can only point back to this very term. Never store
  // a second search (or an unfinished one) as part of the first term.
  const end = /(?:[，,]?(?:可以吗|好吗|行吗|[吗呢])[？?]?|[呗吧呀啊哦嘛][，,]?(?:快点儿?|赶紧|马上|立刻)|[呗吧呀啊哦嘛]?(?:[，,]?(?:现在就(?:[改做办弄搞]|执行)|这次就?[查找搜]这个))?)$/u.exec(rest)!
  const term = rest.slice(0,end.index)
  if (/这次就?[查找搜]/u.test(term)) return false
  if (end[0].endsWith('执行') && (asking || plan || /[不没别再先或和并]|然后|接着|马上|运行|执行|任务|取消|如果|看看|试试|等下/u.test(term))) return false
  if (plan && !end[0].includes('现在就')) return false
  if ((plan || wish) && /[我你您他她没不别先但再说问等还让]|自己|刚才|以后|之前|一会|稍后|立刻|马上/u.test(term)) return false
  if (wish && /还是|打开|运行|现在|的时候|的话|如何|可否|确认|检查|之后|打算|计划要|是否/u.test(term)) return false
  // “改成月报了吗” checks a previous operation. A bare question
  // particle needs an explicit modal request as well as an addressee.
  if ((asking || /[吗呢]/u.test(end[0])) && !addressed) return false
  if (!asking && /^[，,]?[吗呢]/u.test(end[0])) return false
  if (term.length < 2 || (end[0].startsWith('吧') && /[网贴酒书餐水清唱氧吧]$/u.test(term)) ||
      /如果|假如|假设|要是|是否|有没|会不会|是不是|能否|可以|现在就|另存|怎么|什么|哪[个些]|[吗呢呗吧]|别动|不[要改行对]|说说|想问|停一下|只问|再去|[了没]$|对不对|行不行|改过|怎么样|好不好/u.test(term) ||
      !replacementTerm(term)) return false
  return {term, words:text.replace(/[，,]/gu,'').replace(/[？?](?=谢谢$|$)/u,''), reference:!!match[2]}
}

// Speech may still be revising the public field noun when the closing
// question particle arrives. This key can only constrain a held tail.
// Neither the selected field nor the term can come from the preview.
export function listAssignmentKey(raw:string, preview=false) {
  if (raw.length > 96 || !raw.includes('列表') || !/[吗呢][？?。！!]?$/u.test(raw)) return
  const words = preview && !listHead.test(raw) ? raw.replace(/(搜索|检索)字?(?=改[成为]|换成|设(?:置)?[成为])/u,'$1词') : raw
  if (!listHead.test(words)) return
  const request = listReplacement(words)
  if (request && !/[我你您他她不别没还再说问撤]|上次|刚才|取消|以前/u.test(request.term)) return request.words
}

// Rolling transcripts can overwrite the first of two repeated syllables
// with 吗 or 呢 one update before removing the second. Keep waiting only
// when the old suffix already occurred immediately inside the keyword.
export function pendingListAssignment(previous:string, raw:string) {
  const key=listAssignmentKey(raw,true)
  if (key || raw.length > 96 || raw.length !== previous.length || !/[吗呢]\p{Script=Han}$/u.test(raw)) return key
  const prior=previous.slice(-2)
  if (previous.slice(0,-2)!==raw.slice(0,-2) || !raw.endsWith(prior.slice(-1)) ||
      previous.slice(-5,-3)!==prior || /不|别|等|停|慢|算|撤|先|改|说|取|消|问|错/u.test(prior)) return
  return listAssignmentKey(raw.slice(0,-1),true)
}

function pairedReplacement(raw:string, local:string | undefined, hasQuery:boolean) {
  const a = listReplacement(raw)
  const b = local ? listReplacement(local) : undefined
  if (a === undefined && b === undefined) return
  if (!a || !b || a.words !== b.words || a.term !== b.term) throw Error(noScope)
  // “搜的那个词” presupposes a query in this exact view. No attempts
  // to retrieve a search string from a previous list or conversation.
  if (!hasQuery && (a.reference || b.reference)) throw Error(noScope)
  return a.term
}

// An unpunctuated 搜索矿… may refer to actual search data. Only a
// second, literal 搜索框填… with the very same visible keyword can
// disambiguate the control name and verb. Never repair the data itself.
function boxWitness(literal: string, heard: string, term: string, view: InterfaceSnapshot) {
  const group = view.groups?.results
  if (heard.length > 110 || term.length < 2 || !group || group.count > 120 ||
      group.names.length !== group.count || view.facts.search !== '搜索框为空' ||
      !group.names.some(name => name.includes(term))) return false
  const words = (s: string) => s.trim().replace(/[。！!]$/u,'')
  const a = words(literal), b = words(heard)
  if (!a.endsWith(term) || !b.endsWith(term)) return false
  const head = a.slice(0, -term.length)
  const other = b.slice(0, -term.length)
  // One final transcript must contain an explicit field, the other
  // the same verb, address and visible literal. Only compare the final
  // syllable of a public field name. Never compare the data by sound.
  if (/(?:搜索|检索)词(?:改[为成]|换成)$/u.test(head) && head.length === other.length &&
      head.slice(0,-3) === other.slice(0,-3) && head.slice(-2) === other.slice(-2) &&
      sameLabel('词',other.slice(-3,-2))) {
    return group.names.filter(name=>name.includes(term)).length === 1 &&
      !group.names.some(name=>name.includes(other.slice(-3) + term))
  }
  if (!/搜索框填[上入]$/u.test(head) || head.length !== other.length ||
      head.slice(0, -3) !== other.slice(0, -3) || head.at(-1) !== other.at(-1)) return false
  const action = other.slice(-3, -1)
  const longer = other.slice(-3) + term
  return sameLabel('框填', action) && !group.names.some(name => name.includes(longer))
}

// In a single breath the pause between the option and the search box
// often disappears. Only a complete named field, its selected option
// and a second explicit assignment or search can delimit this literal. In
// particular do not split a term which happens to mention a field.
function scopedAssignment(text: string, surface: string, spokenLookup=false): Atom[] | 'incomplete' | undefined {
  if (surface !== 'scheduled' && surface !== 'integrations') return
  const body = text.replace(/^[你您](?=把|将|给我|帮我)/u, '').replace(start, '')
    .replace(/^(?:快点?|赶紧|立刻|马上)(?:把|将)?(?=(?:任务)?(?:类型|状态)|分类|类别)/u,'')
  const assignment = /^((?:任务状态|状态|任务类型|类型|分类|类别).{2,16}?)(?:再)?(?:把|将)?(?:搜索词|关键[词字]|搜索框|检索词)(?:设(?:置)?[成为]|改[成为]|换成|填入|填上|输入|填)(.*)$/u.exec(body)
  // Keep 下 in 下周/下一期. Only a full 一下 belongs to the verb.
  // Leave longer coordinated filters for the ordinary clause splitter.
  const match = assignment ?? /^((?:任务状态|状态|任务类型|类型|分类|类别)(?:调整?[到成为]|改[成为]|切换?[成到]|换[成到]|设(?:置)?[成为]|筛选?[成为]|就用|先用|放在)[\p{Script=Han}a-zA-Z]{2,5}?)(?:然后再?|接着|再)?(?:搜索(?!词|框|栏|范围|条件|内容)|搜一搜|搜(?!索)|查找|检索(?!词|框|栏))(?:一下)?(.*)$/u.exec(body)
  if (!match || glue.test(match[1]!)) return
  const field = match[1]!.replace(/^((?:任务)?(?:状态|类型)|分类|类别)筛选?[成为]/u, '$1设为')
  const facet = option(field,surface)
  const term = assignment ? match[2]! : lookupObject(spokenSearchEnd(match[2]!))
  const named = !assignment && searchWordEnding.test(term)
  // A complete spoken lookup can keep the last syllable through parsing.
  // Only groundQuery may shorten it, using the destination list. This is
  // not authority to rewrite assignments, typed input or a second reading.
  const particle=!assignment && spokenLookup && /^\p{Script=Han}{2,12}[啊呀哦啦]$/u.test(term) &&
    !/[吗呢吧呗啊呀哦嘛哈啦]$/u.test(term.slice(0,-1)) && /(?:再搜一下|再搜索)/u.test(body)
  if (!assignment && (term.length < 2 || !facet?.exact ||
      /算了|等一下|等等|取消|撤回|先不|还是|或者|怎么样|告诉我|停下|关掉|念一下|下吧|一下$|嘛$/u.test(term) || (!particle && /[啊呀哦]$/u.test(term)) ||
      (!named && /吧$/u.test(term)))) return 'incomplete'
  if (!facet || facet.cell.keep || !plainListTerm(term) || glue.test(term) ||
      /给我|帮我|看看|看一下|下吧|切换|换成|只要|不动|就行|[吗呢]$|[?？]/u.test(term) || (!particle && /啦$/u.test(term)) || (!named && /呗$/u.test(term)))
    return 'incomplete'
  return [facet, {cell:{field:'search',id:term},exact:true}]
}

// ASR often drops 再 and the comma before a search reset. Bind the
// reset to the entire search noun phrase, never to every field mentioned.
const resetLink = '(?:然后|接着|再|并且|顺便|顺手|同时|帮我|替我|给我|把|将|也|先){0,4}'
// 顺便 can follow the *object*. In this position it is not a clause
// boundary. Limit the shorthand to text inside a named search control.
const aside = /(?:搜(?:索)?|查询|查找|检索)(?:框|栏)(?:里|中|内|里面)的(?:内容|文字|字|关键词)(?:也)?顺便清(?:空|除|掉|理|了(?=吧|呗|就好|就行))/u
const resetLast = new RegExp('^(.+?)' + resetLink + clearPhrase + '$', 'u')
const resetFirst = new RegExp('^' + clearPhrase + resetLink + '(.+)$', 'u')
function scopedReset(text:string, surface:string): Atom[] | undefined {
  if (surface !== 'scheduled' && surface !== 'integrations') return
  if (!/清[空除掉理了]|擦掉|抹掉/u.test(text)) return
  const body = text.replace(aside, '清空搜索框').replace(/^[嘿诶嗨啊](?=(?:帮我|请你?|替我|给我)?[把将](?:任务)?(?:状态|类型|分类|类别))/u, '').replace(/^[你您](?=把|将|给我|帮我)/u, '').replace(start, '').replace(tail, '')
  // Only interpret 清了 as a requested reset after a selection and an
  // explicit 把/将 object. Never reinterpret “我清了” or empty a list.
  const ordered=body.replace(/[把将]((?:搜索|检索|查询|查找)(?:框|栏)(?:里面?|中|内)的(?:内容|文字|字|关键词))(?:都|全|全部|全都)清了$/u,'把$1清空')
  const last = resetLast.exec(ordered)
  const part = last?.[1] ?? resetFirst.exec(body)?.[1]
  if (!part) return
  const field = part.replace(/^((?:任务)?(?:状态|类型)|分类|类别)筛选(?=改[成为]|换成|设(?:置)?[成为])/u,'$1')
    .replace(/^((?:任务)?(?:状态|类型)|分类|类别)(?:筛选?[成为]|选(?![项择中到回]))/u, '$1设为')
  const pick=literalListSwitch(field,surface)
  const facet:Atom|undefined=pick?.field==='category'||pick?.field==='status' ?
    {cell:{field:pick.field,id:pick.value},exact:true} : option(field,surface)
  if (!facet || facet.cell.keep || !['status','type','category'].includes(facet.cell.field)) return
  const empty: Atom = {cell: {field:'search', id:''}, exact:true}
  return last ? [facet, empty] : [empty, facet]
}

const spacedToken = /[A-Za-z0-9]\s+[A-Za-z0-9]/u
function scan(raw: string, surface: string, spokenLookup=false): Atom[] | 'incomplete' | undefined {
  if (raw.length > 120) return
  // Speech can spell out a public integration tab. Leave free text
  // untouched, including another MCP later in the search term. Accept
  // the spacing only when the first operation selects the exact tab.
  if (surface === 'integrations' && spacedToken.test(raw.normalize('NFKC'))) {
    const words = raw.normalize('NFKC')
    const tab = /(?<![a-z0-9])m *c *p(?![a-z0-9])/iu.exec(words)
    if (!tab || /搜|检索|查找|输入|写入|填入/u.test(words.slice(0,tab.index)) || /[\r\n]/u.test(words)) return
    const joined = words.slice(0,tab.index) + 'MCP' + words.slice(tab.index + tab[0].length)
    if (spacedToken.test(joined)) return
    const parts = scan(joined,surface)
    const first = Array.isArray(parts) && parts[0]
    return first && first.exact && !first.cell.keep && first.cell.field === 'category' && first.cell.id === 'mcp'
      ? parts : undefined
  }
  if (
    !spokenFields(surface) ||
    spacedToken.test(raw) ||
    /[?？]|为什么|要不|要是|还是|或者|是否|可能|比如|如果|不[许要想用]|没让|算了|(?:同事|别人|[他她你我])说|下次|稍后|发送|关闭|新建|删除|执行|授权|[<>]/u.test(
      raw,
    )
  )
    return
  const joined = raw.normalize('NFKC').replace(/[\s,、。!;]+/gu, '')
    .replace(/^(?:嘿|嗨|哎)?(?:助手|搭档)(?=(?:请你?|先|帮我|给我|把|将){0,3}(?:任务)?(?:状态|类型|分类|类别))/u,'')
  const scoped = scopedReset(joined, surface) ?? scopedAssignment(joined, surface, spokenLookup)
  if (scoped) return scoped
  // ASR sometimes elides the pause between two assignments. Only split
  // before a complete field name plus operation, never at a file/row label.
  const text = splitRequirements(joined, surface)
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
  // A pure pair of task selectors uses the existing whole-utterance
  // matcher, including its checks for complementary ASR errors.
  const taskSearch = surface === 'scheduled' && clauses.some(part =>
    /^(?:在?(?:当前|这个)?列表(?:里面|里|中|内))?(?:搜|检索|查找)/u.test(part.replace(start,'')))
  const steps = clauses.map((part): Atom | undefined => {
    const body = part.replace(start, '')
    const limit = /^([只知之])(?=筛选出|显示)/u.exec(body)
    if (!limit) return parseAtom(part, surface, taskSearch)
    const atom = parseAtom('只' + body.slice(1), surface)
    if (atom) return { ...atom, limitVerb: limit[1] }
    return undefined
  })
  if (!steps.every((item): item is Atom => !!item)) {
    // A known first clause must not cause an unfinished second filter
    // to be silently dropped by a single-field fallback.
    if (
      steps.some(Boolean) &&
      clauses.some(
        (part, i) =>
          !steps[i] && /(?:限定|限制|[改切调换][回到成]|设[为成]|只看|只显示|清[空掉除]|保留|选到|搜|查找|检索)/u.test(part),
      )
    )
      return 'incomplete'
    return
  }
  if (new Set(steps.map((x) => x.cell.field)).size !== steps.length) return 'incomplete'
  return steps
}

// The 不 in 能不能 is not a negative filter. Recognize only the
// entire courtesy form and require a verb and a public value for every
// field, with no question, topic, search, or follow-up left over.
function politeAssignments(text:string) {
  const lead = /^(?:你|您)?(?:能不能|可不可以|能否)(?=帮我|替我|给我)/u.exec(text)
  return lead ? literalTaskAssignments(text.slice(lead[0].length)) : undefined
}

// “我想看 … 的任务，把检索词换成 …” is one request. A failed
// second clause must not fall back to selecting the first status or
// including the assignment verb in the search. Accept only literal
// statuses on the current task list, with an explicit second action.
const wantedTasks = /^(?:我(?:只想?|(?:想要?|要)只?)看(?:到)?|只看|只显示|仅显示|切换?到|选中)(已开启|已完成|已暂停|全部)(?:状态下?)?的?(?:定时任务|任务(?:列表)?|条目|记录|(?!(?:组件|全局)任务)([\p{Script=Han}a-zA-Z0-9_-]{2,35}?)任务(?:列表)?)/u
const filteredTasks = /^(?:当前|这个)?(?:任务)?列表筛选?[成为](已开启|已完成|已暂停|全部)(?:状态)?的?(?:任务|条目|记录)?/u
const taskStatuses = Object.keys(interfaceFields.status) as (keyof typeof interfaceFields.status)[]
export function taskLookup(raw: string) {
  if (raw.length > 125 || !/搜|查找|查一?下|检索|关键[字词]/u.test(raw)) return
  const words = raw.trim().replace(/[。!！]$/u,'').replace(start,'')
  // A spoken completion (“选完再…”) joins a specific task status
  // and a literal query. The second verb is mandatory, even without a
  // comma. A request to read a count is not a search string.
  const picked=/^(?:我(?:想|要)?看(?:看|一下|下)?|看|只看|仅看)(已开启|已完成|已暂停|全部)的?[，,]?(?:任务)?状态[，,]?(?:选完|选好|切好|选中)(?:了)?(?:之后|以后|后)?[，,]?再(?:帮我|给我)?(?:查一下|查下|查找|检索|搜一搜|搜(?:索)?(?:一下|下)?)(.*)$/u.exec(words)
  if (picked) {
    const status=taskStatuses.find(id=>interfaceFields.status[id]===picked[1])
    const query=lookupObject(spokenSearchEnd(picked[2]!))
    if(!status||!replacementTerm(query,true)||query.length<2||
       /不|几|数[目量]|总共|有没|剩[余下]|还剩|哪些|结果|还是|或者|等下|个数|状态|能否|是否|什么|怎么|现在|先|以前|最后|再查|刚才|我想|原来|已经|取消|别动|开关|说说|关掉|重来/u.test(query))return false
    return {status,query}
  }
  const listing = filteredTasks.exec(words) ?? /^(?:[你您]?在(?:任务)?状态(?:那儿|那里|里面?|中)|(?:任务)?状态|(?=筛))(?:筛选?|选中)(?:一下|下)?(已开启|已完成|已暂停|全部)的?(?=[，,]?(?:然后|接着|再))/u.exec(words)
  const head = listing ?? wantedTasks.exec(words)
  if (!head) return
  const topic = listing ? undefined : head[2]
  const action = words.slice(head[0].length).replace(/^(?:[，,]|然后|接着|顺便|再|直接|帮我|给我|替我){0,5}/u,'')
  const write = /^(?:把|将)?(?:检索词|搜索词|关键[词字])(?:改[成为]|换成|设(?:置)?[成为])(.*)$/u.exec(action)
  if (!write && /^(?:把|将)?(?:检索词|搜索词|关键[词字])(?!保持|不变|照旧)/u.test(action)) return false
  const find = listing && /^(?:搜索|搜一搜|搜(?!索)|查找|检索)(?:一下)?(.*)$/u.exec(action)
  // A named subset (e.g. “南区任务”) and a box assignment must refer
  // to the same literal. Never treat an unmatched task description as
  // permission to switch the status on its own.
  if (topic && (!write || topic !== write[1] ||
      /状态|已开启|已暂停|已完成|改[变掉]|关于|有关|之类|相关|包含|的$|作废|执行|有几|有多少|要不要/u.test(topic))) return false
  if (!write && !find) return
  const term = write ? write[1]! : lookupObject(spokenSearchEnd(find![1]!))
  const status = taskStatuses.find(id => interfaceFields.status[id] === head[1])
  if (!status || !replacementTerm(term,!write) || /[\r\n?？]|撤|别动|不对|先不|或者|之后|换回|改到|还有|稍后|等一等|先停|照旧|保持|不变|说说|刚才|他说|同事说|如果/u.test(words) ||
      (!write && (term.length < 2 || /^(?:词|框|栏|一下|一搜)/u.test(term)))) return false
  return {status, query:term}
}

// Bind a spoken connector to the entire second action. Otherwise losing
// the pause in e.g. “切到…接着再检索…” can commit only the selector.
// The lookup must contain a literal shared by both final transcripts.
function taskFilterLookup(raw: string): Cell[] | false | undefined {
  if (raw.length > 115 || /[\r\n]/u.test(raw)) return
  const words = raw.trim().replace(/[。!！]$/u,'')
  const match = /^((?:[你您]|请你?|劳驾|麻烦你?|帮我|替我|给我|先|现在|[，,]){0,5}(?:把|将)?(?:任务)?(?:状态|类型)[\p{Script=Han}]{2,14}?)[，,]?(?:然后再?|接着再?|再)[，,]?(?:帮我|给我|替我)?(?:搜索(?![框栏词])|搜一搜|搜(?!索)|检索(?![框栏词])|查找)(?:一下)?(.*)$/u.exec(words)
  if (!match) return
  const head = match[1]!.replace(/[，,]/gu,'').replace(/^[你您]/u,'').replace(/选中(?=已开启|已完成|已暂停|全部|全局任务|组件任务)/u,'选')
  const cells = literalTaskAssignments(head)
  if (cells?.length !== 1) return
  const term=repeatedSearchObject(match[2]!,words.slice(0,words.length-match[2]!.length))
  return taskSearchCells(cells[0]!,lookupObject(spokenSearchEnd(term)))
}

function taskSearchCells(field:Cell,term:string):Cell[]|false|undefined{
  if (/(?:这|那)[一二两三四五六七八九十俩1-9]个?字$/u.test(term)) return
  if (term.length < 2 || !replacementTerm(term,true) ||
      /查找|检索|开关|重来|启用|停用|改[变掉]|切回|筛成|保留|撤|关闭|不|别|先|等一?下|等会|下次|之后|稍后|要是|可能|假[如设]|如果|什么|怎么|多少|状态|类型|分类|几个|结果|任务列表|时候|告诉我|字段|说错|算啦|说说|解释|为什么|取消|退回|运行|授权|询问|第二步|先看|其他|其它|[么嘛吗呢]$|^(?:一搜|到|一下|给我)/u.test(term)) return false
  return [field, {field:'search', id:term}]
}

// Anchor both parts to named controls before a generic single-field
// fallback can drop a search or half of a filter. A spoken address is
// consumed only if the remaining utterance describes exactly two edits.
function taskAssignment(phrase: string) {
  const text=phrase
    .replace(/^在((?:任务)?(?:状态|类型))(?:里面?|中|内)(?=选|挑|切|设|改|换|筛)/u,'$1')
    .replace(/^((?:把|将)?(?:任务)?(?:状态|类型))(?:[这那](?:边|里|儿|一?[栏项])|筛选[框栏])/u,'$1')
    .replace(/(状态|类型)(?:筛选)?(?:挑|选中)(?=已|以|全|组)/u,'$1选')
    .replace(/(状态|类型)筛选(?=筛[成为])/u,'$1')
  const aligned=text
    .replace(/以(完成|暂停|开启)$/u,'已$1')
    .replace(/组建任务$/u,'组件任务')
    .replace(/(状态|类型)(筛选)?射程(?=已|全|组)/u,'$1$2设成')
  const cells=literalTaskAssignments(aligned)
  if(cells?.length===1)return {cell:cells[0]!,literal:text===aligned}
}

const taskAddress=/^(?:(?:哎呀?|嗯|哎|诶|哦|嘿|好|来|帮个忙|你帮我|帮忙|[你您]|麻烦你?|帮我|给我|请你?|这边|快点?|赶紧|立刻|直接|现在就?|先)[，, ]*){0,5}/u
const nextCondition=/^[，, ]*(?:接着再?|然后再?|再|顺便|同时|并且|我(?:还)?(?:想|要)再(?=帮我|给我|替我|搜|检索|查找))?[，, ]*(?:帮我|给我|替我){0,2}/u
const conditionsEnd=/(?:[，, ]*(?:就好|就行|谢谢你?|现在就做|马上就做|[吧呗啊])){1,2}$/u
const filterUrgency=/[，, ]*((?:现在|马上)(?:帮我|给我)?(?:弄完|弄好|搞定))$/u

// Only the short colloquial verb 搜 can absorb a separate 下. A
// calendar period, a lexical prefix (下载, 下单), or a literal assignment
// keeps its original leading character. Never remove it from 搜一下.
const taskWords=new Intl.Segmenter('zh-Hans',{granularity:'word'})
function spokenTaskTerm(verb:string,term:string) {
  const word=spokenSearchEnd(term.replace(/^([\p{Script=Han}]{2,24})啊$/u,'$1'))
  if(verb!=='搜'||!/^下[\p{Script=Han}]{2,24}$/u.test(word)||
    /^下(?:[一二三四五六七八九十几每个周月期届旬季半次批轮单发线级属架载调跌滑降班部方行城游]|年(?![初中底末])|星期|礼拜)/u.test(word))return word
  // ICU may split 年中 into two characters. It still denotes a time
  // within a year, unlike the relative period 下年 or 下年度.
  if(/^下年[初中底末]/u.test(word))return word.slice(1)
  const segments=taskWords.segment(word)
  return segments.containing(0)?.segment==='下'&&(segments.containing(1)?.segment.length??0)>=2?word.slice(1):word
}

// In speech the pause may move from before a named selector to after
// it ("搜周报，状态改成…" / "搜周报状态，改成…"). Only a complete
// public option ends the query. A task row or record cannot be edited here.
export function searchThenFilter(raw:string) {
  if(raw.length>128||!/(?:搜|查找|检索).{1,45}(?:状态|类型|分类|类别)/u.test(raw))return
  const text=raw.trim().replace(/[。.!！]$/u,'').replace(taskAddress,'')
  const find=/(?:搜一搜|搜索(?![框栏词])|搜(?![索框栏词])|查找|检索(?![词框栏]))(?:一下)?/u.exec(text)
  if(!find)return
  const prefix=text.slice(0,find.index).replace(/ /gu,'')
  const nav=/^(?:去|前往|到|打开|回到|进入|切换?到)(定时任务|计划任务|任务中心|插件中心)(?:页面|页)?[，,]?(?:在?(?:当前|这个)?列表(?:里面?|中|内)?)?[，,]?(?:帮我|给我|替我)?$/u.exec(prefix)
  // A bare “列表” names the visible list only. It authorizes no
  // navigation. The live surface must offer the exact named selector.
  const here=/^(?:把|在|将)?(?:当前|这个)?(任务)?列表(?:里面?|内|中)?[，,]?(?:帮我|给我|替我)?$/u.exec(prefix)
  if(!nav&&!here)return
  // “把列表里搜出 X 的，状态…” has its own paired grammar. Let it
  // validate the complement instead of treating 出 and 的 as data.
  if(here&&!here[1]&&spokenListObject(raw))return
  const rest=text.slice(find.index+find[0].length)
  // Quoted dictation owns the entire string, including selector words.
  if(here&&!here[1]&&/^(?:“[^“”]+”|「[^「」]+」|"[^"]+")$/u.test(rest))return
  const edge=/([，,]?(?:然后再?|再|接着|顺便|并且)?[，,]?[把将]?)(?:任务)?(状态|类型|分类|类别)(?:筛选)?([，,]?)(给我|帮我)?(?=改|设|选|切|换|只看|就看|就选|筛)/u.exec(rest)
  if(!edge)return
  const term=rest.slice(0,edge.index)
  const change=/^(改[成为]|设(?:置)?[成为]|(?:就)?选中?|切换?到|换成|只看|就看|筛[成为])([a-zA-Z\p{Script=Han}]{2,5}?)([吧呀啊]?)$/u.exec(rest.slice(edge.index+edge[0].length))
  if(!change||/[\r\n?？]/u.test(raw)||!plainListTerm(term)||
     /这[一条项个]|那[一条项个]|任务|记录|[的把将和或与]$|出来|搜到|就好|就行|给我|帮我|同事|说|之前|之后|下次|稍后|如果|开头|结尾|先别|文件|这次|那次|改为|然后|[啊呗吧呀]$/u.test(term))return null
  const field=literalFilter(edge[2]+'选'+change[2])
  const plugin=nav?.[1]==='插件中心'||!!(here&&!here[1]&&field?.field==='category')
  if(!field||(plugin?field.field!=='category':field.field!=='type'&&field.field!=='status'))return null
  // “年度任务状态” could be a longer title or a task edit. An
  // explicit 任务 needs a filter cue. 把 alone may end a name (拖把).
  const namedTask=edge[0].includes('任务')
  if(namedTask&&!edge[0].includes('筛选')&&!/^(?:就看|只看|筛)/u.test(change[1]!))return null
  const divider=edge[1]!.replace(/[把将]$/u,'')
  const boundary=divider||(!namedTask&&!edge[1]&&
    (edge[3]||edge[4]||/只看|就看|就选/u.test(change[1]!)))
  const query=spokenTaskTerm(find[0],term)
  if(!taskSearchCells(field,query))return null
  return {go:nav?(plugin?'plugin' as const:'scheduled' as const):undefined,
    change:{field:field.field,value:field.id} as InterfaceChange,query,
    boundary:!!boundary}
}

// Split on the named filter before matching any single-field replacement.
// ASR can drop the pause after the keyword. Without a separator in either
// reading, require an explicit list target and a closing imperative in both.
function queryBeforeFilter(raw: string) {
  if (raw.length > 128 || /[\r\n?？]/u.test(raw)) return
  const text = raw.trim().replace(/[。.!！]$/u, '')
    .replace(/^(?:嗨|诶|嘿|喂)[，, ]*(?:搭档|助手|搭子)[，, ]*/u, '')
  const prefix = /(?:搜索词|检索词|关键[字词])(?:直接)?(?:改[成为]|换成|设(?:置)?[成为])/u.exec(text)
  if (!prefix) return
  const rest = text.slice(prefix.index + prefix[0].length)
  const edge = /(?:[把将]?(?:任务)?(?:状态|类型)(?:筛选)?|在(?:任务)?(?:状态|类型)(?:里面?|中|内))(?=切|换|改|设|选|筛|调|挑)/u.exec(rest)
  if (!edge) return
  const left = rest.slice(0, edge.index)
  const word = left.replace(/[，, ]*(?:(?:然后再?|之后再|再|接着|并且|同时|顺便)[，, ]*)?$/u, '')
  const head = text.slice(0, prefix.index + prefix[0].length)
  const cells = currentKeyword(head + word, 'scheduled')?.cells
  const clause = rest.slice(edge.index)
  const target = clause.replace(/[，, ]*(?:就好|就行|谢谢你?|[吧呀啊]|赶紧(?:给我?)?办了|现在就做)$/u, '')
  const filter = taskAssignment(target)
  if (!filter?.literal || cells?.length !== 1 || cells[0]!.field !== 'search' ||
      cells[0]!.id !== word || !taskSearchCells(filter.cell, word) ||
      /[的或和与]$|那[个条]|然后|换[到为成]|听说|再把|[这那]句|引用|的意思|或者|改成|这[几个]字/u.test(word))
    return false
  const boundary = left !== word || /^[把将]/u.test(target)
  const ending = clause.slice(target.length).replace(/[，, ]/gu, '')
  // A pause can land on the far side of the selector label. Only this
  // closed label followed by an imperative can attest to a shifted break.
  // Keep the entire reading for comparison, not just the interpreted IDs.
  const moved = /^(?:任务)?(?:状态|类型)筛选[，,](?=先(?:选|改[成为]|切到|换成|设为))/u.test(target)
  return { cells: [cells[0]!, filter.cell], boundary, list: head.includes('列表'), ending,
    moved, words: text.replace(/[，,]/gu,'') }
}

function pairedQueryFirst(raw: string, local: string | undefined) {
  const a = queryBeforeFilter(raw), b = local ? queryBeforeFilter(local) : undefined
  if (a === undefined && b === undefined) return
  if (!a || !b || a.ending !== b.ending || JSON.stringify(a.cells) !== JSON.stringify(b.cells))
    throw Error(noScope)
  if (!a.boundary && !b.boundary) {
    const shifted = (a.moved || b.moved) && a.words === b.words
    if (!a.list || !b.list || (!a.ending && !shifted)) throw Error(noScope)
  }
  return a.cells
}

function linkedTaskEdits(raw:string) {
  if(raw.length>122||/[\r\n?？]|[，,]\s*$/u.test(raw))return
  const original=raw.trim().replace(/[。.!！]$/u,'').replace(taskAddress,'')
  // A recognizer may pause between a task type and 任务 at the
  // next field. Only the second reading can confirm the full value.
  const text=original.replace(/^([把将]?(?:任务)?类型(?:筛选)?(?:设[成为]|改[成为]|选|切到|换成)(?:全局|组件))[，,](?=任务状态)/u,'$1')
  const prefix=/^((?:把|将)?(?:任务)?(?:状态|类型)[\p{Script=Han}]{1,10}?(?:[已以](?:开启|完成|暂停)|全部类型|全部|组[件建]任务|全局任务))/u.exec(text)
  if(!prefix)return
  const first=taskAssignment(prefix[1]!)
  if(!first)return
  const remaining=text.slice(prefix[0].length).replace(nextCondition,'')
  const tag=filterUrgency.exec(remaining)
  const second=taskAssignment(tag ? remaining.slice(0,tag.index) : remaining.replace(conditionsEnd,''))
  if(second&&first.cell.field!==second.cell.field)
    return {first:text===original?first:{...first,literal:false},second,ending:'',urgency:tag?.[1]}
  if (text!==original) return
  const action=/^(?:搜一搜|搜(?!索)(?![词框栏])|(?:搜索|检索|查找)(?![词框栏]|条件|内容|范围|关键[字词]))(?:一下)?/u.exec(remaining)
  const assign=/^(?:把|将)?(?:搜索词|检索词|关键[字词])(?:改成|改为|换成|设为|设成|射程)/u.exec(remaining)
  const verb=action??assign
  if(!verb)return
  const word=remaining.slice(verb[0].length)
  const tail=/([，, ]*)(现在就做|谢谢你?|就好|就行|就这(?:两个|两项|两个条件))$/u.exec(word)
  const term=tail?word.slice(0,tail.index):word
  const literal=action?lookupObject(spokenTaskTerm(verb[0],repeatedSearchObject(term,text.slice(0,text.length-word.length)))):spokenSearchEnd(term)
  if(!literal||!taskSearchCells(first.cell,literal)||/现在就|谢谢|马上|执行|回到|发给|打开|等下|是吗|改回|点击|新建|密码|可以|已经|要不|才对|就是|的意思|这[个组]词|[了过]没?$|[几两一二三四五六七八九十\d]个?字$/u.test(literal))return
  return {first,second:{cell:{field:'search',id:literal},literal:!verb[0].endsWith('射程')},ending:tail?.[2]??'',boundary:!!tail?.[1],particle:term.match(/[啊吧呗]$/u)?.[0]}
}

// A fallback may recognize a valid single selector in one hearing even
// when the other contains two. Require both fields before any write.
export function assertTaskEdits(raw:string, changes:readonly InterfaceChange[], onlineFinal=false) {
  const first = queryBeforeFilter(raw)
  if (first === false) throw Error(noScope)
  const pair = first ? undefined : linkedTaskEdits(raw)
  const required = first?.cells ?? (pair ? [pair.first.cell, pair.second.cell] : [])
  for (const cell of required) {
    const full=onlineFinal && pair?.particle==='呗' && cell.field==='search'
      ? spokenListLiteral(raw,cell.id) : cell.id
    if(!changes.some(c=>c.field===cell.field&&(c.value===cell.id||c.value===full)))throw Error(noScope)
  }
}

function pairedTaskEdits(raw:string,peer:string) {
  const a=linkedTaskEdits(raw),b=linkedTaskEdits(peer)
  if (a?.urgency !== b?.urgency) throw Error(noScope)
  if(!a||!b)return
  if(a.ending!==b.ending||a.particle!==b.particle||a.ending&&!a.boundary&&!b.boundary)throw Error(noScope)
  const cells:Cell[]=[]
  for(const slot of ['first','second'] as const){
    const x=a[slot],y=b[slot]
    if(x.cell.field!==y.cell.field||x.cell.id!==y.cell.id||!x.literal&&!y.literal)throw Error(noScope)
    cells.push(x.cell)
  }
  return cells
}

// A casual address or emphasis can hide a second action from the batch
// parser. Remove it only around an entire, independently understood list
// selection. Never trim a search tail, even if it resembles a polite ending.
export function spokenTaskRequest(raw:string) {
  if(raw.length>128 || !/[把将](?:任务)?(?:状态|类型)/u.test(raw) || /[\r\n?？]/u.test(raw)) return raw
  const words=raw.trim().replace(/[。!！]$/u,'')
  const lead=/^(?:(?:嗨|诶|嘿|哎呀?|嗯|喂|好|搭档|搭子|助手|那个|咱们?|现在就?|快点?|速速|赶紧|赶快|马上|立刻|直接|先|请你?|给我|帮忙|帮我|劳驾|麻烦你?|替我|[你您])[，,、 ]*){0,7}(?=[把将](?:任务)?(?:状态|类型))/u.exec(words)
  // Preserve an already complete assignment verbatim. Paired readings
  // compare the full utterance, including any accepted polite prefix.
  if(!lead||literalTaskAssignments(raw)||urgentTaskChoice(raw))return raw
  const body=words.slice(lead[0].length)
  if(taskFilterLookup(body))return body
  // An unqualified “执行” may mean running a task. Only a named
  // filter can own an emphatic ending, never a task or a second clause.
  const selection=/(?:状态|类型)筛选/u.test(body)
    ? body.replace(/[，,]?(?:现在就|马上|立刻)执行$/u,'') : body
  const selector=selection.replace(/[，,]?(?:谢谢你?|就行|就好|(?:现在就|马上|立刻)(?:做|切过去))$/u,'')
  return literalTaskAssignments(selector)?.length ? selector : raw
}

// Bind the entire spoken edit to the current list before either part
// is applied. The keyword remains a user literal, including case, and
// cannot be assembled from fragments of different transcriptions.
// The preposition identifies the visible tab. Preserve every character
// of the object — the category changes before the new search is submitted.
function categoryObject(command: string) {
  const scope = /^((?:想要?|要)?看(?:到)?|在|到|从)?(MCP|技能|插件|应用)(分类|类别)(?:里面?|中|内|下)[，,]?/iu.exec(command)
  if (!scope) return
  const tail = command.slice(scope[0].length)
  const view = scope[1]?.includes('看')
  const found = view ? /^(?:检索|搜索)(.{2,35})的结果$/u.exec(tail)
    : /^(?:帮我|给我|替我)?(?:把|将)(.{2,35})(?:搜(?:索)?|检索)出来$/u.exec(tail)
  const word = found?.[1]
  if (!word || /^(?:它|他|她|[这那]些|一下)|的$|先把|引用|这句话|那句话|舍弃|改天|分类|类别|状态|类型|还是|不|除了|那个|刚才|一下|顺便|又要|选项|同时|全都|全部|所有|上次|前面|[这那]个|如何|哪些|[，,]/u.test(word)) return
  return { role: scope[3], label: scope[2], term: word }
}

function currentKeyword(raw: string,surface: string) {
  if (raw.length>114 || /[\r\n?？]/u.test(raw) ||
      (surface!=='integrations'&&surface!=='scheduled')) return
  // Some speech engines pad a comma or full stop with a space.
  // Never join whitespace inside the query or across a line break.
  const text=raw.trim().replace(/[ \u3000]*([，,。！!])[ \u3000]*/gu,'$1').replace(/[。！!]$/u,'')
    .replace(/^(?:(?:[嗯哎嘿]|请你?|麻烦你?|帮我|给我|替我|劳驾|你|我|现在就?|赶紧|先|然后|接着|再|马上|立刻)[，,。]?){0,5}/u,'')
  // An English option can be padded or spelled out in just one reading.
  // Normalize only the selector at the start, never the free-form search text.
  const command = surface === 'integrations'
    ? text.replace(/^([把将]?[，,。]?(?:当前)?(?:分类|类别)(?:改[成为]|换成|切到|选中?|设(?:置)?[成为]|调到)[，,]?|(?:想要?|要)?看(?:到)?|在|到|从|(?=[MＭmｍ]))[ \u3000]*[MＭ][ \u3000]*[CＣ][ \u3000]*[PＰ][ \u3000]*/iu, '$1MCP')
    : text
  const matched=/^(?:[把将]?[，,。]?(?:当前)?((?:任务)?(?:状态|类型)|分类|类别)(?:改[成为]|换成|切到|选中?|设(?:置)?[成为]|调到)[，,]?(M *C *P|技能|插件|应用|已开启|已完成|已暂停|全部类型|组件任务|全局任务|全部)[，,。]?(?:然后再?|接着|再|并且|并)?[，,。]?)?[把将]?(?:(?:当前|这个)?列表[，,。]?(?:里面?|内|中)?的?)?(?:搜索词|搜索内容|检索词|检索内容|关键[字词])(?:直接)?(?:改[成为]|换成|设(?:置)?[成为])([a-zA-Z0-9_\p{Script=Han}-]{1,35})$/iu.exec(command)
  // A fully specified result view is also an imperative. Bare labels,
  // answers about earlier searches and ambiguous type/status pairs are not.
  const desired=matched?null:/^(?:想要?|要)?看(?:到)?(M *C *P|技能|插件|应用|已开启|已完成|已暂停|全部)((?:任务)?状态|分类|类别)(?:里面?|中|内|下)的?([a-zA-Z0-9_\p{Script=Han}-]{2,35}?)的?(?:检索|搜索)结果$/iu.exec(command)
  const scoped = !matched && !desired && surface === 'integrations' ? categoryObject(command) : undefined
  if (!matched && !desired && !scoped) return
  const role = matched?.[1] ?? desired?.[2] ?? scoped?.role
  const label = matched?.[2] ?? desired?.[1] ?? scoped?.label
  const term = matched?.[3] ?? desired?.[3] ?? scoped?.term
  // “里有…” is the membership form handled by the existing result
  // reader. Here 有 could also be the start of a literal such as 有道.
  if (desired && term?.startsWith('有')) return
  if(!term||!replacementTerm(term)||/假如|假设|可能|要是|转述|之前|刚才|已经|别改|等会|一会|明天再|发给|下次|改回|新建|对不对|怎么|要不|如果|是否|什么|[这那]个|有没|可以|不是|不想|不用|密码|授权|改动|点击|先别|别动|卸载|不要|停下|收起|关闭|启用|停用|执行|等下|算了|改天|稍后|时候|立刻|马上|现在就|这个词|[了过]没?$|并运行|[啊呗哦呀哈吧呢么吗啦]$/u.test(term))return
  const cells:Cell[]=[]
  if(role&&label){
    const name=label.replace(/ /gu,'').toUpperCase()
    const key=/^(?:分类|类别)$/u.test(role)?'category':role.endsWith('状态')?'status':'type'
    if((surface==='integrations')!==(key==='category'))return
    const id=Object.entries(interfaceFields[key]).find(([,v])=>v===name)?.[0]
    if(!id)return
    cells.push({field:key,id})
  }
  cells.push({field:'search',id:term})
  return {cells,words:command.replace(/[，,。]/gu,''),object:!!scoped}
}

function frontedObject(raw:string) {
  return /(?:分类|类别)(?:里面?|中|内|下)(?:给我|帮我|替我)?[把将].{0,52}(?:搜(?:索)?|检索)出来/u.test(raw.replace(/[\s，,。]/gu,''))
}

// A named category may precede the object of a literal search, including
// the Mandarin 把 … 搜出来 order. Only expose the exact two-field parse.
export function categoryObjectQuery(raw: string) {
  const request = currentKeyword(raw, 'integrations')
  if (!request?.object) return
  const [tab, search] = request.cells
  if (tab?.field !== 'category' || search?.field !== 'search') return
  return { change: { field:'category', value:tab.id } as InterfaceChange, query: search.id }
}

// Disambiguate 分类 + 列表搜索词 from a page jump followed by 搜.
// Only an exact paired assignment on a visible category can claim it.
export function categoryKeyword(text: string) {
  return currentKeyword(text,'integrations')?.cells[0]?.field==='category'
}

export function batchCandidate(text: string, surface: string) {
  if(currentKeyword(text,surface)||selectorAndBox(text,surface)||keywordAssignment(text,surface)?.single)return true
  if (surface==='scheduled' && (queryBeforeFilter(text) !== undefined || linkedTaskEdits(text)||taskFilterLookup(text)!==undefined)) return true
  if ((surface === 'scheduled' || surface === 'integrations' || surface === 'knowledge') &&
      listReplacement(text) !== undefined) return true
  if (surface === 'scheduled' && politeAssignments(text)) return true
  if ((surface === 'scheduled' || surface === 'integrations') && replacement(text)) return true
  return (surface==='knowledge'&&!!fileAssignment(text))||!!scan(text, surface)
}

// Cross-check two independently matched public assignments. This must
// not resolve any fields with the help of a current selection or query.
export function exactTaskPair(text: string, expected: ReadonlyMap<string,string>) {
  if (expected.size !== 2 || !expected.has('type') || !expected.has('status')) return false
  const steps = scan(text,'scheduled')
  return Array.isArray(steps) && steps.length === 2 &&
    steps.every(({cell,exact,limitVerb}) => exact && !limitVerb && !cell.keep && !cell.direction &&
      expected.get(cell.field) === cell.id)
}
// When the spoken search verb itself is unclear, accept a corroborating
// reading only with an EXACT shared literal, visible word, two independent
// retained fields and no other edits. A similar row or a different ending
// can never supply the query. Never repair a negation or a second verb.
function visibleSearch(raw: string, other: string, steps: Atom[], view?: InterfaceSnapshot) {
  if (
    view?.surface !== 'scheduled' ||
    view.facts.search !== '搜索框为空' ||
    steps.length !== 3 ||
    !steps.every((s) => s.exact && (s.cell.field === 'search' || s.cell.keep))
  )
    return
  const word = steps.find((s) => s.cell.field === 'search')?.cell.id
  if (!word || word.length < 2 || !view.groups?.results?.names.some((n) => n.includes(word))) return
  const norm = (r: string) =>
    r
      .normalize('NFKC')
      .replace(/[\s,、。!;]+/gu, '')
      .replace(start, '')
  const a = norm(raw),
    b = norm(other)
  if (
    !/^(?:只搜|仅搜|搜索|检索|查找)/u.test(a) ||
    !a.slice(2).startsWith(word) ||
    a.slice(2) !== b.slice(2) ||
    !/^\p{Script=Han}{2}/u.test(b) ||
    /[别不没无莫勿缓停撤]/u.test(b.slice(0, 2))
  )
    return
  const verb = syllables(a.slice(0, 2)).split('.'),
    heard = syllables(b.slice(0, 2)).split('.')
  // Only the last sibilant can differ in a fully qualified search.
  if (verb[0] !== heard[0] || verb[1]?.replace(/^[sz]/u, '$') !== heard[1]?.replace(/^[sz]/u, '$')) return
  return scan(a.slice(0, 2) + b.slice(2), view.surface)
}

// Only a literal 再搜 following a fully named, identical field assignment
// can corroborate 再收. Compare the two original strings at the boundary
// found by the parser. Do not rewrite a keyword or infer a missing verb.
function sameSearchStep(literal:string, other:string, steps:Atom[]) {
  if (steps.length !== 2 || !steps.every(step=>step.exact && !step.cell.keep) ||
      steps[1]!.cell.field !== 'search' || other.length > 110 || !other.includes('再收')) return
  const term = steps[1]!.cell.id
  if (!/^\p{Script=Han}{2,28}$/u.test(term) ||
      /^[起到藏集录存纳取款货件发回费下入获购养钱租支单付据信拾邮]|怎么|是否|现在|等|关|[不别停撤]|取消|删|改|密码|支付|发给|打开|第[一二三四五六七八九十]/u.test(term)) return
  const end = '再搜'+term
  const words = literal.trim().replace(/[。！!]$/u,'')
  if (!words.endsWith(end)) return
  const first = words.slice(0,-end.length).replace(/[，,]$/u,'')
  const field = literalFilter(first)
  if (field?.field !== steps[0]!.cell.field || field.id !== steps[0]!.cell.id) return
  const heard = other.trim().replace(/[。！!]$/u,'')
  if (heard.endsWith('再收'+term) && heard.slice(0,-end.length).replace(/[，,]$/u,'') === first) return steps
}

// Parse both sides before removing punctuation or a sentence particle.
// In particular “检索词换成…” is a keyword assignment, never a lookup
// for “词换成…”. A dictated field and quoted text stay literal.
function keywordAssignment(raw: string, surface: string) {
  if (surface !== 'integrations' && surface !== 'scheduled') return
  if (raw.length > 120 || /[\r\n?？]/u.test(raw)) return
  const text = raw.trim().replace(/[。！!]$/u, '')
  const m = /[，,、]?(?:然后再?|接着|再)?[，,、]?(?:把|将)?(?:(?:当前|这个)?列表(?:里面?|中|内)?的?(?:搜索词?|检索词|关键[词字]|查询词)|搜索词|检索词|关键[词字])(?:改[成为]|换成|设(?:置)?[成为])(.*)$/u.exec(text)
  if (!m) return
  // A vocative may precede the first selector. Keep it outside the
  // literal; neither the address nor an adverb can complete a search.
  const named = text.slice(0,m.index)
    .replace(/^(?:[嗨嘿哎][，,、]?)?(?:小?助手|搭档|搭子)[，,、]?/u,'')
    .replace(/^[你您](?=把|将|给我|帮我)/u, '')
  const prefix = named.replace(start,'')
    .replace(/^(?:快点?|赶紧|立刻|马上)(?:把|将)?(?=(?:任务)?(?:类型|状态)|分类|类别)/u,'')
  // Resolve a single selector before splitting the request into fields.
  // 在分类里选… carries the same mandatory search edit as 分类改成….
  // Never apply only the selector when the keyword is missing or unsafe.
  const scoped = literalFilter(named)
  const single = scoped && (surface === 'integrations' ? scoped.field === 'category' :
    scoped.field === 'status' || scoped.field === 'type') ? scoped : undefined
  if (!single && !/^(?:任务状态|状态|任务类型|类型|分类|类别)/u.test(prefix)) return
  return {text,prefix,single,word:m[1]!}
}

function filterKeyword(raw: string, surface: string) {
  const assignment=keywordAssignment(raw,surface)
  if (!assignment) return
  const {text,prefix,single,word}=assignment
  if (/要不|要是|是否|可能|比如|如果|假如|假设|(?:同事|别人|[他她你我])说|下次|稍后|新建|授权|算啦|等会|等下|不[许要想用]|没让|先停/u.test(word)) throw Error(noScope)
  const value = spokenSearchEnd(word)
  const fields = single ? [] : prefix.split(/(?:[，,、]?(?:然后再?|接着|再|同时|并且)[，,、]?|[，,、])(?:把|将)?/u)
  const facets: Cell[] = single ? [single] : []
  for (const field of fields) {
    const facet = option(field.replace(/^((?:任务)?(?:状态|类型)|分类|类别)筛选?[成为]/u, '$1设为'), surface)
    if (!facet?.exact || facet.cell.keep || !['type','status','category'].includes(facet.cell.field) ||
        facets.some(item => item.field === facet.cell.field)) throw Error(noScope)
    facets.push(facet.cell)
  }
  if (!replacementTerm(value,true) || /不改|撤掉|先放着|就是|才对|的意思|对不对|什么|怎么|[么吗呢]$|这[个组]词|就[好行]|[几两一二三四五六七八九十\d]个?字$/u.test(value) ||
      /[吧呗]/u.test(value) && !searchWordEnding.test(value))
    throw Error(noScope)
  return { words:text.replace(/[，,、]/gu,''), facets, value }
}
// One exact greeting, two complete identical assignments. Allow a
// changed initial only in the middle syllable of a three-syllable
// vocative. Neither a free-form search term nor a selector is repaired.
function addressedFilter(primary:string,peer:string,surface:string) {
  if(primary.length>120||peer.length>120||/[\r\n?？]/u.test(primary+peer))return
  const intro=/^(?:嘿|嗨|喂|诶)[，,、 ]?(?:搭档|搭子|助手)[，,、 ]?(?=(?:快点?|赶紧|立刻|马上)?[把将](?:分类|类别|(?:任务)?(?:状态|类型)))/u.exec(primary)
  if(!intro)return
  const prefix=peer.match(/^(?:\p{Script=Han}[，,、 ]?){3}/u)?.[0]
  if(!prefix||/不|别|无|未|没|莫|说|先|停|禁|缓|错|等|他|她|否|想|问|要|拒|慢/u.test(prefix))return
  const clean=(s:string)=>s.replace(/[，,、 ]/gu,'')
  const a=syllables(clean(intro[0])).split('.'),b=syllables(clean(prefix)).split('.')
  const ending=(s:string)=>s.replace(/^(?:[zcs]h?|[bpmfdtnlgkhjqxryw])/u,'')
  if(a.length!==3||b.length!==3||a[0]!==b[0]||a[2]!==b[2]||ending(a[1]!)!==ending(b[1]!))return
  const first=filterKeyword(primary.slice(intro[0].length),surface)
  const second=filterKeyword(peer.slice(prefix.length),surface)
  if(!first||first.facets.length!==1||!second||JSON.stringify(first)!==JSON.stringify(second))return
  return [...first.facets,{field:'search' as const,id:first.value}]
}

// Change only a leading address with the same literal vocative on
// the other channel. A query containing 黑搭档 remains literal.
function pairedGreeting(raw:string,peer:string){
  if(!raw.startsWith('黑'))return raw
  const name=/^嘿[，, ]?(搭档|助手)/u.exec(peer)?.[1]
  return name&&raw.startsWith('黑'+name)?'嘿'+raw.slice(1):raw
}

function combine(raw: string, local: string | undefined, surface: string, view?: InterfaceSnapshot, spokenLookup=false): Cell[] | undefined {
  if(local){
    const fields=addressedFilter(raw,local,surface)??addressedFilter(local,raw,surface)
    if(fields)return fields
  }
  // Once both readings identify the same two edits, use their exact
  // boundaries before parsing the generic single-keyword form.
  if (surface === 'scheduled' && local) {
    const agreed=pairedTaskEdits(raw,local)
    if(agreed)return agreed
  }
  const request=currentKeyword(raw,surface),heard=local&&currentKeyword(local,surface)
  if(request||heard){
    if(!request||!heard||JSON.stringify(request)!==JSON.stringify(heard))throw Error(noScope)
    return request.cells
  }
  if (surface === 'scheduled' && local) {
    const left = taskFilterLookup(raw), right = taskFilterLookup(local)
    if (left !== undefined || right !== undefined) {
      if (left && right && JSON.stringify(left) === JSON.stringify(right)) return left
      // Retain the existing strict two-clause proof for 搜/收. A new
      // spelling of the term, a different selector or a veto never qualifies.
      const literal = left ? raw : local
      const steps = scan(literal, surface)
      if (Array.isArray(steps) && sameSearchStep(literal, left ? local : raw, steps) &&
          JSON.stringify(steps.map(step => step.cell)) === JSON.stringify(left || right)) return left || right || undefined
      throw Error(noScope)
    }
  }
  const keyword = filterKeyword(raw, surface)
  const peer = local && filterKeyword(local, surface)
  if (keyword || peer) {
    if (!keyword || !peer || keyword.words !== peer.words || keyword.value !== peer.value ||
        JSON.stringify(keyword.facets) !== JSON.stringify(peer.facets))
      throw Error(noScope)
    return [...keyword.facets, { field:'search', id:keyword.value }]
  }
  if (!local && aside.test(raw.normalize('NFKC').replace(/[\s,、。!;]+/gu, ''))) throw Error(noScope)
  if (local && surface === 'scheduled') {
    // A field-specific "全部" must bind to its own selector. If both
    // readings fully assigned two literal fields, avoid splitting at
    // the next 类型 or interpreting everything as a collective reset.
    const pair = literalTaskAssignments(raw)
    if (pair?.length === 2) {
      const other = literalTaskAssignments(local)
      if (other) {
        if (other.length !== 2 ||
            pair.some((cell,i) => cell.field !== other[i]?.field || cell.id !== other[i]?.id)) throw Error(noScope)
        return pair
      }
    }
    const echo = echoedTaskField(raw, local)
    if (echo) return echo
    const first = politeAssignments(raw), second = politeAssignments(local)
    if (first || second) {
      if (!first || !second || first.length !== second.length ||
          first.some((cell,i)=>cell.field !== second[i]?.field || cell.id !== second[i]?.id)) throw Error(noScope)
      return first
    }
  }
  if (local && (surface === 'scheduled' || surface === 'integrations')) {
    const peer=pairedGreeting(local,raw)
    raw=pairedGreeting(raw,local)
    local=peer
  }
  let a = scan(raw, surface, spokenLookup && !local)
  let b = local ? scan(local, surface) : a
  if (local && Array.isArray(b) && !Array.isArray(a)) a = sameSearchStep(local,raw,b) ?? visibleSearch(local, raw, b, view) ?? a
  else if (local && Array.isArray(a) && !Array.isArray(b)) b = sameSearchStep(raw,local,a) ?? visibleSearch(raw, local, a, view) ?? b
  if (!a && !b) return
  if (!a || !b || a === 'incomplete' || b === 'incomplete' || a.length !== b.length) throw Error(noScope)
  for (const [i, { cell, exact, label, sounds }] of a.entries()) {
    const alt = b[i]!
    if((a[i]!.limitVerb || alt.limitVerb) && a[i]!.limitVerb!=='只' && alt.limitVerb!=='只')throw Error(noScope)
    if (JSON.stringify(cell) !== JSON.stringify(alt.cell)) throw Error(noScope)
    // A spoken value may be a homophone in both streams. This is allowed
    // only for an explicit field + literal verb and a unique enum option.
    const complementary = sounds && alt.sounds && sounds.every((part) => !alt.sounds!.includes(part))
    if (!exact && !alt.exact && (!local || (!complementary && (!label || label !== alt.label)))) throw Error(noScope)
  }
  return a.map((atom) => atom.cell)
}

// Enforce preconditions at the dispatch boundary, including alternate
// parsers. A question mark on the cloud final cannot waive a spoken guard.
export function assertRetainedQuery(raw:string,local:string|undefined,expectedQuery?:string) {
  if(expectedQuery===undefined && [raw,local??''].some(s=>assertion.test(s.replace(/[\s，,。]/gu,''))))throw Error(noScope)
}

// A question or retraction after a filter + search belongs to the
// whole request. Check before any single-control fallback can keep
// just the filter or treat the veto itself as part of a keyword.
function disputedFilterLookup(raw: string) {
  if (raw.length > 160 || !/查|搜|检索/u.test(raw)) return false
  const text=raw.replace(/[\s，,。.!！]/gu,'')
  const field=/(?:状态|类型|分类|类别)(?:筛选)?(?:先|直接|就)?(?:换[成到为]|切换?[到成为]|设(?:置)?[为成]|调整?[到成为]|改[成为]|选[中为成择]?|筛选?[成为到])/u.exec(text)
  if (!field) return false
  const lookup=/(?:搜(?!索[栏框词])|查找|查一下|查查|查下|检索)(.*)$/u.exec(text.slice(field.index+field[0].length))
  if (!lookup) return false
  const end=lookup[1]!
  return /(?:取消|等一?下|等等|先停|不对|算了|别动|先别|先不|不用了|撤[回销]|说错了)(?:吧|啊|了)?[?？]?$/u.test(end) ||
    (/(?:[吗呢]|好不好|行不行|可不可以)[啊呀]?[?？]?$/u.test(end) &&
      !/(?:告诉我|看看|读出|报一下|查一下).{0,24}(?:几[个条项]|多少|状态|数量|名字|名称)/u.test(end))
}

// A fallback can infer a named selector from a fragment, even if the
// whole command was unclear. Do not allow that after an explicit second
// search action. A question about the current search box is not an edit.
export function needsTaskLookup(raw:string) {
  const text=raw.replace(/[\s，,。.!！]/gu,'')
  return /(?:状态|类型)(?:筛选[栏框]?|[这那](?:边|里|儿|一?[栏项]))?(?:先|直接|就)?(?:换[成到为]|切换?[到成为]|设(?:置)?[为成]|调整?[到成为]|改[成为]|挑|选[中为成择]?|筛选?[成为到])(?:[已以](?:开启|暂停|完成)|全部(?:类型)?|全局任务|组[件建]任务)(?:然后再?|接着再?|再|并且|顺便|同时)?(?:帮我|给我|替我)?(?:搜(?!索?[栏框词]|索?(?:条件|内容|范围|关键[字词]))|(?:查找|检索)(?![框栏词]|条件|内容|范围)|(?:把|将)?(?:关键[字词]|检索词|搜索词)(?:改[成为]|设[为成]|换成))/u.test(text)
}

// Cloud recognition can drop a lookup verb and keep the rest of
// "分类选…，列表…". Never apply only the prefix. Known count questions,
// plain list names, complete pairs and literal searches are independent.
const spokenOptions=[interfaceFields.status,interfaceFields.type,interfaceFields.category].flatMap(values=>Object.values(values))
const listTail=new RegExp('(?:状态|类型|分类|类别).{0,10}(?:'+spokenOptions.join('|')+')'+
  '(?:然后|再|接着)?(?:去|在|到)?(?:当前|这个)?列表(.+)$','iu')
export function unresolvedListTail(raw:string) {
  const tail=listTail.exec(raw.replace(/[\s，,。.!！]/gu,''))?.[1]
  return !!tail&&!/^(?:吧|啊|哦|呀|哈|一下|(?:里面?|中|内)?(?:总共|一共|共)?有?(?:多少|几)[个项条]?了?[呢啊呀]?[?？]?)$/u.test(tail)
}

// Describes a required pair, never permission to execute either half.
// Keep an incomplete second clause from being silently discarded.
export function needsCategoryLookup(raw:string) {
  if (raw.length>240) return false
  const text=raw.normalize('NFKC').replace(/[\s,。.!]/gu,'')
  return /(?:分类|类别)(?:先|直接|就)?(?:改[成为]|调到|换[成到]|切换?[成到]|选[中择]?|设(?:置)?[成为])(?:MCP|技能|插件|应用)(?:然后再?|接着再?|再|并且|顺便|同时)?(?:帮我|给我|替我)?(?:搜(?!索?[栏框词]|索?(?:条件|内容|范围))|(?:查询|查找|检索)(?![框栏词]|条件|内容|范围)|[把将]?(?:列表的?)?(?:关键[字词]|检索词|搜索词|搜索框)(?:改[成为]|设(?:置)?[为成]|换成|输入|填入))/iu.test(text)
}

// A stated preference (“我想…”) may describe a future action. Require a
// whole, immediate request anchored to one named, literal list control.
function immediateSelector(raw:string){
  if(raw.length>64||/[\r\n?？]/u.test(raw))return
  const words=raw.trim().replace(/[。!！]$/u,'').replace(/[，, ]/gu,'')
  const match=/^(?:我想要?|我要|帮我|替我|给我|请你?|麻烦你?)?(在(?:任务)?(?:状态|类型)(?:里面?|中|内).{2,12})(?:现在就|马上|立刻)(?:做|办|切过去)$/u.exec(words)
  if(!match)return
  const choice=taskAssignment(match[1]!)
  if(choice?.literal)return {value:choice.cell,words}
}

// An occupied search box can be described before the request to erase
// its text. Bind the named page, the previous entry and an addressed
// imperative. Never infer permission to erase rows or search history.
function describedClear(words:string) {
  const box = /^(?:好[啦了的]|行了)?(?:(当前列表|这个列表|插件中心|任务列表|定时任务)的?)?(?:搜索|检索)[框栏](?:里面?|中|内)还(?:有|留着|剩下?)/u.exec(words)
  if (!box) return
  const content = words.slice(box[0].length)
  if (!/^(?:我?(?:刚才|刚刚|之前)(?:(?:输入|填入|打)的)?|我刚(?:输入|填入|打)的)(?:[这那](?:些|几个))?(?:文字|字|关键[字词]|搜索词|检索词)(?:赶紧|快|现在)?(?:帮我|给我|替我|请你?)(?:都|全部)?(?:清[了掉除空]|清干净|抹[了掉]|擦掉)(?:吧|呗)?$/u.test(content)) return
  return box[1]==='插件中心' ? 'integrations' :
    box[1]==='任务列表'||box[1]==='定时任务' ? 'scheduled' : 'current'
}

// Explicitly addressed text in a search box. One recognizer can hear
// the fixed noun 字 as 自 before 清. Never repair a literal query or the
// clearing verb. A report of completion and an inquiry are not commands.
function addressedClear(raw:string){
  if(raw.length>62||/[\r\n]/u.test(raw))return
  const question=/[?？]$/u.test(raw.trim())
  const words=raw.trim().replace(/[。!！?？]$/u,'').replace(/[，, ]/gu,'')
  const scope=describedClear(words)
  if(scope) return {key:words,question,literal:true,scope}
  if(!/行了|好了|[这那]个|[这那]几个字|现在可以/u.test(words))return
  const key=words.replace(/的自(?=清)/u,'的字')
  const match=/^(?:好了|行了)?(?:帮我|给我|替我|请你?)?[把将]?(?:[这那]个|当前的?)?(?:搜索|检索)[框栏](?:里面?|中|内)的?(?:[这那](?:些|几个))?(?:文字|字|内容|关键[字词])(?:现在可以|现在就|直接|都|全部)?(?:清干净|清[空掉除]|去掉)(?:[吧呗]|[了啦])$/u.test(key)
  if(!match||(/[了啦]$/u.test(key)&&!key.includes('现在可以')))return
  return {key,question,literal:key===words,scope:undefined}
}

// Resolve an introduction followed by a second search verb before the
// generic verb-first parser can insert the whole introduction as a query.
// A result complement can end at the pause before a named task filter.
function spokenListObject(raw:string) {
  if (raw.length>96||/[\r\n]/u.test(raw))return
  const text=raw.trim().replace(/[。.!！]$/u,'')
  const lead=/^(?:请你?|帮我|替我|给我|麻烦你?|先|再){0,3}(?:搜(?:索)?一?个词[，,。]?(?:在)?(?:当前|这个)?列表(?:里(?:面)?|中|内)[，,。]?|(?:把|在)(?:当前|这个)?列表(?:里(?:面)?|中|内)[，,。]?搜(?:索)?出(?!来))/u.exec(text)
  if(!lead)return
  const repeated=lead[0].includes('个词')
  const tail=text.slice(lead[0].length)
  const verb=repeated?/^(搜(?:索)?|收|检索|查找)(?:一下)?/u.exec(tail):null
  if(repeated&&!verb)return false
  const rest=tail.slice(verb?.[0].length??0)
  const match=repeated?null:/^(.+?)的(?:[，,。]?(?:然后|再|接着)?([把将]?(?:任务)?(?:状态|类型)(?:筛选)?(?:切|换|改|设|选|筛|调|挑).+))?$/u.exec(rest)
  const term=repeated?rest:match?.[1]
  if(!term||term.length<2||!plainListTerm(term)||
     /[我你哪谁别没不吗呢嘛]|^个词|搜|查找|检索|转述|假如|如果|比如|还是|或者|列表|关键[字词]|搜索框|口令|文件夹|网页|状态|类型|分类|然后|一起|以后|算了|先等|可不可以|就好|就行|说错|发给|删掉|删除|收起|取消|一下$|的$/u.test(term))return false
  const cells:Cell[]=[{field:'search',id:term}]
  if(match?.[2]){
    const filter=taskAssignment(match[2].replace(/(?:就好|就行|吧|呀|啊|呗)$/u,''))
    if(!filter?.literal||!taskSearchCells(filter.cell,term))return false
    cells.push(filter.cell)
  }
  return {cells,exact:verb?.[1]!=='收',words:text.replace(/[，,。]/gu,'').replace(/(列表(?:里(?:面)?|中|内))收/u,'$1搜')}
}

type InputReset = {field: Cell; id: ''; key:string; literal:true; keep?: 'status'|'type'}

// A retained task facet names the other selector, not a request to
// reset all filters. Keep it in the paired key even when the recognizer
// removes every pause. The before/after witness checks the retained value.
function retainedTaskClear(text:string): InputReset | undefined {
  const lead=/^(?:任务)?(状态|类型)(?:保持原样|保持不变|照旧)[,。]?/u.exec(text)
  const tail=/[,。]?(?:任务)?(状态|类型)(?:保持原样|保持不变|照旧)[吧啊呀]?$/u.exec(text)
  const guard=lead??tail
  if(!guard||lead&&tail)return
  const keep=guard[1]==='状态'?'status':'type'
  const body=lead?text.slice(lead[0].length):text.slice(0,guard.index)
  const match=/^([^,。]{3,29}?)[,。]?(?:然后再?|接着再?|顺便|再|并且)[,。]?((?:[把将](?:搜索|检索)[框栏](?:清空|清掉|清除)|(?:清空|清掉|清除)(?:搜索|检索)[框栏]))[吧啊呀]?$/u.exec(body)
  if(!match)return
  const field=literalFilter(match[1]!)
  if(!field||field.field!==(keep==='status'?'type':'status'))return
  return {field,id:'',key:keep+':'+match[2],literal:true,keep}
}

// Only a named filter followed by the contents of a search input is
// reversible here. A result, record, task, file or control is never a
// valid object of this erase. Preserve both slots for paired validation.
export function clearFilteredInput(raw:string): InputReset | undefined {
  if (raw.length>85 || !/[删抹清]/u.test(raw) || !/搜索|检索/u.test(raw) || /[\r\n]/u.test(raw)) return
  const text=raw.normalize('NFKC').replace(/ /gu,'').replace(/[。!]$/u,'')
  const scoped=retainedTaskClear(text)
  if(scoped)return scoped
  // A fronted object can share the previous imperative. Do not accept
  // a bare 清了, a report (已经/我清了), or any object outside the input.
  const order=/^([把将](?:任务)?(?:状态|类型|分类|类别)(?:改[成为]|设为|换成)[^,。]{2,6}),?((?:搜索|检索)[框栏](?:里面?|中|内)的(?:字|文字|内容|关键[字词])),?统统(清了|清空|清掉)$/u.exec(text)
  if(order){
    const field=literalFilter(order[1]!)
    if(field&&['status','type','category'].includes(field.field))
      return {field,id:'',key:text.replace(/,/gu,''),literal:true}
    return
  }
  const match=/^([^,。]{3,32})[,。]?(?:然后再?|接着再?|顺便|再|并且)[,。]?(?:请你?|帮我|给我|替我)?[把将]((?:搜索|检索)[框栏])(?:里面?|中|内)(?:剩下?|输入|填入)?的(字儿?|文字|内容|关键[字词])(?:全都|都|全部)?(?:给我)?(删掉|删除|清空|清掉|抹掉|清除)[吧啊呀呗]?$/u.exec(text)
  if (!match) return
  const lead=match[1]!.replace(/^(?:先|请你?|帮我|给我|替我|麻烦你?){0,3}(?:选(?:择|中|一下)?|切换?到|点开)(MCP|插件|技能|应用)(?:分类|类别)$/iu,'分类选$1')
  const field=literalFilter(lead)
  if (!field || !['category','type','status'].includes(field.field)) return
  return {field,id:'',key:match[2]+match[3]!.replace(/儿$/u,'')+match[4],literal:true}
}

// Keep a named selector and the following edit to its search box together.
// A tab switch resets its search, so the box belongs to the new tab. Parse
// each hearing in full before allowing either change. Only closed control
// words can absorb punctuation or a corroborated homophone.
function selectorAndBox(raw:string,surface:string,direct=false) {
  if(raw.length>110||!/(?:状态|类型|分类|类别)/u.test(raw)||/[\r\n?？]/u.test(raw)||
     !['integrations','scheduled'].includes(surface))return
  const clearInput=clearFilteredInput(raw)
  if (clearInput) return (surface==='integrations')===(clearInput.field.field==='category') ? clearInput : undefined
  const words=raw.normalize('NFKC').trim().replace(/[。!]$/u,'')
    .replace(/^(?:嘿|嗨|喂)?,?(?:助手|搭档|搭子),?/u,'')
    .replace(/^帮我看一?下[,。]?(?=[把将])/u,'')
  const split=/^(.*?(?:分类|类别|状态|类型).{1,9}?(?:已开启|已暂停|已完成|全部类型|组件任务|全局任务|全部|技能|插件|应用|MCP))[,。 ]*(?:然后再?|接着再?|顺便|再|并且|同时)?[,。 ]*(?:帮我|给我|替我)?(.+)$/iu.exec(words)
  if(!split)return
  const lead=split[1]!.replace(/[,。 ]/gu,'').replace(/(状态|类型)还得筛(?=已|全|组)/u,'$1筛成')
  // The prepositional form names the selector before the verb, e.g.
  // 在状态里选… . Require a complete, literal option on both hearings.
  const selector = surface==='scheduled'
    ? lead.replace(/^(?:我想要?|我要)?在((?:任务)?(?:状态|类型))(?:里面?|中|[这那]一?栏)(?=选[中择]?(?:已开启|已暂停|已完成|全部|全局任务|组件任务))/u,'$1')
    : lead
  const field=literalFilter(selector)
  if(!field||(surface==='scheduled'?!['status','type'].includes(field.field):field.field!=='category'))return
  const tail=split[2]!
  const clearText=tail.replace(/[,。 ]/gu,'').replace(/[吧呗啊呀]$/u,'')
  const corrected=clearText.replace(/^清调(?=搜索框|搜索栏|检索栏|检索框)/u,'清掉')
  if(clear.test(corrected.replace(/^只(?=清[空除掉理]|擦掉|抹掉)/u,''))||/^[把将]?(?:搜索|检索|查询)(?:栏|框)(?:里[面]?的?(?:字|内容|文字))?给?(?:清空|清掉|清除|清一?下|清理一下)$/u.test(corrected)){
    return {field,id:'',key:corrected,literal:corrected===clearText}
  }
  // A bare 在搜… can describe an ongoing search. Only accept it as
  // the second action when the other hearing contains a direct verb.
  const query=/^([在再]?(?:(?:这个|当前)?列表(?:里[面]?|中|内))?)(搜一搜|搜搜|搜索|搜|检索|查找)(?:一下)?([\p{Script=Han}A-Za-z0-9_-]{2,35})$/u.exec(tail)
  if(!query||/^(?:下|一下|框|词|栏)|现在就|谢谢|就行|就好|[啊呀啦]$/u.test(query[3]!))return
  // Task filters already have their own follow-up grammar. Keep
  // spoken repeats and assignments on their existing paths as well.
  if(!query[1]!.includes('列表') && (!direct||surface!=='integrations'||
     /^(?:一遍|[索框栏词]|条件|内容|范围|关键[字词])|现在|马上|回到|发给|等下|点开|新建|密码|可以|已经|要不|才对|的意思|[了过]没?$|[几两一二三四五六七八九十\d]个?字$/u.test(query[3]!)))return
  const term=spokenSearchEnd(query[3]!)
  if(!taskSearchCells(field,term))return
  return {field,id:term,key:query[3]!,literal:query[1]!=='在'&&!query[1]!.startsWith('再')}
}

function pairedSelectorAndBox(raw:string,peer:string,surface:string){
  // Leave ordinary clause pairs to scan(), including its independent
  // literal-boundary check for 再搜 versus 再收.
  const direct=/搜搜|在搜/u.test(raw)||/搜搜|在搜/u.test(peer)
  const a=selectorAndBox(pairedGreeting(raw,peer),surface,direct)
  const b=selectorAndBox(pairedGreeting(peer,raw),surface,direct)
  if(!a&&!b)return
  if(direct&&(disputedFilterLookup(raw)||disputedFilterLookup(peer)))throw Error(noScope)
  if(!a||!b||!a.literal&&!b.literal||a.field.field!==b.field.field||a.field.id!==b.field.id||
     a.id!==b.id||a.key!==b.key)throw Error(noScope)
  return [a.field,{field:'search',id:a.id}]
}

export function listBatch(raw: string, local: string | undefined, view: InterfaceSnapshot, spokenLookup=false) {
  if (view.surface !== 'scheduled' && view.surface !== 'integrations') return
  const clearing=clearFilteredInput(raw) || (local && clearFilteredInput(local))
  if (clearing && (!local || (view.surface==='integrations')!==(clearing.field.field==='category'))) throw Error(noScope)
  if(clearing&&clearing.keep){
    const role=clearing.keep
    const id=view.selected?.[role]
    if(!id||!view.fields[role]?.includes(id))throw Error(noScope)
  }
  if(view.surface==='scheduled'){
    const edits=spokenMenuEdits(raw)
    if(edits?.length){
      const peer=local&&spokenMenuEdits(local)
      if(!local||peer&&JSON.stringify(peer)===JSON.stringify(edits))return batchPlan(edits,view)
      if(peer)throw Error(noScope)
    }
  }
  const both=local&&pairedSelectorAndBox(raw,local,view.surface)
  if(both)return batchPlan(both,view)
  const point=spokenListObject(raw),witness=local?spokenListObject(local):undefined
  if(point!==undefined||witness!==undefined){
    if(!point||!witness||point.words!==witness.words||(!point.exact&&!witness.exact)||
       JSON.stringify(point.cells)!==JSON.stringify(witness.cells)||
       (point.cells.length>1&&view.surface!=='scheduled'))throw Error(noScope)
    return batchPlan(point.cells,view)
  }
  if (disputedFilterLookup(raw) || (local && disputedFilterLookup(local))) throw Error(noScope)
  // The noun before 搜出来 is the query. A generic verb-first fallback
  // would search for 出来 or even a following, unsupported action.
  if (view.surface==='integrations' && [raw,local??''].some(t=>frontedObject(t))) {
    const a=currentKeyword(raw,view.surface),b=local&&currentKeyword(local,view.surface)
    if(!a?.object||!b||!b.object||JSON.stringify(a)!==JSON.stringify(b))throw Error(noScope)
    return batchPlan(a.cells,view)
  }
  const first=view.surface==='scheduled'?pairedQueryFirst(raw,local):undefined
  if(first)return batchPlan(first,view)
  if(view.surface==='scheduled'){
    const a=immediateSelector(raw),b=local&&immediateSelector(local)
    if(a||b){
      if(!a||!b||a.words!==b.words)throw Error(noScope)
      return batchPlan([a.value],view)
    }
  }
  const located = pairedReplacement(raw,local,view.facts.search === '已输入搜索词')
  if (located) {
    if (view.busy || !view.fields.search) throw Error(noScope)
    return { steps: [{field:'search',value:located} as InterfaceChange], expectedQuery:undefined }
  }
  const primary = replacement(raw)
  const peer = local ? replacement(local) : undefined
  if (primary || peer) {
    if (!local || view.busy || !view.fields.search) throw Error(noScope)
    if (primary !== peer) {
      const witnessed = primary && peer === undefined ? boxWitness(raw, local, primary, view)
        : peer && primary === undefined && boxWitness(local, raw, peer, view)
      if (!witnessed) throw Error(noScope)
    }
    const term = primary || peer
    if (!term) throw Error(noScope)
    return { steps: [{ field: 'search', value: term } as InterfaceChange], expectedQuery: undefined }
  }
  // Clearing results is a reversible change to the active query only.
  // Do not replace a result set, reset unrelated filters or choose a field
  // on a page that no longer has the search the user referred to.
  const a=addressedClear(raw),b=local&&addressedClear(local)
  if(a||b){
    if(!a||!b||a.key!==b.key||(!a.literal&&!b.literal)||(a.question&&b.question)||
       (a.scope && ((a.scope!=='current' && a.scope!==view.surface) || a.question || b.question))||
       view.busy||!view.fields.search||view.facts.search!=='已输入搜索词')throw Error(noScope)
    return {steps:[{field:'search',value:''} as InterfaceChange],expectedQuery:undefined}
  }
  const discard = (value: string) =>
    /^(?:刚才|刚刚|这次|这回|上次|现在|当前)?的?(?:搜索|检索|查询)(?:结果|条件|关键词|词|框里的内容)(?:麻烦你?|请你?|再|就|给我|帮我){0,4}(?:清空|清除|清掉)(?:一下|下)?$/u.test(
      value
        .replace(/[\s，,。！!]/gu, '')
        .replace(start, '')
        .replace(tail, ''),
    )
  if (discard(raw) || (local && discard(local))) {
    if (
      !discard(raw) ||
      (local && !discard(local)) ||
      view.busy ||
      !view.fields.search ||
      view.facts.search !== '已输入搜索词'
    )
      throw Error(noScope)
    return { steps: [{ field: 'search', value: '' } as InterfaceChange], expectedQuery: undefined }
  }
  const guarded = envelopePlan(raw, local, view)
  if (guarded) return { ...guarded, expectedQuery: undefined }
  const cells = combine(raw, local, view.surface, view, spokenLookup)
  if (!cells) {
    if (primary === false || peer === false) throw Error(noScope)
    if ([raw, local ?? ''].some((s) => /(?:状态|分类|类型)(?:再|先|都)?[改调切换设][到为成回]/u.test(s)))
      assertRetainedQuery(raw, local)
    return
  }
  return batchPlan(cells,view)
}

function batchPlan(cells:Cell[],view:InterfaceSnapshot) {
  if (view.busy) throw Error(noScope)
  // The integrations tab controller clears the previous query on tab
  // change. Do not submit a literal to the old category and then lose it.
  const search = cells.find((c) => c.field === 'search')
  if (
    view.surface === 'integrations' &&
    search?.id &&
    cells.some((c) => c.field === 'category' && !c.keep) &&
    (search.keep || cells[0] === search)
  )
    throw Error('切换分类会清空搜索，请先指定分类再给出搜索词')
  const steps: InterfaceChange[] = []
  for (const { field, id, keep } of cells) {
    if (field === 'search') {
      if (!view.fields.search || !safeInterfaceQuery(id)) throw Error(noScope)
      if (!keep) steps.push({ field, value: id })
      continue
    }
    if (
      (field !== 'category' && field !== 'status' && field !== 'type') ||
      !view.fields[field]?.includes(id) ||
      (keep && view.selected?.[field] !== id)
    )
      throw Error(noScope)
    // A retained option may never become a repair write.
    if (!keep) steps.push({ field, value: id } as InterfaceChange)
  }
  if (!steps.length) throw Error(noScope)
  return { steps, ...(search?.keep && { expectedQuery: search.id }) }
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
      (['category', 'type', 'status', 'library'] as const).every(
        (field) => steps.some((s) => s.field === field) || view.selected?.[field] === before.selected?.[field],
      ) &&
      Array.from(verified).every((want) =>
        want.field === 'search'
          ? view.facts.search === (want.value ? '已输入搜索词' : '搜索框为空')
          : view.selected?.[want.field] === want.value,
      )
    )
  }
}

// Guarded scopes do not constitute a permission on their own. This
// preflight only keeps the clip for the two-parser + live-state check.
// Resolve one verified file property with explicit invariants. The full
// filter is copied from the live view, then the receipt is compared against
// the full planned filter, including fields the speaker left untouched.
// A file browser exposes three independent controls. Parse each
// complete clause before producing one filter; never apply a prefix.
function fileClause(text:string){
  const body=text.replace(politeStart,'')
    .replace(/^筛选?(?:出)?(手动上传|会话生成|当前会话|全部来源)的?(?:文件)?$/u,'来源改成$1')
    .replace(/^(来源|格式)选(?!到|择|回)/u,'$1改成')
    .replace(/^(?:文件|列表)?排序(?:方式|顺序)?(?:改|换|设置?|调整?)(?:成|回|为|到)?按(?:照)?(?:文件)?(大小|体积|更新日期|更新时间|名称|文件名)$/u,'按$1排序')
    .replace(/^(?:文件|列表)?排序(?:方式|顺序)?(?:改|换|设置?|调整?)(?:成|回|为|到)(?=按)/u,'')
    .replace(/^筛选(?=(?:来源|格式)(?:只留|只看|只要|改成|换成))/u,'')
  const action=parseAtom(body,'knowledge')
  if(action?.exact&&!action.cell.keep&&['sources','formats','sort'].includes(action.cell.field))return action.cell
}
function fileAssignment(raw:string){
  if(raw.length>112||!/(?:保留|保持|维持|照旧|别|不)/u.test(raw))return
  // Leave existing sort-only pairs to viewForm. It corroborates a
  // phonetic field/phrase against the exact reading before applying.
  if(retainedOrder(raw))return
  const words=raw.normalize('NFKC').replace(/\s+/gu,'')
  const guard=/[,。]?(?:但是?|并且)?(?:保留|保持|留着)(来源|格式)(?:里|中)?的?(手动上传|会话生成|[a-zA-Z]{2,14}|图片|音频|视频|全部)(?:不变)?[啊哈哦。!]?$/u.exec(words)
  const expected=guard?parseAtom(guard[1]+'改成'+guard[2],'knowledge'):undefined
  if(guard&&(!expected?.exact||expected.cell.field!==(guard[1]==='来源'?'sources':'formats')))return
  const parsed=splitConstraint(guard?words.slice(0,guard.index)+'，别动'+guard[1]:raw)
  if(!parsed)return
  const head=parsed.body.replace(politeStart,'')
  const insert=/^(?:加上|再加|加一?个|增加|添加)(手动上传|会话生成|[a-zA-Z]{2,14}|图片|音频|视频)的?(来源|格式)(?:筛选|条件|过滤){0,2}$/u.exec(head)
  const clear=/^(?:清空|清除|去掉|移除|重置)(?:文件)?(来源|格式)的?(?:筛选|条件|限制|过滤){0,2}$/u.exec(head)
  const expr=insert?insert[2]+'改成'+insert[1]:clear?clear[1]+'改成全部':head.replace(/^(?:文件|列表)?排序(?:方式|顺序)?(?:改|换|设置?|调整?)(?:成|回|为|到)(?=按)/u,'')
  const parts = expr.split(/[,;。](?:然后|再|同时|并且)?|(?:然后|同时|并且)/u)
  if (parts.length > 3 || ((insert || clear) && parts.length > 1)) return
  const cells: Cell[] = []
  for (const part of parts) {
    const cell = fileClause(part)
    if (!cell || cells.some((c) => c.field === cell.field)) return
    if (insert && (cell.field !== (insert[2] === '来源' ? 'sources' : 'formats') || cell.id === 'all')) return
    if (
      !parsed.keep.every(
        (k) =>
          k === 'other' ||
          (k === 'list' && cell.field === 'sort') ||
          (['sources', 'formats', 'sort', 'query'].includes(k) && k !== cell.field),
      )
    )
      return
    cells.push(cell)
  }
  if (!cells.length) return
  return { cells, add: !!insert, keep: parsed.keep, expected: expected?.cell }
}

function applyFileAssignment(change:NonNullable<ReturnType<typeof fileAssignment>>, base:KnowledgeFilter){
  const {cells,add,expected}=change
  if(expected){
    const selected=expected.field==='formats'?base.formats:base.sources
    if(expected.id==='all'?selected?.length:selected?.length!==1||selected[0]!==expected.id)
      throw Error('当前文件筛选和要保留的条件不符，未修改列表')
  }
  const first=cells[0]!
  const active=first.field==='formats'?base.formats:base.sources
  if(add&&active?.length)return formFilter(base,[...new Set([...active,first.id])].map(id=>({field:first.field,id})))
  return formFilter(base,cells)
}

export function constrainedFiles(raw:string) {
  if(keywordConditions(raw))return '按关键词和文件属性筛选当前列表'
  if(fileAssignment(raw))return '更改文件的显示条件'
  if(raw.length>110||!fileConstraint.test(raw.replace(/[\s,，。！!]/gu,'')))return
  const terms=scan(raw,'knowledge')
  if(Array.isArray(terms)&&terms.some(t=>t.cell.keep)&&terms.every(t=>t.exact&&['sources','formats','sort'].includes(t.cell.field)))
    return '按当前范围调整文件列表'
}

// “搜索框里填的东西” refers to an existing input, not a new
// keyword. Only the mounted file list can supply this filter. Keep
// the page, location and action in both readings, including the verb.
const existingInput = /(?:搜索|检索|查找)[框栏](?:里面?|中|内)(?:刚才|刚刚|之前)?(?:填入?|输入?|打|写入?)的(?:东西|文字|内容|关键[词字]|字(?!母|段))/u
function fileInputClear(raw: string) {
  if (raw.length > 140 || !/搜索|检索|查找/u.test(raw) || /[“”「」‘’《》"']/u.test(raw)) return
  const text = raw.normalize('NFKC').replace(/[ ，,]/gu,'').replace(/[。!]$/u,'')
  const found = existingInput.exec(text)
  if (!found) return
  const lead = text.slice(0,found.index)
  const tail = text.slice(found.index+found[0].length).replace(/(?:吧|呗|啊|就好|就行)$/u,'')
  const frame = /^(?:请你?|麻烦你?|你|帮我|给我|替我|先){0,3}(?:(?:去|到|在)(?:知识库的?)?文件资料(?:[这那]一?)?页(?:面)?(?:里|中)?)?(?:帮我|给我|替我)?(?:(清掉|清空|清除|抹掉)|[把将])?(?:(?:当前|上面|上方|顶部)的?)?$/u.exec(lead)
  if (!frame || (frame[1] ? !!tail : !/^(?:都|全都)?(?:帮我|给我)?(?:清了|清掉|清空|清除|清干净|抹掉)(?:一下)?$/u.test(tail)))
    throw Error(noScope)
  return text
}

export function libraryBatch(raw: string, local: string | undefined, base: KnowledgeFilter) {
  const empty = fileInputClear(raw)
  const confirmed = local && fileInputClear(local)
  if (empty || confirmed) {
    if (!empty || empty !== confirmed) throw Error(noScope)
    const next = { ...base }
    delete next.query
    return next
  }
  const located = pairedReplacement(raw,local,!!base.query)
  if (located) return {...base, query:located}
  const keyword = keywordConditions(raw)
  const witness = local ? keywordConditions(local) : keyword
  if (keyword || witness) {
    if (
      !keyword ||
      !witness ||
      JSON.stringify(keyword) !== JSON.stringify(witness) ||
      (base.query && base.query !== keyword.query)
    )
      throw Error(noScope)
    const { query, format, source } = keyword
    return { ...base, query, ...(format && { formats: [format] }), ...(source && { sources: [source] }) }
  }
  const single = fileAssignment(raw)
  const peer = local ? fileAssignment(local) : single
  if (single || peer) {
    if (!single || JSON.stringify(single) !== JSON.stringify(peer)) throw Error(noScope)
    return applyFileAssignment(single, base)
  }
  const cells = combine(raw, local, 'knowledge')
  if (!cells) {
    if (
      [raw, local ?? ''].some(
        (t) => fileConstraint.test(t.replace(/[\s，,。！!]/gu, '')) && /换成|改[成为]|切到|变成|按.+[序排]/u.test(t),
      )
    )
      throw Error(noScope)
    return
  }
  if (cells.some((c) => !['formats', 'sources', 'sort', 'search'].includes(c.field))) throw Error(noScope)
  for (const c of cells) {
    if (!c.keep) continue
    if (c.field !== 'formats' && c.field !== 'sources') throw Error(noScope)
    const selected = base[c.field] ?? []
    if (c.id === 'all' ? selected.length : selected.length !== 1 || selected[0] !== c.id)
      throw Error('当前文件条件与要保留的范围不符，未修改列表')
  }
  const filter = formFilter(
    base,
    cells.filter((c) => !c.keep && c.field !== 'search'),
  )
  const word = cells.find((c) => c.field === 'search')
  if (word) {
    if (word.id) filter.query = word.id
    else delete filter.query
  }
  return filter
}
