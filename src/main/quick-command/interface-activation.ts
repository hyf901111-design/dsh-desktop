import { pointingClick } from './spoken-pointing'
import { guideAreas, guideNames, type ControlLookup, type GuideArea, type GuideName, type GuideSlot } from '../../shared/command-guide'
import { interfaceFields, type InterfaceChange, type InterfaceProbe } from '../../shared/command-interface'
import { clientCommands } from '../../shared/command-navigation'
import { navigationPrefix } from '../../shared/spoken-navigation'
import { sameLabel, syllables } from './interface-sounds'
import { literalFilter, taskStatusLabel, selectorSpeech, taskFilterPrefix, typeMenuPrefix } from './interface-form'
import type { InterfaceNavigation } from './interface-intent'
import type { InterfaceCommand } from './interface-native'

const areas: [GuideArea, RegExp][] = [
  ['rail', /^(?:左侧边?栏|左边栏|侧边栏|左侧|左边)/u],
  ['right', /^(?:右侧屏|右侧栏|右侧|右边)/u],
  ['center', /^(?:中间工作区|中间|中央)/u],
  ['home', /^(?:工作首页|首页|主页)/u],
  ['dialog', /^(?:弹窗|对话框)/u],
]
const labels = new Map<string, GuideName[]>()
const choiceFields = { scheduled: 'status', plugin: 'category', knowledge: 'library' } as const
const choiceLabels = new Map<GuideName, string>()
const choiceIntro = /^(?:(?:好[的了]?|嗯|那|现在|接下来|然后|接着|再|先|就|请你?|麻烦你?|劳驾|替我|帮我|给我|顺手|帮忙|你|在客户端|客户端),?){0,6}/u
function add(label: string, name: GuideName) {
  const key = label.replace(/\s/gu,'').toLowerCase()
  labels.set(key, [...new Set([...(labels.get(key) ?? []), name])])
}
for (const name of Object.keys(guideNames) as GuideName[]) add(guideNames[name], name)
for (const field of Object.values(choiceFields)) {
  for (const [value, label] of Object.entries(interfaceFields[field])) {
    const name = (field + '.' + value) as GuideName
    add(label, name)
    choiceLabels.set(name, label)
  }
}
for (const name of ['tab.files', 'tab.work', 'tab.knowledge'] as const) add(guideNames[name].slice(0,-2), name)
add('首页', 'home')
add('会话搜索', 'search')

// A location is part of the request. An app name in the rail must never
// fall through to the panel toggle, a document editor or a global shortcut.
const railPages = ['home','note','presentation','spreadsheet','research','image-factory','knowledge',
  'plugin','scheduled','messaging'] as const satisfies readonly GuideName[]
const railLabels = new Map<string, GuideName>(railPages.map(name => [guideNames[name], name]))
for (const [label, name] of [
  ['首页','home'], ['工作首页','home'], ['演示文稿','presentation'], ['电子表格','spreadsheet'],
  ['图像工厂','image-factory'], ['计划任务','scheduled'],
] as const) railLabels.set(label,name)

export function railDestination(raw: string): GuideName | undefined {
  const polite = politeChoice(raw)
  if (polite) return polite.area === 'rail' ? polite.names[0] : undefined
  return namedRail(raw)
}

function namedRail(raw: string): GuideName | undefined {
  if (raw.length > 52 || /[\r\n?？]/u.test(raw)) return
  const text = raw.normalize('NFKC').replace(/\s/gu,'').replace(choiceIntro,'')
  const hit = /^(?:打开|点开|切换?到|点击|轻点|点按|点)(?:一下|下)?,?左(?:侧边?栏|边栏|侧|边)(?:上|里)?的?([\p{Script=Han}]{2,10}?)(?:的?(?:入口|按钮|图标))?(?:吧|谢谢)?[。!.]?$/u.exec(text)
  if (hit) return railLabels.get(hit[1]!)
}

const pointer = /^(?:(?:我|我的)?(?:鼠标|光标|指针)(?:现在|正好|目前|正在|正)?(?:指[着向到]?|停[着在]|悬停在|下面|底下|所在)的?(?:这|那)?(?:一?个)?|(?:这|那)个(?:我|我的)?鼠标指着的)$/u
const marked = /^(?:(?:刚才你?|刚刚你?|你刚才|你刚刚|之前你?|方才你?)(?:给我|帮我)?(?:圈|标|指|高亮)(?:出|出来|起来|过|了|着)?的?(?:这|那)?(?:一?个)?|它|刚才那个|上一个标记)$/u

// In a named row of tabs, “叫…的” and “那个” locate one public
// option. Leave preferences such as “我想选…” with the list planner
// so that a follow-up search and its earlier constraints stay together.
function locatedSelection(rest: string) {
  const body = rest.replace(/(?:吧|呗)?(?:,?现在就做)?$/u,'')
  const ask = /^(?:点[击按]?|选[择中]?)(?:一下)?([\p{Script=Han}a-z]{2,4}?)(?:吧|呗)?,?你?(?:帮我|给我|替我)(?:点|按|切换?|选)一下$/u.exec(body)
  if (ask) return ask[1]
  const direct = /^(?:现在|马上|赶紧|直接|立刻)?(?:给|帮我|给我|替我)?(?:点[击按开]?|选[择中]?)(?:一下)?(?:[这那]个)?([\p{Script=Han}a-z]{2,4})$/u.exec(body)
  if (direct) return direct[1]
  const command = /^(.+?)(?:,?(?:给我|帮我|替我|给))?(?:点开来?|点一下|点选中?|选中|选上)$/u.exec(body)
  if (!command) return
  const object = command[1]!.replace(/^(?:把|将)/u,'').replace(/^[这那]个/u,'').replace(/[这那]个$/u,'')
  const named = /^(?:名?叫)([\p{Script=Han}a-z]{2,4})的$/u.exec(object)
  return named?.[1] ?? object
}

// A speaker may name the selector before naming a choice. Bind the
// complete request to its fixed center control. An explicit owner is
// a constraint on the current view, never a request to navigate there.
const ownerFields = new Map([['知识库','library'], ['插件中心','category'], ['定时任务','status']])
const selectorHead = /^(?:把|将|在|从)?(?:(知识库|插件中心|定时任务)(?:里面?|中)?的?)?(标签页?|选项卡|页签|分类|类别)(里面?|中|[这那](?:里|儿|块儿?|一?排))?,?(?:帮我|给我|就)?(?:直接)?/u
function selectorFirst(text: string, preview = false) {
  if (text.length > 54 || !/标签|选项卡|页签|分类|类别/u.test(text)) return
  const body = text.replace(/^(?:(?:来|嘿助手|请(?:助手|搭档)|助手|嘿|哎|诶|请你?|劳驾|麻烦你?|[你您](?=赶紧|快|立刻|马上)|帮我|给我|替我|先|再|现在|马上|赶紧|快点?|立刻|直接)[,!]?){0,4}/u,'')
  // An affirmative lead is only meaningful before a complete selector
  // assignment. Do not strip it from arbitrary clicks or row actions.
  const statement = body.replace(/^对,?(?=[把将])/u,'')
  const head = selectorHead.exec(statement)
  if (!head) return
  const category = head[2] === '分类' || head[2] === '类别'
  // Keep ordinary category assignments with the form planner, which
  // also handles combinations with an existing search or a readback.
  if (category && !head[3]) {
    // An explicit owner can replace 里 for a complete point/select
    // command. Never let it switch pages, start a preview or swallow
    // the remaining words of a filter assignment.
    if (preview || head[1] !== '插件中心') return
    const click = /^(?:给我|帮我|替我)?(?:点[击开]?|选[中择]?)(?:一下)?([\p{Script=Han}a-z]{2,4})(?:吧|呗|啊|哈)?$/u.exec(statement.slice(head[0].length))
    if (!click) return
    return [...choiceLabels].find(([id,title]) => id.startsWith('category.') && title.toLowerCase() === click[1])?.[0]
  }
  const rest = statement.slice(head[0].length).replace(/(?:吧|呗|啊|哈)?(?:,?就[这那]一个)?$/u,'')
  const label = /^(?:点击|点开|点|选择|选中|选|挑选?|切换?到|换[成到]|改[成为]|调到)(?:一下|下)?(?:[这那]个)?([\p{Script=Han}a-z]{2,4})$/u.exec(rest)?.[1]
    ?? /^(?:把|将)?(?:[这那]个)?([\p{Script=Han}a-z]{2,4}?)(?:[这那](?:一?项|一个|个选项))?(?:点开|打开|选中|点一下)$/u.exec(rest)?.[1]
    ?? (head[3] ? /^(?:叫|名叫)([\p{Script=Han}a-z]{2,4})的[这那]个(?:点选中?|选中|点开|点一下)$/u.exec(rest)?.[1] : undefined)
    // A deictic noun after a category may end in “这一类”. Require
    // the complete action and a closed category name, never a readback.
    ?? (category && head[3] ? /^(?:我(?:想要?|要)(?:看看?|看一?下)|切换?到|选[择中]?|点[击开]?)([\p{Script=Han}a-z]{2,4}?)[这那]一?(?:类|分类|类别)$/u.exec(rest)?.[1] : undefined)
  // A short label plus 给 or 那个 can itself fit the length of a
  // label. Compare both parses against the closed set and reject
  // conflicting choices. Only the older prefix form may start a stream.
  const located = head[3] && !preview ? locatedSelection(rest) : undefined
  if (!label && !located) return
  const field = head[1] && ownerFields.get(head[1])
  const matches = [...choiceLabels].filter(([name, title]) =>
    (!category || name.startsWith('category.')) && (!field || name.startsWith(field + '.')) &&
    (preview ? !!label && title.toLowerCase().startsWith(label) : title.toLowerCase() === label || title.toLowerCase() === located))
  if (matches.length === 1) return matches[0]![0]
}

// A role and one exact label may flank the imperative in either order.
// Do not extract a verb from an arbitrary sentence: a row, a side tab,
// an additional operation or a past-tense report invalidates the match.
function namedOption(text: string): ControlLookup | undefined {
  if (text.length>60 || !/标签|选项卡|页签|分类|类别|状态/u.test(text)) return
  const subject=text.replace(/^来吧,?(?=(?:点|选))/u,'').replace(choiceIntro,'').replace(/^(?:[哎嘿],?)?(?:你,?)?(?:(?:赶紧|立刻|快点?|请你?|帮我|给我|替我|现在就?),?){0,3}/u,'')
    .replace(/,?(?:就行|就好|吧|呗|呀|哈|啊)$/u,'')
  const first=/^(?:我,?)?(?:点(?:击|按)?|选[择中]?)(?:一下|下)?,?(?:[这那]个)?(标签页?|选项卡|页签|分类|类别|(?:任务)?状态)(?:里面?|中|内)?的?,?(?:[这那]个)?([\p{Script=Han}a-z]{2,4})$/u.exec(subject)
  const field=/^我?[把将在从]?(标签页?|选项卡|页签|分类|类别|(?:任务)?状态)(?:里面?|之中|中|内|这儿|这里)?的?,?(?:给我|帮我)?/u.exec(subject)
  const rest=field&&subject.slice(field[0].length)
  const tail=rest&&(/^(?:[这那]个)?([\p{Script=Han}a-z]{2,4}?)(?:[这那]个)?,?(?:给我|帮我)?(?:选上|选中|给选了|点一下|点开)$/u.exec(rest)?.[1]??/^(?:点(?:击|按)?|选[择中]?)(?:一下|下)?,?(?:[这那]个)?([\p{Script=Han}a-z]{2,4})$/u.exec(rest)?.[1])
  // A role added after a pause still qualifies this one exact option.
  // Require an explicit selection and a complete location, never a row.
  const after = /^(?:我要|我)?(?:选[择中]?|挑选?|点选)(?:一下|下)?(?:[这那]个)?([\p{Script=Han}a-z]{2,4}),?(标签页?|选项卡|页签|分类|类别|(?:任务)?状态)(?:里面?|中|内|[这那][里儿])的(?:[这那]个)?$/u.exec(subject)
  const change=/^(?:插件中心这(?:边|里|儿),?)?(分类|类别)(?:就)?选[择中]?([\p{Script=Han}a-z]{2,4}?),?(?:帮我|给我|替我)?切换?(?:一下|下)$/u.exec(subject)
  const named=/^(?:把|将)([\p{Script=Han}a-z]{2,4}?)(?:[那这]一?个?)?(分类|类别|标签页?|页签|选项卡|状态),?(?:给我|帮我|给)?(?:选上|点开|选中|点一下)$/u.exec(subject)
    // Without 把/将 require an explicit addressee and a tab role.
    // A bare title can also refer to a row or a report.
    ?? /^([\p{Script=Han}a-z]{2,4}?)(?:[那这]一?个)?(标签页?|页签|选项卡),?[你您]?(?:帮我|给我|替我)(?:选上|点开|选中|点一下)$/u.exec(subject)
  // Selection by a named field belongs to the filter plan. Let it
  // compare both readings and preserve the other active filters.
  if(named&&literalFilter(subject)!==undefined)return
  const label=first?.[2]??tail??after?.[1]??change?.[2]??named?.[1]
  const role=first?.[1]??field?.[1]??after?.[2]??change?.[1]??named?.[2]
  if(!role||!label)return
  const name=/^(?:分类|类别)$/u.test(role)?'category':role.endsWith('状态')?'status':undefined
  const options=[...choiceLabels].filter(([id,title])=>
    (!name||id.startsWith(name+'.'))&&title.toLowerCase()===label)
  if(options.length===1)return {names:[options[0]![0]],area:'center'}
}

// “选” is not a general synonym for a click. It can select only a
// fixed, visible list option, never a row, a pointer or an action button.
function spokenChoice(text: string): ControlLookup | undefined {
  const selector = selectorSpeech(text)
  const choice = selectorFirst(selector)
  if (choice) return { names: [choice], area: 'center' }
  // This lead-in is valid only before the action on a closed tab name.
  // It must not grant access to a row, pointer or generic button.
  const body = text.replace(/^来吧,?(?=(?:切换?到|点|选))/u,'').replace(choiceIntro, '')
  const direct=namedOption(selector)
  if(direct)return direct
  // “这里” qualifies the current surface. Do not navigate to another
  // page (and reset its search) in order to satisfy this instruction.
  const here = /^(?:在)?插件中心(?:这里|这儿|这边|里面|里),?(?:请你?|给我|替我|帮我)?(?:显示|切换?到|选中|选择|选|换到)(插件|应用|技能|mcp)(?:[这那]一?个?)?(?:分类|类别|类|标签页?|页签)(?:吧|呗)?(?:,?(?:马上|赶紧|现在就|立刻)切换?)?$/u.exec(body)
  if (here) {
    const key = [...choiceLabels].find(([id,name]) => id.startsWith('category.') && name.toLowerCase() === here[1])?.[0]
    if (key) return { names: [key], area: 'center' }
  }
  // “全部类型” is a different field, and clearing all filters would
  // also discard a search term. Only the status tab bears this label.
  if (/^切换?[到回]全部$/u.test(body)) return { names: ['status.all'], area: 'center' }
  // A request to show a tab must end at its contents. Facts about
  // the items in it (count, availability, permissions) remain reads.
  const browse = /^(?:我想要?|我要|让我)?(?:看一?下|看看|瞧瞧|瞧一?下|看)(插件|应用|技能|mcp|文件资料|经验记忆)([这那]?(?:一?个|一)?(?:分类|类别|页签|标签页?|选项卡|栏))(?:里(?:面)?|下(?:面)?|中)?(?:的?(内容|列表|东西|项目|条目|工具|插件))?$/u.exec(body.replace(choiceLeadIn,''))
  if (browse) {
    const name = [...choiceLabels].find(([,label]) => label.toLowerCase()===browse[1])?.[0]
    if (!name || (!name.startsWith('category.') &&
        (/(?:分类|类别)$/u.test(browse[2]!) || /^(?:工具|插件)$/u.test(browse[3]??'')))) return
    return {names:[name],area:'center'}
  }
  const match = /^(?:点击|点按|点|选中|选择|选)(?:一下|下)?,?(.+)$/u.exec(body) ??
    /^切换?到,?(.+(?:标签页?|选项卡?|页签|这一栏|那一栏|按钮))$/u.exec(body)
  if (!match) return
  const object = match[1]!
  const label = object.replace(/的?(?:这|那)?(?:一?个|一)?(?:按钮|选项卡?|页签|标签页?|一?栏|分类|类别|类)$/u, '')
  const names = labels.get(label)?.filter(name => choiceLabels.has(name))
  if (names?.length !== 1 || choiceLabels.get(names[0]!)?.toLowerCase() !== label) return
  // A category switch already has its own list plan and tab history.
  if (body.startsWith('切') && names[0]!.startsWith('category.')) return
  if (/(?:分类|类别|类)$/u.test(object) && !names[0]!.startsWith('category.')) return
  return { names }
}

// A decision or request for help is not an instruction. Require an
// explicit selection verb and a role on a fixed list label. The object
// can precede the verb in a 把 clause. Nothing here applies to rows,
// generic buttons, user titles or a switch to another page.
const choiceLeadIn = /^(?:(?:我(?:已经)?(?:想好了|想清楚了|决定了)|麻烦[你您]?一下|劳驾[你您]?一下|你?(?:赶紧|赶快|快点?|马上|立刻|直接)),?){1,2}/u
const tabRole = /^([\p{Script=Han}a-z]{2,4}?)的?(?:[这那](?:一?个|一)?)?(标签页?|选项卡?|页签|栏|分类|类别|类)$/u
function conversationalTab(words:string) {
  const lead = choiceLeadIn.exec(words)
  const body = words.slice(lead?.[0].length ?? 0).replace(choiceIntro,'')
  // A short switch is unambiguous only with an explicit tab role.
  // Leave bare labels and verbs with a second object to other routes.
  const literal = /^(.+?(?:标签页?|选项卡|页签))在吧,?(?:你|请你?)?(?:帮我|给我)?把它(?:选上|选中|点开)(?:吧|呗)?$/u.exec(body)?.[1] ||
    /^切换?(?:一下|下),?(.+?(?:标签页?|选项卡|页签))(?:吧|呗)?$/u.exec(body)?.[1] ||
    (lead && /^(?:点击|点按|点|选中|选择|选)(?:一下|下)?,?(.+?)(?:吧|呗)?$/u.exec(body)?.[1]) ||
    /^(?:把|将)(.+?),?(?:给我|替我|帮我)?(?:点开|点一下|选中|点击|选择)(?:吧|呗)?$/u.exec(body)?.[1]
  const tab = literal && tabRole.exec(literal)
  if (!tab) return
  // A complete filter assignment already belongs to the form, including
  // its search retention, type constraints and handling of conflicts.
  if (literalFilter(words) !== undefined) return
  const option = [...choiceLabels].find(([,label])=>label.toLowerCase()===tab[1])?.[0]
  if (!option || (!option.startsWith('category.') && /^(?:分类|类别|类)$/u.test(tab[2]!))) return
  return option
}

// A recognizer can punctuate a direct request for assistance as a
// question. Only closed list or left rail grammars can consume that punctuation.
// Do not strip a question mark before the generic activation parser.
function politeChoice(raw: string) {
  if (raw.length > 48 || /[\r\n]/u.test(raw)) return
  const words = raw.normalize('NFKC').toLowerCase().replace(/ /gu,'').replace(/[。.!?]$/u,'')
  // A request to take the speaker into a named category is navigation.
  // Never infer a move of a record, a question about its contents, or an
  // activation on a different surface. Both readings keep the full request.
  const destination=/^(?:请你?|麻烦你?)?(?:带我(?:去|到|切到)|(?:给我|帮我|替我)(?:弄到|切到|切换到|转到))(.{2,4}?)(?:这|那)个(?:分类|类别)(?:下面?|里(?:面)?|中|内)(吧|呗)?$/u.exec(words)
  if(destination&&(!/[?？]$/u.test(raw.trim())||destination[2])){
    const name=[...choiceLabels].find(([key,label])=>key.startsWith('category.')&&label.toLowerCase()===destination[1])?.[0]
    if(name)return {words,names:[name],area:'center' as const}
  }
  const directed=/^(.+?(?:标签页?|页签|选项卡)),?[你您](?:给我|帮我|替我)(?:点(?:一下|开)|选中|选择)(?:呗|吧)?$/u.exec(words)
  if (directed) {
    const tab=tabRole.exec(directed[1]!)
    const name=tab&&[...choiceLabels].find(([,label])=>label.toLowerCase()===tab[1])?.[0]
    if(name)return {words:words.replace(/,/gu,''),names:[name],area:'center' as const}
  }
  if (!/[?？]/u.test(raw) && /标签|页签|选项|栏|类/u.test(words)) {
    const name = conversationalTab(words)
    if (name) return {words:words.replace(/,/gu,''), names:[name], area:'center' as const}
  }
  // A courtesy tag needs a second-person request and an explicit
  // selector. Never convert "这个标签行不行" into a click.
  const request = /^((?:你|您)?(?:帮我|给我|替我)(?:把|将).+?),?(?:行不行|好不好|可以吗)$/u.exec(words)
  const named = request && selectorFirst(request[1]!.replace(/^[你您]/u,''))
  if (named) return { words, names:[named], area:'center' as const }
  const start = /^(?:你|您)?(?:能不能|可不可以|能否)(?:帮我|给我|替我)(?=选|点|打开左|轻点左)/u.exec(words)
  if (!start) return
  const action = words.slice(start[0].length)
  const rail = namedRail(action)
  if (rail) return { words, names: [rail], area: 'rail' as const }
  const choice = spokenChoice(action)
  if (choice && 'names' in choice) return {words, names: choice.names, area: 'center' as const}
}

// Only the audio gate may use this hint. A unique visible public
// label or an explicit task field lets recognition start early. Never complete the
// user’s words, bind a handle, or grant permission to the final parser.
export function streamChoicePrefix(raw: string, mode: string, targets: readonly GuideSlot[], followup = false) {
  if (!targets.length || raw.length > 40 || /[\r\n]/u.test(raw)) return false
  const phrase = raw.replace(/ /gu, '')
    .replace(/^(?:你|您)?(?:能不能|可不可以|能否)(?=帮我|替我|给我)/u, '')
    .replace(/^(?:(?:请你?|麻烦你?|劳驾|帮我|给我|替我|先|再|然后|接下来|接着|现在|顺手|帮忙)[，,]?){0,4}/u, '')
  const fragment = navigationPrefix(raw)
  const edge = /^显示(?:一下|下)?([左右])(?:边|侧边?)?$/u.exec(phrase)?.[1] ??
    (fragment && /^[左右底]/u.test(fragment) ? fragment[0] : undefined)
  if (edge) {
    const key = edge === '右' ? 'right' : edge === '底' ? 'bottom' : 'left'
    const area = key === 'left' ? 'rail' : 'right'
    return targets.filter(t => t.area === area && t.name === key).length === 1
  }
  // A directional verb alone is ambiguous. Limit the first syllable
  // shortcut to distinctive built-in destinations on the visible rail.
  const toward = /^(?:切去|转去|跳到)([定计知研图笔]\p{Script=Han}{0,3})$/u.exec(phrase)?.[1] ?? fragment
  if (toward) {
    const names = new Set<GuideName>()
    for (const [label,name] of railLabels) if (label.startsWith(toward)) names.add(name)
    return names.size === 1 && targets.filter(t => t.area === 'rail' && names.has(t.name)).length === 1
  }
  const field = mode === 'scheduled' ? 'status' : mode === 'integrations' ? 'category' :
    mode === 'knowledge' ? 'library' : undefined
  if (!field) return false
  // The next spoken turn can begin with 再 heard as 在. A recent
  // success and a unique center tab permit streaming only. Never
  // rewrite the transcript, infer a first command or match a row.
  if (followup && (field === 'library' || field === 'category')) {
    const step = /^(在|再|现在|然后|接着|接下来)(?:点击|选中|选择)(\p{Script=Han}{1,8})$/u.exec(raw.replace(/ /gu,''))
    if (step) {
      const heard = step[2]!
      if (step[1] === '在' && heard.length < 2) return false
      const match = Object.entries(interfaceFields[field]).filter(([,label]) => label.startsWith(heard) ||
        (heard.startsWith(label) && /^(?:按钮?|标签页?|标|页签?|选项卡?|选)$/u.test(heard.slice(label.length))))
      if (match.length === 1)
        return targets.filter(t => t.area === 'center' && t.name === field+'.'+match[0]![0]).length === 1
    }
  }
  if (field === 'status' && typeMenuPrefix(phrase))
    return targets.filter(t => t.area === 'center' && t.name === 'type').length === 1
  const named = selectorFirst(raw.normalize('NFKC').toLowerCase().replace(/ /gu,''), true)
  if (named) return named.startsWith(field + '.') &&
    targets.filter(t => t.area === 'center' && t.name === named).length === 1
  if (field === 'status' && taskFilterPrefix(phrase))
    return targets.filter(t => t.area === 'center' && t.name === 'status.all').length === 1
  // Keep conversational fillers local to visible option names. They
  // do not qualify a direction, a partial filter or a rail shortcut.
  const option = /^(?:好[的了]?|嗯)/u.test(phrase) ? phrase.replace(/，/gu,',').replace(choiceIntro,'') : phrase
  const match = /^(?:点击|点按|点|按下|选中|选择|选)(?:一下|下)?([\p{Script=Han}]{2,8})$/u.exec(option)
  if (!match) return false
  const heard = match[1]!
  let count = 0
  for (const slot of targets) {
    if (slot.area !== 'center' || !slot.name.startsWith(field + '.')) continue
    const label = choiceLabels.get(slot.name)
    if (!label) continue
    if (label.startsWith(heard) ||
        (heard.startsWith(label) && /^(?:按|标|页|选|选项)$/u.test(heard.slice(label.length)))) count++
  }
  return count === 1
}

// Parse the entire imperative against fixed UI names. No fuzzy matching,
// quoted instructions, row text, coordinate fallbacks or model proposals.
export function controlIntent(raw: string): ControlLookup | undefined {
  const polite = politeChoice(raw)
  if (polite) return { names: polite.names, area: polite.area }
  if (raw.length > 88 || /[\r\n?？]/u.test(raw)) return
  const rail = namedRail(raw)
  if (rail) return { names: [rail], area: 'rail' }
  const input = raw.normalize('NFKC').toLowerCase().replace(/\s/gu,'').replace(/(?:吧|谢谢)?[。!.]?$/u,'')
  if (pointingClick(input)) return { reference: { kind: 'hover' } }
  const choice = spokenChoice(input)
  if (choice) return choice
  const text = input.replace(/^(?:(?:好[的了]?|嗯|那|现在|接下来|再|就|请你?|麻烦你?|帮我|给我|你|在客户端|客户端),?){0,6}/u,'')
  const match = /^(?:点击|点按|按下|按|点)(?:一下|下)?(.+)$/u.exec(text) ??
    /^(?:把|将)?(.+?)(?:点一下|按一下|点下)$/u.exec(text)
  if (!match) return
  const target = match[1]!
  const ref = target.replace(/(?:按钮|控件|图标|入口|选项|页签|标签|开关)$/u,'')
  if (marked.test(ref)) return { reference: { kind: 'highlight' } }
  if (pointer.test(ref)) return { reference: { kind: 'hover' } }

  let body = target
  let area: GuideArea | undefined
  for (const [key, prefix] of areas) {
    const rest = body.replace(prefix,'').replace(/^(?:上|中|里(?:面)?)?的?/u,'')
    if (prefix.test(body) && rest && !/^(?:开关|按钮|入口|图标)$/u.test(rest)) {
      body = rest
      area = key
      break
    }
  }
  const stem = body.replace(/的?(?:这|那)?(?:一个|个)?(?:按钮|控件|图标|入口|选项|页签|标签页?|选项卡)$/u,'')
  let names = labels.get(body) ?? labels.get(stem)
  if (!names) return
  if (/(?:页签|标签页?|选项卡)$/u.test(body))
    names = names.filter(name => /^(?:tab|library|status|category|explore)\./u.test(name))
  // A plain app destination can already open a hidden shortcut. Require
  // additional visual scope to bind that request to a particular copy.
  if (!names.length || (!area && body === stem && !names.some(name => name.includes('.')))) return
  return { names, ...(area ? { area } : {}) }
}

// Validate both halves before changing pages. A click heard after a
// launch belongs to that destination, never to the previous view's rows,
// pointer, or numbered controls. A missing choice must not become a
// successful page-only operation in the more general interface planner.
export function routedChoice(raw: string) {
  if (raw.length > 160 || /[\r\n?？]/u.test(raw)) return
  // A status placed before the page name governs the entire request.
  // Keep the named destination and option in one plan, including when
  // already on that page. A row action or question must not qualify.
  if (raw.length<=60 && raw.includes('定时任务')) {
    const match=/^(已(?:经)?(?:完成|暂停|开启))的定时任务[，,]?(?:请你?|麻烦你?|先|直接)?(?:帮我|给我|替我|带我)?(?:切换?过去|跳过去|转过去)(?:看看|看一下|看下)?[呀吧呗]?[。!！]?$/u.exec(raw.replace(/ /gu,''))
    if(match) {
      const change=taskStatusLabel(match[1]!)
      return change ? {go:'scheduled' as const,change} : null
    }
  }
  if (!/点|按下/u.test(raw)) return
  const parts = /^(.+?)(?:之后|以后|后)?[，,。；;]?(?:然后|接着|并且|再|并)?[，,]?((?:点(?!开)|按下).+)$/u.exec(raw.replace(/\s+/gu,''))
  if (!parts) return
  const steps = clientCommands(parts[1]!, true)
  if (steps?.length !== 1) return
  const go = steps[0]!.target
  if (go !== 'scheduled' && go !== 'plugin' && go !== 'knowledge') return
  const lookup = controlIntent(parts[2]!)
  if (!lookup || !('names' in lookup) || (lookup.area && lookup.area !== 'center')) return null
  const field = choiceFields[go]
  const values = Object.keys(interfaceFields[field]).filter(value => lookup.names.includes((field + '.' + value) as GuideName))
  if (values.length !== 1) return null
  return { go, change: { field, value: values[0] } as InterfaceChange }
}

function choiceIdentity(text: string) {
  const route = routedChoice(text)
  if (route) return { name: (route.change.field + '.' + route.change.value) as GuideName, owner: route.go }
  const one = controlIntent(text)
  if (one && 'names' in one && one.names.length === 1 && choiceLabels.has(one.names[0]!))
    return { name: one.names[0]!, owner: one.area }
}

// With two complete local witnesses and a live tab, tolerate up to
// two alternate characters in the remote preview. With just one local
// and one hosted final, require one substitution and the entire action.
export function librarySpelling(raw: string, limit: 1 | 2 = 2) {
  if (raw.length > 48 || /[\r\n?？]/u.test(raw)) return
  const words = raw.replace(/[ ，,]/gu, '').replace(/[。.]$/u, '')
  const match = /^((?:然后|接着|再|现在|顺手|请你?|帮我|给我|替我|麻烦你?){0,3}(?:切换?到|(?:点|点击|选|选择|选中)(?:一下|下)?))(\p{Script=Han}{4})((?:这个|那个)?(?:按钮|选项卡?|标签页?|页签))$/u.exec(words)
  if (!match) return
  const [, before, name, after] = match
  const id = Object.entries(interfaceFields.library).find(([, label]) => label === name)?.[0]
  const target = id && controlIntent(words)
  if (!target || !('names' in target) || target.names.length !== 1 || target.names[0] !== 'library.' + id) return
  return (remote: string) => {
    if (remote.length !== words.length || !remote.startsWith(before!) || !remote.endsWith(after!)) return false
    const other = remote.slice(before!.length, -after!.length)
    return /^\p{Script=Han}{4}$/u.test(other) && !/[不别停撤删退关改发]/u.test(other) &&
      [...other].filter((ch, i) => ch !== name![i]).length <= limit && sameLabel(name!, other)
  }
}

function oneHomophone(heard: string, label: string) {
  return [...label].filter((ch, j) => ch !== heard[j]).length === 1 && sameLabel(heard, label)
}

// 那一栏 can arrive as three unrelated characters. It is redundant
// only after a literal verb and a complete, independently actionable
// public name on both channels. Keep 哪 as a question in all cases.
function columnRole(literal:string, other:string) {
  if (!/[这那]一栏[。.!！]?$/u.test(literal) || /[\r\n哪?？]/u.test(literal+other)) return
  const compact=(s:string)=>s.replace(/[ ，,]/gu,'').replace(/[。.!！]$/u,'').replace(/mcp/giu,'MCP')
  const a=compact(literal), b=compact(other), head=a.slice(0,-3), role=b.slice(-3)
  if (a===b || !head || b.slice(0,-3)!==head || /别|不|问|停|撤|改|吗|么|呢|谁|再|等/u.test(role) ||
      !sameLabel(role,a.slice(-3))) return
  const base=controlIntent(head), full=controlIntent(a)
  if (!base || !full || !('names' in base) || !('names' in full) || base.area || full.area ||
      base.names.length!==1 || full.names.length!==1 || base.names[0]!==full.names[0]) return
  const label=choiceLabels.get(base.names[0]!)
  if (label && head.endsWith(label)) return literal
}

// Both readings must already give the complete verb and fixed label.
// After an explicit demonstrative, only the redundant role can vary.
// The final syllable may differ in aspiration, e.g. q/j, never in rime.
function repeatedChoiceRole(first: string, second: string) {
  if (!/这个|那个/u.test(first) || !/这个|那个/u.test(second) || /[\r\n?？]/u.test(first+second)) return
  const form = (s: string) => s.replace(/ /gu, '').replace(/[。.!！]$/u,'')
    .replace(/[，,](?=这个|那个)/gu,'').replace(/mcp/giu,'MCP')
  const a = form(first), b = form(second)
  const exact = /^(.+?)(这个|那个)(按钮|页签|标签|选项|选项卡|标签页)$/u.exec(a)
  if (!exact || !b.startsWith(exact[1]! + exact[2]!)) return
  const label = exact[3]!, peer = b.slice(exact[1]!.length + exact[2]!.length)
  if (label === peer || label.length !== peer.length || !/^\p{Script=Han}+$/u.test(peer) ||
      /别|不|停|算|撤|退|关|删|发|取消|再|改|然后|打开|问|吗|呢/u.test(peer)) return
  const stem = controlIntent(exact[1]!), target = controlIntent(a)
  if (!stem || !target || !('names' in stem) || !('names' in target) ||
      stem.area || target.area || stem.names.length !== 1 || target.names.length !== 1 ||
      stem.names[0] !== target.names[0] || !choiceLabels.has(stem.names[0]!)) return
  const sounds = (s: string) => syllables(s).replace(/\.[jq](?=[^.]+$)/u,'.j')
  if (sameLabel(label,peer) || sounds(label) === sounds(peer)) return a
}

// 再/在 and the isolated filler 嗯/N can disagree before an
// imperative. Compare the whole remaining request, not just a noun.
// A bare 在点 or a syllable attached to a name is not sufficient.
function choiceLead(literal: string, heard: string) {
  if (/[\r\n?？]/u.test(literal + heard)) return
  // 在 before the named owner may sound like 载. Require a literal
  // location on one channel and the same whole selector on both.
  // Never repair the owner, tab, action or an additional search term.
  if (heard.includes('载') && literal.includes('在')) {
    const words = (s:string) => s.normalize('NFKC').toLowerCase().replace(/ /gu,'').replace(/[。.!]$/u,'')
    const exact = words(literal), peer = words(heard)
    const at = /在(?=(?:知识库|插件中心|定时任务)的?(?:标签页?|页签|选项卡|分类|类别)(?:里|中))/u
    if (exact !== peer && exact.replace(at,'载') === peer && selectorFirst(exact)) return literal
  }
  if (!/^(?:再|嗯)/u.test(literal)) return
  if (literal[0] === '再' ? !heard.startsWith('在') : !/^n[ ，,]/iu.test(heard)) return
  const strip = (s: string) => s.slice(1).replace(/ /gu,'').replace(/^[，,]/u,'').replace(/[。.!！]$/u,'')
    .replace(/^(切换?到|点击|点按|(?:点|选|选中|选择)一下)[，,]/u,'$1').replace(/mcp/giu,'MCP')
  const body = strip(literal)
  if (body !== strip(heard) || !/^(?:切换?到|点击|点按|(?:点|选|选中|选择)一下).+(?:标签页?|页签|选项卡?|分类|[这那]一栏)$/u.test(body)) return
  const whole = controlIntent(literal), action = controlIntent(body)
  if (!whole || !action || !('names' in whole) || !('names' in action) ||
      whole.names.length !== 1 || action.names.length !== 1 || whole.names[0] !== action.names[0] ||
      whole.area !== action.area || (whole.area && whole.area !== 'center')) return
  const label = choiceLabels.get(whole.names[0]!)
  if (label && body.toLowerCase().includes(label.toLowerCase())) return literal
}

// Require a literal reading of the whole command. Only the connector
// between identical clauses OR one public option can differ, never both.
export function pairedControl(local: string, cloud: string) {
  if (local === cloud || local.length > 160 || cloud.length > 160) return
  if (politeChoice(local) || politeChoice(cloud)) return
  // Hosted punctuation after an imperative particle may differ. Keep
  // this confined to a named selector, with every word present twice.
  if (/[吧呗][?？]$/u.test(cloud) && !/[\r\n?？]/u.test(local)) {
    const words=local.normalize('NFKC').replace(/ /gu,'').replace(/[。.!]$/u,'').toLowerCase()
    if (words===cloud.normalize('NFKC').replace(/ /gu,'').slice(0,-1).toLowerCase() &&
        /(?:点开|选中|点一下)[吧呗]$/u.test(words) && selectorFirst(words)) return local
  }
  const lead = choiceLead(local,cloud) ?? choiceLead(cloud,local)
  if (lead) return lead
  const column = columnRole(local,cloud) ?? columnRole(cloud,local)
  if (column) return column
  // Punctuation inserted inside a spoken page name can split one
  // selector. Require the entire unpunctuated command on one channel.
  // This does not repair a verb, a label or any free-form argument.
  if (/[。.,，]/u.test(local+cloud) && /分类|类别|页签|标签|选项卡/u.test(local) &&
      !/[\r\n?？]/u.test(local+cloud)) {
    const clean = (s:string) => s.normalize('NFKC').toLowerCase().replace(/ /gu,'').replace(/[。!.]$/u,'')
    const a = clean(local), b = clean(cloud)
    const same = (whole:string,other:string) => whole !== other && whole === other.replace(/[。,]/gu,'') &&
      selectorFirst(whole)
    if (same(a,b)) return local
    if (same(b,a)) return cloud
  }
  const role = repeatedChoiceRole(local,cloud) ?? repeatedChoiceRole(cloud,local)
  if (role) return role
  if (/[选切]/u.test(local) && /[选切]/u.test(cloud) && !/[\r\n?？]/u.test(local+cloud)) {
    const plain = (s: string) => s.replace(/[ ，,]/gu, '').replace(/[。.]$/u,'')
    if (plain(local) !== plain(cloud)) {
      if (librarySpelling(local, 1)?.(plain(cloud))) return local
      if (librarySpelling(cloud, 1)?.(plain(local))) return cloud
    }
  }
  if (!/点|按/u.test(local) || !/点|按/u.test(cloud)) return
  const a = choiceIdentity(local), b = choiceIdentity(cloud)
  if (!!a === !!b) return
  const target = (a ?? b)!
  const literal = a ? local : cloud
  const raw = a ? cloud : local
  if (target.owner && Object.hasOwn(choiceFields, target.owner)) {
    const compact = (s: string) => s.replace(/[\s，,。；;！!]+/gu, '')
    const reference = compact(literal), heard = compact(raw)
    const word = /(?:然后|接着|并且|再|并)(?=点|按下)/u.exec(reference)
    if (word) {
      const end = word.index + word[0].length
      if (heard.slice(0, word.index) === reference.slice(0, word.index) && heard.slice(end) === reference.slice(end) &&
          oneHomophone(heard.slice(word.index, end), word[0])) return literal
    }
  }
  const label = choiceLabels.get(target.name)
  if (!label || !/^\p{Script=Han}{3,6}$/u.test(label)) return
  for (let i = 0; i <= raw.length - label.length; i++) {
    const heard = raw.slice(i, i + label.length)
    if (!oneHomophone(heard, label)) continue
    // Re-parse the full second phrase, including its own verb and scope.
    const other = choiceIdentity(raw.slice(0, i) + label + raw.slice(i + label.length))
    if (other?.name === target.name && other.owner === target.owner) return literal
  }
}

export async function activateControl(request: InterfaceCommand, previous: GuideSlot | undefined,
  probe: InterfaceProbe, navigate: (target: InterfaceNavigation, signal: AbortSignal) => Promise<void>,
  signal: AbortSignal, check: () => void) {
  const lookup = controlIntent(request.text)
  const other = request.local === undefined ? lookup : controlIntent(request.local)
  if (request.readOnly || !lookup || JSON.stringify(lookup) !== JSON.stringify(other) ||
      politeChoice(request.text)?.words !== politeChoice(request.local ?? '')?.words)
    throw Error('没有确认同一个控件和点击动作，未操作')
  if ('reference' in lookup) {
    if (lookup.reference.kind === 'highlight') {
      if (!previous) throw Error('没有可继续操作的标记，请重新指定控件')
      lookup.expected = previous
    }
    lookup.reference.heardAt = request.heardAt ?? Date.now()
  }
  const view = await probe({ resolveControl: lookup },signal)
  check()
  if (view.busy || !view.token || !view.matches?.length) throw Error('当前没有找到可操作的对应控件，请说「显示编号」查看')
  for (const slot of view.matches) {
    if (!Object.hasOwn(guideNames, slot.name) || !Object.hasOwn(guideAreas, slot.area) ||
        ('names' in lookup && (!lookup.names.includes(slot.name) || (lookup.area && slot.area !== lookup.area))) ||
        ('reference' in lookup && lookup.expected && (slot.area !== lookup.expected.area || slot.name !== lookup.expected.name)))
      throw Error('控件已变化，请重新指定')
  }
  if (view.matches.length > 1) return '找到 ' + view.matches.length + ' 个对应入口，已编号，请说「点击编号一」或其他编号'
  const slot = view.matches[0]!
  await navigate({ kind: 'visible', token: view.token },signal)
  check()
  return '已操作' + guideAreas[slot.area] + '的「' + guideNames[slot.name] + '」'
}
