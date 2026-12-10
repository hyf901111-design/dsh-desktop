import { allowsWorkspaceAttachment, authoredInstruction, requestsWebLookup, restrictsWebLookup } from '../../../packages/dsh-research-task-runtime/client-web-scope.js'
import { allowsAthenaApp, allowsAthenaSendMessage } from '../../../packages/dsh-research-task-runtime/athena-intent.js'
import { classifyResearchCreationRequest } from '../../../packages/dsh-research-task-runtime/component-delivery-intent.js'
import { requestedVideo } from '../../../packages/dsh-research-task-runtime/seedance-profile.js'
import { ATHENA_APPS, MESSAGING_GROUP_TASK_LIMIT, MESSAGING_TEXT_LIMIT, messagingDirectContacts,
  type MessagingDirectory, type MessagingGroupAssignment, type MessagingRoom, type MessagingRoomAssistant } from '../../shared/messaging'
import { groupDirectoryListIntent, groupFileShareInput, isGroupFileReference } from './group-task-files'

export { groupDirectoryRequest, groupFileShareInput } from './group-task-files'

type Participant = Pick<MessagingRoomAssistant, 'id' | 'name'> & { key: string; alias?: string }
type Handoffs = Map<string, string>

export function groupParticipants(room: MessagingRoom | undefined, directory: MessagingDirectory | null) {
  const members = [...messagingDirectContacts(directory), ...(room?.externalMembers ?? [])]
  if (directory) members.push(directory.self)
  const ownerNames = new Map(members.map(person => [person.id, person.name]))
  return [...(room?.assistants ?? [])].sort((left, right) => left.id.localeCompare(right.id)).map(({ id, name, ownerId }, index): Participant => {
    const owner = ownerNames.get(ownerId)
    const alias = owner && name.startsWith(`${owner}的`) ? name.slice(owner.length + 1) : undefined
    return { id, name, key: `A${index + 1}`, alias }
  })
}

export function normalizeGroupMentions(text: string, participants: Participant[]) {
  const names = namesByPrefix(participants)
  const mentions = new Set<string>()
  let end = 0
  let normalized = ''
  for (const marker of text.matchAll(/[@＠]/gu)) {
    if (marker.index < end || (marker.index > 0 && /[\w.@＠]/u.test(text[marker.index - 1]!))) continue
    const tail = text.slice(marker.index + 1)
    const target = takeName(tail, names)
    if (!target || !tail.toLowerCase().startsWith(target.name.toLowerCase())) continue
    const seat = recipient(target.name, participants, false)
    if (!seat) continue
    mentions.add(seat.id)
    normalized += text.slice(end, marker.index) + '@' + seat.name
    end = marker.index + 1 + target.name.length
  }
  normalized += text.slice(end)
  return { text: normalized.length <= MESSAGING_TEXT_LIMIT ? normalized : text, mentions: [...mentions] }
}

export function explicitlyMentionsGroupAssistant(text: string, participants: Participant[], assistantId: string) {
  const authored = text.replace(/```[\s\S]*?```|^\s*>[^\n]*$|`[^`\n]*`/gmu, '')
  return normalizeGroupMentions(authored, participants).mentions.includes(assistantId)
}

export function groupAssistantInstructions(text: string, participants: Participant[], replyTarget?: string) {
  const authored = text.replace(/```[\s\S]*?```|^[\t ]*>[^\n]*$/gmu, '').trim()
  const names = namesByPrefix(participants)
  const tasks = new Map<string, string>()
  let targets: string[] = []
  let body: string[] = []
  const save = () => {
    const task = body.join('\n').trim()
    if (task) for (const id of targets) tasks.set(id, [tasks.get(id), task].filter(Boolean).join('\n'))
  }
  for (const line of authored.split('\n')) {
    let rest = line.trim().replace(/^(?:请\s*|please\s+)(?=[@＠])/iu, '')
    const addressed: string[] = []
    while (/^[@＠]/u.test(rest)) {
      const target = takeName(rest, names)
      const seat = target && recipient(target.name, participants, false)
      if (!target || !seat) break
      addressed.push(seat.id)
      rest = target.rest.replace(/^[:：,，、\s]+/u, '')
    }
    if (addressed.length) {
      save()
      targets = body.some(part => part.trim()) ? addressed : [...targets, ...addressed]
      body = [rest]
    } else body.push(line)
  }
  save()
  if (!tasks.size && replyTarget && authored && !/^[@＠]/u.test(authored)) tasks.set(replyTarget, authored)
  return tasks
}

export type GroupActionTool = 'athena_group_schedule' | 'athena_messaging' | 'browser_use' | 'computer_use' |
  'athena_local_files' | 'athena_share_local_file' | 'athena_client' | 'athena_group_presentation' | 'athena_group_screenshot' |
  'web_search' | 'web_fetch' | 'athena_group_public_file' | 'athena_work'

const publicLookupTools = ['web_search', 'web_fetch'] as const
export function usesPublicGroupTools(tools: GroupActionTool[]) {
  return tools.every(tool => tool === 'athena_group_public_file' || tool === 'web_search' || tool === 'web_fetch')
}

export function groupActionIsPrivate(tools: GroupActionTool[]) {
  return tools.includes('athena_local_files') || tools.includes('athena_client') || tools.includes('athena_group_screenshot') ||
    tools.includes('athena_group_presentation') && (tools.includes('computer_use') || tools.includes('browser_use'))
}

export function groupActionRequest(text: string, participants: Participant[], replyTarget?: string) {
  // The caller validates the reply target. Authorize the new instruction only.
  const instruction = text.replace(/\x60{3}[\s\S]*?\x60{3}|^[\t ]*>[^\n]*$/gmu, '').trim()
  const address = /^(?:请\s*|please\s+)?[@＠]/iu.exec(instruction) ??
    /^[\t ]*(?:请[\t ]*|please[\t ]+)?[@＠]/imu.exec(instruction)
  const prefix = address ? instruction.slice(0, address.index) : ''
  if (prefix.trim() && !isGroupFileReference(prefix.trim())) return
  const target = address && takeName(instruction.slice(address.index + address[0].length), namesByPrefix(participants))
  const assistantId = address ? target && recipient(target.name, participants, false)?.id :
    participants.find(participant => participant.id === replyTarget)?.id
  const action = target && target.rest.replace(/^[:：,，]\s*/u, '')
  const task = address ? action && prefix + action : instruction
  if (!assistantId || !task || /^[＠@]/u.test(task)) return
  const inGroupOrSelfReminder = /(?:提醒我|通知我|发给我|在本群|群里|群内|本群|这个群|这群|咱们群|提醒大家|通知大家|告诉大家|提醒群成员|通知群成员)|\b(?:remind me|in (?:this|the) group|remind everyone|notify the group)\b/iu.test(task)
  const tools: GroupActionTool[] = publicGroupFileKind(task) ? ['athena_group_public_file', ...publicLookupTools] :
    requestsGroupFileShare(task) ? ['athena_share_local_file'] :
    requestsOwnerScreenshot(task) ? ['athena_group_screenshot'] :
    !hypothetical.test(task) && (classifyResearchCreationRequest(task, 'file') || requestedVideo(authoredInstruction(task))) ? ['athena_work'] :
    address && !inGroupOrSelfReminder && allowsAthenaSendMessage(task) ? ['athena_messaging'] :
    ownerActionTools(task)
  if (tools.length) return { assistantId, task, tools }
}

export function asksForGroupHistory(task: string) {
  return /总结|概括|归纳|整理|梳理|回顾|汇总|提炼|纪要|\b(?:recap|summari[sz]e|summary)\b/iu.test(task) &&
    /群|聊天|对话|消息|发言|讨论|记录|聊了|\b(?:room|group|chat|thread|conversation|discussion|messages?)\b/iu.test(task)
}

const groupFileShare = /(?:发(?:送|给)?|上传|共享|贴).{0,12}(?:到|给|在)?(?:本群|群里|群内|这个群|群聊|群成员|全群|大家)|(?:作为|当作|随).{0,8}(?:群附件|群聊附件)|\b(?:send|share|attach|upload).{0,60}\b(?:to (?:this|the) group|in (?:this|the) group|to everyone)\b/iu
const noGroupFileShare = /(?:不(?:要|用|必|可|能|应|允许)?|禁止|无需|请勿|别)\s*(?:(?:直接|自动|再|对外)\s*)?(?:(?:把|将)[^，。；！？,.!?;\n]{0,24})?(?:发|上传|分享|共享|贴)|(?:只|仅).{0,6}(?:发给我|私聊|私下)|(?:有没有|是否|已经|曾经).{0,12}(?:发送|上传|分享|发到)|\b(?:don't|do not|never)\s+(?:send|share|attach|upload)\b/iu
const previewBeforeSharing = /先(?:给我|让我|由我)(?:看|预览|确认|审核)|(?:等|待)我(?:看|预览|确认|审核)|(?:预览|确认|审核)(?:完成|后|之后)?再(?:发|上传|分享)|\b(?:preview|approve|confirm) (?:it )?before (?:sending|sharing|posting)\b/iu
const hypothetical = /^(?:(?:请|帮我|麻烦)\s*)*(?:不要|不用|无需|先别|别|如何|怎么|怎样|为什么|示例|例如|假设|do not|don't|(?:why|how) (?:do|can|to))/iu
const createsFile = /(?:制作|生成|新建|做成|做一份|做个|导出)|\b(?:generate|create|make|export)\b/iu
const localAsset = /(?:本机|本地|桌面|我(?:的|这台)电脑|工作区|群(?:里|内)|聊天记录).{0,8}(?:上|里面?|已有|的)(?!发)|~\/|\/(?:Users|home)\/|[A-Za-z]:\\|\b(?:my (?:desktop|computer|downloads)|local file|in (?:this|the) chat)\b/iu
const imageAsset = /海报|剧照|照片|图片|配图|宣传图|插画|[找搜]图|\b(?:poster|image|photo|illustration|artwork)\b/iu
const pdfAsset = /\bpdf\b/iu
const acquireAsset = /找|搜|下载|获取|收集|选一|\b(?:find|search|download|get|locate|look for)\b/iu
const publicUrl = /https:\/\/[^\s<>「」“”"'，。；！？、（）]+/giu
const privateWorkspaceSource = /知识库|(?:工作区|看板|笔记|工作簿|表格|演示|PPTX?|文档|文件)(?:里|内|中)的|(?:当前|现有|已有|原有|选中|正在(?:打开|编辑)的)\s*(?:的)?(?:工作区|看板|笔记|工作簿|表格|演示|PPTX?|文档|文件)|\b(?:knowledge base|(?:my|current|existing|open|selected)\s+(?:workspace|board|note|workbook|spreadsheet|presentation|document|file))\b/iu

export function groupResultIsPrivateOnly(text: string) {
  const task = authoredInstruction(text)
  return /(?:只|仅).{0,8}(?:我可见|我私聊|发给我|私下|私聊)|(?:不要|不用|无需|禁止|别|请勿).{0,15}(?:发|分享到|上传到)(?:到|给)?(?:本群|群里|群内|这个群|群聊)|\b(?:only to me|do not share with the group)\b/iu.test(task)
}

export function groupWorkNeedsPreview(text: string) {
  const task = authoredInstruction(text).replace(workRequest, '').trim()
  if (noGroupFileShare.test(task) || previewBeforeSharing.test(task) ||
    /私聊|私信|私下发|仅我可见|我的(?:知识库|聊天记录|会话|文稿|记忆)|本机(?:文件|资料|目录)|\b(?:send privately|only to me|my (?:private |chat )?history)\b/iu.test(task)) return true
  const tools = ownerActionTools(task)
  // A document format can imply an app in the action router. Background
  // generation has no visible app binding, so sharing depends on its inputs.
  if (classifyResearchCreationRequest(task, 'file') && !privateWorkspaceSource.test(task)) {
    return groupActionIsPrivate(tools.filter(tool => tool !== 'athena_client'))
  }
  return groupActionIsPrivate(tools)
}

function publicAssetKind(text: string) {
  if (imageAsset.test(text)) return 'image'
  if (pdfAsset.test(text)) return 'pdf'
}

function requestsGroupPublicLookup(task: string) {
  const text = authoredInstruction(task).trim()
  return !!publicAssetKind(text) && acquireAsset.test(text) && !hypothetical.test(text) && !createsFile.test(text) &&
    !localAsset.test(text) && !/(?:不(?:要|用|必)|别|无需)\s*(?:查找|寻找|搜|找|下载)|\b(?:don't|do not) (?:find|search|download)\b/iu.test(text)
}

export function publicGroupFileKind(task: string): 'image' | 'pdf' | undefined {
  const text = authoredInstruction(task.replace(/[「“"](https:\/\/[^\s<>「」“”"']+)[」”"]/gu, ' $1 ')).trim()
  const lookup = requestsGroupPublicLookup(text)
  const wantsImage = lookup && publicAssetKind(text) === 'image' &&
    !/只(?:要|用)?看|看一下|发给我|私聊|\b(?:just show|send to me|privately)\b/iu.test(text)
  if (!(groupFileShare.test(text) || wantsImage) || noGroupFileShare.test(text) || hypothetical.test(text) || createsFile.test(text) ||
      localAsset.test(text) || previewBeforeSharing.test(text) || !allowsWorkspaceAttachment(task) ||
      /(?:只|仅)(?:要|需)?\s*(?:发|分享|贴|给|提供)\s*(?:个|一下|一个|原文)?(?:链接|网址)|(?:链接|网址)(?:即可|就好)/u.test(text)) return
  const urls = Array.from(text.matchAll(publicUrl), match => match[0])
  if (!urls.length && !lookup) return
  const named = publicAssetKind(text.replace(publicUrl, ' '))
  if (named) return named
  for (const url of urls) {
    try {
      const path = new URL(url).pathname
      if (/\.(?:jpe?g|png|gif|webp)$/iu.test(path)) return 'image'
      if (/\.pdf$/iu.test(path)) return 'pdf'
    } catch { /* Ignore malformed URLs. */ }
  }
}

export function requestsGroupFileShare(task: string) {
  const namedFile = /\.[\da-z]{1,8}(?=$|[\s。，“”「」`'"）】]|发|上传)/iu
  const request = task.replace(/\x60{3}[\s\S]*?\x60{3}|^\s*>[^\n]*$/gmu, '').trim()
  if (hypothetical.test(request) || noGroupFileShare.test(request)) return false
  const localRequest = request.replace(publicUrl, ' ')
  return groupFileShare.test(localRequest) && !groupDirectoryListIntent(localRequest) &&
    (groupFileShareInput(localRequest) !== undefined || namedFile.test(localRequest)) &&
    (!createsFile.test(localRequest) && !classifyResearchCreationRequest(localRequest, 'file') ||
      /(?:原文件|原件|\boriginal file\b).{0,20}(?:发|上传|分享|send|share)/iu.test(localRequest))
}

export const workRequest = /^(?:\/工作(?=\s|[：:]|$)|(?:(?:请|帮我)\s*)?(?:用|使用|通过)\s*(?:EWork\s*)?工作模式(?:执行|完成|处理)?)[\s：:]*/iu

function requestsOwnerScreenshot(task: string) {
  const instruction = task.replace(/\x60[^\x60\n]*\x60/gu, '').replace(/截(?:一?[张个])(?=[图屏])/gu, '截')
  const screenshot = /截[图屏]|\b(?:take|capture|get)\b.{0,16}\bscreenshot\b/iu.test(instruction)
  const ownDevice = /(?:我的|我这台|我这部|我电脑的?|本机的?|本地的?|这台电脑的?)\s*(?:(?:电脑|计算机)(?:上的?|的)?\s*)?(?:桌面|屏幕|窗口|电脑|计算机)|\b(?:my (?:computer|desktop|screen|window)|this computer)\b/iu.test(instruction)
  const negated = /(?:不要|不用|无需|禁止|请勿|别)[^。！？；\n]{0,24}截[图屏]|\b(?:don't|do not|never)\b.{0,18}\b(?:take|capture)\b|^(?:示例|例如|假设|如何|怎么)/iu.test(instruction)
  const shareDesktopCapture = /^(?:(?:请|麻烦|帮我)\s*)*(?:把|将)?(?:桌面|屏幕)截[图屏]\s*(?:发(?:送)?|上传|贴)(?:到|在)?(?:群里|本群|群内|这个群)[。！!]?$/u.test(instruction)
  return screenshot && (ownDevice || shareDesktopCapture) && !negated
}

export function ownerActionTools(text: string): GroupActionTool[] {
  const task = text.replace(/```[\s\S]*?```|^\s*>[^\n]*$/gmu, '').trim()
  if (!task || /^(?:不要|不用|无需|先别|别|如何|怎么|能否介绍|怎样|do not|dont|don't|how (?:do|can|to))/iu.test(task)) return []
  if (workRequest.test(task) ||
      /^(?:(?:请|麻烦|帮我)\s*)*(?:在本机|在电脑上)?(?:运行|执行).{0,28}(?:脚本|命令|代码)|^(?:please |can you )?(?:run|execute).{0,28}(?:script|command)\b/iu.test(task))
    return ['athena_work']
  const schedule = /(?:设置|设定|创建|安排|添加|新增|开启|帮我设).{0,18}(?:定时|提醒|计划任务)|(?:每天|每周|每月|工作日|明天|每隔|定期).{0,50}(?:提醒|通知|执行|检查|打开|运行)|\b(?:schedule|remind me|set (?:a|an) (?:timer|reminder|scheduled task))\b/iu.test(task)
  const browser = /浏览器|当前(?:网页|标签页)|网页|网址|网站|https?:\/\/|\bbrowser\b/iu.test(task)
  const computer = /(?:我的|这台|这部|本机|本地|电脑|桌面|计算机).{0,12}(?:电脑|计算机|桌面|系统|窗口|应用|程序)|电脑|计算机|桌面|访达|系统设置|计算器|记事本|任务管理器|\b(?:computer|desktop|finder)\b/iu.test(task)
  const action = /^(?:(?:请|麻烦|帮我|能不能|能否|please|can you|could you)\s*)*(?:用|在|从|通过|把|将|打开|查看|切换|检查|操作|控制|点击|输入|滚动|翻页|刷新|阅读|关闭|启动|选择|移动|返回|访问|查找|\b(?:open|visit|observe|inspect|check|control|click|type|scroll|switch|close|launch|navigate|select|find|read)\b)/iu.test(task)
  const files = /(?:本机|本地|桌面|电脑|计算机|下载目录|文稿目录|访达|文件夹|~\/|(?:desktop|documents|downloads|local)\b).{0,22}(?:文件|目录|资料|文档|有哪些|有什么|\bfiles?\b)|(?:文件|目录|文档|资料|\bfiles?\b).{0,22}(?:本机|本地|桌面|电脑|计算机)|~\/|\/(?:Users|home)\/|[A-Za-z]:\\/iu.test(task)
  const presentation = /(?:做(?:个|一份|一套|成)|制作|生成|创建|新建|产出|导出|交付|\b(?:make|create|produce|export|build)\b).{0,36}(?:pptx?|演示(?:文稿)?|幻灯片|\b(?:powerpoint|presentation|slides)\b)/iu.test(task) &&
    allowsAthenaApp(task, 'presentation', 'write')
  const namedApp = ATHENA_APPS.some(app => app !== 'browser' && allowsAthenaApp(task, app, 'read') &&
    (app !== 'presentation' || !presentation || /演示应用|演示工作区|当前演示|原有演示|EWork/iu.test(task)))
  const excludedWeb = restrictsWebLookup(task) || /不要搜索|不用搜索/iu.test(task)
  const tools: GroupActionTool[] = schedule ? ['athena_group_schedule'] : [
    ...(action && browser ? ['browser_use' as const] : []),
    ...(action && computer && !files && (!browser || /(?:电脑|桌面|计算机)[、，,及和与]|(?:同时|再|然后).{0,12}(?:电脑|桌面|计算机)/u.test(task)) ? ['computer_use' as const] : []),
    ...(files ? ['athena_local_files' as const] : []),
    ...(namedApp ? ['athena_client' as const] : []),
    ...(presentation ? ['athena_group_presentation' as const] : [])
  ]
  if ((presentation || !tools.length && (requestsWebLookup(task) || requestsGroupPublicLookup(task))) && !schedule && !excludedWeb && !groupActionIsPrivate(tools)) tools.push('web_search', 'web_fetch')
  return tools
}

const normalizeName = (name: string) => name.trim().replace(/^[@＠]/u, '').toLowerCase()
function recipient(value: unknown, participants: Participant[], allowProtocolKey = true) {
  if (typeof value !== 'string') return
  const name = normalizeName(value)
  const exact = allowProtocolKey && participants.find(item => item.id === name || item.key.toLowerCase() === name)
  if (exact) return exact
  const matches = participants.filter(item => normalizeName(item.name) === name || (item.alias && normalizeName(item.alias) === name))
  return matches.length === 1 ? matches[0] : undefined
}

function namesByPrefix(participants: Participant[]) {
  return [...new Set(participants.flatMap(item => [item.name, item.alias].filter((name): name is string => !!name)))].sort((a, b) => b.length - a.length)
}

function takeName(text: string, names: string[]) {
  const value = text.replace(/^\s*[@＠]?/u, '')
  const name = names.find(candidate => value.slice(0, candidate.length).toLowerCase() === candidate.toLowerCase() &&
    !/^[\w-]/u.test(value.slice(candidate.length)))
  if (name) return { name, rest: value.slice(name.length).trimStart() }
}

function assignmentsInText(text: string, participants: Participant[], includeNamedAssignments: boolean, scanInlineMentions = true): Handoffs {
  const names = namesByPrefix(participants)
  const assignments: Handoffs = new Map()
  for (const raw of text.split(/[\n。！？；]+/u)) {
    let line = raw.trim().replace(/^(?:\d+[.、)]|[-*•])\s*/u, '')
    if (!takeName(line, names) && !/^(?:请|让|交给|由|安排)/u.test(line))
      line = line.replace(/^[^，、：:]{1,16}[：:]\s*/u, '')
    const directive = /^(?:请|让|交给|由|安排)\s*/u.exec(line)?.[0] ?? ''
    let rest = line.slice(directive.length)
    let target = takeName(rest, names)
    const ids: string[] = []
    while (target) {
      const seat = recipient(target.name, participants, false)
      if (seat) ids.push(seat.id)
      rest = target.rest
      const next = /^(?:以及|和|与|及|、|，|,)\s*/u.exec(rest)?.[0]
      target = next ? takeName(rest.slice(next.length), names) : undefined
    }
    const task = rest.replace(/^[:：,，]\s*/u, '').trim()
    const explicit = /^[＠@]/u.test(line.slice(directive.length))
    if (!task || !(explicit || includeNamedAssignments && (directive || /^负责/u.test(task)))) continue
    for (const id of ids) if (!assignments.has(id)) assignments.set(id, task)
  }
  // Older model replies can put an explicit @ in the middle of a sentence.
  for (const marker of scanInlineMentions ? text.matchAll(/[@＠]/gu) : []) {
    const target = takeName(text.slice(marker.index + 1), names)
    if (!target) continue
    const seat = recipient(target.name, participants, false)
    const task = target.rest.split(/[\n。！？；@＠]/u)[0]?.replace(/^[:：,，]\s*/u, '').trim()
    if (seat && task && !assignments.has(seat.id)) assignments.set(seat.id, task)
  }
  return assignments
}

export function requestedGroupCollaboration(text: string, lead: Participant, participants: Participant[]) {
  const instruction = text.replaceAll(`@${lead.name}`, '').replaceAll(`＠${lead.name}`, '').replace(/^[\s,，:：]+/u, '').trim()
  if (/^(?:请)?(?:不要|别|不用|无需|不必|先别)/u.test(instruction)) return
  if (/^(?:请(?:你)?|帮我|你)?\s*(?:让|叫|组织|协调|召集|带上|邀请|把[^。！？；\n]{1,24}(?:分给|交给))\s*(?:大家|各位(?:智能体)?|群里(?:的)?(?:其他|所有)?智能体|其他(?:几[个位名])?智能体)[^。！？；\n]{0,32}(?:讨论|分工|协作|一起|共同|参与|评审|复核)/u.test(instruction) ||
    /^(?:请|帮我)?\s*(?:大家|各位(?:智能体)?|你们|群里(?:的)?智能体)\s*(?:在群里)?\s*(?:一起|共同|分工|讨论|协作)/u.test(instruction))
    return 'everyone' as const
  const named = assignmentsInText(instruction.replace(/^你(?=让|请|安排)/u, ''), participants, true, false)
  return named.size ? named : undefined
}

export function assignedGroupTask(text: string, name: string) {
  const prefix = `@${name} `
  return text.split('\n').reverse().find(line => line.startsWith(prefix))?.slice(prefix.length).trim()
}

export function isGroupSummaryTask(task: string | undefined) {
  return !!task && /(?:汇总|综合|整合)(?:本轮|最后|最终|大家|各方|所有|其他|同伴|结果|结论|排版)|(?:讨论|意见|结果|结论|排版)(?:的)?(?:汇总|综合|整合)|(?:负责收口|给出最终结论)/u.test(task)
}

export function groupAssistantReply(output: string, participants: Participant[], eligible: ReadonlySet<string>,
  requested?: 'everyone' | Handoffs) {
  const raw = output.trim()
  const json = raw.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/iu)?.[1] ?? raw
  let text = raw
  let status: unknown
  const handoffs: Handoffs = new Map()
  if (json.startsWith('{')) {
    try {
      const decision = JSON.parse(json)
      status = decision.status
      text = typeof decision.reply === 'string' ? decision.reply.trim() : ''
      if ((status === 'handoff' || requested) && Array.isArray(decision.handoffs)) {
        for (const entry of decision.handoffs) {
          const member = recipient(entry?.to ?? entry?.id, participants)
          if (member && eligible.has(member.id) && typeof entry?.task === 'string' && entry.task.trim() && !handoffs.has(member.id))
            handoffs.set(member.id, entry.task)
        }
      }
    } catch { text = '' }
  }

  if (!json.startsWith('{') || status === 'handoff' || requested) {
    for (const [id, task] of assignmentsInText(text, participants, !!requested || status === 'handoff')) {
      if (eligible.has(id) && !handoffs.has(id)) handoffs.set(id, task)
    }
  }
  if (requested === 'everyone') {
    const fallbackTasks = [
      '请围绕原始请求，提出一个已有分工尚未覆盖的具体做法。',
      '请从依据和可行性角度核对方案，补充容易遗漏的问题。',
      '请梳理可执行的下一步、先后顺序和仍需确认的事项。'
    ]
    let fallback = 0
    for (const id of eligible) if (!handoffs.has(id))
      handoffs.set(id, fallbackTasks[fallback++] ?? '请补充一项同伴尚未覆盖的具体意见，说明依据和影响。')
  } else if (requested) {
    for (const [id, task] of requested) if (eligible.has(id) && !handoffs.has(id)) handoffs.set(id, task)
  }

  const lines: string[] = []
  const groupAssignments: MessagingGroupAssignment[] = []
  let length = 0
  for (const member of participants) {
    const task = handoffs.get(member.id)?.replace(/\s+/gu, ' ').trim().slice(0, MESSAGING_GROUP_TASK_LIMIT)
    if (!task) continue
    const line = `@${member.name} ${task}`
    if (length + line.length + 1 > MESSAGING_TEXT_LIMIT - MESSAGING_GROUP_TASK_LIMIT) break
    length += line.length + 1
    groupAssignments.push({ assistantId: member.id, task })
    lines.push(line)
  }
  if (!lines.length) {
    if (status === 'handoff' || requested)
      return { text: `${text.slice(0, MESSAGING_TEXT_LIMIT - 24)}\n\n本轮没有可接续处理的智能体。`.trim(), mentions: [] }
    return { text: (text || '这次没能整理出可靠结论，请稍后再试。').slice(0, MESSAGING_TEXT_LIMIT), mentions: [] }
  }
  const tasks = lines.join('\n')
  const intro = text || '请各位按下面的分工处理并汇报。'
  return { text: `${intro.slice(0, MESSAGING_TEXT_LIMIT - tasks.length - 2)}\n\n${tasks}`,
    mentions: groupAssignments.map(item => item.assistantId), groupAssignments }
}
