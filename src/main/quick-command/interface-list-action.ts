import { safeInterfaceQuery, type InterfaceChange } from '../../shared/command-interface'
import type { InterfacePlan } from './interface-intent'

// A qualifier names a field to preserve, not a second field to set.
// Parse the entire clause before emitting any changes. Search text is
// opaque data, never a source of options, verbs or navigation targets.
const invalid = '没有确认完整的筛选和搜索条件，未改变列表'
const strip = (s: string) =>
  s
    .normalize('NFKC')
    .replace(/\s+/gu, '')
    .replace(/^[,。]*(?:请你?|麻烦你?|帮我|给我|替我|把|将|先|再|,){0,5}/u, '')
    .replace(/[。!]+$/u, '')
const listFacts = ['filters', 'count', 'search'] as const
const plan = (steps: InterfaceChange[]): InterfacePlan => ({ steps, facts: [...listFacts] })
const end = /[,。]?(?:(?<!筛|选|过滤|显示)一下|就好|就行|可以了|就可以了)?[哈呀哦啊吧呗啦]?[。!]*$/u

type Facet = 'status' | 'type' | 'search'
const facets: Record<string, Facet> = {
  状态: 'status',
  类型: 'type',
  类别: 'type',
  搜索词: 'search',
  关键词: 'search',
  关键字: 'search',
  搜索框: 'search',
}
const preserve =
  /^(?:就|还|也)?(?:(?:按照|按|照|保持|保留|沿用|留着)(?:原来|原先|刚才|之前|现在|当前|目前|上次|现有)?(?:选(?:中|择)?|筛选?)?的?|(?:当前|现在|原来|目前|现有)的?)(?:任务)?(状态|类型|搜索词|关键词|关键字|搜索框)(?:筛选|限制)?(?:下|不动|不变|保持不变)?[,。]?(?=.{3,})/u
const fieldPrefix = /^(?:给我|再|接着|然后|把|将|这里|我|就|只|另外|那|这|,){0,5}/u
const change =
  /^(?:增加|加上?|添加|再加|追加|设置?)(?:一个|个|一下)?(?:任务)?(状态|类型)(?:限制|筛选|条件|过滤|要求)?(?:条件)?[,。]?(?:就|就要|只要|只看|就选|选|用|是|为|设为|改成|选成)?(已暂停|已开启|已完成|全局|组件)(?:的)?(?:任务)?$/u
const unrestricted =
  /^(?:任务)?(状态|类型|搜索框|关键词|搜索词)(?:筛选|限制|过滤|条件)?(?:条件)?(?:都|先)?(?:撤[了掉]|去掉|拿掉|移除|清[空除了掉]|恢复默认|取消|不限|重置)$/u
const positive =
  /^((?:全局|组件)(?:类型)?|全部类型|已开启|已暂停|已完成)的?(?:定时)?任务(?:这边|那边|这块|这类)?,?(?:给我|帮我|替我)?(?:都)?(?:筛选?|过滤|选|显示)(?:一下|一下子|出来|出来看下|出来看看)(?:[,。]?(?:麻烦了|快点|快弄|谢谢))?$/u
function facetChange(input: string) {
  const clause = input.replace(end, '')
  // “全部” is the name of a state tab. Keep the type and query intact.
  if (/^(?:筛选|只看|显示|只显示)全部的?任务$/u.test(clause))
    return plan([{ field: 'status', value: 'all' }])
  const kept = preserve.exec(clause)
  const field = kept && facets[kept[1]!]
  const target = clause.slice(kept?.[0].length ?? 0).replace(fieldPrefix, '')
  const assignment = change.exec(target)
  const selected = assignment?.[2] ?? positive.exec(target)?.[1]?.replace(/类型$/u,'')
  if (selected) {
    if (selected === '全部') {
      if (field === 'type') throw Error(invalid)
      return plan([{field:'type',value:'all'}])
    }
    const value =
      selected === '已开启'
        ? 'enabled'
        : selected === '已暂停'
          ? 'paused'
          : selected === '已完成'
            ? 'completed'
            : selected === '全局'
              ? 'global'
              : 'component'
    const item: InterfaceChange =
      value === 'global' || value === 'component' ? { field: 'type', value } : { field: 'status', value }
    if (field === item.field || (assignment && facets[assignment[1]!] !== item.field)) throw Error(invalid)
    return plan([item])
  }
  if (kept) {
    const cleared = unrestricted.exec(target)
    if (cleared) {
      const reset = facets[cleared[1]!]!
      if (field === reset) throw Error(invalid)
      return plan([reset === 'search' ? { field: reset, value: '' } : { field: reset, value: 'all' }])
    }
  }
}

const clearVerb = '(?:撤[掉了下]|拿掉|去掉|移除|清[除空了掉理]|重置|取消|抹掉|还原)'
const clearTarget =
  '(?:(?:所有|全部|之前|当前|原来|这些|这几个|现在)的?)?(?:任务)?(状态|类型|搜索词|关键词|关键字|搜索框|筛选|过滤|条件)(?:筛选|过滤|限制)?(?:条件)?'
const resetFirst = new RegExp('^' + clearVerb + clearTarget + '(?:都|全|掉|了|一下)?$', 'u')
const resetLast = new RegExp('^' + clearTarget + '(?:都|全|全部|统统|全都)?' + clearVerb + '(?:掉|了|一下)?$', 'u')
function resetScope(prefix: string) {
  const body = prefix.replace(/[,。]?(?:然后|再|接着|之后|然后再|并且|并|顺便)?(?:帮我|替我|给我)?[,。]?$/u, '')
  const target = (resetFirst.exec(body) ?? resetLast.exec(body))?.[1]
  if (!target) return
  return facets[target] ?? 'all'
}
const quoted =
  /^(?:“([^”]+)”|「([^」]+)」|"([^"]+)"|《([^》]+)》)(?:这个词|这组词)?(?:进去|就行|就好)?[,。]?[呀啊哦吧哈呗]?$/u
export function spokenKeyword(data: string) {
  const value = data.replace(/^[,:。]+/u, '').replace(/[。!！]+$/u, '')
  const quote = quoted.exec(value)
  const term = quote
    ? quote.slice(1).find(Boolean)
    : value.replace(/(?:相关的|相关|进去|这个词|这组词|的(?=[哈呀哦啊吧呗]$))?[,。]?[哈呀哦啊吧呗]?$/u, '')
  if (!term || !safeInterfaceQuery(term) || !term.trim() || term.length > 52) return
  if (
    !quote &&
    /[，,、;；:：。!?“”"'「」《》]|不要|取消|别[动改切]|先停|执行|清空|同时|并且|然后|接着|再[把搜查改]|筛选|条件|关闭|删除|打开|搜|改成|发给|填入|输入|查找|关键[词字]|[和跟]搜|多少|几[条项个份]|看看|告诉|说下|一下|^的$|^下$|^个$/u.test(
      term,
    )
  )
    return
  return term
}

function replacement(text: string, surface: string) {
  // Disambiguate "clear the search" from "clear A, then search B".
  // Do not let an incomplete second action fall through to a plain reset.
  const verbs =
    /(?:搜索(?!框|词|栏|条件)|搜(?!索|的|过|了|到|出来|框|栏|词|条件)|查找(?!框|词|栏|条件)|检索)(?:一?下|一搜|个)?(?:关键[词字])?(?:为|是|就)?/gu
  for (const marker of text.matchAll(verbs)) {
    const prefix = text.slice(0, marker.index)
    const scope = resetScope(prefix)
    if (!scope) {
      // A trailing search after a reset must be handled in full. Keep
      // standalone requests about the search field or the result count
      // available to the normal field and report parsers.
      if (
        new RegExp(clearVerb, 'u').test(prefix) &&
        /筛选|类型|状态|条件|过滤|搜索框|搜索词|关键词|关键字/u.test(prefix) &&
        !/^(?:结果|框|栏|条件|词|框里)/u.test(text.slice(marker.index + marker[0].length))
      )
        throw Error(invalid)
      continue
    }
    const term = spokenKeyword(text.slice(marker.index + marker[0].length))
    if (!term || (surface !== 'scheduled' && scope !== 'search')) throw Error(invalid)
    const steps: InterfaceChange[] = []
    if (scope === 'status' || scope === 'all') steps.push({ field: 'status', value: 'all' })
    if (scope === 'type' || scope === 'all') steps.push({ field: 'type', value: 'all' })
    steps.push({ field: 'search', value: term })
    return plan(steps)
  }
  // An explicitly introduced keyword (e.g. "搜个关键字，就…").
  const introduced =
    /^(?:在这里|这里|给我|再)?(?:搜|搜索|找|查)(?:一?个|一?下)(?:关键[词字]|词语)[,。]?(?:就|叫|是|为|用|叫做)?(.+)$/u.exec(
      text,
    )
  if (introduced) {
    const term = spokenKeyword(introduced[1]!)
    if (!term) throw Error(invalid)
    return plan([{ field: 'search', value: term }])
  }
}
export function listAction(text: string, surface: string) {
  if (text.length > 136 || !['scheduled', 'integrations'].includes(surface)) return
  const body = strip(text)
  // Intermediate full stops from the streaming recognizer can split
  // even one word. Only the closed facet grammar may rejoin them.
  // Never remove punctuation in a search term or join two operations.
  return replacement(body, surface) ?? (surface === 'scheduled' ? facetChange(body.replace(/。/gu, '')) : undefined)
}
export function opensListForCount(text: string): InterfacePlan | undefined {
  if (text.length > 96) return
  // The count may be the object of a read verb on either side of the
  // predicate. A page name alone is not a navigation imperative.
  const page =
    /^(?:切换?到|去|进入?|打开|跳到|转到|点开)(定时任务|任务中心|计划任务|插件中心)(?:页面|页|界面)?[,。]?(?:再|顺便|然后|并)?(.+)$/u.exec(
      strip(text),
    )
  if (!page || (/插件/u.test(text) && /任务/u.test(text))) return
  const target = page[1] === '插件中心' ? 'plugin' : 'scheduled'
  const value = '(?:现在|目前|当前|这里|列表里|这页)?的?(?:任务|插件|记录|结果)?(?:总数|数量|总量)'
  const verb = '(?:帮我|给我|替我)?(?:读出来|念出来|报出来|读一?下|读给我听|念一?下|报一?下|说一?下|告诉我)'
  const count = new RegExp(
    '^(?:把?' + value + verb + '|' + verb + value + ')(?:呀|啊|呢|来着|哈|吧|呗)?[?？。!]*$',
    'u',
  )
  if (count.test(page[2]!)) return { steps: [{ go: target }], facts: ['count'] }
  const m =
    /^(?:帮我|给我|替我)?(?:看一?下|看看|查一?下|查查|确认一?下|告诉我|报一?下|数一?下|说一?下)(?:现在|目前|当前|这里|页面上|列表里)?(?:一共|总共|总计|总数|总量|全部)?(?:是|有|剩下?)?(?:多少|几)(?:条|个|项)?(?:任务|插件|记录|结果)?(?:呀|啊|呢|来着|哈)?[?？。!]*$/u.exec(
      page[2]!,
    )
  if (m) return { steps: [{ go: target }], facts: ['count'] }
}
