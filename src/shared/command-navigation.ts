import { isPanelGame, type FactoryAppId } from './navigation-shortcuts'
import { appTitleKey, homeAppLabels } from './home-app-labels'
import { spokenNavigation } from './spoken-navigation'

// Only whole, final imperatives are eligible. Document titles and search
// terms are data. They never become a selector, command or URL.
const projects = {
  '研究':'research', '看板':'research', '研究看板':'research', '研究工作台':'research',
  '笔记':'note', '表格':'spreadsheet', '电子表格':'spreadsheet',
  '演示':'presentation', '演示文稿':'presentation', '幻灯片':'presentation', 'PPT':'presentation'
} as const
const destinations = {
  ...projects, '浏览器':'browser', '知识库':'knowledge', '插件':'plugin', '插件中心':'plugin',
  '定时任务':'scheduled', '计划任务':'scheduled', '消息':'messaging', '聊天':'messaging',
  '图片工厂':'image-factory', '图像工厂':'image-factory', '图像':'image-factory', '图片':'image-factory',
  '主页':'home', '首页':'home', '工作首页':'home', '工作主页':'home',
  '独眼巨人':'odyssey-cyclops', '独眼巨人游戏':'odyssey-cyclops', '塞壬之歌':'odyssey-sirens', '伊萨卡之战':'odyssey-ithaca'
} as const
export type ProjectApp = typeof projects[keyof typeof projects]
export type CommandDestination = typeof destinations[keyof typeof destinations]
export type ClientList = { list: 'projects' } | { list: 'search'; query?: string }
export type ClientControl =
  | ({ kind: 'catalog' } & ({ names: string[] } | { appId: FactoryAppId }))
  | { kind: 'visible'; token: string }
  | { kind: 'numbers'; value: 'show' | 'hide' | number }
  | { kind: 'sidebar-row'; key: string }
  | { kind: 'blank'; app: ProjectApp | 'current' }
  | ({ kind: 'pick'; position: number } & ClientList)
  | { kind: 'explore'; page: 'quick' | 'apps' | 'recent' | 'wallpapers' | 'usage' | 'close' }
  | { kind: 'settings'; open: boolean }
  | { kind: 'factory'; page: 'manage-apps' | 'app-factory' }
  | { kind: 'panel'; panel: 'left' | 'bottom' | 'right'; open: boolean }
  | { kind: 'order'; recent: boolean }
  | { kind: 'new-session' | 'recent-projects' | 'back-to-welcome' | 'close-search' }
  | { kind: 'project'; app: ProjectApp; title: string }
  | { kind: 'search'; query: string }
  | { kind: 'knowledge'; section: 'memory' | 'files' }
  | { kind: 'plugin'; page: 'market/plugin' | 'skills' | 'mcp' | 'plugins' | 'apps' }
  | { kind: 'tab'; tab: 'work' | 'files' | 'knowledge' }
export type ClientTarget = CommandDestination | ClientControl
type Step = { target: ClientTarget; message: string }

const client = /^(?:(?:E\s*Work\s*)?(?:Odyssey|奥德赛|奥德塞|奥迪赛)(?:\s*客户端)?|E\s*Work(?:\s*客户端)?|当前客户端|客户端|应用内|内置)\s*(?:里面|里边|里|当中|中|内)?的?[，,:：\s]*/iu
const polite = /^(?:(?:请你?|麻烦你?|你帮我|帮我|给我|帮忙|替我|先|再|接着|然后|现在)[，,\s]*)+/u
const verb = /^(?:打开|进入|切换到|切到|启动|回到|返回到?|转到|显示|查看|前往|去|点开|点击|点一下)(?:一下)?\s*/u
const forbidden = /[\r\n?？]|^(?:不|别|如果|假如|比如|他说|她说|刚才|听说|我说|能否|你能)|(?:吗|呢|了没|好不好|行不行|是不是|怎么样|怎么办)[呀啊吧]?[。！!]?$/u

// Accept the client name before or after the verb. A bare destination is
// eligible only when the calling window owns the command.
function scope(text: string) {
  let words = text.trim().replace(polite,'').replace(/吧?[。！!]?$/u,'').trim()
  const local = words.replace(/^在\s*/u,'')
  const location = local.match(client)?.[0]
  if (location) words = local.slice(location.length).replace(polite,'')
  const action = words.match(verb)?.[0] ?? words.match(/^(?:把|将|新建|创建|展开|收起|折叠|隐藏|关闭|关掉|搜索|查找)(?:一下)?\s*/u)?.[0]
  const after = action && words.slice(action.length).match(client)?.[0]
  if (action && after) words = action + words.slice(action.length+after.length)
  return { words: words.trim(), explicit: !!(location || after) }
}
const appPrefix = /^(?:(?:我的|已上架的?)?应用(?:程序)?(?:里面的?|里的?|中的?)?|app\s+)(?=.)/iu
const appSuffix = /(?:这个|这款)?(?:应用程序|应用|app)$/iu
const englishOpen = /^(?:open|launch|switch to)\s+/iu
const builtins = new Map<string, keyof typeof homeAppLabels>()
for (const id of Object.keys(homeAppLabels) as (keyof typeof homeAppLabels)[])
  for (const label of homeAppLabels[id]) builtins.set(appTitleKey(label),id)

// “应用” and “App” can be part of the displayed name. Keep the literal
// wording and peel a leading or trailing qualifier independently.
function appTitles(title: string) {
  const bare = title.replace(appPrefix,'')
  return [...new Set([title, bare, title.replace(appSuffix,''), bare.replace(appSuffix,'')].map(appTitleKey))]
}

function builtin(words: string) {
  if (!verb.test(words) && !englishOpen.test(words)) return
  const title = words.replace(verb,'').replace(englishOpen,'').trim()
  for (const key of appTitles(title)) {
    const id = builtins.get(key)
    if (id) return id
  }
}

// Last resort for one client-owned launch after known destinations, literal
// projects, browser requests and external applications have been excluded.
// This supplies a name to local catalog equality only, never to a planner.
export function catalogAppRequest(text: string) {
  if (text.length > 150 || forbidden.test(text.trim())) return
  const { words } = scope(text.normalize('NFKC'))
  const open = /^(?:打开|启动|进入|切换到|切到|点开)(?:一下)?\s*/u
  if (!open.test(words) && !englishOpen.test(words)) return
  const label = words.replace(open,'').replace(englishOpen,'').trim()
  const literal = /^(?:名为|叫做?)(.+)的应用$/u.exec(label)?.[1]
  const name = appTitleKey(literal ?? label.replace(appPrefix,'').replace(appSuffix,''))
  if (!/^[\p{L}\p{N}][\p{L}\p{N}·_+&-]{0,127}$/u.test(name) ||
      /^(?:这个|那个|它|应用程序|上一页|下一页|上一个|下一个|第[一二三四五六七八九十\d]|编号|刚才|当前|了|过|不了|不到|外部|系统|桌面|网页|网站|https?)/u.test(name) ||
      /打开|关闭|切换|点击|然后|接着|并且|之后|之前|再[去点发选]|算了|说错|别动|不是|不要|不许|取消|如果|怎么|是否|为什么|告诉|的时候|发送|输入|删除|付款|提交|密码|验证码|授权|安装|上传|导出|设置为|帮我|桌面上/u.test(name)) return
  return literal ? [name] : appTitles(label).filter(key => key.length <= 128)
}

function destination(words: string) {
  if (/^[把将].+打开(?:一下)?$/u.test(words)) words='打开'+words.slice(1).replace(/打开(?:一下)?$/u,'')
  const id = builtin(words)
  if (id && id !== 'manage-apps' && id !== 'app-factory') return {app:id,label:homeAppLabels[id][0]}
  if (!verb.test(words)) return
  const argument = words.replace(verb,'')
  if (/^应用首页$/u.test(argument.trim())) return
  const raw = argument.replace(appPrefix,'').replace(/\s+/gu,'').toUpperCase()
  const name = Object.hasOwn(destinations,raw) ? raw : raw.replace(/(?:应用首页|模式|页面|首页)$/u,'').replace(appSuffix,'')
  if (!Object.hasOwn(destinations,name)) return
  const label=name as keyof typeof destinations
  const app=destinations[label]
  return {app,label:app==='odyssey-cyclops'?'独眼巨人':label}
}

export function clientDestination(text: string) {
  if (forbidden.test(text)) return
  const {words,explicit} = scope(text)
  const target = destination(words)
  if (explicit || isPanelGame(target?.app)) return target
}

const panels = {
  '左侧栏':'left','左侧边栏':'left','侧栏':'left','侧边栏':'left','左边栏':'left',
  '右侧栏':'right','右侧边栏':'right','右侧屏':'right','右侧面板':'right','右边栏':'right','右侧对话框':'right',
  '底部面板':'bottom','底部栏':'bottom','底栏':'bottom','下方面板':'bottom','底部工具栏':'bottom'
} as const
const pluginPages = {'插件市场':'market/plugin','技能':'skills','技能列表':'skills','MCP':'mcp','已安装插件':'plugins','插件列表':'plugins','应用列表':'apps'} as const
const tabs = {'工作':'work','对话':'work','文件':'files','知识库':'knowledge'} as const

const explorePages = {
  '探索':'quick','快速开始':'quick','应用程序':'apps','最近使用':'recent','最近文件':'recent','最近使用的文件':'recent',
  '主题壁纸':'wallpapers','管理用量':'usage','用量管理':'usage'
} as const

export function listAfter(target?: ClientTarget): ClientList | undefined {
  if (typeof target !== 'object') return
  if (target.kind === 'search') return {list:'search', query:target.query}
  if (target.kind === 'recent-projects') return {list:'projects'}
}

export function spokenOrdinal(value: string) {
  const digit = (x: string) => '一二三四五六七八九'.indexOf(x)+1
  if (/^[1-9]\d?$/u.test(value)) return Number(value)
  if (value === '两') return 2
  if (/^[一二三四五六七八九]?十[一二三四五六七八九]?$/u.test(value)) {
    const [tens,ones] = value.split('十')
    return (tens ? digit(tens) : 1)*10 + (ones ? digit(ones) : 0)
  }
  return value.length === 1 ? digit(value) : 0
}

// A short "the second one" only belongs to a list opened by this command
// or by the last confirmed navigation. Never turn an ordinal into a selector.
function selection(words: string, owner?: ClientList): Step | undefined {
  const match = /^(打开|点开|点击|点一下|点|选择|选中|选|进入)?(?:一下)?(?:列表里?的?)?(?:第([1-9]\d?|[一二两三四五六七八九十]{1,3})|(最后一))[个条项份张篇](搜索结果|结果|会话|最近项目|项目)?$/u.exec(words)
  if (!match) return
  const [,verb,number,last,name] = match
  if (!owner && !(name && verb)) return
  const list: ClientList | undefined = !name ? owner : name.endsWith('项目') ? {list:'projects'} : {list:'search'}
  if (!list || (owner && list.list !== owner.list)) return
  const position = last ? -1 : spokenOrdinal(number!)
  if (!position) return
  return {target:{kind:'pick',position,...(owner ?? list)},message:'已打开'+(last?'最后一项':'第'+position+'项')}
}

function control(words:string, owner?: ClientList): Step | undefined {
  const compact = words.replace(/\s+/gu,'')
  if (/^(?:显示|展开|打开|标出|标记)(?:屏幕|控件|按钮|界面)?编号$/u.test(compact))
    return {target:{kind:'numbers',value:'show'},message:'说「点击编号三」选择，或说「隐藏编号」'}
  if (/^(?:隐藏|关闭|收起|取消)(?:屏幕|控件|按钮|界面)?编号$/u.test(compact))
    return {target:{kind:'numbers',value:'hide'},message:'已隐藏编号'}
  const numbered = /^(?:点|点击|点一下|选择|选|打开)编号([一二两三四五六七八九十\d]{1,3})$/u.exec(compact)
  if (numbered) {
    const value = spokenOrdinal(numbered[1]!)
    if (value) return {target:{kind:'numbers',value},message:'已按编号操作'}
  }
  const pick = selection(compact,owner)
  if (pick) return pick
  if (/^(?:收起|关闭|退出)探索(?:页|面板)?$/u.test(compact))
    return {target:{kind:'explore',page:'close'},message:'已关闭探索'}
  if (/^(?:关闭|退出)设置(?:页|面板)?$/u.test(compact))
    return {target:{kind:'settings',open:false},message:'已关闭设置'}
  const entry = builtin(words)
  if (entry === 'manage-apps' || /^(?:(?:进入|打开|点击|点开|前往|切换到|查看)?管理我的应用|打开应用管理)$/u.test(compact))
    return {target:{kind:'factory',page:'manage-apps'},message:'已打开管理我的应用'}
  if (entry === 'app-factory' || /^(?:打开|点击|进入|点开)?(?:创建|新建)(?:一个|个)?新?应用$/u.test(compact))
    return {target:{kind:'factory',page:'app-factory'},message:'已打开创建应用页面'}
  if (compact === '新建空白的')
    return {target:{kind:'blank',app:'current'},message:'已在当前应用新建空白项目'}
  const blank = /^(?:点击|点开|点一下)?(?:新建|创建)(?:一[个份张篇本]|个)?空白的?(.+)$/u.exec(compact)?.[1]?.toUpperCase()
  if (blank && Object.hasOwn(projects,blank))
    return {target:{kind:'blank',app:projects[blank as keyof typeof projects]},message:'已新建空白'+blank}
  const direct = /^(展开|打开|显示|收起|折叠|隐藏|关闭|关掉)(?:一下)?(.+)$/u.exec(compact)
  const reverse = /^(?:把|将)(.+?)(展开|打开|收起来?|折叠|隐藏|关闭|关掉)$/u.exec(compact)
  const panel = direct?.[2] ?? reverse?.[1]
  if (panel && Object.hasOwn(panels,panel)) {
    const open = /^(?:展开|打开|显示)$/u.test(direct?.[1] ?? reverse![2]!)
    return {target:{kind:'panel',panel:panels[panel as keyof typeof panels],open},message:'已'+(open?'展开':'收起')+panel}
  }
  if (/^(?:把)?(?:左侧栏|侧边栏|会话列表|会话)?(?:切换到|切到|改成|切换成|使用|显示)?按(?:时间(?:顺序)?|最近使用(?:的会话)?|最近会话)(?:排序|排列|显示|视图|展示)(?:会话)?$/u.test(compact) || /^(?:切换到|显示|查看|打开)最近(?:使用的)?会话$/u.test(compact))
    return {target:{kind:'order',recent:true},message:'已按最近使用时间显示会话'}
  if (/^(?:把)?(?:左侧栏|侧边栏|会话列表|会话)?(?:(?:切换到|切到|改成|切换成|使用|显示|打开)按?|按)(?:工作区|项目|目录)(?:分组|排列|显示|视图|展示|目录|排序)(?:会话)?$/u.test(compact))
    return {target:{kind:'order',recent:false},message:'已按工作区显示会话'}
  if (/^(?:新建|创建|开)(?:一个|个)?(?:当前应用(?:模式下)?的?|本应用的?)?(?:新)?会话$/u.test(compact))
    return {target:{kind:'new-session'},message:'已打开当前应用的新会话'}
  if (/^(?:新建|创建|开)(?:一个|个)?新?(?:对话|工作)$/u.test(compact))
    return {target:'home',message:'已打开工作首页'}
  const create = /^(?:新建|创建)(?:一[个份张篇本]|个)?(?:空白)?(.+)$/u.exec(compact)?.[1]?.toUpperCase()
  if (create && Object.hasOwn(projects,create))
    return {target:projects[create as keyof typeof projects],message:'已打开'+create+'首页'}
  if (/^(?:关闭|退出|收起)(?:会话搜索|搜索会话|对话搜索)$/u.test(compact))
    return {target:{kind:'close-search'},message:'已收起会话搜索'}
  const search = /^(?:(?:搜索|查找)(?:一下)?\s*(?:历史)?(?:会话|对话)|在(?:历史)?(?:会话|对话)(?:里|中)(?:搜索|查找))(?:标题为|[，,:： ]*)(.*)$/u.exec(words)
  if (search && safeValue(search[1]!,true)) {
    const query = search[1]!.trim().replace(/^[「“《"](.+)[」”》"]$/u,'$1')
    return {target:{kind:'search',query},message:query?'已在客户端搜索会话':'已打开会话搜索'}
  }
  if (!verb.test(compact)) return
  const name = compact.replace(verb,'')
  const section = /^探索(?:页|面板)?$/u.test(name) ? '探索' : name.replace(/^探索(?:页|面板)?(?:的|里的)?/u,'')
  if (Object.hasOwn(explorePages,section))
    return {target:{kind:'explore',page:explorePages[section as keyof typeof explorePages]},message:'已打开'+section}
  if (/^(?:客户端)?设置(?:页|面板)?$/u.test(name))
    return {target:{kind:'settings',open:true},message:'已打开设置'}
  if (/^(?:最近项目|最近的项目|项目列表)$/u.test(name)) return {target:{kind:'recent-projects'},message:'已打开最近项目'}
  if (/^(?:应用首页|当前应用首页|欢迎页)$/u.test(name)) return {target:{kind:'back-to-welcome'},message:'已返回应用首页'}
  if (/^(?:会话搜索|搜索会话|对话搜索)$/u.test(name)) return {target:{kind:'search',query:''},message:'已打开会话搜索'}
  const tab = /^(?:右侧屏?|右边)(?:的)?(工作|对话|文件|知识库)(?:页签|标签页|面板)?$/u.exec(name)
  if (tab) return {target:{kind:'tab',tab:tabs[tab[1] as keyof typeof tabs]},message:'已切换到右侧'+tab[1]}
  if (/^(?:知识库的?)?(?:经验记忆|文件资料)$/u.test(name))
    return {target:{kind:'knowledge',section:name.endsWith('经验记忆')?'memory':'files'},message:'已打开'+name}
  const page = name.replace(/^插件(?:中心)?(?:里的|的)/u,'').toUpperCase()
  if (Object.hasOwn(pluginPages,page)) return {target:{kind:'plugin',page:pluginPages[page as keyof typeof pluginPages]},message:'已打开'+page}
  const subject = words.replace(verb,'')
  const named = /^(?:名为|叫做?|标题为)(.+)的(研究看板|看板|笔记|表格|演示|演示文稿)$/u.exec(subject)
    ?? /^(.+)这(?:个|份|篇|张)(研究看板|看板|笔记|表格|演示|演示文稿)$/u.exec(subject)
  if (named && safeValue(named[1]!)) {
    const title=named[1]!.trim().replace(/^[「“《"](.+)[」”》"]$/u,'$1')
    return {target:{kind:'project',app:projects[named[2] as keyof typeof projects],title},message:'已打开'+title}
  }
}
function safeValue(value:string,empty=false) {
  return (empty || !!value.trim()) && value.length<=96 && !/[，,。；;！!]|然后|接着|并且|再打开|并打开|再点|再发|不要|提交|删除|发送|付款|密码|验证码/u.test(value)
}

// The Mandarin recognizer can substitute homophones even at high confidence.
// Repair complete control names only, never the contents of an input or a title.
export function clientTranscript(text: string, preferClient: boolean) {
  // Use only complete, fixed UI labels to repair a pause inside a word.
  // Punctuation within dictation, project names and search terms is literal.
  if (/[，,、。]/u.test(text) && !/[「“《"]|名为|叫|标题|输入|搜索|查找|填入|粘贴|这(?:个|份|篇|张)/u.test(text)
      && !clientCommands(text,preferClient)) {
    const joined = text.replace(/[，,、。]+\s*(?=[\p{Script=Han}])/gu,'')
    if (joined !== text && clientCommands(joined,preferClient)?.every(({target}) =>
      typeof target === 'string' || !['project','search','new-session'].includes(target.kind))) return joined
  }
  // Streaming speech can repeat a trailing syllable as the next phrase starts.
  const fixed = text.replace(/^((?:打开|回到|返回|切换到)工作首页)[首页](?=[。！!]?\s*$)/u,'$1')
    .replace(/^((?:展开|收起|折叠)底部面板)[面板](?=[。！!]?\s*$)/u,'$1')
    .replace(/^收集(?=底部面板[。！!]?\s*$)/u, '收起')
    .replace(/^((?:打开|进入|切换到)探索)业(?=的?(?:应用程序|快速开始|主题壁纸|管理用量)[。！!]?$)/u, '$1页')
  if (fixed !== text && clientCommands(fixed,preferClient)) return fixed
  if (preferClient && !/[「“《"]|输入|搜索|查找|标题|名为|编辑|作画|画图/u.test(text)) {
    const controls = text.replace(/([左右](?:侧|边|手边)的?)[蓝拦兰](?=(?:给我?|再|先)?(?:收|折|展开|隐藏|打|关|拉|显示|放回))/gu,'$1栏')
      .replace(/绘画(?=.*按(?:照)?(?:时间|工作区|最近|目录))/u,'会话')
      .replace(/(按(?:照)?(?:时间|工作区|最近|目录).{0,12}(?:左侧|左边)的?)绘画/u,'$1会话')
    if (controls !== text && clientCommands(controls,true)?.every(step=>typeof step.target==='object' &&
      (step.target.kind==='order' || step.target.kind==='panel' || step.target.kind==='tab'))) return controls
  }
  if (!/绘画|工作曲|侧蓝/u.test(text) || /[「“《"]|名为|叫做?|标题为|输入|填入|粘贴|这(?:个|份|篇|张)(?:研究看板|看板|笔记|表格|演示)/u.test(text)) return text
  if (clientCommands(text, preferClient)) return text
  if (preferClient && /(?:聊过?|讨论过).+的(?:那条|那次)?绘画[。！!]?$/u.test(text)) {
    const candidate = text.replace(/绘画([。！!]?)$/u,'会话$1')
    const target = clientCommands(candidate,true)?.[0]?.target
    if (typeof target === 'object' && target.kind === 'search') return candidate
  }
  // 会话 and 绘画 are homophones. Only resolve a search preamble in
  // Odyssey with a document label or an explicit result selection.
  if (preferClient && /^(?:搜索|查找)(?:一下)?\s*(?:历史)?绘画/u.test(text) &&
      (/^(?:搜索|查找)(?:一下)?\s*(?:历史绘画|绘画\s*新(?:笔记|表格|演示|看板|工作|对话))/u.test(text) ||
       /(?:然后|接着|再|[，,])\s*(?:打开|选|点击)(?:第[一二两三四五六七八九十\d]+|最后一)[条项个](?:搜索结果|结果)?[。！!]?$/u.test(text))) {
    const candidate = text.replace('绘画','会话')
    if (clientCommands(candidate,true)) return candidate
  }
  const field = /^(在(?:历史)?)绘画((?:里|中)(?:搜索|查找).+)$/u.exec(text)
  if (field) {
    const candidate = field[1] + '会话' + field[2]
    return clientCommands(candidate, preferClient) ? candidate : text
  }
  if (/(?:搜索|查找)(?:一下)?\s*(?:历史)?(?:会话|对话)|(?:会话|对话)(?:里|中)(?:搜索|查找)/u.test(text)) return text
  const repaired = text
    .replace(/((?:新建|创建)(?:一个|个)?(?:当前应用(?:模式下)?|本应用)的?)绘画(?=[，,。！!]|$)/u,'$1会话')
    .replace(/((?:打开|进入|关闭)(?:奥德赛的?)?)绘画搜索(?=[，,。！!]|(?:选中?|选择|点(?:击)?)(?:第|最后)|$)/gu,'$1会话搜索')
    .replace(/按工作曲(?=显示|分组|排序|排列)/u,'按工作区')
    .replace(/(左|右)侧蓝(?=收起|展开|打开|关闭|[，,。！!]|$)/u,'$1侧栏')
  return repaired !== text && clientCommands(repaired,preferClient) ? repaired : text
}

// Compile every step before moving the UI. A failed or interrupted step
// cannot fall through into a desktop click in a different application.
export function clientCommands(text:string, preferClient=false, previousList?: ClientList): Step[] | undefined {
  const exact = compileCommands(text,preferClient,previousList)
  if (exact || !preferClient) return exact
  const spoken = spokenNavigation(text)
  if (spoken) return compileSteps(spoken,true,previousList)
}

function compileCommands(text:string, preferClient:boolean, previousList?: ClientList): Step[] | undefined {
  if (text.length>360 || forbidden.test(text.trim())) return
  // Quoted project names and search text must never emit additional steps.
  if (/[「“《"].*(?:然后|接着|并且|[，,。；;]|再|并).*[」”》"]/u.test(text)) return
  const scoped = scope(text)
  // The on-device recognizer often omits a pause between expanding the
  // sidebar and choosing its order. Keep this boundary out of queries.
  const sequence = scoped.words.replace(/^((?:展开|打开)(?:左侧栏|左侧边栏|侧边栏))\s*(?=按(?:工作区|时间))/u, '$1，')
  const parts = sequence.split(/(?:[，,。；;]\s*)?(?:然后|接着|并且|(?:并|再)(?=打开|切|展|收|显|关|看|进|新建|回到|返回|搜索|按|把|将|选|点|查看|创建))\s*[，,]?\s*|[，,；;。]\s*(?=打开|切换到|展开|收起|关闭|进入|回到|新建|按时间|按工作区|选|点|查看|创建|返回|折叠|切到|显示|搜索|查找)/u)
  // A fast speaker may omit the separator. Only split fixed navigation
  // nouns. Literal titles, search terms and dictation must stay intact.
  const commands = parts.flatMap(part => {
    // Opening or dismissing the search panel takes no literal query.
    const choose = /^((?:打开|进入)(?:会话|对话)搜索)\s*((?:选中?|选择|点(?:击)?)(?:第|最后).+)$/u.exec(part)
    if (choose) return [choose[1]!,choose[2]!]
    const label = part.replace(/(?:打开|关闭)(?:会话|对话)搜索$/u,'')
    if (/[「“《"]|名为|叫做?|标题为|输入|搜索|查找|填入|粘贴|这(?:个|份|篇|张)|^[把将]/u.test(label)) return [part]
    return part.split(/(?<=最近的?项目|项目列表)\s*(?=(?:选中?|选择|点(?:击)?)(?:第|最后))|(?<=\S)\s*(?=打开|进入|切换到|切到|展开|收起|折叠|回到|返回|查看最近的?项目|关闭(?:会话|对话)搜索$)/u)
  })
  return compileSteps(commands,preferClient || scoped.explicit,previousList)
}

function compileSteps(commands: string[], allowed: boolean, previousList?: ClientList): Step[] | undefined {
  if (commands.length>5) return
  const steps:Step[]=[]
  for (const part of commands) {
    const {words,explicit}=scope(part)
    if (explicit) allowed=true
    const target=destination(words)
    if (!allowed && !isPanelGame(target?.app)) return
    if (target) steps.push({target:target.app,message:'已打开客户端'+target.label})
    else {
      const step=control(words,steps.length ? listAfter(steps.at(-1)?.target) : previousList)
      if (!step) return
      steps.push(step)
    }
  }
  return steps
}
