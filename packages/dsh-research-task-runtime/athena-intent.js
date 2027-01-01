import { authoredInstruction } from './client-web-scope.js'

const appNames = {
  browser: /浏览器|网页|browser|web page/iu,
  knowledge: /知识库|knowledge/iu,
  'image-factory': /图像|图片|image/iu,
  research: /研究|看板|画布|research|dashboard/iu,
  note: /笔记|便签|notes?/iu,
  spreadsheet: /表格|工作簿|spreadsheet|workbook/iu,
  presentation: /演示|幻灯片|PPT|presentation|slides?/iu,
  scheduled: /定时|提醒|日程|schedule|reminder/iu,
  'app-factory': /应用工厂|创建新应用|app factory/iu,
  plugin: /插件|集成|plugin|integration/iu,
}

const primaryEntrances = {
  settings: /(?:客户端设置|系统设置|应用设置|偏好设置|(?:打开|进入|切换到|返回)\s*设置|\bsettings\b)/iu,
  explore: /(?:探索(?:页|菜单)?|\bexplore\b)/iu,
  messaging: /(?:易沟通|聊天(?:应用|界面|页)?|消息(?:应用|界面|页)?|messaging|\bchat\b)/iu,
  'manage-apps': /管理我的应用|应用管理|管理应用|manage my apps/iu,
  'new-chat': /新(?:建)?(?:会话|对话)|new chat/iu,
  home: /^(?:(?:请|帮我|先|再|然后|切换到|打开|回到|返回|进入|去|EWork|工作|应用)\s*)*(?:主页|首页|home)$/iu,
  'odyssey-cyclops': /独眼巨人|cave of the cyclops/iu,
  'odyssey-sirens': /塞[壬仁]之歌|song of the sirens/iu,
  'odyssey-ithaca': /伊[萨撒]卡之战|battle for ithaca/iu
}
export const athenaApps = Object.freeze([...Object.keys(appNames), ...Object.keys(primaryEntrances), 'published'])

const launch = /(?:打开|点开|进入|切换到?|切到|转到|回到|返回|启动|前往|新建(?:会话|对话)|\b(?:open|launch|switch to)\b)/iu
const noAction = /^(?:(?:请|帮我|麻烦你?)\s*)*(?:如何|怎样|怎么|为什[么麽]|如果|假如|假设|例如|示例|仅作示例|不要|不必|不用|禁止|请勿|先别|别|解释|请问|能否介绍|我想知道|假定|引用|how\b|why\b|do not|don't)/iu
const primaryOperations = /查看|读取|搜索|查找|查询|列出|打开|点开|切到|切换|访问|进入|检查|导入|导出|提取|分析|新建|创建|写入|插入|汇总|整理|做成|保存|填写|填入|编辑|修改|替换|更新|放到|生成|筛选|启用|停用|禁用|暂停|恢复|点击|选中|选择|运行|删除|安装|卸载|添加|管理|\b(?:open|launch|switch to|read|list|create|add|edit|update|write|enable|disable|inspect|export|import)\b/iu
const managementWrite = /启用|停用|禁用|暂停|恢复|开启|关闭|运行|执行|安装|卸载|配置|授权|编辑|填写|\b(?:enable|disable|install|uninstall|configure|run)\b/iu
const appSequence = /[，,。！？!?；;\n]|(?:然后|接着|随后|并且|并|再)(?=打开|启动|进入|切到|新建|创建|写入|填入|放到|用|点击|点选|选择|查[找看]|读取|滚动|展开|翻页|提取)|\s+(?:and then|then|and)\s+(?=open|launch|click|select|read|write)/iu

// Split only text authored for this turn. An app title or a quoted example
// can identify a project, but can never contribute an extra verb or target.
function primaryClauses(text) {
  if (typeof text !== 'string' || !text.trim() || noAction.test(text.trim()) ||
      /(?:仅作示例|以下(?:是|为)?示例|不要执行|只(?:是|需)解释|不要操作|不要打开|不要改动|[吗呢][?？]?$|[?？]$)/iu.test(text.trim())) return []
  return authoredInstruction(text).replace(/`[^`\n]*`/gu, ' ').replace(/https?:\/\/[^，,。！？!?；;\s]+/giu, '网页')
    .replace(/\bcreate new app\b/giu, 'app factory')
    .split(appSequence)
    .map(part => part.trim()).filter(part => part && !denied.test(part) && !noAction.test(part))
}

// A published app is resolved by exact local title on the trusted host.
// No installed application list, URL or model-selected app ID is needed.
export function publishedAppTitles(text) {
  if (!primaryClauses(text).length) return []
  const titles = [], literals = new Map()
  const clean = authoredInstruction(text.replace(/(应用|app|打开|启动|进入|点开|切换到|切到|open|launch)\s*[「“"]([^」”"\r\n]{1,100})[」”"]/giu,
    (_, verb, title) => {
      let key = 'LiteralTitle' + literals.size
      while (text.includes(key)) key += '_'
      literals.set(key, title.trim())
      return verb + ' ' + key
    }))
  for (const part of clean.replace(/^(?:\/工作(?=\s|[：:]|$)|(?:请|帮我)?(?:用|使用|通过)\s*(?:EWork\s*)?工作模式(?:执行|完成|处理)?)[\s：:]*/iu, '').split(appSequence)) {
    const match = /^(?:(?:请你?|帮我|麻烦你?|先|再|然后|接着|随后|在|用工作模式|EWork|客户端)\s*)*(?:打开|点开|切到|切换到|进入|启动|open|launch)\s*(?:EWork\s*)?(?:里的?)?\s*(?:(?:已发布的?|我的)?(?:轻?应用|app)\s*)?[「“"]?([\p{L}\p{N}·_+& -]{1,100}?)[」”"]?(?:这个应用|应用|app)?$/iu.exec(part.trim())
    const name = match?.[1]?.trim()
    const literal = literals.get(name)
    if (literal && !/^[a-z]+:\/\//iu.test(literal)) {
      titles.push(literal)
      continue
    }
    if (name && [...literals.keys()].some(key => name.includes(key))) continue
    if (name && !/^(?:这个|那个|系统|外部|本机|网站|网页|电脑|访达|桌面|计算器|https?)|不要|取消|示例|删除|发送|上传|提交|支付|授权|登录|点击/u.test(name) &&
        (/(?:打开|启动|进入|点开|切到|切换到|open|launch)\s*(?:轻?应用|app)\s*.+/iu.test(part) ||
          ![...Object.values(appNames), ...Object.values(primaryEntrances)].some(pattern => pattern.test(part.trim()))))
      titles.push(name)
  }
  return titles
}

export function primaryAppTargets(text) {
  const clauses = primaryClauses(text)
  if (!clauses.length) return []
  const apps = athenaApps.filter(app => app !== 'published' && clauses.some(part => {
    const entry = primaryEntrances[app]
    return entry ? entry.test(part) && launch.test(part) : appNames[app].test(part) &&
      (primaryOperations.test(part) || open.test(part) || write.test(part) || /^(?:从|根据|将|把|在|用)/u.test(part))
  }))
  if (publishedAppTitles(text).length) apps.push('published')
  return apps
}

const denied = /不要|不用|无需|别[去动打开改写]|禁止|如何|怎么|能否|示例|\b(?:do not|don't|how to|examples?)\b/iu
const open = /打开|进入|切换|切到|转到|启动|查看|读取|检查|检索|查找|\b(?:open|switch|launch|read|inspect|look up)\b/iu
const write = /新建|创建|新增|保存|写入|写到|写进|填入|记录|录入|放(?:入|到|进)|插(?:入|到|进)|添加|更新|修改|改(?:成|为|一下)|整理|汇总|做(?:一|成|个)|生成|制作|排版|放上|配图|当封面|调整|对齐|替换|追加|改写|重命名|星标|收藏|筛选|暂停|恢复|设置|安排|撤销|清空|删(?:除|掉)|\b(?:add|create|make|save|write|put|insert|append|update|edit|change|rename|organize|filter|pause|resume|schedule|undo|replace|remove|delete)\b/iu

const sendDenied = /不要|不用|无需|算了|取消|先别|别[去发告通联问催约回]|禁止|如何|怎么|能否介绍|怎样|示例|\b(?:do not|don't|dont|cancel|stop|how to|examples?)\b/iu
const sendVerb = /(?:发(?:送|条|个|一条|一下)?(?:消息|信息|私信|群消息|通知|提醒)|(?:发|发送|转发|同步|汇报|回复|回)(?:给|到)|告诉|转告|转达|通知|提醒|联系|捎(?:个)?话|说一声|说一句|打(?:个)?招呼|留(?:个)?言|追问|跟进|催(?:一下|下|催)|约(?:一下|下)|回复(?:一下|下)?|回(?:个)?(?:消息|话|一下|下)|(?:帮我|替我|代我|麻烦|请|去|再)\s*(?:问(?:一下|下|问)?|打听(?:一下|下)?|催|约|叫(?:一下|下)?|喊(?:一下|下)?|聊(?:聊|一下)?|沟通(?:一下|下)?|确认(?:一下|下)?|说(?:一下|下|声|句)?|发(?:一下|下|个|条)?|回(?:一下|下|复)?)|(?:跟|和|找).{1,24}(?:说|问|发|聊|沟通|同步|确认|约|催|打招呼|反馈)|给.{1,24}(?:发|说|回个?话|留(?:个)?言|打(?:个)?招呼|同步|带(?:个)?话)|向.{1,24}(?:发送|发|汇报|同步|通知|确认)|\b(?:send\s+(?:a\s+)?(?:message|note|reminder|text)|message|notify|tell|remind|ask|ping|follow\s+up\s+with|reply\s+to)\b)/iu
const scheduleCue = /(?:定时|计划|稍后|待会|一会|过会|明天|后天|大后天|今晚|今早|今天|上午|下午|晚上|凌晨|中午|每天|每日|每周|每月|工作日|每隔|定期|下周|周[一二三四五六日天]|星期[一二三四五六日天]|\d+\s*(?:分钟|小时|天)[后之]|(?:\d{1,2}|[一二两三四五六七八九十]+)\s*点|\d{1,2}[:：]\d{2}|\d{4}[-/年]\d{1,2}[-/月]\d{1,2}|\b(?:schedule|scheduled|daily|weekly|weekdays|tomorrow|every|later|at\s+\d|in\s+\d+\s*(?:min|minute|hour)s?)\b)/iu
const confirmCue = /^(?:确认|确定|好(?:的)?|可以|行|嗯|是的?|对|没问题|发吧|发送|发出|发出去|就(?:发|选|用)?这个|ok|yes|yep|sure|confirm|send(?:\s+it)?|go ahead)$/iu
const recipientCue = /^(?:收件人\s*(?:是|[:：])|选第|就(?:发|选|用)第)[^。！？!?\n]+$/u
const delegationTask = /(?:委派|派给|派单|分派|交办|交给|交由|分给|分配给|\bdelegate\b|\bassign\b.{0,36}\bto\b)|(?:群里|群内|群聊|在.{1,24}群).{0,24}(?:@|让|找|请|叫).{1,50}(?:做|处理|核对|查|整理|评审|复核|负责|回答|完成)/iu

function strippedClauses(text) {
  if (typeof text !== 'string') return []
  return text.replace(/```[\s\S]*?```|^\s*>.*$/gmu, '')
    .split(/[。！？!?；;\n，,]/u)
    .map(clause => clause.trim())
    .filter(Boolean)
}

function isDenied(clauses) {
  return clauses.length === 0 || clauses.some(clause => sendDenied.test(clause))
}

function isFollowUpReply(clauses, previous) {
  if (isDenied(clauses)) return false
  if (clauses.length === 1 && (confirmCue.test(clauses[0]) || recipientCue.test(clauses[0]))) return true
  return strippedClauses(previous).some(clause => scheduleCue.test(clause)) &&
    /^\d{1,2}[:：]\d{2}$/.test(clauses[0])
}

export function allowsAthenaSendMessage(text, recentHumanTexts = []) {
  // Authorization comes strictly from human messages, never from tool results or quoted blocks.
  if (athenaDelegationDraft(text)) return false
  const clauses = strippedClauses(text)
  if (isDenied(clauses)) return false
  if (clauses.some(clause => sendVerb.test(clause))) return true
  const previous = Array.isArray(recentHumanTexts) ? recentHumanTexts.at(-1) : undefined
  return typeof previous === 'string' && allowsAthenaSendMessage(previous) && isFollowUpReply(clauses, previous)
}

export function allowsAthenaScheduleMessage(text, recentHumanTexts = []) {
  const clauses = strippedClauses(text)
  if (!clauses.length || isDenied(clauses)) return false
  const hasScheduleNow = clauses.some(clause => scheduleCue.test(clause))
  if (allowsAthenaSendMessage(text) && hasScheduleNow) return true
  if (Array.isArray(recentHumanTexts) && recentHumanTexts.length > 0 && allowsAthenaSendMessage(text, recentHumanTexts)) {
    const hasScheduleBefore = strippedClauses(recentHumanTexts.at(-1)).some(clause => scheduleCue.test(clause) && !sendDenied.test(clause))
    return hasScheduleNow || hasScheduleBefore
  }
  return false
}

export function allowsAthenaApp(text, app, access, primary = false) {
  if (primary) {
    const clauses = primaryClauses(text)
    if (!clauses.length || !athenaApps.includes(app)) return false
    if (app === 'published' || Object.hasOwn(primaryEntrances, app))
      return access === 'read' && primaryAppTargets(text).includes(app)
    const target = appNames[app]
    if (access === 'read') return primaryAppTargets(text).includes(app)
    if (/(?:不要|不用|禁止|不许|无需|只读|只看|别|切勿|请勿|不得|先不|不必|只查看|do not|don't)/iu.test(authoredInstruction(text))) return false
    let currentTarget = false
    for (const clause of clauses) {
      const named = Object.values(appNames).some(pattern => pattern.test(clause))
      if (named) currentTarget = target.test(clause)
      if (!currentTarget) continue
      const destination = /写到|写入|放进|放到|填入|插入|保存到|整理[成到]|做成|生成|汇总[成到]|添加到|导入到|复制到|\b(?:to|into)\b/iu.exec(clause)
      if (destination && target.test(clause.slice(0, destination.index)) &&
          Object.values(appNames).some(pattern => pattern.test(clause.slice(destination.index))) &&
          !target.test(clause.slice(destination.index))) {
        currentTarget = false
        continue
      }
      if (allowsAthenaApp(clause, app, 'write') ||
          !named && /^(?:再|然后|接着|随后|并|并且|帮我|请)?(?:写入|填入|插入|添加|编辑|更新|修改|保存|替换|追加|做成|整理成)/u.test(clause) ||
          (app === 'scheduled' || app === 'plugin') && managementWrite.test(clause)) return true
    }
    return false
  }
  const target = appNames[app]
  if (!(target instanceof RegExp) || typeof text !== 'string') return false
  // Authorization comes from the current human message, never from a tool result.
  return text.replace(/```[\s\S]*?```|^\s*>.*$/gmu, '')
    .split(/[。！？!?；;\n，,]/u).some(clause => {
      if (!target.test(clause) || denied.test(clause)) return false
      const source = /(?:从|根据|用|读取|查看|查找|检索)\s*(?:[本我当前的机]{0,6})/iu.exec(clause)
      const destination = /(?:写到|写入|放进|放到|插入|保存到|整理[成到]|做成|生成|汇总[成到]|添加到|更新|修改)/iu.exec(clause)
      const sourceIsTarget = source && destination && source.index < destination.index &&
        target.test(clause.slice(source.index + source[0].length, destination.index)) && !target.test(clause.slice(destination.index))
      return access === 'read' ? open.test(clause) || write.test(clause) : !sourceIsTarget && write.test(clause)
    })
}

export function allowsAthenaDelegate(text, recentHumanTexts = []) {
  const clauses = strippedClauses(authoredInstruction(text))
  const withheld = /^(?:(?:请|帮我|这次)\s*)*(?:别|不要|不用|先不|先等|取消|do not|don't)/iu
  if (athenaDelegationDraft(text) || !clauses.length || clauses.some(clause => delegationTask.test(clause) && withheld.test(clause) ||
      /^(?:(?:请|帮我)\s*)*(?:仅起草|只起草|先起草|取消这|如何|怎么|怎样|为什么|how\b|why\b)/iu.test(clause))) return false
  if (clauses.some(clause => delegationTask.test(clause))) return true
  const previous = recentHumanTexts.at(-1)
  const selected = clauses.length === 1 && /^(?:就选|就找|我指的是|群是|用这个群)[^。！？!?\n]{1,48}$/u.test(clauses[0])
  return typeof previous === 'string' && allowsAthenaDelegate(previous) && (isFollowUpReply(clauses, previous) || selected)
}

export function athenaDelegationDraft(text, quoted = false) {
  const instruction = authoredInstruction(text)
  if (!delegationTask.test(instruction) && !/任务分配|分工/u.test(instruction)) return undefined
  const compose = /起草|草拟|拟(?:好|写|定|一[条份版个]|个|条|份)|(?:写|改|润色|出|给我|准备|整理|生成).{0,26}草稿|草稿(?:里|中|的)?.{0,18}(?:改|替换|调整|增加)|\b(?:draft a|write a draft|revise (?:the )?draft|draft only)\b/iu
  if (!compose.test(instruction) || /^(?:请问|如何|怎么|怎样|什么是|what is\b|how (?:to|do)\b)/iu.test(instruction.trim())) return undefined
  // A separate, explicit send step can follow composition. Text describing
  // what the recipient should later post is part of the drafted assignment.
  const sendAfterDraft = /(?:然后|随后|并(?:且)?|写完后?|拟好后?|草稿完成后|and then)\s*(?:帮我|替我|请)?\s*(?:直接|立即|马上)?\s*(?:发(?:送)?(?:给|到|去|群里|出去)|派给|send (?:it|the draft))/iu
  if (sendAfterDraft.test(instruction) && !/只(?:给|要|写|拟|出|起草)|(?:不要|不用|别|先不)(?:再)?发|\b(?:draft only|don'?t send|do not send)\b/iu.test(instruction))
    return undefined
  const reference = /(?:上一(?:条|份|版|个)|上次|前一(?:条|份|版)|上面|刚才|刚刚|前面|此前|原(?:来|有|先|本)的)(?:.{0,18})(?:草稿|派单|交办|任务|编号|改|继续)|(?:这|那)(?:条|份|版)(?:派单|交办|分工)草稿|(?:继续|沿用|接着|修改|改写|补充|润色)(?:.{0,18})(?:这(?:条|份|版|个)|刚才|上一|已有|现有)|\b(?:previous|earlier|last|existing)\s+(?:draft|assignment|task)\b/iu
  return quoted || reference.test(instruction) ? 'continuation' : 'fresh'
}
