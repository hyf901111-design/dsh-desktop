import { LiteralQuestion } from './literal-question'
import { interfaceFields, type InterfaceChange } from '../../shared/command-interface'
import { fixedNavigationPhrase } from '../../shared/spoken-navigation'
import { controlIntent, pairedControl, routedChoice } from './interface-activation'
import { categoryKeyword, categoryObjectQuery, clearFilteredInput, plainListTerm, replacementTerm, searchThenFilter, taskLookup } from './interface-batch'
import { literalFilter } from './interface-form'
import { sameLabel } from './interface-sounds'
import { disputedListSearch, listLookup, listInquiry as inquiry, clearPoliteQuery } from './interface-search'
import { resultComplement, searchWordEnding, spokenSearchEnd } from './interface-clauses'

type Target = 'scheduled' | 'plugin' | 'knowledge'
type Selection = { go?: Target; change: InterfaceChange }
type Sequence = Selection & { query?: string; alternative?: string; report?: 'names' | 'count'; rail?: true }

// Presentation only. Two readers can agree on both public labels while
// neither captured an actionable verb (e.g. 在店 / 在点). Offer a complete
// new imperative. Never synthesize an action or save a pending target.
const retryVerbs = ['只看','再点','点击','再点击','点一下','选中','切到','切换到']
function uncertainChoice(text:string) {
  if (text.length > 48 || /[\r\n?？]/u.test(text)) return
  const match = /^(?:请你?|帮我|麻烦你?)?(?:打开|进入|去|切换?到)(定时任务|计划任务|任务中心|插件中心|知识库)[，,]?([\p{Script=Han}]{4,12})[。！!]?$/u.exec(text.replace(/ /gu,''))
  if (!match) return
  const [,name] = match
  const page = name==='知识库' ? '知识库' : name==='插件中心' ? '插件中心' : '定时任务'
  const field = page==='知识库' ? 'library' : page==='插件中心' ? 'category' : 'status'
  const suffix = match[2]!
  for (const label of Object.values(interfaceFields[field])) {
    const at = suffix.indexOf(label)
    if (at<2 || at>3) continue
    const tail = suffix.slice(at+label.length)
    if (tail && !/^(?:的?(?:按钮|标签页?|页签|选项卡|分类))$/u.test(tail) &&
        (field!=='status' || !/^的?任务$/u.test(tail))) continue
    const verb = suffix.slice(0,at)
    if (retryVerbs.includes(verb)) return
    const sound = retryVerbs.find(word=>sameLabel(verb,word))
    if (sound) return {name,page,label,sound}
  }
}

export function retryChoiceHint(text:string, local?:string) {
  if (!local) return
  const a=uncertainChoice(text)
  if (!a) return
  const b=text===local?a:uncertainChoice(local)
  if (b && a.name===b.name && a.label===b.label && a.sound===b.sound)
    return '未操作，请说「打开'+a.page+'，点击'+a.label+'标签」'
}

// Only fixed, reversible choices have this grammar. Never interpret a
// suffix as a new command if the preceding click could not be resolved.
const select = /(?:点(?!开)|按下|选(?!项)|切换?到)/u
const current = /^(?:(?:请你?|帮我|麻烦你?|给我|劳驾|替我|你|现在|接着|接下来|然后|再|先|就)[，,]?){0,5}(?:点(?!开)|按下|选(?!项))/u
const launch = /(?:定时任务|计划任务|任务中心|插件中心|知识库)/u
const resultObject = '(?:结果|这几(?:个|条|项)(?:任务|工具)?|它们|当前列表)的?'
const names = '名字|名称|有哪些|有哪几[个条项]|叫什么名字'
const count = '(?:一共|总共|还)?(?:有|剩下?)?(?:几[个条项]|多少[个条项]?)|总数|数量'
const read = '告诉我|报一?下|念一?下|念出|读出|列出|说一下|看看|看一下'
const readback = '[，,]?(?:给我|帮我)?(?:' +
  '(?:' + read + ')(?:' + resultObject + ')?(?:' + names + '|' + count + ')|' +
  '把(?:' + resultObject + ')?(?:名字|名称|总数|数量)(?:念给我听|读给我听|告诉我|念出来|读出来|报一下)' +
  ')[?？]?$'
const report = new RegExp('[，,。；;]?(?:然后|接着|并且|再|在|并)?' + readback, 'u')
// A free-text slot has no dictionary boundary. “现在” and “合并”
// can end a query, just as “下周” can start it. Only a separator
// makes 在/并 or a single 下 an unambiguous part of the command.
const afterQuery = new RegExp('(?:[，,。；;](?:然后|接着|并且|再|在|并)?|然后|接着|并且|再)?' + readback, 'u')
const search = /[，,。；;]?(?:然后再?|接着|并且|再|并)?[，,]?(?:帮我|给我)?(?:在?搜索框(?:里|中)?(?:填入|填上|输入)|在(?:当前|这个)?列表[里中内]找(?:一找|找|一下)?|(?:在(?:这[里儿]|(?:当前|这个)?列表[里中内])?)?(?:搜索(?!框)|搜一搜|搜(?!索框)|查找|检索)(?:一下|下(?=[、，,]))?|查一下)[、，,]?/u
// A switch can also navigate to a page. Bind this form only when the
// complete subject before the search is a fixed option on this list.
const sameListSwitch = /^(?:(?:请你?|帮我|麻烦你?|给我|劳驾|替我|现在|接着|接下来|然后|再|先)[，,]?){0,4}切换?到[，,]?(?:技能|插件|应用|MCP|已开启|已暂停|已完成|全部)(?:分类|类别|[这那]一?类|标签页?|页签|选项卡?|这一栏|那一栏)?$/iu
const courtesy = /^(?:你|您)?(?:能不能|能否|可不可以)(?:帮我|替我|给我)(?=切换?到|(?:打开|进入|回到|转到|前往|去)(?:定时任务|计划任务|任务中心|插件中心))/u
// Restrict a second form to fixed visible tab roles, followed by a
// separate lookup. A polite click alone stays with controlIntent.
const politeTab=/^(?:你|您)?(?:能不能|能否|可不可以)(?:帮我|替我|给我)(?=(?:点击|点按|点|选[择中]?)(?:一?下)?[，,]?(?:技能|插件|应用|MCP|已开启|已暂停|已完成|全部)(?:[这那](?:一?个|一)?)?(?:标签页?|选项卡?|页签|栏)[，,]?(?:然后再?|接着|再)?[，,]?(?:搜索|搜|查找|检索|查一下|在搜索框))/iu
const extra = /还是|或者|并且|接着|顺便|以及|告诉|说一|报一|念一|列出|读出|帮我|给我|退出|取消|停止|关闭|关掉|启用|停用|点按|再点|切换|恢复|执行|接下来|看看|看一下|念给|读给|名称|还剩|等等|等一下|等会|不做|不动|[吗呢吧]$/u

// A spatial request is a constraint. It may never be silently widened
// to opening a destination which isn't actually present on the left.
const politeRail = /^(?:你|您)?(?:能不能|能否|可不可以)(?:帮我|替我|给我)(?=打开左)/u
function leftShortcut(text: string) {
  if (text.length > 160 || /[\r\n]/u.test(text)) return
  const polite = politeRail.test(text)
  const source = polite ? text.replace(politeRail, '').replace(/[?？]$/u, '') : text
  const heading = /^(?:(?:请你?|麻烦你?|劳驾|帮我|给我|替我|先|再|现在)[，, ]?){0,5}(?:点击|轻点|点按|点|打开)(?:一下|下)?左(?:侧边?栏|边栏|侧|边)(?:上|里)?的?(定时任务|知识库|插件中心)(?:按钮|入口)?(?:之后|后)?[，,。 ]?(?:然后|接着|再|并)?[，, ]?(?=(?:帮我|给我|请你?)?(?:点击|点|按下|选择|选|切换?到))/u.exec(source)
  if (heading) return { page: heading[1]!, tail: source.slice(heading[0].length), polite }
}

// A page-qualified tab is owned by that list, even when the current
// window also has a right-hand tab strip. Resolve *both* public names
// before moving. A mismatched label is a refusal, never page-only.
const tabPage = '(知识库|定时任务|计划任务|插件中心)(?:里(?:面)?|中)?的?'
const tabNames = [interfaceFields.status, interfaceFields.category, interfaceFields.library].flatMap(v => Object.values(v))
const tabRole = '(' + tabNames.join('|') + ')(?:[这那]个)?(标签页?|页签|选项卡|分类)'
const tabRequest = new RegExp('^(?:把|将)?' + tabPage + tabRole + '(?:调出来|翻出来|打开|切出来)$', 'u')
const showTab = new RegExp('^(?:打开|切换?到|去|进入|转到|调出)' + tabPage +
  '(?:[，,]?(?:然后|再)?(?:帮我|给我)?(?:瞧瞧|看看|看一下))?' + tabRole + '$', 'u')
const pairStart =
  '^(?:(?:请你?|麻烦你?|你?帮我|给我|替我|劳驾|先|现在|赶紧|快点?)[，,]?){0,4}' +
  '(?:打开|点开|进入|切换?到|回到|转到|前往|去)'
const pairHead = pairStart + '(知识库|插件中心|定时任务|计划任务|任务中心)(?:页面|那一页|这一页)?' +
  '(?:之后|以后|后)?[，,]?(?:然后再?|再|接着|并且)?[，,]?(?:请你?|帮我|给我)?'
const explicitPair = new RegExp(pairHead +
  '(?:点击|点按|点|按下|选择|选中|选|切换?到)(?:一下|下)?[，,]?(' + tabNames.join('|') + ')' +
  '(?:的?(?:[这那](?:一?个|一)?)?(标签页?|页签|选项卡?|按钮|分类|类别|类|栏))?$', 'u')
// “进入应用” on its own could mean launching an app. The local pair
// must name a subpage or tab belonging to the preceding destination.
const subpagePair = new RegExp(pairHead +
  '(?:进入|进到|转到|回到)(' + tabNames.join('|') + ')' +
  '的?(?:[这那](?:一?个|一)?)?(页|页面|标签页?|页签|选项卡)$', 'u')
const selectRole = '(?:点击|点按|点|选择|选中|选)(?:一下|下)?[，,]?(标签页?|页签|选项卡|分类|类别|(?:任务)?状态)(?:里面?|中|内)?的?(?:[这那]个)?[，,]?'
const roleFirst = new RegExp(pairHead + selectRole + '(' + tabNames.join('|') + ')$', 'u')
// “把标签换成…” selects an existing tab. The preceding destination
// owns that tab. No new label, user text or mutation verb is allowed.
const switchTab = '(?:把|将)(标签页?|页签|选项卡|分类|类别)(?:换成|切换?到)(' + tabNames.join('|') + ')$'
const assignedPair = new RegExp(pairHead + switchTab, 'u')
const unknownPair = new RegExp(pairStart + '.{2,36}?(?:' + selectRole + '|' + switchTab + ')', 'u')
function pageOption(words:string) {
  // Immediate first-person navigation must also name the next click.
  // Leave standalone narrations, delayed intentions and questions alone.
  const direct=words.replace(/^我(?:这会儿?|现在)就(?=去[^,，]{2,9}[，,]?(?:然后|再|接着)(?:点|选|切))/u,'')
  const m = explicitPair.exec(direct.replace(/[呗吧呀哈]$/u,'')) ?? subpagePair.exec(words)
  if (m) return tabSelection(m[1]!,m[2]!,m[3])
  const named = roleFirst.exec(words) ?? assignedPair.exec(words)
  if (named) return tabSelection(named[1]!,named[3]!,named[2])
}
const taskDisplay = /^(?:筛选出?|只看|只显示)(已暂停|已完成|已开启|全部)的?(?:定时)?任务$/u

// This is shared by the ordinary plan and the two-local-reader fast
// path. Neither path can treat a name on the destination as a click
// on the old page or complete the page change without its option.
export function publicTabPair(raw: string): Selection | null | undefined {
  if (raw.length > 64) return
  const polite=/^(?:请你?|麻烦你?|帮我)?(?:切换?到|进入|打开|回到)(定时任务|计划任务|任务中心|知识库|插件中心)(?:之?后|以后)[，,]?(?:能|能不能|可以|可不可以)(?:顺便|顺手)?(?:给我|帮我|替我)?(?:选上|选中|点选|点击)([\p{Script=Han}A-Za-z]{2,8})吗[?？。]?$/u.exec(raw)
  if(polite)return tabSelection(polite[1]!,polite[2]!)
  if (/[\r\n?？]/u.test(raw)) return
  const words = raw.replace(/ /gu,'').replace(/mcp/giu,'MCP').replace(/[。.!！]$/u,'')
  const selection = pageOption(words)
  if (selection !== undefined) return selection
  // With an explicit connector, allow the same closed page grammar
  // used by single commands (把…打开, 进一下…). The second clause must
  // independently name one public selector on that page. No query,
  // readback, implicit button, user data or third action can enter here.
  const joined = /^(.{3,36}?)[，,]?(?:然后再?|接着|并且|再)[，,]?(.{3,30})$/u.exec(words)
  if (!joined) return
  const page = fixedNavigationPhrase(joined[1]!)
  if (page?.kind !== 'page') return
  const owner = /^打开(定时任务|计划任务|知识库|插件中心)$/u.exec(page.phrase)?.[1]
  if (!owner) return
  const tail = joined[2]!
  const request = '打开' + owner + '，' + tail
  const next = pageOption(request)
  if (next !== undefined) return next
  const tasks = taskDisplay.exec(tail.replace(/^(?:帮我|给我|请你?)/u,''))
  if (tasks) return tabSelection(owner, tasks[1]!)
  const filter = literalFilter(tail)
  if (!filter || filter.field === 'type') return
  if (owner === '知识库') return null
  const target = owner === '插件中心' ? 'category' : 'status'
  if (filter.field !== target) return null
  return {go:target === 'category' ? 'plugin' : 'scheduled', change:{field:target,value:filter.id} as InterfaceChange}
}

function tabSelection(page: string, label: string, role?: string): Selection | null {
  const go = page === '知识库' ? 'knowledge' : page === '插件中心' ? 'plugin' : 'scheduled'
  const field = go === 'knowledge' ? 'library' : go === 'plugin' ? 'category' : 'status'
  if (role?.includes('类') && field !== 'category') return null
  if (role?.endsWith('状态') && field !== 'status') return null
  const value = Object.entries(interfaceFields[field]).find(([,name]) => name === label)?.[0]
  return value ? {go, change:{field, value} as InterfaceChange} : null
}

// A request for the list itself is different from asking about a task
// or reading its status. Require a named destination, condition AND list.
// A recognition of 为 as 位 is only a witness for a fully heard version.
function taskListView(raw: string) {
  if (raw.length>62 || /[\n\r?？]/u.test(raw)) return
  const text=raw.trim().replace(/ /gu,'').replace(/[。！!]$/u,'')
  const scoped=/^(?:(?:嘿|嗨|哎)[，,]?)?(?:(?:请你?|麻烦你?|给我|帮我|替我)[，,]?){0,3}(?:(?:去|过去)?(?:看看|看一下|瞅瞅|瞧瞧)|只看|显示|我(?:现在)?(?:想要?|要)看到)(定时任务|计划任务|任务中心)(?:里面?|内|中)的?(?:任务)?状态(?:是|等于|为)(已开启|已暂停|已完成|全部)的(?:那些|这些|任务|条目|记录|项目)(?:吧|呗)?$/u.exec(text) ??
    /^(?:(?:嘿|嗨|喂)(?:搭档|助手)[，,]?)?(?:去|在|到)(定时任务|计划任务|任务中心)(?:里面?|中|内)[把将](已开启|已暂停|已完成)的(?:任务|条目|记录)?(?:都|全)?(?:找出来|列出来|筛选?出来)(?:呗|吧)?$/u.exec(text)
  if(scoped)return {page:scoped[1]!,label:scoped[2]!,key:text.replace(/[，,]/gu,''),exact:true}
  const match=/^((?:我(?:现在)?(?:想要?|要)(?:看到|只看)|我现在只看|(?:请你?|麻烦你?|给我|帮我){1,3}(?:显示|打开|切到|调出)|只显示)(定时任务|计划任务|任务中心))(?:里(?:面)?|内|中)?的?[，,]?(?:任务)?状态(设为|等于|为|位|是)(已开启|已暂停|已完成|全部)的(?:任务)?列表([吧呀呗]?)$/u.exec(text)
  if (!match) return
  return {page:match[2]!,label:match[4]!,key:[match[1],match[3]==='位'?'为':match[3],match[4],match[5]].join(''),exact:match[3]!=='位'}
}

function namedPageTab(raw: string): Selection | null | undefined {
  const pair = publicTabPair(raw)
  if (pair !== undefined) return pair
  if (raw.length > 54 || !/(?:标签|页签|选项卡|分类)/u.test(raw) || /[?？\r\n]/u.test(raw)) return
  const body = raw.replace(/ /gu,'').replace(/mcp/giu,'MCP').replace(/[。.!！]$/u,'').replace(/[呗吧嘛呀]$/u,'')
    .replace(/^(?:(?:嗯|哎|嘿|诶|请你?|麻烦你?|帮我|给我|快点?|立刻|赶紧|马上|立马|先|现在)[，,]?){0,5}/u,'')
  const match = tabRequest.exec(body) ?? showTab.exec(body)
  if (!match) return
  return tabSelection(match[1]!,match[2]!,match[3])
}

// Bind the field and its option before admitting “在列表里找…”.
// A missing/wrong label must not fall through as a single tab click.
function assignedTab(prefix: string): Selection | null | undefined {
  const filter=literalFilter(prefix.replace(/^[你您](?=[把将](?:任务)?(?:状态|类型|分类|类别))/u,''))
  if (!filter) return filter
  if (!['status','type','category'].includes(filter.field)) return
  return {change:{field:filter.field,value:filter.id} as InterfaceChange}
}

// Parse only the portion before an explicit search. An option belongs
// to its named destination, never to the current page by resemblance.
// A conflicting field/location is a failed sequence, not a bare jump.
function pageFilter(prefix: string): Selection | null | undefined {
  if (prefix.length > 76 || !launch.test(prefix) || /[?？\n\r]/u.test(prefix)) return
  const words=prefix.replace(/ /gu,'').replace(/^(?:(?:顺手|帮我|给我|替我|请你?|麻烦你?|劳驾|现在|先)[，,]?){0,4}/u,'')
  const page=/^(?:(?:去|到|打开|进入|回到|转到|前往|切换?到)(插件中心|定时任务|计划任务|任务中心)(?:页面|[这那]一?页)?|[把将](插件中心|定时任务|计划任务|任务中心)(?:调出来|打开))(?:(?:之后|以后|后)?[，,]?(?:然后再?|接着|并且|再)?[，,]?)(.+)$/u.exec(words)
  if(!page)return
  const owner=page[1]??page[2]!
  const tail=page[3]!.replace(/^(?:帮我|给我|请你?)/u,'')
  const typed=literalFilter(tail.replace(/^把?筛选状态(?=改[成为]|设为|调到)/u,'状态')
    // A named field before a separate lookup can use the shorter 筛.
    // Do not consume it inside a search term or an actual task name.
    .replace(/^((?:把|将)?(?:任务)?(?:状态|类型))筛(?:选)?(?=已开启$|已暂停$|已完成$|全部$|全部类型$|组件任务$|全局任务$)/u,'$1筛成'))
  if (typed !== undefined) {
    if (!typed || (owner==='插件中心' ? typed.field!=='category' : typed.field!=='status' && typed.field!=='type')) return null
    return {go:owner==='插件中心'?'plugin':'scheduled',change:{field:typed.field,value:typed.id} as InterfaceChange}
  }
  const tasks=taskDisplay.exec(tail)
  if(tasks)return owner==='插件中心' ? null : tabSelection(owner,tasks[1]!)
  return publicTabPair('打开'+owner+'，'+tail)
}

// A list on a new page cannot be validated against the current one.
// Recognize the whole request before the generic single-field planner.
// A missing value, reversed scope or mismatched role must veto the jump.
function directedEnd(verb: string, term: string) {
  if (/(?:这个词|这组词)[吧呗啊嘛]?$/u.test(term)) return term
  if (verb.endsWith('一下') && /^[\p{L}\d_.-]{2,35}嘛$/u.test(term)) return term.slice(0,-1)
  return spokenSearchEnd(term)
}

// 把任务筛到某个状态 followed by a search is a view change only.
// The keyword is opaque. Do not strip whitespace, reinterpret a second
// command or use either sound-alike as a standalone verb.
function filteredTaskPhrase(raw:string) {
  if(raw.length>108||/[\r\n?？]/u.test(raw)||!/(?:筛|塞).{0,7}已(?:完成|暂停|开启)/u.test(raw))return
  const words=raw.trim().replace(/[。！!]$/u,'')
  const place=/^(?:你|您)?(?:(?:帮忙|帮我|给我|替我|麻烦你?|请你?|先)[，,]?){0,3}(?:去|前往|到|转到|进入|打开|切换?到)(定时任务|计划任务|任务中心)(?:那边|那儿|里面?|中|页面)?(?:去|看看)?[，,]?(?:嗯[，,]?)?先?/u.exec(words)
  if(!place)return
  const filter=/^(?:(?:任务)?状态)?只?(筛到|塞到|筛选?出|筛一下|筛选|筛)(已开启|已完成|已暂停)(?:的(?:任务)?)?[，,]?/u.exec(words.slice(place[0].length))
  if(!filter)return
  const lookup=/^(?:然后再?|接着|再)?[，,]?(?:在(?:里面|列表里面?|列表中))?(?:帮忙|帮我|给我|替我)?(?:搜一搜|(?:搜索|搜|查找)(?![框栏词])(?:一下)?|查一下|找一下)[，,]?/u.exec(words.slice(place[0].length+filter[0].length))
  if(!lookup)return
  const head=place[0]+filter[0]+lookup[0]
  const term=words.slice(head.length)
  const target=tabSelection(place[1]!,filter[2]!,'状态')
  const exact=filter[1]!=='塞到'
  const key=head.replace(/[，,]/gu,'').replace('塞到','筛到')
  const route=target&&/^[\p{Script=Han}a-zA-Z\d_.-]{2,32}$/u.test(term)&&
    !/原样|字面|这个词|这组词|[一二三四五六七八九十\d]个字|已暂停|已开启|已完成|全部类型|状态|筛选|类型|选中|分类|收起|再搜|再查/u.test(term)
    ? checkedPageQuery(target,term,false) : null
  return {key,exact,route}
}

// Pair a named list and one public option with a following lookup. Do
// not split on punctuation inside the keyword. A scope ("在…里") is
// not itself an action: both readings need the whole search imperative.
function pageLookup(raw: string): Sequence | null | undefined {
  const filtered=filteredTaskPhrase(raw)
  if(filtered)return filtered.exact?filtered.route:null
  if (raw.length > 150 || !launch.test(raw) || /[\r\n]/u.test(raw)) return
  const words = raw.trim().replace(/[。!！]+$/u,'')
  // “查一下任务里状态为…的，筛选出包含…的条目” names a
  // destination, a public status and a terminal literal. Claims about a
  // list, typed text and a dangling second condition are not selections.
  if (/(?:定时任务|计划任务|任务中心).{0,8}状态.{0,15}(?:筛选?出|找出|只看|仅显示)(?:包含|含有)/u.test(words)) {
    const request=/^(?:(?:请你?|帮我|麻烦你?|给我|先|替我)[，,]?){0,3}(?:查一下|查看|看看|看一下|打开|去|在)(定时任务|计划任务|任务中心)(?:里面?|中|内)的?(?:任务)?状态(?:是|为|等于)(已暂停|已完成|已开启|全部)的?[，,]?(?:再|然后|并且)?(?:筛选?出|找出|只看|仅显示)(?:包含|含有)(.+?)的(?:条目|任务|项目|记录)(?:吧|就好|就行)?$/u.exec(words)
    if(!request||/[，,。；;、\s]|不|先|从|再|保留|只有|或者|以及|和|含有|包含|状态|类型|全部|只看|任务|筛选|多少|几条|哪些|结果/u.test(request[3]!))return null
    const selected=tabSelection(request[1]!,request[2]!,'状态')
    return selected?checkedPageQuery(selected,request[3]!,true):null
  }
  const slot = /(?:搜索内容|检索内容|搜索词|检索词|关键[词字])(?:换成|改[成为]|设(?:置)?[成为])/u.exec(words)
  const find = slot ?? /(?:搜一搜|搜索(?![框栏词])|搜(?!索)|查找|找一下|检索(?![框栏词]))(?:一下)?/u.exec(words)
  if (!find) return
  const prefix = words.slice(0,find.index).replace(/ /gu,'')
  if (prefix.length > 83) return
  // Reserve the whole request when a later clause has this shape.
  // A looser fallback must not act on a quoted or deferred fragment.
  const scoped = /(?:插件中心|定时任务|计划任务|任务中心)(?:.{0,25}(?:状态|分类|类别|任务类型|[这那]?一栏)|的(?:MCP|技能|插件|应用))/iu.test(prefix)
  const action = prefix.replace(/^(?:(?:你|您|我想(?!要?看到)要?|(?:能不能|可不可以|能否)(?=帮我|给我|替我)|请你?|劳驾|麻烦你?|替我|帮我|给我|现在|先|赶紧|快点?|立刻|马上|直接)[，,]?){0,5}/u,'')
  const owner = /^(?:(?:带我去|去|到|打开|进入?|前往|转到|返回|回到|切换?到|(?:我(?:现在)?(?:想要?|要))看到|看一下|看下|看看|在|从)(插件中心|定时任务|计划任务|任务中心)(?:页面|页|那边|那儿)?|去?[把将](插件中心|定时任务|计划任务|任务中心)(?:页面|页)?(?:打开|(?=(?:的|里面?|中|内)?(?:任务)?(?:状态|类型|分类|类别)(?:改[成为]|换成|切到|选中?|设(?:置)?[成为]|调到))))(.*)$/u.exec(action)
  if (!owner) return scoped ? null : undefined
  const page = owner[1] ?? owner[2]!
  if (page === '插件中心' && words.includes(page) && !slot) {
    // Slice the original reading, never the compacted prefix: a space
    // inside an unknown keyword cannot be silently removed.
    const rest=words.slice(words.indexOf(page)+page.length).replace(/^(?:页面|页)?(?:[，,。 ]|的|里(?:面)?){0,3}/u,'')
    const lookup=categoryObjectQuery(rest)
    if(lookup)return checkedPageQuery({go:'plugin', change:lookup.change},lookup.query,true)
  }
  const body = owner[3]!.replace(/^(?:[啊呀嘛]|[，,。]|的|里(?:面)?|在|那(?=状态|分类|类型)){0,4}/u,'')
    .replace(/^((?:MCP|应用|插件|技能)(?:分类|类别))(?:底下|下面|里头)(?=[，,]?[把将]?$)/iu,'$1里')
  const match = /^(?:[把将]?(?:任务)?(状态|分类|类别|类型)(?:筛选)?(?:里面?|中|内)?[，,]?(?:是|为|改[成为]|换成|切到|选中?|设(?:置)?[成为]|调到|点到))?(MCP|技能|插件|应用|已开启|已完成|已暂停|全部类型|组件任务|全局任务|全部)((?:的|分类|类别|那边|这边|[这那]?一栏|栏|里面?|中|内|那里){0,3})(.*)$/iu.exec(body)
  if (!match) return
  const [, role, label, place] = match
  if (!label || place === undefined) return
  const connector = match[4]!.replace(/^[，,。]?(?:然后再?|接着再?|再|并且|进去|现在(?:就)?|马上|直接)?[，,。]?(?:给我|帮我|替我)?/u,'')
  // A location before a lookup verb is not part of the term. Keep
  // unknown lists, alternate destinations and other actions in scope.
  const location = !slot && /^在(?:当前|这个)?列表(?:里面?|中|内)$/u.test(connector)
  if (connector && !location && (!slot || !/^[把将]?(?:(?:那边的?)?列表(?:里面|里|中|内)?的?)?$/u.test(connector)))
    return slot && namesAssignedSearch(raw) ? undefined : scoped ? null : undefined
  if (page !== '插件中心' && (!role || /分类|类别/u.test(place))) return
  const type = role === '类型' && page !== '插件中心' &&
    Object.entries(interfaceFields.type).find(([,name])=>name===label)?.[0]
  const target: Selection | null = type
    ? {go:'scheduled',change:{field:'type',value:type as keyof typeof interfaceFields.type}}
    : role === '类型' ? null : tabSelection(page,label.toUpperCase(),role)
  if (!target) return null
  const tail = words.slice(find.index+find[0].length).replace(/^[，,]/u,'')
  if (/[“”「」"'《》]|(?:这|那)[一二两三四五六七八九\d]个?字|这个词|这组词/u.test(tail)) return
  const query = slot ? tail : directedEnd(find[0], tail)
  return checkedPageQuery(target,query,!!slot)
}

function checkedPageQuery(target: Selection, query:string, slot:boolean) {
  // Keep the complete token until the actual destination list can
  // corroborate a trailing particle. A literal assignment stays exact.
  const check = !slot && query.length>=3 ? query.replace(/[啊呀哈哦]$/u,'') : query
  if (!replacementTerm(check,!slot) || !clearPoliteQuery(check) ||
      extra.test(!slot && searchWordEnding.test(check) ? check.slice(0,-1) : check) ||
      commentary.test(query) || deferredQuery.test(query) || /[?？]|别|不[是要用动]|先停|然后|撤销|改天|通知|转发|粘贴|保留|的结果|条件|搜到|搜出|打开|填入|其实|只读|发[出给到]|顺手|卸载|[讲说读]完|还没|行不|对不对|不必|之后|好像|不需要|[不没]行|运行|再说|能否|能不|切换|回答|试试看|接下来|选第/u.test(query) ||
      /^(?:框|栏|词|结果|一下|内容|历史|出来|出|关键[词字])/u.test(check)) return null
  return {...target,query}
}

export function namesDestinationQuery(raw: string) {
  return searchThenFilter(raw) !== undefined || pageLookup(raw) !== undefined || namesAssignedSearch(raw)
}

function namesAssignedSearch(raw: string) {
  if (raw.length > 240 || !/(?:检索词|搜索词|关键[词字])/u.test(raw) ||
      !/(?:状态|类型|分类|类别|换成|改[成为]|设(?:置)?[成为])/u.test(raw)) return false
  return /(?:(?:去|到|打开|进入|前往)(?:定时任务|计划任务|任务中心|插件中心)|[把将](?:定时任务|计划任务|任务中心|插件中心)(?:调出来|打开))/u.test(raw.replace(/ /gu,''))
}

// In a named search assignment, “吧，现在就搜” is a separate
// timing request only when both readings preserve it and one marks
// the pause. Never drop part of an explicit name such as 贴吧.
function immediateLookup(raw:string){
  if(raw.length>150||!namesAssignedSearch(raw))return
  const suffix=/([吧呗])([，,]?)((?:现在就|立刻|马上)(?:做|搜(?:索)?|查(?:找)?))[。！!]?$/u.exec(raw.trim())
  if(!suffix){
    // Without punctuation a second action can look like a long term.
    if(/[吧呗][，,]?(?:现在|立刻|马上|即刻|过会|等会|以后|明天|待会|先别|别|删|发给)/u.test(raw))return null
    return
  }
  const body=raw.trim().slice(0,suffix.index)
  if(!/(?:搜索词|检索词|关键[词字])(?:换成|改[成为]|设(?:置)?[成为])[\p{L}\d_.-]{2,32}$/u.test(body))return null
  const route=pageLookup(body)
  if(!route?.go||!route.query||!body.endsWith(route.query)||
     (suffix[3]!.endsWith('做')&&route.go!=='plugin')||
     spokenSearchEnd(route.query+suffix[1])!==route.query)return null
  return {route,pause:!!suffix[2],suffix:suffix[1]!+suffix[3]}
}

function destinationQuery(raw: string): Sequence | null | undefined {
  const scoped = pageLookup(raw)
  if (scoped !== undefined) return scoped
  if (!namesAssignedSearch(raw)) return
  if (/[\r\n?？]/u.test(raw)) return null
  const words=raw.trim().replace(/[。！!]$/u,'')
  const slot=/[，,]?(?:然后再?|接着|并且|再)?[，,]?(?:把|将)?(?:(?:那边的?)?列表(?:里面|里|中|内)?的?)?(?:检索词|搜索词|关键[词字])(?:换成|改[成为]|设(?:置)?[成为])/u.exec(words)
  if (!slot) return null
  const prefix=words.slice(0,slot.index).replace(/^(?:你|您)?[把将](?:当前)?页面(?:转|换|切换?)到/u,'转到')
  const target=pageFilter(prefix)
  const query=words.slice(slot.index+slot[0].length)
  if (!target?.go || !replacementTerm(query) || !clearPoliteQuery(query) || extra.test(query) ||
      commentary.test(query) || deferredQuery.test(query)) return null
  return {...target,query}
}

export function sequenceCandidate(raw: string) {
  if(raw.length<=90&&politeTab.test(raw))return true
  if (searchThenFilter(raw)!==undefined || destinationQuery(raw) !== undefined) return true
  if (taskListView(raw) || taskLookup(raw) !== undefined) return true
  if (namedPageTab(raw) !== undefined) return true
  if (searchWithin(raw)) return true
  if (raw.length > 160) return false
  const s = raw.replace(/\s+/gu, '')
  const find = s.includes('列表') || s.includes('切') || launch.test(s) ? search.exec(s) : null
  // A polite opening may have no click verb (进入…只看…再查找).
  // Drop its lead solely for detecting a complete page/field pair.
  // politeSwitch still compares the whole command in both readings.
  if (find && pageFilter(s.slice(0,find.index).replace(courtesy,''))!==undefined) return true
  if (find && find[0].includes('列表')) {
    const prefix = s.slice(0,find.index)
    if (assignedTab(prefix)!==undefined || current.test(prefix) || sameListSwitch.test(prefix)) return true
  }
  if (!select.test(raw)) return false
  if (leftShortcut(raw)) return true
  // Leave ordinary category searches, field resets and status readbacks
  // with their existing planner. These explicit forms need a literal.
  if (s.includes('切')) {
    if (find && courtesy.test(s)) return true
    if (find && /查一下|在这[里儿]|在(?:当前|这个)?列表|搜索框/u.test(find[0]) &&
        sameListSwitch.test(s.slice(0,find.index))) return true
  }
  if (current.test(s)) return /搜|查找|查一下|检索|告诉我|报一?下|念一?下|念出|读出|列出|说一|念给|读给|看看|看一下/u.test(s)
  const page = launch.exec(s)
  if (!page) return false
  const tail = s.slice(page.index + page[0].length)
  // A noun like “清点” inside a title or search word is not a click.
  return /^(?:打开)?(?:之后|以后|后)?[，,。；;]?(?:然后|接着|并且|再|在|并)?[，,]?(?:帮我|给我|请你?)?(?:点(?!开)|按下|选(?!项)|切换?到.+(?:搜|检索|查找))/u.test(tail)
}

function selection(prefix: string): Selection | undefined {
  const page = pageFilter(prefix)
  if (page !== undefined) return page ?? undefined
  const assigned = assignedTab(prefix)
  if (assigned !== undefined) return assigned ?? undefined
  if (current.test(prefix)) {
    const lookup = controlIntent(prefix)
    if (!lookup || !('names' in lookup) || (lookup.area && lookup.area !== 'center')) return
    const names = lookup.names.filter(name => /^(?:category|status)\./u.test(name))
    if (names.length !== 1) return
    const [field, value] = names[0]!.split('.')
    return { change: {field, value} as InterfaceChange }
  }
  return routedChoice(prefix) ?? undefined
}

// “再说” by itself postpones a request. Only the complete readback
// “再说一下有几项” and equivalents can consume it as a speech verb.
export function beforeReadback(text: string) {
  if (!text.includes('再说一下') || !sequenceCandidate(text)) return text
  const answer = report.exec(text.replace(/[。！!]$/u,''))
  return answer?.[0].includes('再说一下') ? text.slice(0, answer.index) : text
}

function clauses(raw: string) {
  if (raw.length > 160 || /[\r\n]/u.test(raw)) return
  let text = raw.trim().replace(/[。！!]$/u, '').trim()
  const answer = (search.test(text) ? afterQuery : report).exec(text)
  const reportKind: Sequence['report'] = answer ? (/名|哪/u.test(answer[0]) ? 'names' : 'count') : undefined
  const owner = answer?.[0].includes('任务') ? 'status' : answer?.[0].includes('工具') ? 'category' : undefined
  if (answer) text = text.slice(0, answer.index).trim()
  const find = search.exec(text)
  let query: string | undefined
  if (find) {
    query = text.slice(find.index + find[0].length).trim()
    // A directed search can end with a sentence particle. Do not touch
    // assigned values, explicit word markers, or names ending in 吧/呗.
    const directed=/(?:搜索|搜一搜|搜|检索|查找)一下[、，,]?$/u.test(find[0])
    if (directed) query = directedEnd(find[0].replace(/[、，,]$/u, ''), query)
    // “找找 X 这个词” names a literal. Form values ("输入…") have no
    // such boundary. Consume the marker before comparing both readings.
    if (/列表[里中内](?:找(?:一找|找|一下)?|查找|检索|搜(?:索|一搜)?)(?:一下)?[、，,]?$/u.test(find[0])) {
      const literal = /^([\p{L}\d_.-]{1,32})(?:这个词|这组词)(?:吧|啊|呗)?$/u.exec(query)
      if (literal) query = literal[1]!
    }
    const check = directed && searchWordEnding.test(query) ? query.slice(0,-1) : query
    if (query === '下' || resultComplement.test(query) || !plainListTerm(query) || extra.test(check) ||
        directed && (commentary.test(query) || deferredQuery.test(query)) ||
        /停一下|先别|别动|算了/u.test(query)) return
    if (/列表[里中内]找/u.test(find[0]) &&
      (!clearPoliteQuery(query) || /^(?:到|出|下|不到)|[里中]的|第.{1,3}[条项个]|前.{1,3}[条项个]/u.test(query))) return
    if (find[0].includes('查一下') && (query.length < 2 || inquiry.test(query))) return
    text = text.slice(0, find.index).trim()
  }
  // Punctuation around a verb is optional. Never fold whitespace or
  // punctuation inside the literal search term above.
  const words = text.replace(/\s+/gu, '')
  if (find && (pageFilter(words)!==undefined || find[0].includes('列表') && assignedTab(words)!==undefined))
    return {prefix:words, spokenPrefix:words, query, report:reportKind, owner}
  const page = launch.exec(words)
  // In “切换到知识库，再点击文件资料”, the first switch navigates.
  // Only translate a selection verb in the part after the destination.
  const at = page && !current.test(words) ? page.index + page[0].length : 0
  const prefix = words.slice(0, at) + words.slice(at)
    .replace(/(?:帮我|给我|请你?)?(?:切换?到|选中|选择|选一下|(?<!筛)选(?!项))(?=.+)/u, '点击')
    .replace(/(?:帮我|给我|请你?)(?=点|按下)/u, '')
    .replace(/((?:点击|点按|点|按下)(?:一下|下)?)[，,]/u, '$1')
    .replace(/分类$/u, '标签')
  return { prefix, spokenPrefix:words, query, report: reportKind, owner }
}

// Distinguish a closed imperative followed by a readback from the
// read-only request “把当前列表的名字念给我听”. This is classification
// only. The ordinary two-reader and origin checks still own execution.
export function choiceWithReadback(raw: string) {
  if (!sequenceCandidate(raw)) return false
  const parts = clauses(raw)
  return !!parts?.report && !!selection(parts.prefix)
}

// The click verb and every other character of the control must agree.
// “一项” can refer to a row, so require an explicit control noun as
// well. No alias may be combined with a label or connector correction.
function sameClick(literal: string, heard: string) {
  const compact = (text: string) => text.replace(/[，,。；;]/gu, '')
  const exact = compact(literal), other = compact(heard)
  const at = /(?:点击|点)一下/u.exec(exact)
  if (!at) return false
  const end = at.index + at[0].length
  const word = other.slice(end - 2, end)
  if (word !== '以下' && !(word === '一项' && /(?:标签页?|页签|按钮|选项卡)$/u.test(exact))) return false
  return other.slice(0, end - 2) === exact.slice(0, end - 2) && other.slice(end) === exact.slice(end)
}

// A page title or the leading 已 of a public task state may have one
// homophone if one reader supplied an exact, reversible page + choice.
// No free text, readback or second repair goes down this path.
function corroboratedPage(literal: string, other: string) {
  if (other.length > 160 || /[\r\n?？]/u.test(other)) return
  const parsed = clauses(literal)
  if (!parsed || parsed.query || parsed.report) return
  const result = publicTabPair(literal) ?? selection(parsed.prefix)
  if (!result?.go) return
  const compact = (s: string) => s.replace(/[\s，,。；;！!]/gu, '')
  const a = compact(literal), b = compact(other)
  const page = launch.exec(a)
  if (!page || a.length !== b.length) return
  if (result.go === 'scheduled' && result.change.field === 'status') {
    const state = /(?:筛选出?|只看|只显示)(已暂停|已完成|已开启)的?(?:定时)?任务$/u.exec(a)
    if (state && state.index >= page.index + page[0].length) {
      const at = state.index + state[0].indexOf(state[1]!)
      if (a.slice(0,at)===b.slice(0,at) && a.slice(at+1)===b.slice(at+1) &&
          b[at] !== '已' && sameLabel(b[at]!, '已')) return result
    }
  }
  const end = page.index + page[0].length
  if (a.slice(0, page.index) !== b.slice(0, page.index) || a.slice(end) !== b.slice(end)) return
  const heard = b.slice(page.index, end)
  const single = [...page[0]].filter((ch, i) => ch !== heard[i]).length === 1
  // One word can span two syllables. Only a fully specified public
  // role and value may pin that word to the named page. Keep the
  // complete page suffix and require an exact pronunciation throughout.
  const word = (roleFirst.test(a) || assignedPair.test(a)) && heard.slice(2) === page[0].slice(2)
  if ((single || word) && sameLabel(heard, page[0])) return result
}

// “搜索矿填入…” is ambiguous, even if both readers wrote 矿. Require
// an exact 搜索框 in the other reading, and identical verbs and literal.
// Never rewrite a field name mentioned inside another search term.
function fieldClauses(raw: string, peer?: string) {
  const field = /^(.*?搜索)(\p{Script=Han})((?:里|中)?(?:填上|填入|输入))[、，,]?(.+)$/u
  const parts = (s?: string) => s && s.length <= 160 && !/[\r\n]/u.test(s)
    ? field.exec(s.trim().replace(/[。！!]$/u, '')) : undefined
  const hit = parts(raw)
  if (!hit || hit[2] === '框' || !sameLabel('框', hit[2]!)) return clauses(raw)
  const other = parts(peer)
  const compact = (s: string) => s.replace(/[\s，,]/gu, '')
  if (!other || other[2] !== '框' || compact(hit[1]!) !== compact(other[1]!) ||
      hit[3] !== other[3] || hit[4] !== other[4] || search.test(hit[1]!.slice(0, -2))) return
  const literal = clauses(peer!)
  if (literal && !literal.report && literal.query === hit[4]) return literal
}


// Bind a literal filter to its following list assignment. A missing 里
// or the construction 把列表搜成 can blur the boundary. Keep 再/在 and
// 搜/收 as aliases only when one peer has the entire operation literally.
function pickedTabSearch(phrase: string) {
  if (!phrase.includes('列表')) return
  const scope = /^(.{3,42}?)[，,]?(然后|接着)?([在再])((?:这个|当前)?列表(?:里面?|中|内)?)(搜一搜|搜索|搜|收|查找|找找)(.+)$/u.exec(phrase)
  const operation = scope ?? /^(.{3,42}?)[，,]?(然后|接着)?([再在])(把(?:这个|当前)?列表)(搜成|收成)(.+)$/u.exec(phrase)
  if (!operation) return
  const [,lead,link,at,list,verb,term] = operation
  // Leave a complete “再在列表里…” and quoted query particles with
  // fieldClauses. Only resolve a missing or confused 在 after a connector.
  if (scope && !link && !list!.endsWith('列表')) return
  // With the full scope and an unambiguous verb, preserve the leading
  // 下 of the literal (下周、下半年) just as in a stand-alone query.
  // Never use a guessed 再/在 or 收/搜 for this boundary.
  if (scope && at==='在' && !list!.endsWith('列表') && term!.startsWith('下') &&
      clauses(phrase)?.query===term) return
  if (/(?:这个词|这组词)(?:吧|啊|呗)?$/u.test(term!) || /^一下/u.test(term!)) return
  const prefix = lead!.trimEnd().replace(/^(快点?)[！!]/u,'$1').replace(/ *m *c *p *$/iu,'MCP')
  const assignment = assignedTab(prefix)
  if (assignment === undefined) return
  const query=spokenSearchEnd(term!)
  // 收录 can be a different verb. Only a literal search verb in a fully
  // located list can bind a following word starting with 录. Both readings
  // must pass this check separately, before their keys can be compared.
  const literal=!!(scope&&link&&!list!.endsWith('列表')&&!verb!.startsWith('收'))
  if (!assignment || !validTabTerm(query,true,literal) || deferredQuery.test(query) || /^(?:成|框|词|栏|记录|历史|功能|范围|集|取|回|存|款|件|货)/u.test(term!))
    return {blocked:true} as const
  const key = ['pick',prefix.replace(/[，,]/gu,''),link,list,verb!.replace(/^收/u,'搜'),term].join('|')
  // 然后再 + 列表里 + 搜 is also a complete second instruction.
  // Require both literal search verbs for that reading. In particular,
  // it cannot supply the missing 在 for a separate 收/搜 correction.
  const reprise = !!(scope && link && at==='再' && !list!.endsWith('列表') &&
    !term!.startsWith('下') && !verb!.startsWith('收'))
  const alias = reprise ? 'reprise' as const : (scope ? at !== '在' : at !== '再') || verb!.startsWith('收')
  return {blocked:false,key,alias,change:assignment.change,query,report:undefined,go:undefined} as const
}

const commentary = /(?:才对|对吧|才行|嘛|行吗|才好|来着|怎么样|就对了|的时候|以后|之后|之类|的意思|该不该|会怎样|这件事|这条命令|能做到|会发生)/u
const deferredQuery = /撤|先(?:停|不|等|缓|放)|等(?:一?等|我|一?会)|停一?停|缓一?缓|且慢|待会|之前|以前|如果|的话|照旧|保持|不变|这句话|问问|只是|没说完|有没|了没|可以不|[算停]了|不对|说错|改天|暂时|过[两几些]天|打住|稍后|不用|不改|好不好|行不行/u
function validTabTerm(term: string,spoken=false,literal=false) {
  if (term.startsWith('录') && (!literal || term.length===1)) return false
  const commandWords = spoken && searchWordEnding.test(term) ? term.slice(0,-1) : term
  return plainListTerm(term) && clearPoliteQuery(term) && !extra.test(commandWords) && !commentary.test(term) &&
    !/^(?:到|出来|一?下|索|起|藏|集)|功能|历史|支持|可用|能用|得到|结果|条件|文件名|不用|别|拿掉|字段|选项|要求|这个词|吗|呢|停一下|先不|操作|一下子/u.test(term)
}

// A locative may omit 分类, or use 从…里找一下 instead of a switch
// followed by a search. Bind both words to the current list. As with
// searchWithin, an urgency suffix needs a boundary in one of the reads.
function locativeCategory(phrase: string, urgency?: string) {
  const match=/^((?:还是|继续)?(?:请你?|麻烦你?|帮我|给我|替我|先){0,3})(在|从)( *[mｍ] *[cｃ] *[pｐ] *|技能|插件|应用)((?:[这那]个)?(?:分类|类别))?(里[面头]?|中|内)[，,]?((?:帮我|给我|替我|帮忙)?)(查找|查一下|查|找一下|找找|搜一搜|搜(?:索)?(?:一下)?|检索)(.*)$/iu.exec(phrase)
  if (!match) return
  const [,intro,at,label,role,where,help,verb,literal]=match
  // Do not let a missing literal change an active category, or let
  // another planner drop the explicit scope and write to the old list.
  if (!literal) return {blocked:true} as const
  if (/^(?:搜|检索)/u.test(verb!) && /^(?:框|栏|词|键|内容)/u.test(literal)) return
  const name=label!.normalize('NFKC').replace(/ /gu,'').toUpperCase()
  const value=Object.entries(interfaceFields.category).find(([,title])=>title===name)?.[0]
  const query=urgency ? literal!.slice(0,-urgency.length).replace(/[，,]$/u,'') : literal!
  if (!value || (urgency && !literal!.endsWith(urgency)) || !validTabTerm(query) ||
      !replacementTerm(query) || deferredQuery.test(query) ||
      /^(?:看|到|一?下|找|有没有|有没|有几|哪个|什么)|是否|如何|怎么|运行|启用|费用|安装|权限/u.test(query))
    return {blocked:true} as const
  const key=['locative',intro,at,name,role,where,help,verb,query,urgency].join('|')
  const change={field:'category',value} as InterfaceChange
  return {blocked:false,key,alias:false,change,query,report:undefined,go:undefined} as const
}

// An explicit search inside a named tab can require two controls.
// Keep the scope separate from user data, even without punctuation.
// A bare inquiry about a tab, its state or its search feature is inert.
function searchWithin(raw: string, urgency?: string) {
  if (raw.length > 82 || /[\r\n]/u.test(raw) || !/搜|收|检索|查|找|so/iu.test(raw)) return
  const located=locativeCategory(raw.trim().replace(/[。！!]$/u,''),urgency)
  if (located) return located
  if (raw.includes('列表搜索词') && categoryKeyword(raw)) return
  const picked = pickedTabSearch(raw.trim().replace(/[。！!]$/u,''))
  if (picked) return picked
  // The recognizers can insert spaces either side of a Latin tab label.
  // Restrict normalization to the control before the first operation. The
  // part following 搜/查/… is user data even when it also mentions MCP.
  const cleaned = raw.trim().replace(/[。！!]$/u,'')
  const marker = cleaned.search(/搜|收|检索|查|找|so/iu)
  if (marker<0) return
  const phrase = cleaned.slice(0,marker)
    .replace(/ *m *c *p *(?=(?:这|那)?(?:个)?(?:分类|标签|选项|页签))/iu,'MCP') + cleaned.slice(marker)
  const route = /^(?:请你?|麻烦你?|帮我|替我|给我|先){0,3}(?:去|进入|打开|切换?到|前往)(插件中心|定时任务|知识库)[，,]?(?:然后|接着|再)?[，,]?/u.exec(phrase)
  const input = phrase.slice(route?.[0].length ?? 0)
  const match = /^((?:[嘿哎嗯喂][，,]?)?(?:赶紧|快点?|马上|立刻)?(?:请你?|麻烦你?|劳驾|先|再|然后|你|您)?(能不能|可不可以|能否|能|可以)?(?:帮我|给我|替我)?)(在|到)?(插件|MCP|应用|技能|已完成|已开启|已暂停|全部|文件资料)(?:这|那)?(?:个|一)?(分类|类别|类|标签页?|页签|选项卡?|的?任务)(里(?:面)?|中|内|下)?[，,]?(帮我|给我|替我)?(.+)$/u.exec(input)
  if (!match) return
  const [,intro,modal,at,label,role,where,help,request] = match
  const fail = {blocked:true} as const
  // Separate the operation from its value before matching the shorter
  // verb 搜索. Never put an assignment verb into the user's search field.
  const listAssignment = /^(?:把|将)?(?:这个|当前)?列表(?:里面?|中|内)?的?(?:搜索词|检索词|关键[词字])/u.exec(request!)
  const assigning = listAssignment ?? /^(?:把|将)?搜索(?:词|关键[词字]|框(?:里|中)?的?(?:内容|文字|字|关键[词字]))/u.exec(request!)
  const operation = assigning
    ? /^(改成|改为|换成|换为|设为|设置为)[，,]?(.+)$/u.exec(request!.slice(assigning[0].length))
    : /^(搜索|搜一搜|搜搜|搜|收|查找|查查|检索|找找|查一下|so)(一?下)?[，,]?(.+)$/iu.exec(request!)
  if (!operation) return assigning || /^(?:搜|收|检索|查查|查找|找找|查一下|so)/iu.test(request!) ? fail : undefined
  const verb = (assigning?.[0] ?? '') + operation[1]!
  const borrowed = /^so$/iu.test(verb)
  if (borrowed && label !== 'MCP') return fail
  const modifier = assigning ? undefined : operation[2]
  const literal = operation.at(-1)!
  if (urgency && (modal || !literal.endsWith(urgency))) return fail
  const tail = urgency ? literal.slice(0,-urgency.length).replace(/[，,]$/u,'') : literal
  const field = label === '文件资料' ? 'library' :
    Object.values<string>(interfaceFields.status).includes(label!) ? 'status' : 'category'
  const go = route?.[1] === '插件中心' ? 'plugin' : route?.[1] === '定时任务' ? 'scheduled' : undefined
  if (route && (!go || (go === 'plugin' ? field !== 'category' : field !== 'status'))) return fail
  const value = Object.entries(interfaceFields[field]).find(([,v]) => v === label)?.[0]
  if (!value || (role!.endsWith('类') && field !== 'category') || (role!.endsWith('任务') && field !== 'status') ||
      (at && !where) || (modal && !at) || (modal && !help && !/帮我|给我|替我/u.test(intro!) && !modifier)) return fail
  const answer = /[，,]?(?:再)?(?:看看有哪些|告诉我有哪些|看看有几条|报一下数量)$/u.exec(tail!)
  const term = answer ? tail!.slice(0,answer.index) : modal ? tail!.replace(/吗[?？]?$/u,'').replace(/[?？]$/u,'') : tail!
  // “到…分类里面” names a list scope. It never asks to launch a
  // separate page or inspect a result. Keep the selector and the literal
  // together, even when the speaker explicitly names the list input.
  const explicit = listAssignment || at==='到' || /^(?:[嘿哎嗯喂]|赶紧|快|马上|立刻)/u.test(intro!)
  if (explicit) {
    if (!at || !where || route || modal || answer || verb==='收' || borrowed ||
        (field==='library' && !/^(?:标签页?|页签|选项卡?)$/u.test(role!)) ||
        (field==='category' && !/^(?:分?类|类别|标签页?|页签|选项卡?)$/u.test(role!)) ||
        (field==='status' && !role!.endsWith('任务')) ||
        !replacementTerm(term) || deferredQuery.test(term) ||
        /有几|是否|怎么|哪些|能不能|运行|文件名|的状态|的(?:用法|价格|权限|位置|费用)|是什么|有多|装了没/u.test(term)) return fail
  }
  if ((answer && (modal || field==='library')) || !validTabTerm(term)) return fail
  const change={field,value} as InterfaceChange
  const report: Sequence['report'] = answer ? (answer[0].endsWith('哪些') ? 'names' : 'count') : undefined
  const alias = verb==='收'||borrowed
  const key = explicit ? input.replace(/[，,]/gu,'')
    : [route?.[0].replace(/[，,]/gu,''),intro,at,label,role,where,help,alias?'搜':verb,modifier,term,report].join('|')
  return {blocked:false,key,alias,change,query:term,report,go} as const
}

const politeWords = (s: string) => s.replace(/[ ，,]/gu,'').replace(/[?？。！!]$/u,'')
function politeSwitch(raw: string) {
  const pick=politeTab.test(raw)
  if (raw.length > 90 || /[\r\n]/u.test(raw) || (!pick&&!courtesy.test(raw))) return
  const text = raw.replace(pick?politeTab:courtesy, '').replace(/[?？。！!]$/u, '')
  const marker = search.exec(text)
  if (!marker) return
  const prefix = text.slice(0,marker.index).replace(/ /gu,'')
  const parts = clauses(text)
  if (!parts || parts.report || !clearPoliteQuery(parts.query)) return
  // Page changes need a complete named destination and public selector.
  // Matching the field alone could otherwise turn a same-page request
  // into a navigation. Do not repair the label or search literal here.
  const page = pageFilter(prefix)
  if (page?.go && parts.prefix === prefix) return { ...page, query: parts.query }
  if (pick ? parts.spokenPrefix!==prefix : !sameListSwitch.test(prefix)) return
  const target = selection(pick?prefix:parts.prefix)
  if (target && !target.go) return { ...target, query: parts.query }
}

// A named, on-screen tab followed by one ordinary search. The entire
// nonliteral prefix must agree, including the verb and connector. Use
// this only to request a third reading, never to construct a command.
export function namedTabSearch(raw: string) {
  if (raw.length > 80 || !/搜|查找|查一下/u.test(raw) || /[?？\r\n]/u.test(raw)) return
  const words = raw.replace(/ /gu, '').replace(/mcp/giu,'MCP')
  const match = /^(.{2,32}?(?:页签|标签页?|选项卡|按钮|分类))[，,]?(然后|接着|再)?[，,]?((?:帮我|给我|请你?)?(?:搜|查找|查一下).+)$/u.exec(words)
  if (!match) return
  const control = match[1]!
  const tab = controlIntent(control)
  if (!tab || !('names' in tab) || tab.area || tab.names.length !== 1 ||
      !/^(?:status|category)\./u.test(tab.names[0]!)) return
  return {control, name: tab.names[0]!, connector: match[2], search: match[3]!}
}

export function disputedTabSearch(device: string, hosted: string) {
  const a = namedTabSearch(device), b = namedTabSearch(hosted)
  if (!a || !b || a.control !== b.control || a.connector !== b.connector) return
  let terms = disputedListSearch(a.search,b.search)
  // A bare 查一下 could be an information request. Only consider it
  // after the same named tab and connector, then reparse both complete
  // commands and require a third hearing of one of them at dispatch.
  if (!terms && a.search.includes('查一下') && b.search.includes('查一下')) {
    const x = listLookup(a.search), y = listLookup(b.search)
    const literal = /^(?!.*(?:的|几个|几条|何时|价格|位置|权限|时间|结果|账[户号]|用法|费用))\p{Script=Han}{2,12}$/u
    if (x?.verb === '查一下' && y?.verb === x.verb && x.prefix === y.prefix &&
        literal.test(x.term) && literal.test(y.term)) terms = {device:x.term, hosted:y.term}
  }
  if (!terms || !LiteralQuestion.literals(terms.device,terms.hosted)) return
  try {
    const plan = choiceSequence(hosted,device)
    if (plan && !plan.go && !plan.report && a.name === plan.change.field + '.' + plan.change.value &&
        plan.query === terms.hosted && plan.alternative === terms.device)
      return {...terms, control: a.control}
  } catch {
    // Leave the original disagreement to the ordinary planner.
  }
}

// A public application name is sometimes the entire search keyword.
// It can only occupy the last slot of an explicit in-list lookup after
// an independently resolvable filter. It cannot identify a destination.
export function listNoun(raw: string) {
  if (raw.length > 120 || /[\r\n?？]/u.test(raw)) return false
  const text = raw.trim().replace(/[。！!]$/u,'')
  const marker = search.exec(text)
  if (!marker || !/在(?:这个|当前)?列表[里中内](?:搜(?:索|一搜)?|检索|查找)一下[，,、]?$/u.test(marker[0])) return false
  const noun = text.slice(marker.index + marker[0].length)
  return /^(?:网页|网站|网址|邮件|微信|飞书|钉钉|访达)就[好行]了?$/u.test(noun) &&
    !!assignedTab(text.slice(0,marker.index))
}

// An assigned filter can be followed by a conversational list lookup.
// Only shorten a full spoken ending on both complete readings of that
// request, never a dictated field, a quote or a counted literal.
function closedLookup(text: string, query?: string) {
  if (!query || text.length > 160 || /[\r\n?？]/u.test(text)) return
  const plain = text.trim().replace(/[。！!]$/u,'')
  const marker = search.exec(plain)
  if (!marker || !/列表[里中内](?:搜(?:索|一搜)?|检索|查找|找)一下[，,、]?$/u.test(marker[0]) ||
      plain.slice(marker.index + marker[0].length) !== query ||
      !assignedTab(plain.slice(0,marker.index))) return
  const hit = /^([\p{Script=Han}]{2,20}?)(就行了?|就好了?)$/u.exec(query)
  if (!hit || !validTabTerm(hit[1]!) || /逐字|原样|这个词|这组词|就好|就行|这[几一二两三四五六七八九十\d]+个?字/u.test(hit[1]!)) return
  return hit[1]
}

// A sound-alike is not itself a search verb. Accept it only in the
// same verb slot as a fully parsed page + selector + Chinese lookup.
// No repair inside a keyword, across clauses or between two aliases.
function sameLookupVerb(heard: string, other: string, query?: string) {
  if(!query || !/^[a-zA-Z0-9\p{Script=Han}_-]{1,35}$/u.test(query)) return false
  const prefix=(raw:string,verb:string)=>{
    const value=raw.trim().replace(/[。！!]$/u,'')
    const ending=verb+query
    if(/[\r\n?？]/u.test(raw)||!value.endsWith(ending))return
    return value.slice(0,-ending.length).replace(/[，, ]/gu,'')
  }
  const head=prefix(heard,'搜')
  if(!head)return false
  if(/(?:分类|类别|任务|里|中|内)$/u.test(head) && prefix(other,'so')===head)return true
  // A single 收 can only witness a literal 搜 after a fully named
  // status. Never infer a search from 收起 or change a query spelling.
  return !/^起/u.test(query)&&/(?:状态)(?:设[成为]|改[成为]|调到)已(?:开启|完成|暂停)再$/u.test(head)&&
    prefix(other,'收')===head
}

// Undefined means the ordinary planner owns this phrase. Once either
// transcript describes a sequence, never drop back to a partial plan.
export function choiceSequence(text: string, local?: string): Sequence | undefined {
  // A named input reset belongs to the current list. Never take its
  // object as a page destination or a new search literal.
  if (clearFilteredInput(text) || local && clearFilteredInput(local)) return
  const lookup=searchThenFilter(text),peerLookup=local?searchThenFilter(local):undefined
  if(lookup!==undefined||peerLookup!==undefined){
    if(!lookup||!peerLookup||!lookup.boundary&&!peerLookup.boundary||lookup.go!==peerLookup.go||
       lookup.change.field!==peerLookup.change.field||lookup.change.value!==peerLookup.change.value||lookup.query!==peerLookup.query)
      throw Error('没有同时确认搜索词和后面的列表筛选条件，未操作')
    return {go:lookup.go,change:lookup.change,query:lookup.query}
  }
  const urgent=immediateLookup(text),secondUrgent=local?immediateLookup(local):undefined
  if(urgent!==undefined || secondUrgent!==undefined){
    if(!urgent||!secondUrgent||!urgent.pause&&!secondUrgent.pause||urgent.suffix!==secondUrgent.suffix||
       urgent.route.go!==secondUrgent.route.go||urgent.route.change.field!==secondUrgent.route.change.field||
       urgent.route.change.value!==secondUrgent.route.change.value||urgent.route.query!==secondUrgent.route.query)
      throw Error('没有确认搜索词的结束位置和时间要求，未操作')
    return urgent.route
  }
  const filtered=filteredTaskPhrase(text),pairedFilter=local?filteredTaskPhrase(local):undefined
  if(filtered||pairedFilter){
    if(!filtered?.route||!pairedFilter?.route||(!filtered.exact&&!pairedFilter.exact)||
       filtered.key!==pairedFilter.key||filtered.route.query!==pairedFilter.route.query)
      throw Error('没有同时确认任务状态和完整搜索词，未操作')
    return filtered.route
  }
  const route=destinationQuery(text), secondRoute=local ? destinationQuery(local) : undefined
  // Only one recognizer can substitute 再 for 在 at the start of a named
  // location. Require a complete, independently valid 在 reading and
  // the very same filter, command and literal after the preposition.
  if(local&&!!route!==!!secondRoute){
    const canonical=route?text:local,other=route?local:text
    const place=/^((?:请你?|麻烦你?|帮我|给我|替我){0,3})在(?=(?:插件中心|定时任务|计划任务|任务中心)(?:的|里|中|内)(?:任务)?(?:分类|类别|状态|类型))/u
    const match=route||secondRoute
    const head=(raw:string)=>{
      const phrase=raw.trim().replace(/[。！!]$/u,'')
      if(match?.query&&phrase.endsWith(match.query))return phrase.slice(0,-match.query.length).replace(/[，,]/gu,'')
    }
    const left=head(canonical),right=head(other)
    if(match&&left&&right){
      if(place.test(left)&&left.replace(place,'$1再')===right)return match
      // 再搜 and 再在列表里搜 may both start with 在 in one reading.
      // Match only the connector. The complete query is already excluded
      // above and must be a literal suffix of both utterances.
      const join=/再(?=(?:在(?:当前|这个)?列表(?:里面?|中|内))?(?:搜(?:索|一搜)?|检索|查找)(?:一下)?$)/u
      if(join.test(left)&&left.replace(join,'在')===right)return match
    }
  }
  if (route && local && secondRoute===undefined && sameLookupVerb(text,local,route.query)) return route
  if (secondRoute && local && route===undefined && sameLookupVerb(local,text,secondRoute.query)) return secondRoute
  if (route !== undefined || secondRoute !== undefined) {
    if (!route || !secondRoute || route.go !== secondRoute.go || route.change.field !== secondRoute.change.field ||
        route.change.value !== secondRoute.change.value || route.query !== secondRoute.query)
      throw Error('没有同时确认目标页面、筛选条件和搜索词，未操作')
    return route
  }
  const list=taskListView(text),otherList=local?taskListView(local):undefined
  if (list||otherList) {
    if (!list||!otherList||list.key!==otherList.key||(!list.exact&&!otherList.exact))
      throw Error('没有同时确认任务列表和筛选条件，未切换')
    return tabSelection(list.page,list.label)??undefined
  }
  const tasks = taskLookup(text), peer = local ? taskLookup(local) : undefined
  if (tasks !== undefined || peer !== undefined) {
    if (!tasks || !peer || tasks.status !== peer.status || tasks.query !== peer.query)
      throw Error('没有确认同一任务状态和搜索词，已保留当前列表')
    return {change:{field:'status',value:tasks.status},query:tasks.query}
  }
  const tab = namedPageTab(text), other = local === undefined ? tab : namedPageTab(local)
  if (tab !== undefined || other !== undefined) {
    // The exact fast-path grammar also owns ordinary page + click
    // phrases. Preserve the two-final check for one page homophone
    // without accepting a mismatched page/slot or changing a verb.
    if (local && (tab === undefined || other === undefined)) {
      const exact = tab ?? other
      const pair = tab ? corroboratedPage(text, local) : other ? corroboratedPage(local, text) : undefined
      if (exact && pair && exact.go === pair.go && exact.change.field === pair.change.field &&
          exact.change.value === pair.change.value) return exact
    }
    if (!tab || !other || tab.go !== other.go || tab.change.field !== other.change.field ||
        tab.change.value !== other.change.value)
      throw Error('没有听清同一页面和标签，未切换')
    return tab
  }
  // An unresolved destination is not permission to click a same-name
  // control on the current page. Reject before generic label matching.
  if ([text,local].some(s => s && s.length <= 120 && unknownPair.test(s.replace(/ /gu,''))))
    throw Error('没有确认目标页面和选项，未操作')
  // A trailing urgency word could belong to a search term. Require a
  // separate clause in at least one reading and an identical spoken tail
  // in the other. Never shorten a literal on the basis of its spelling.
  const hurry = /[，,](马上|立刻|赶紧|快点|现在就搜|现在就查)[。!！]?$/u
  const cue = hurry.exec(text)?.[1] ?? (local ? hurry.exec(local)?.[1] : undefined)
  const inside = searchWithin(text,cue)
  const witness = local ? searchWithin(local,cue) : undefined
  if (inside || witness) {
    if (!inside || !witness || inside.blocked || witness.blocked || inside.key !== witness.key ||
        (inside.alias && witness.alias && !(inside.alias==='reprise' && witness.alias==='reprise')))
      throw Error('没有确认要搜索的分类和原词，已保留当前列表')
    return {change:inside.change,query:inside.query,report:inside.report,go:inside.go}
  }
  const rail = leftShortcut(text)
  const otherRail = local === undefined ? rail : leftShortcut(local)
  if (rail || otherRail) {
    if (!rail || !otherRail || rail.page !== otherRail.page || rail.polite !== otherRail.polite)
      throw Error('没有听到一致的左侧入口，未切换页面')
    const direction = '打开' + rail.page + '，再'
    const a = clauses(direction + rail.tail)
    const b = clauses(direction + otherRail.tail)
    const target = a && selection(a.prefix)
    const other = b && selection(b.prefix)
    if (rail.polite && (!local || (/[?？]$/u.test(text) && /[?？]$/u.test(local)) ||
        a?.report || !clearPoliteQuery(a?.query)))
      throw Error('没有确认完整的左侧入口、选项和搜索内容，未操作')
    if (!a || !b || !target?.go || !other || other.go !== target.go || target.change.field !== other.change.field ||
        target.change.value !== other.change.value || a.query !== b.query || a.report !== b.report ||
        (target.go === 'knowledge' && (a.query || a.report)) ||
        (a.owner && a.owner !== target.change.field) || (b.owner && b.owner !== target.change.field))
      throw Error('没有确认左侧入口中的选项和后续操作，未切换页面')
    return { ...target, rail: true, query: a.query, report: a.report }
  }
  const first = sequenceCandidate(text)
  const second = local === undefined ? first : sequenceCandidate(local)
  if (!first && !second) return
  const politeChoice=politeTab.test(text)||(local&&politeTab.test(local))
  if (politeChoice || courtesy.test(text) || (local && courtesy.test(local))) {
    const a = politeSwitch(text), b = local && politeSwitch(local)
    if (!a || !b || !local || (/[?？]$/u.test(text) && /[?？]$/u.test(local)) ||
        a.go !== b.go || ((a.go || politeChoice) && politeWords(text) !== politeWords(local)) ||
        a.change.field !== b.change.field || a.change.value !== b.change.value || a.query !== b.query)
      throw Error('没有听清要切换的选项和搜索内容，未操作')
    return a
  }
  if (first !== second && local) {
    const match = first ? corroboratedPage(text,local) : corroboratedPage(local,text)
    if (match) return match
  }
  const a = fieldClauses(text, local)
  const b = local === undefined || local === text ? a : fieldClauses(local, text)
  const short = closedLookup(text, a?.query)
  const secondShort = local && closedLookup(local, b?.query)
  if (short || secondShort) {
    if (!short || short !== secondShort || !a || !b || a.query !== b.query || a.report || b.report)
      throw Error('没有确认完整的筛选条件和搜索词，未改动列表')
    a.query = b.query = short
  }
  if (!a || !b || a.report !== b.report || (a.query !== b.query &&
      (!a.query || !b.query || !LiteralQuestion.literals(a.query, b.query))))
    throw Error('没有确认相同的选项、搜索词和回读要求，未操作')
  if (first !== second) {
    // Only the public controls can lose a comma. Never merge the literal
    // itself, add a missing verb or combine this with another correction.
    const known = first ? a : b, other = first ? b : a
    // A split inside the page name can make only one parser turn 选中
    // into 点击. Compare what was said before either verb was mapped.
    if (!selection(known.prefix)?.go || a.query !== b.query || a.owner !== b.owner ||
        known.spokenPrefix.replace(/[，,]/gu,'') !== other.spokenPrefix.replace(/[，,]/gu,''))
      throw Error('未核实相同的页面、选项和搜索条件，未操作')
    other.prefix = known.prefix
  }
  const left = selection(a.prefix), right = a.prefix === b.prefix ? left : selection(b.prefix)
  const agreed = left && right && left.go === right.go && left.change.field === right.change.field &&
    left.change.value === right.change.value
  const click = left && !right && sameClick(a.prefix,b.prefix) ? left :
    right && !left && sameClick(b.prefix,a.prefix) ? right : undefined
  const repaired = !agreed && !click && pairedControl(a.prefix, b.prefix)
  const result = agreed ? left : repaired ? selection(repaired) : click
  if (!result || (!result.go && !a.query && !a.report) || (result.go === 'knowledge' && (a.query || a.report)) ||
      (a.owner && a.owner !== result.change.field) || (b.owner && b.owner !== result.change.field))
    throw Error('没有确认目标页面中的选项和后续操作，未切换页面')
  return { ...result, query: a.query, alternative: a.query !== b.query ? b.query : undefined, report: a.report }
}
