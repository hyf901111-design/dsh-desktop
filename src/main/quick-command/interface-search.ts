import { extractQuery } from './interface-query'
import { plainListTerm, replacementTerm } from './interface-batch'
import { interfaceFields, safeInterfaceQuery, type InterfaceChange, type InterfaceSnapshot } from '../../shared/command-interface'
import { explicitSearch, resultComplement, searchLiteral, splitReadback, spokenSearchEnd } from './interface-clauses'
import { syllables } from './interface-sounds'

type Scope = 'scheduled' | 'integrations' | 'knowledge'
type Facet = 'status' | 'type'
type Search = { literal: string; reset: Facet[]; exact: boolean; scope?: Scope }
const invalid = '未能核对完整的搜索范围和关键词，请在当前列表重新指定'
const quoted = /^(?:“([^”]+)”|「([^」]+)」|‘([^’]+)’|"([^"]+)"|'([^']+)'|《([^》]+)》)$/u
const fieldNames = { 状态: 'status', 类型: 'type' } as const
const known = Object.keys(fieldNames) as (keyof typeof fieldNames)[]
const labelSounds = (s: string) =>
  syllables(s)
    .replace(/(^|\.)n/gu, '$1l')
    .replace(/([aei]n)g(?=\.|$)/gu, '$1')
// The two facet labels are a closed set. A second recording must
// identify BOTH fields literally. Never apply this to search data.
function resetPair(raw: string) {
  const pair =
    /^(?:任务)?(\p{Script=Han}{2})(?:和|跟|、|及|与)?(?:任务)?(\p{Script=Han}{2})(?:这两[个项])?(?:都|全|一起|全部)?(?:调|改|切|设|换|设置|恢复|还原)(?:到|成|回|为)?[，,。]?(?:全部|所有|不限)[，,。]?(?:再|然后|接着|并|顺便)?/u.exec(
      raw,
    )
  if (!pair) return
  const heard = [pair[1]!, pair[2]!]
  const names = heard.map((s) => known.find((n) => n === s || labelSounds(n) === labelSounds(s)))
  if (!names[0] || !names[1] || names[0] === names[1]) throw Error(invalid)
  return { length: pair[0].length, exact: heard.every((word, i) => word === names[i]) }
}
function literal(text: string) {
  const raw = text.trim().replace(/^[，,：:]+|[，,。]+$/gu, '')
  const quotedWord = quoted.exec(raw)?.slice(1).find(Boolean)
  const term = quotedWord ?? raw
  if (
    !safeInterfaceQuery(term) ||
    !term.trim() ||
    term.length > 52 ||
    (!quotedWord &&
      /[，,。！!？?；;「」《》‘’“”"']|然后|同时|还要|取消|顺便|再[给把搜改查]|看看|剩几|多少|几[条项份个]|别[动改切]|执行|条件|筛选|搜索|关键[词字]|改[成为]|输入|提交|发送|删除|清空|打开|查找|搜索框|^([啊呀吧哈呗哦]|一下|一搜|现在|这个|什么)$/u.test(
        term,
      ))
  )
    throw Error(invalid)
  return term
}

// Bind a complete noun phrase before processing individual control
// labels. "用 … 搜" and "搜 …" have opposite literal boundaries. The
// grammatical head of "含 X 的文件" is 文件, not part of the keyword.
export function scopedSearch(raw: string): Search | undefined {
  if (raw.length > 140 || !/(?:搜|查找|检索)/u.test(raw)) return
  const text = raw
    .trim()
    .replace(/^(?:请你?|帮我|替我|麻烦你?|给我|就|在|先|再|这里|这儿|[，,\s]){0,6}/u, '')
    .replace(/[。!！\s]+$/u, '')
  // Do not leave a second directive for a looser parser to execute on
  // its own when the first clause could not be bound in its entirety.
  const structured =
    /^(?:(?:用|拿|以)(?![^，,。]{0,16}(?:搜索|查找|检索)(?:框|栏)).{1,68}?(?:搜|查找|检索)|(?:搜(?:索|一搜|搜)?|查找|检索)(?:一?下)?(?:名(?:字|称)里?|文件名里?)?(?:带|含|包含))/u.test(
      text,
    )
  const observation = structured && splitReadback(text)
  if (observation && searchLiteral(observation.head)) return // existing search + readback path
  if (
    /[？?]|[吗嘛呢]$|能否|如果|假设|假如|要不要|是否|不对|等一下|算了|刚才说|转述|比如|说明|叫什么|是什么/u.test(text)
  ) {
    if (structured) throw Error(invalid)
    return
  }
  // Only the object of a search verb may start with this location.
  // A location inside quotes or a typed keyword is part of the data.
  const inList=/^(?:搜索|搜一搜|搜搜|搜|查找|检索)(?:一?下)?(?:当前|这个|这份)?列表(?:里面?|中|内)的(.+)$/u.exec(text)
  if(inList){
    // The location belongs to the verb. Apply the same end-of-query
    // rule as a direct search, before rejecting generic objects like 任务.
    const word=explicitSearch.test(raw)?inList[1]!:spokenSearchEnd(inList[1]!)
    if(!quoted.test(word)&&(!plainListTerm(word)||/^(?:内容|项目|文件|任务|条目|东西)$|^(?:第[一二三四五六七八九十0-9]|那[个些]|这[个些])|选中|点开|还是|然后|算了|别动|不对|等等/u.test(word)))throw Error(invalid)
    return {literal:literal(word),reset:[],exact:true}
  }
  const keep =
    /^(?:(?:按照|按|沿用|保持|在)?(?:当前|现在|此时|目前|现有|已有|原来|这个)(?:的|这批|这些|这个)?(?:筛选条件|条件|范围|列表|结果|分类)(?:不变|下|之内|里|内|中)?[，,。]?(?:再|就|继续|帮我)?)/u.exec(
      text,
    )
  const pair = keep ? undefined : resetPair(text)
  const body = text.slice(pair?.length ?? keep?.[0].length ?? 0).trim()
  const target =
    /(?:[，,。])?(?:就|仅|只)?(?:用|在|通过)(?:当前|这个|这里|本)(分类|列表|页面)?的?(?:搜索|查找|检索)(?:框|栏)(?:里|中)?[哈啊哦吧呗]?$/u.exec(
      body,
    )
  const words = target ? body.slice(0, target.index).trim() : body
  const front =
    /^(?:用|拿|以)(?:关键[词字])?[：:]?(.{1,68}?)(?:这[个组]词|作为关键[字词]|这个关键[字词])?[，,。]?(?:来|去|给我)?(?:搜索|搜一搜|搜搜|搜|查找|检索)(?:一?下)?(?:就好|就行|谢谢)?[哈啊哦吧呗呀]?$/u.exec(
      words,
    )
  const contains =
    /^(?:搜(?:索|一搜|搜)?|查找|检索)(?:一下|下)?(?:名(?:字|称)里?|文件名里?)?(?:带有?|含有?|包含)(.{1,62}?)的(?:那些|那几[个份])?(文件|资料|文档|任务|工具|条目|结果)?(?:就好|就行)?[啊哈吧哦呀呗]?$/u.exec(
      words,
    )
  const ordinary =
    pair && /^(?:搜(?:索|一搜|搜)?|查找|检索)(?:一?下)?(?:关键[词字])?(.+?)(?:就好|就行)?[啊哈吧哦呀呗]?$/u.exec(words)
  if (!front && !contains && !ordinary) {
    const incomplete = structured && /再|然后|并|顺便|同时|清[除空]|[改切换调设][成到为回]|重置|取消|恢复|筛选|只看|打开|收起|展开/u.test(words)
    if (incomplete || pair || (target && /^(?:搜|查找|检索|用)/u.test(words))) throw Error(invalid)
    return
  }
  const term = literal((front ?? contains ?? ordinary)![1]!)
  const noun = contains?.[2]
  const scope =
    noun === '任务'
      ? 'scheduled'
      : noun === '工具' || target?.[1] === '分类' || keep?.[0].includes('分类')
        ? 'integrations'
        : noun && ['文件', '文档', '资料'].includes(noun)
          ? 'knowledge'
          : undefined
  if (scope && pair && scope !== 'scheduled') throw Error(invalid)
  if (contains && term.length === 1 && !quoted.test(contains[1]!)) throw Error('请说清要查找的原词')
  return {
    literal: term,
    scope: scope ?? (pair ? 'scheduled' : undefined),
    reset: pair ? ['status', 'type'] : [],
    exact: pair?.exact ?? true,
  }
}

// In "把 X 的搜索结果给我调出来" the noun precedes the command.
// Do not infer a keyword from a relative reference, question or quote.
function requestedResults(words: string) {
  // The speaker may describe the results first, then explicitly request
  // a search in this list. Consume the entire request, including its noun.
  const predicate = /^我(?:想要?|要)(?:看到|找到|找出)(?:包含|含有?|带有?)([a-zA-Z0-9\p{Script=Han}]{2,24})的(条目|结果|任务|工具)[，,]?(?:请你?|帮我|给我)?(?:立刻|直接|现在|马上)?在(?:当前|这个)?列表[里中内](?:搜(?:索|一搜)?|查找|检索)(?:一下)?[吧呗呀]?$/u.exec(words)
  const hit = predicate ?? /^(?:(?:请你?|麻烦你?|帮我|给我|替我)[，,]?){0,2}(?:把|将)?([a-zA-Z0-9\p{Script=Han}]{2,24}?)的搜索结果[，,]?(?:请你?|帮我|给我|替我)?(?:调出来|显示出来|列出来|展示出来)(?:吧|呗|啊|呀)?$/u.exec(words)
  // An object introduced without “包含” needs a full second clause.
  // The list is the location of the search, never a navigation target.
  const topic = hit ? undefined : /^我(?:想要?|要)(?:看到|找到|找出)([a-zA-Z0-9\p{Script=Han}]{2,24}?)[，,]?(?:请你?|帮我|给我|替我)?(?:立刻|直接|现在|马上|赶紧)?在(?:当前|这个|((?:定时)?任务|插件中心)的?)?列表[里中内](?:搜(?:索|一搜)?|查找|检索)(?:一下|下)?[吧呗呀]?$/u.exec(words)
  // A named category is a constraint on the already visible search
  // field. Without an explicit switch, do not navigate or change tabs.
  const within = /^我(?:想要?|要)看(?:到)?(应用|技能|插件|MCP)分[类别][里中内](?:包含|带有|含有|有)([a-zA-Z0-9\p{Script=Han}]{2,24})的搜索结果$/u.exec(words)
  if (!hit && !topic && !within) return
  const term = within ? within[2]! : (hit ?? topic)![1]!
  if (within) {
    if (/是否|有无|哪|几[项个条]|多少|还是|或者|搜索框|[的吗呢]$|[再跟和与]|然后|顺便|立刻|帮忙|查找|打开|文件|工具里|页面|接着|切换|筛选/u.test(term)) throw Error(invalid)
  }
  if (topic && /^(?:含|带|有|看|找|到)|类型|关键[字词]|是否|有没有|哪个|几条|如何|怎么|筛|相关|[吗呢的]$|的(?:任务|插件|工具|应用|记录)|定时任务|插件中心|名字|条目|马上|立刻|赶紧|赶快|查找|检索|帮忙|请/u.test(term))
    throw Error(invalid)
  if (!plainListTerm(term) || /[我你您他她谁哪这那把将还先没不别说想问]|当前|现在|上次|之前|刚才|刚刚|原来|所有|全部|前面|听|等|如果|假设|要是|比如|打算|记得|算了|需要|应该|希望|建议|页面|列表|分类|结果|微信|网页|网站|浏览器|飞书|邮件|任务里|状态|里面|中的|显示|调出|列出|取消|密码|账号|授权|删除|提交|发送|转账|支付|安装|执行|停下/u.test(term))
    throw Error(invalid)
  if (within) return {term, prefix:words, verb:'分类结果', scope:'integrations', owner:within[1]!}
  const scope = predicate?.[2] === '任务' || topic?.[2]?.endsWith('任务') ? 'scheduled'
    : predicate?.[2] === '工具' || topic?.[2] === '插件中心' ? 'integrations' : undefined
  return { term, prefix: words.replace(/[，,]/gu, ''), verb:topic ? '列表主题' : '搜索结果', scope }
}

// A result complement can surround the noun on both sides. Resolve
// the request, list, verb and object before the generic “搜 + text”
// extractor sees it. Do not silently drop a conflicting page or noun.
function findInList(raw: string) {
  if (!raw.includes('列表') || !/找找|找一下|找出来|搜(?:索)?(?:出来|一下|一?个词)|给.{0,6}列表.{1,8}搜/u.test(raw)) return
  const text = raw.trim().replace(/[。!！]$/u,'').replace(/[？?，,。]?谢谢你?$/u,'')
  const head = /^(?:请你?|麻烦你?|能不能|可不可以|能否|可以|能|帮忙|帮我|替我|给我|现在就?|接着|然后|再|,|，){0,5}(在|把|到|给)(?:当前|这个|((?:定时)?任务|插件中心)的?)?列表(?:里(?:面)?|中|内)[，,]?(?:帮我|替我|给我)?/u.exec(text)
  if (!head) return
  const body = text.slice(head[0].length)
  const ask = /^(?:能不能|可不可以|能否|可以|能)(?:帮忙|帮我|替我|给我)/u.test(head[0])
  // “再搜个词，X” introduces a literal, including any final syllable.
  // A polite question needs both the addressee and a search verb.
  const keyword = /^(?:再)?搜(?:索)?一?个词[，,]?/u.exec(body)
  const request = ask && /^搜(?:索)?一下/u.exec(body)
  // A second imperative with no new object can complete the same
  // lookup. Retain the whole utterance in prefix for the second reading.
  const directed = /^(?:搜(?:索)?(?:一下)?)(?=.{2,36}[，,]?[帮给替]我找出来[吧呗]?$)/u.exec(body)
  const give = head[1] === '给' && /^搜(?:索)?(?:一下)?(?=.{2,36}[吧呗]$)/u.exec(body)
  const verb = keyword || request || directed || give || /^(?:找找|找一下|搜(?:索)?出来|搜(?:索)?(?=.{2,36}那[项条个](?:给我?)?找出来))/u.exec(body)
  if (!verb) return
  if (!ask && /[?？]$/u.test(text) && !/[呗吧][?？]$/u.test(text)) throw Error(invalid)
  const rest = body.slice(verb[0].length).replace(/[?？]$/u,'')
  const object = keyword ? rest : directed ? rest.replace(/[，,]?[帮给替]我找出来[吧呗]?$/u,'') :
    request ? rest.replace(/[呢吗]$/u, '') : spokenSearchEnd(ask ? rest.replace(/[呢吗]$/u,'') : rest)
  const qualified = /^(?:包含|含有?|带有?|那[个条项])(.+?)的(任务|工具|条目)(?:(?:给我?)?找出来)?$/u.exec(object)
  const referenced = /^(.+?)那[条项个](?:(?:给我?)?找出来)?$/u.exec(object)
  const term = qualified?.[1] ?? referenced?.[1] ?? object
  if ((keyword && (qualified || referenced)) ||
      (!keyword && !request && !directed && !give && !qualified && !referenced && verb[0].startsWith('搜')) ||
      /之前|上次|刚才|刚刚|关键[词字]|的联系人|原因|几次|多久|如何|需要|能否|应该|的话|假如|如果|要是|[他她它]|密码|点击|点[开下]|切换|跳转/u.test(term) ||
      term.length < 2 || !plainListTerm(term) ||
      /[哪谁怎吗呢这那我你说不没别]|^(?:有|带|含|下|一下)|的$|状态|类型|权限|数量|内容|价格|费用|版本|来源|时候|是否|什么|几[项个条]|还是|或者|同时|接着|取消|撤销|等等|算了|确认|停下|发送|关闭|删除|提交|安装|修改|看看|清空|查找|找出|出来|列表|任务里|网页|网站|飞书|微信/u.test(term))
    throw Error(invalid)
  const area = head[2] ? (head[2] === '插件中心' ? 'integrations' : 'scheduled') : undefined
  const noun = qualified?.[2] === '任务' ? 'scheduled' : qualified?.[2] === '工具' ? 'integrations' : undefined
  if (area && noun && area !== noun) throw Error(invalid)
  return {term, scope: area ?? noun, prefix:text.replace(/[，,?？]/gu,''), verb:'列表查找'}
}

// “查一下” can also ask a factual question. Its object must be grounded
// in this view. An explicit search can request a term with no matches.
export function listLookup(raw: string) {
  if (raw.length > 60 || /[\r\n]/u.test(raw)) return
  const find = findInList(raw)
  if (find) return find
  if (/[?？]/u.test(raw)) return
  const words = raw.trim().replace(/[。！!]$/u, '')
  if (words.includes('的搜索结果') || /^我(?:想|要).+列表/u.test(words)) return requestedResults(words)
  // Require either an explicit, checked word count or a complete
  // current-list location. Bare 查一下 still needs a visible title.
  const stated=/^(?:(?:请你?|麻烦你?|帮我|给我|替我|先|再)[，,]?){0,3}(在?(?:当前|这个|本)?列表(?:里面?|中|内)(?:再|直接)?[，,]?)?(查一下|查个)([\p{Script=Han}a-zA-Z0-9_-]{2,25}?)(这(?:[一二两三四五六七八九1-9]个|俩)字)?$/u.exec(words)
  if (stated && (stated[1] || stated[4])) {
    const term=stated[3]!
    if(!plainListTerm(term)||!clearPoliteQuery(term)||resultComplement.test(term)||
      /查|取消|安装|重置|清空|暂停|删除|有几|哪些|是不是|怎么|字$|[吗呢吧呗呀]$/u.test(term))return
    if(stated[4]&&extractQuery('搜'+term+stated[4])!==term)return
    return {term,verb:stated[4]?'计字检索':'本栏检索',prefix:words.replace(/[，,]/gu,''),scope:undefined}
  }
  return lookupWords(words)
}

// Prefix admission must stay total. It cannot parse a general request
// for results (which may reject a malformed literal with an error).
export function continuesListLocation(lead: string, text: string) {
  return text.length <= 60 && text.startsWith(lead) && !!lookupWords(text.replace(/[。！!]$/u, ''))?.scope
}

function lookupWords(words: string) {
  const hit = /^((?:(?:请你?|麻烦你?|帮我|给我|替我|劳驾|顺手|现在|接下来|然后|接着|先|再|就)[，,]?){0,4}((?:在|(?=当前列表(?:里|中|上)?检索))(?:当前|这个|(?:插件中心|定时任务)的?)?列表(?:里|中|上)?[，,]?(?:直接|现在|马上)?)?)(查一下|检索(?:一下)?|搜(?:索)?一下|搜索|搜一搜|[搜收])([a-zA-Z0-9\p{Script=Han}]{2,28})$/u.exec(words)
  if (!hit || (!hit[2] && hit[3] !== '查一下')) return
  const term = hit[4]!
  if (resultComplement.test(term)) return
  if (hit[3]?.startsWith('检索') && (!hit[2] || /^(?:框|栏|词|内容|条件|范围|入口|历史|结果|记录|功能|关键[词字])/u.test(term))) return
  const brief = hit[3] === '搜一下' || hit[3] === '搜索一下'
  if (!plainListTerm(term) || /^(?:一[下搜]|下|索|起|到|藏)|状态|情况|多少|哪些|是否|有没有|几[条个项]|哪个|怎么|什么|权限|谁|来源|总数|作者|版本|如何|密码|个人|等|开启|关闭|停|算了|还是|不|撤|取消|删除|改名|安装|更新|查看|需要|可以|启用|输入|清空|提交|点击|给我|帮我|发送|支付|[吧吗呢嘛]$/u.test(term)) return
  if (!brief && !hit[3]?.startsWith('检索') && /[啊哈呗呀]$/u.test(term)) return
  if (hit[3] === '收' && /^[集录存纳取款货件发回]/u.test(term)) return
  const scope = hit[2]?.includes('插件中心') ? 'integrations' : hit[2]?.includes('定时任务') ? 'scheduled' : undefined
  // Keep 呗 and similar syllables intact. Only groundQuery can remove
  // one after checking the original spelling against the mounted list.
  if (brief && /相关|[这那]个词|关键[词字]|一下|就行|谢谢|就好|哪|请|然后|算了/u.test(term)) return
  if ((brief || hit[3] === '搜索' || hit[3] === '搜一搜') && (!scope || /^(?:框|栏|词|条件|结果|记录|历史|功能|范围)/u.test(term))) return
  return { term, prefix: hit[1]!.replace(/[，,]/gu,''), verb: hit[3]!, scope }
}

// 在查… alone can be a description. Require a literal 再 from the
// other reader, with the complete lookup verb and object unchanged.
// Admission never supplies a query. checkedLookup grounds both readings
// in one whole word in the mounted, already narrowed list.
export function repeatedLookup(a: string, b: string) {
  if (a.length > 28 || b.length > 28 || !/^[在再]查一下/u.test(a) || !/^[在再]查一下/u.test(b) || a[0] === b[0]) return
  const plain = a.startsWith('再') ? a : b
  const noisy = a.startsWith('在') ? a : b
  const query = lookupWords(plain.replace(/[。!！]$/u,''))
  if (query?.verb === '查一下' && query.prefix === '再' &&
      noisy.replace(/[。!！]$/u,'') === '在查一下' + query.term) return query.term
}

const wordBreaks = new Intl.Segmenter('zh-Hans', { granularity: 'word' })
function scopedTerm(view: InterfaceSnapshot, prefix: string, term: string, allowMultiple=false) {
  const group = view.groups?.results
  if (!group || view.busy || group.names.length !== group.count || group.count > 120 ||
      view.facts.search !== '搜索框为空' || !/^\p{Script=Han}{2,16}$/u.test(term)) return false
  // Each tool tab has a separate list, including the default plugin tab.
  // Require a mounted selector and search box, never an off-screen preview.
  const category = view.selected?.category
  const narrowed = view.surface === 'scheduled'
    ? [view.selected?.status,view.selected?.type].some(value => value && value !== 'all')
    : view.surface === 'integrations' && !!view.fields.search && !!category &&
      Object.hasOwn(interfaceFields.category, category) && view.fields.category?.includes(category)
  if (!narrowed && !prefix.includes('列表')) return false
  const hits = group.names.filter(title => title.includes(term))
  // Only a literal current-list search may cover several names. It
  // does not select a particular item or resolve a pronunciation.
  if (!hits.length || (!allowMultiple && hits.length!==1))return false
  return hits.every(name=>{
    if(!safeInterfaceQuery(name))return false
    const tokens = wordBreaks.segment(name)
    const at = name.indexOf(term)
    const end = at + term.length
    return tokens.containing(at)?.index === at && (end === name.length || tokens.containing(end)?.index === end)
  })
}

// In “把 X 搜出来” the literal comes first. A repeated search verb
// after a named category reinforces the request, never supplies a new
// keyword or permission to switch categories. Require an existing title
// for this less explicit form, plus the other complete hearing.
function precedingTerm(raw: string) {
  if (raw.length > 70 || /[\r\n?？]/u.test(raw) || !raw.includes('出来')) return
  const phrase = raw.replace(/[。!！]$/u,'')
  const end = /[，,]?(?:赶紧|马上|直接|现在|立刻|速速)?(?:帮我|给我|替我)?(?:搜(?:索|一搜)?|查找)出来(?:吧|呗|就行|就好)?$/u.exec(phrase)
  if (!end) return
  const head = phrase.slice(0,end.index)
  const match = /^(?:请你?|帮我|替我|给我|麻烦你?|再|先){0,3}(把|将|在)(?:((技能|插件|应用|MCP)分[类别][里中内]|(?:当前|这个)?列表[里中内])(?:找找?|查找|搜(?:索|一搜)?|把))?([a-zA-Z0-9\p{Script=Han}]{2,24})$/u.exec(head)
  if (!match || (match[1] === '在' && !match[2])) return
  const term = match[4]!
  if (!plainListTerm(term) || /[我你他她谁哪这那它把将问说没不别]|刚才|以前|之前|现在|全部|所有|当前|列表|分类|找到|出来|怎么|看|确认|算了|帮忙|赶紧|取消|等等|删除|执行|发送|提交|安装|密码|还是|的时候|假如|如果|可以|需要/u.test(term)) return
  const owner = match[3]
  const category = Object.entries(interfaceFields.category).find(([,label]) => owner === label)?.[0]
  return { term, category, key:phrase.replace(/[，,]/gu,'') }
}

// A question about whether the field is empty is a read. Only a complete
// request directed at the search text can clear it, never the other filters.
function politeClear(raw: string) {
  if (raw.length > 56 || /[\r\n]/u.test(raw)) return
  // Strip only a terminal courtesy after the question particle. Leave
  // any additional action or cancellation for the whole-request check.
  const text = raw.replace(/ /gu, '').replace(/[?？。！!]$/u, '')
    .replace(/吗[?？,，。]?谢谢(?:你|您)?[啊呀]?$/u,'吗')
  if (/^(?:你|您)?(?:把|将)?(?:当前的?|这个)?(?:搜索|检索)[框栏](?:里面|里|中|内)(?:的|[这那](?:些|几个))?(?:文字|字|内容|关键[字词])(?:都|全都?|全部)(?:给我|替我|帮我)?(?:清一下|清[空掉除理了]|抹掉)(?:吧|呗)?$/u.test(text))
    return text
  if (/^(?:你|您)?(?:能不能|可不可以|可以|能否|能)(?:顺便|帮我|给我|替我){0,2}(?:把|将)(?:当前的?|这个)?搜索[框栏](?:里面|里|中|内)(?:的|[这那]些)?(?:文字|字|内容|关键[字词])(?:都|全都?|全部)?(?:清[空掉除理了]|抹掉|去掉)(?:一下)?(?:吗|吧|呗)?$/u.test(text))
    return text
}

// “在已暂停的任务里再搜 …” names a constraint, not permission
// to switch a filter. Keep the literal term and verify the selected
// visible group, including for a follow-up with no pause in the audio.
function searchInSelection(raw:string){
  if(raw.length>72||/[\r\n?？]/u.test(raw))return
  const words=raw.trim().replace(/[。!！]$/u,'')
  const match=/^(?:(?:请你?|麻烦你?|帮我|给我|替我|然后|再|就)[，,]?){0,3}(?:在|从)(?:当前|这些|那些)?(已开启|已暂停|已完成|组件任务|全局任务|应用|插件|技能|MCP)(?:的)?(?:那些|这些|这批|那批)?(?:任务|项目|条目|分类|列表)?(?:里(?:面)?|中|内|当中)[，,]?(?:再|在|接着|然后)?(?:帮我|给我|直接)?(搜(?:索)?|查找|检索)(?:一?下)?([a-zA-Z0-9\p{Script=Han}]{2,20})$/u.exec(words)
  if(!match)return
  const [,label,verb,term]=match
  if(!label||!verb||!term||!plainListTerm(term)||listInquiry.test(term)||
     /^(?:一下|下|索|一搜|搜|查|含|带|包含|名字|相关|一下子)|怎么|哪个|哪些|还是|或者|再|把|请|然后|撤|取消|算了|不要|别|不是|帮我|搜索|查找|检索|任务|插件|分类|已开启|已完成|已暂停|列表|顺便|还要|改名|密码|授权|和|也|或者|发送|安装|删除|提交|接着|转账|支付|关闭|撤销|确认|显示|打开|启动|[的吗呢吧啊呗嘛呀]$/u.test(term))return
  const field=label.startsWith('已')?'status':label.endsWith('任务')?'type':'category'
  if(field==='category'?/任务/u.test(words):/分类/u.test(words))return
  const id=Object.entries(interfaceFields[field]).find(([,name])=>name===label)?.[0]
  if(id)return {field,id,term,verb} as const
}

function checkedLookup(a: string, b: string | undefined, view: InterfaceSnapshot): InterfaceChange[] | undefined {
  const scope=searchInSelection(a),otherScope=b&&searchInSelection(b)
  if(scope||otherScope){
    if(!scope||!otherScope||scope.term!==otherScope.term||scope.id!==otherScope.id||scope.field!==otherScope.field||
        scope.verb!==otherScope.verb||view.busy||!view.fields.search||
        view.surface!==(scope.field==='category'?'integrations':'scheduled')||
        !view.fields[scope.field]?.some(value=>value===scope.id)||view.selected?.[scope.field]!==scope.id)throw Error(invalid)
    return [{field:'search',value:scope.term}]
  }
  const clear = politeClear(a), peer = b && politeClear(b)
  if (clear || peer) {
    if (!clear || clear !== peer || view.busy || !view.fields.search) throw Error(invalid)
    return [{field:'search', value:''}]
  }
  const repeat = b && repeatedLookup(a,b)
  if (repeat) {
    if (!view.fields.search || !scopedTerm(view, '再', repeat)) throw Error(invalid)
    return [{field:'search',value:repeat}]
  }
  const front = precedingTerm(a), witness = b && precedingTerm(b)
  if (front || witness) {
    if (!front || !witness || front.key !== witness.key || front.term !== witness.term ||
        (front.category && (view.surface !== 'integrations' || view.selected?.category !== front.category)) ||
        !view.fields.search || view.busy || !view.groups?.results?.names.some(title => title.includes(front.term)))
      throw Error(invalid)
    return [{field:'search', value:front.term}]
  }
  const first = listLookup(a)
  const other = b === undefined ? first : listLookup(b)
  if (!first && !other) return
  if (!first || !other || first.term !== other.term || first.scope !== other.scope ||
      (first.scope && first.scope !== view.surface)) throw Error(invalid)
  if (first.scope && first.verb !== '搜索结果' && !b) throw Error(invalid)
  if (first.verb==='计字检索'||first.verb==='本栏检索'||other.verb==='计字检索'||other.verb==='本栏检索'){
    if (first.verb!==other.verb || first.prefix!==other.prefix || view.busy || !view.fields.search ||
        first.verb==='本栏检索'&&!scopedTerm(view,'列表',first.term,true)) throw Error(invalid)
  } else if (first.verb === '分类结果' || other.verb === '分类结果') {
    const id = view.selected?.category
    if (!b || view.busy || !view.fields.search || !id || !view.fields.category?.includes(id) ||
        !('owner' in first) || !('owner' in other) || first.prefix !== other.prefix ||
        !Object.entries(interfaceFields.category).some(([key,name]) => key === id && name === first.owner && name === other.owner))
      throw Error(invalid)
  } else if ([first.verb,other.verb].some(v => v === '列表主题' || v === '列表查找')) {
    if (!b || first.verb !== other.verb || first.prefix !== other.prefix) throw Error(invalid)
  } else if (first.verb === '搜索结果' || other.verb === '搜索结果') {
    if (first.verb !== other.verb || first.prefix !== other.prefix) throw Error(invalid)
  } else if (first.verb.startsWith('检索') || other.verb.startsWith('检索')) {
    if (!b || first.verb !== other.verb || first.prefix !== other.prefix || view.busy || !view.fields.search)
      throw Error(invalid)
  } else if (first.verb === '查一下' || other.verb === '查一下') {
    if (first.verb !== other.verb || (!view.groups?.results?.names.includes(first.term) &&
        (!b || first.prefix !== other.prefix || !scopedTerm(view, first.prefix, first.term)))) throw Error(invalid)
  } else {
    const verbPair = [first.verb, other.verb]
    const agreed = verbPair.includes('收') ? verbPair.includes('搜') : first.verb === other.verb
    if (first.prefix !== other.prefix || !agreed) throw Error(invalid)
  }
  return [{ field: 'search', value: first.term }]
}

export const listInquiry = /哪|几|多少|是否|能否|有没|怎么|为什么|什么|如何|谁|情况|状态|可不可以|占比|启用|停用|安装|更新|查看|权限|价格|数量|总数|来源|版本|作者/u
export function clearPoliteQuery(term?: string) {
  return !!term && term.length >= 2 && !listInquiry.test(term) &&
    !/[呀么嘛啊]$|就[行好]了?$|是不是|可以|会不会|能不能|怎样|多久|好不好|行不行|不对|等下|算了|删除|发送|什么意思|啥|这句|命令|指令|的时候|以后|的话|说了|刚才|还要|同时|顺便|下载|上传|提交|修改|确认|请问/u.test(term)
}

// The question mark can be a recognizer's sentence ending. Require an
// addressed writing verb on the search box in both readings, the entire
// same literal, and at least one reading without question punctuation.
// Do not reinterpret a question about the field as an input request.
const politeEntry = /^(?:你|您)?(?:能不能|可不可以|能否)(?:帮我|给我|替我)(?=在(?:搜索|检索|查找)[框栏](?:里面|里|中|内)?(?:输入|填上|填入|填写|写上|写入))/u
const unmark = (s: string) => s.replace(/[。.!！?？]$/u, '')
export function politeBoxReading(raw: string) {
  if (raw.length > 60 || !politeEntry.test(raw) || !/^\p{Script=Han}+$/u.test(unmark(raw))) return
  const command = unmark(raw).replace(politeEntry, '')
  const hit = boxDictation(command.replace(/^(在(?:搜索|检索|查找)[框栏](?:里面|里|中|内)?)填写/u, '$1填入'))
  if (!hit || !clearPoliteQuery(hit.term) ||
      /^(?:如果|然后)|会怎样|是否|再搜|行吗|能用|好吗|会不会|试试|是什么意思/u.test(hit.term)) return
  return hit
}
function pairedEntry(raw: string, local: string | undefined, view: InterfaceSnapshot) {
  if (!politeEntry.test(raw) && (!local || !politeEntry.test(local))) return
  if (!local || view.busy || !view.fields.search || (/[?？]/u.test(raw) && /[?？]/u.test(local)) ||
      unmark(raw) !== unmark(local)) throw Error(invalid)
  const hit = politeBoxReading(raw)
  if (!hit) throw Error(invalid)
  return hit.term
}

export function checkedSearch(
  primary: string,
  local: string | undefined,
  view: InterfaceSnapshot,
  resolve: (a: string, b: string) => string | undefined,
): InterfaceChange[] | undefined {
  const surface = view.surface
  if (surface !== 'scheduled' && surface !== 'integrations') return
  const asked=pairedEntry(primary,local,view)
  if(asked)return [{field:'search',value:asked}]
  const lookup = checkedLookup(primary, local, view)
  if (lookup) return lookup
  const a = scopedSearch(primary)
  const b = local ? scopedSearch(local) : a
  if (!a && !b) return
  if (
    !a ||
    !b ||
    (a.scope && a.scope !== surface) ||
    (b.scope && b.scope !== surface) ||
    a.reset.join() !== b.reset.join() ||
    (!a.exact && !b.exact)
  )
    throw Error(invalid)
  const value = a.literal === b.literal ? a.literal : a.reset.length ? undefined : resolve(a.literal, b.literal)
  if (!value) throw Error(invalid)
  return [...a.reset.map((field): InterfaceChange => ({ field, value: 'all' })), { field: 'search', value }]
}

// Only a literal box name and writing verb on the current list. Keep
// the entire prefix, including the courtesies. A third decoder can
// corroborate one complete utterance, never propose a new spelling.
export function boxDictation(raw:string) {
  if (raw.length>48 || /[\n\r]/u.test(raw)) return
  const hit=/^((?:劳驾|请你?|帮我|麻烦你?|给我|先|再){0,3}(?:在|把)?(?:搜索|检索|查找)[框栏](?:里面|里|中|内)?(?:输入|填上|填入|写上|写入))(\p{Script=Han}{2,12})[。.]?$/u.exec(raw.replace(/ /gu,''))
  if (!hit) return
  const term=hit[2]!
  if (!replacementTerm(term) ||
      /(?:[上下前后]一?|第[一二两三四五六七八九十]+|最后一?)[个条项页份行]|点开|按下|选出|选取|选第|往下|回到|返回|翻页|翻到/u.test(term) ||
      /不|别|停|等|撤|算了|并|接着|转到|提交|回车|密码|口令|秘钥|密钥|验证码|转账|支付|授权|切换|关掉|说|问|吗|呢|怎么|是否|什么|多少|哪|个字|这个词|就行|一下|[吧哈哦啊呗呀]$/u.test(term)) return
  return {prefix:hit[1]!,term}
}
export function disputedBoxSearch(device:string, hosted:string) {
  const a=boxDictation(device), b=boxDictation(hosted)
  if(a && b && a.prefix===b.prefix && a.term.length===b.term.length && a.term!==b.term)
    return {device:a.term,hosted:b.term}
}

// Only the verb may be noisy. The original words, the size of the action
// and the exact literal must otherwise agree. This parser never authorizes
// execution by itself: the canonical utterance needs a second full reading
// and the query field must still be visible in the same list.
export function listSearchReading(raw:string) {
  if (raw.length>40 || /[\n\r]/u.test(raw)) return
  const hit=/^((?:(?:现在|接下来|然后|接着|先|再|就|帮我|请你?|给我|替我|麻烦你?|劳驾)[，,]?){0,3})(查找|查招|查照|搜索|搜|嗖|艘|收)(一下)?(\p{Script=Han}{2,12})[。！!.]?$/u.exec(raw.replace(/ /gu,''))
  if(!hit)return
  const verb=hit[2]!,term=hit[4]!,prefix=hit[1]!.replace(/[，,]/gu,'')
  const normal=verb.startsWith('查')?'查找':verb==='搜索'?'搜索':'搜'
  const action=normal+(hit[3]??'')
  if (!plainListTerm(term) || searchLiteral(action+term)!==term ||
      /^(?:一下|下|索|到|框|栏|词|记录|结果|历史)|不|别|停|等|取消|算了|撤|清空|删除|提交|发送|关闭|关掉|支付|转账|转到|授权|并|点开|点进|按下|选择|挑出|找到|带我|进入|另开|跟着|随即|读出|告诉我|看一下|看看|下一条|第一条|第[一二两三四五六七八九十]+个|账号|密码|口令|密钥|验证码|说|如何|什么|哪里|是否|吗|呢|怎么|一起|接着|顺便|算啦|[吧呀呗啊]$/u.test(term)) return
  if (verb==='收' && (!hit[3] || !prefix || /[款钱货件信发包账卡图快递费纳回取]/u.test(term))) return
  return {prefix,action,term,exact:normal===verb}
}

export function disputedSearchVerb(device:string,hosted:string) {
  const a=listSearchReading(device),b=listSearchReading(hosted)
  if (a && b && a.exact!==b.exact && a.prefix===b.prefix && a.action===b.action && a.term===b.term)
    return {term:a.term,canonical:a.exact?'device' as const:'hosted' as const}
}

// A final neutral-tone 呗 may have been written as a literal noun or
// multiplier by both readers. Admit only one unquoted list search for
// a conflict check. This does not authorize removing any character.
export function reviewListEnding(device: string, hosted: string) {
  if (device.length > 48 || hosted.length > 48) return false
  const compact = (raw: string) => raw.replace(/ /gu,'').replace(/[。.]$/u,'')
  const text = compact(device)
  if (!/[杯倍]$/u.test(text) || compact(hosted) !== text || !/搜|查找/u.test(text)) return false
  const lookup = lookupWords(text)
  const term = lookup?.verb.startsWith('搜') ? lookup.term : listSearchReading(text)?.term
  return !!term && /^\p{Script=Han}{3,12}$/u.test(term)
}

// A late third reading can break a tie on one *literal* in a list.
// It cannot add an action, change the field or select a result row.
export function pairedListTerms(device: string, hosted: string) {
  if (device.length > 48 || hosted.length > 48 || !/搜|查找/u.test(device)) return
  const parse = (raw: string) => {
    const words = raw.replace(/ /gu, '').replace(/[。.]$/u, '')
    const hit = /^((?:帮我|请你?|给我|先|再){0,2}(?:搜索|搜一搜|搜|查找)(?:一下)?)(\p{Script=Han}{2,12})$/u.exec(words)
    if (!hit) return
    const term = hit[2]
    if (!term || !plainListTerm(term) || searchLiteral(words) !== term ||
        /不|别|停|算了|等等|取消|撤|并|接着|转到|删除|清空|发送|支付|提交|切换|关掉|密码|密钥|说|吗|呢|怎么|是否|什么|多少|哪/u.test(term)) return
    return { prefix: hit[1], term }
  }
  const a = parse(device), b = parse(hosted)
  if (a && b && a.prefix === b.prefix && a.term.length === b.term.length)
    return {device: a.term, hosted: b.term}
}

export function disputedListSearch(device: string, hosted: string) {
  const terms = pairedListTerms(device, hosted)
  if (terms && terms.device !== terms.hosted) return terms
}
