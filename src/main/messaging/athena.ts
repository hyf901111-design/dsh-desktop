import { readInstructionSkills, type InstructionSkill } from '../../shared/assistant-instructions'
import type { AssistantSkill } from '../../shared/athena-profile'
import type { AssistantWorkRevision } from './assistant-work'
import { theaterBrief, theaterWritingGuide, wantsTheaterDeck, type TheaterBrief } from './theater-authoring'
import { composeTheaterDeck } from '../presentation/theater-deck'
import type { Deck } from '../presentation/store'
import { directTheaterBooking, validateTheaterRequest, type TheaterDirection } from './theater-direction'
import { lstat, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { extname, join } from 'node:path'
import type { ModelProviderGroup } from '@deepseek-ai/dsh-host-apiproxy/api'
import { defaultAthenaModel, type AthenaModel } from '../../../packages/dsh-research-task-runtime/athena-model.js'
import { primaryIntroduction, primaryReply } from '../../../packages/dsh-research-task-runtime/primary-identity.js'
import type { KnowledgeFolder } from '../../shared/knowledge-library'
import { cloudKnowledgeTextLimit } from '../../shared/cloud-knowledge'
import type { KnowledgeSearch } from '../knowledge/search'
import { ATHENA_APPS, type AthenaApp, MESSAGING_ATTACHMENT_COUNT, isMessagingGroupAssistant, MESSAGING_GROUP_TASK_LIMIT, MESSAGING_TEXT_LIMIT } from '../../shared/messaging'
import { label as workbookName } from '../../shared/spreadsheet/workbook'
import { allowsAthenaDelegate, allowsAthenaApp, allowsAthenaScheduleMessage, allowsAthenaSendMessage, publishedAppTitles } from '../../../packages/dsh-research-task-runtime/athena-intent.js'
import { packageAttachment } from './attachments'
import { GroupFileRequestError, GroupFileSelectionRequired, groupFileShareInput, readGroupTaskFiles, shareGroupTaskFile } from './group-task-files'
import { harnessRpc } from '../scheduled/task-runner'
import type { Schedule } from '../../shared/scheduled-tasks'
import { publicGroupFileKind, requestsGroupFileShare, type GroupActionTool } from './group-assistant-turn'
import { downloadGroupPublicImages, readGroupPublicFile, searchGroupPublicImages, type GroupPublicImage } from './group-public-file'
import type { PublicFileDownload } from '../public-file-download'
import type { MessagingStore, StoredAttachment } from './store'
import { validIdentifier } from './cloud'
import type { GroupHistoryRequest, GroupHistoryResult } from './group-context'

const outputLimit = 64 * 1024 * 1024
const documentApps = ['note', 'spreadsheet', 'presentation', 'research']
const sources = ['knowledge', 'shared', 'document', 'memory', 'sessions', 'messaging', 'athena_history'] as const
export type AthenaSource = typeof sources[number]
type ExternalSource = Exclude<AthenaSource, 'messaging' | 'athena_history'>
export type AthenaView = { app: AthenaApp; sessionId?: string; generation?: string; token?: string }
export type AthenaNavigation = { operation: 'open' | 'create' | 'use'; app: AthenaApp; from?: AthenaView; title?: string; groupBrowser?: true }
export type AthenaWorkspaceAction = { operation: 'catalog' } | {
  operation: 'execute'; capability: string; requestId: string; arguments: Record<string, unknown>
}

export class AthenaSessionRenewal extends Error {}
export class AthenaModelUnavailable extends Error {}

type GroupContext = 'current' | 'reference' | 'summary' | 'handoff'
type GroupKnowledge =
  | { status: 'unconfigured' | 'no_hit' | 'unavailable' }
  | { status: 'ready'; citations?: { name: string; excerpt: string; page?: number }[] }
type GroupFileIssue = { actionError: string; fileCandidates?: string[] }
type AthenaRunResult = { text: string; files: StoredAttachment[]; rotate?: boolean; groupWorkResult?: { completed: boolean; needsPreview?: boolean; privateText?: string } } & Partial<GroupFileIssue>
type DelegationDispatch = { messageId: string; status: 'dispatched' | 'queued' | 'unavailable'; group: string; assistant: string }
type DelegationStatus = {
  messageId: string
  status: 'queued' | 'waiting' | 'replied' | 'unavailable'
  group?: string
  reports?: Array<{ messageId: string; assistant: string; text: string; attachments: string[] }>
  refreshed: boolean
}
type DelegationReceipt = DelegationDispatch | DelegationStatus

const delegationLabels = {
  dispatched: '已派单', queued: '待发送', waiting: '等待回报', replied: '已收到回报', unavailable: '暂无法确认任务'
}

function delegationText(receipt: DelegationReceipt) {
  const group = receipt.group ? `「${receipt.group}」` : '原群'
  if ('assistant' in receipt) {
    if (receipt.status === 'queued') return `待发送。发给${group}的 ${receipt.assistant} 的任务已排队，连网后会继续发送。`
    if (receipt.status === 'unavailable') return `派单未确认发出。请到${group}核对发给 ${receipt.assistant} 的任务。`
    return `已派单。任务已发给${group}的 ${receipt.assistant}。你可以问我“这单有回报了吗？”`
  }
  const stale = receipt.refreshed ? '' : '暂时无法同步群消息，以下是本机已查到的进展。\n'
  if (receipt.status === 'queued') return stale + `待发送。${group}的任务仍在发送队列中。`
  if (receipt.status === 'waiting') return stale + `等待回报。本机还没有收到${group}这项任务的回报。`
  if (receipt.status === 'unavailable') return stale + `暂无法确认任务。可在${group}核对原消息是否仍在。`
  const reports = receipt.reports ?? []
  return [stale + `已收到回报。来源是${group}。`, ...reports.map(report => [
    report.assistant,
    report.text.replaceAll(receipt.messageId, '原派单').replaceAll(report.messageId, '本条回报'),
    report.attachments.length ? `群内附件 ${report.attachments.join('、')}` : ''
  ].filter(Boolean).join('\n'))].join('\n\n')
}

type Turn = {
  sessionId: string
  id: string
  owner: string
  text: string
  skillIds?: string[]
  profile?: { name: string; persona: string }
  primary?: boolean
  ownerApps?: true
  theater?: TheaterDirection
  model?: AthenaModel
  knowledgeFolderId?: string
  cloudKnowledge?: true
  source?: string
  history?: Array<{ id: string; speaker: string; text: string }>
  recentUserTexts?: string[]
  files: StoredAttachment[]
  groupTools?: GroupActionTool[]
  groupRequestId?: string
  progress?(label: string): void
  isCurrent(): boolean
  isVisible(): boolean
  signal: AbortSignal
  listRecipients?(query?: string): { items: Array<{ targetId: string; kind: 'direct' | 'group'; name: string; detail?: string; memberCount?: number }>; total: number }
  resolveRecipient?(targetId: string): { targetId: string; kind: 'direct' | 'group'; targetName: string }
  sendMessage?(targetId: string, text: string, signal: AbortSignal): Promise<{
    status: 'sent' | 'queued'; messageId: string; conversationId: string; targetId: string; targetName: string; kind: 'direct' | 'group'; createdAt: number
  }>
} & ({
  group: true; groupContext?: GroupContext; groupMemory?: true; knowledgeQuery?: string; collaborationRequested?: true
  roundPhase?: 'working' | 'closing'; groupRoom?: { roomId: string; assistantId: string }
  groupWork?: string
  groupWorkSource?: string
  publicLookup?: true
  isGroupWorkCurrent?(): boolean
  loadGroupWorkFiles?(): Promise<StoredAttachment[]>
  readGroupHistory?(options: GroupHistoryRequest, signal: AbortSignal): Promise<GroupHistoryResult>
} | {
  group?: undefined
  messages: MessagingStore['searchMessages']
  searchHistory: MessagingStore['athenaHistory']
  groupTaskStatus?(messageId: string, signal: AbortSignal): Promise<DelegationStatus>
  listGroupAssistants?(targetId: string): { group: string; assistants: Array<{ id: string; name: string; enabled: boolean }> }
  delegate?(targetId: string, seat: string, task: string, signal: AbortSignal): Promise<DelegationDispatch>
  workRevision?(): AssistantWorkRevision | undefined
  finalizeWork?(): void
  images(): Array<{ id: string; name: string; context?: string }>
  image(id: string): StoredAttachment | undefined
})
type ActiveTurn = { turn: Turn; transfer: string; view?: AthenaView; operation?: string; inserted: Map<string, unknown>;
  receipts: Map<string, { fingerprint: string; receipt: unknown }>
  messagingReceipts: Map<string, { fingerprint: string; receipt: Promise<unknown> }>
  authoring?: { brief: TheaterBrief; draft?: ReturnType<typeof composeTheaterDeck>; issue?: string; attempts: number }
  theaterReceipt?: string
  theaterEntered?: boolean
  talks?: Array<{ id: number; revision: number; title: string; org: string }>
  delegationReceipts: Map<string, DelegationReceipt>
  groupCandidates?: Map<string, Set<string>>
  groupSchedule?: { taskId: string; nextRun: number; timezone: string; groupReminder?: true }
  groupPresentation?: StoredAttachment
  sharedLocalFile?: StoredAttachment
  publicGroupFile?: Awaited<ReturnType<typeof readGroupPublicFile>>
  publicGroupFileAttempts?: number
  publicImageSearches?: number
  publicImages?: Map<string, GroupPublicImage>
  groupFileIssue?: GroupFileIssue
  groupDeviceStarted?: boolean
  groupBrowser?: (input: unknown, signal: AbortSignal) => Promise<unknown>
  workHistory?: Map<string, GroupHistoryResult['items'][number]>
}
type BoundGroupWork = {
  sessionId: string; outputFolder: string; reference: string; signal: AbortSignal
  owner?: string; workspaceId?: string; skillIds?: string[]
  privateProfile?: Turn['profile']
  isCurrent(): boolean
  readHistory?(options: GroupHistoryRequest, signal: AbortSignal): Promise<GroupHistoryResult>
}

function groupHistoryRequest(args: unknown): GroupHistoryRequest {
  const input = (args ?? {}) as Record<string, unknown>
  const { before, messageId } = input
  const query = typeof input.query === 'string' ? input.query.trim() : undefined
  if (Object.keys(input).some(key => !['query', 'before', 'messageId'].includes(key)) ||
      (input.query !== undefined && (query === undefined || query.length > 160)) ||
      (before !== undefined && !validIdentifier(before)) ||
      (messageId !== undefined && (!validIdentifier(messageId) || before !== undefined || query)))
    throw Error('群聊历史检索参数无效。')
  return { before, messageId, query }
}

function publicGroupFileReply(active: ActiveTurn) {
  const result = active.publicGroupFile
  if (result) return { text: ['公开附件来源：' + result.source, result.credit].filter(Boolean).join('\n'), files: [result.file] }
}

function asksForGroupReminder(text: string) {
  if (/(?:只|仅|单独|私下|私聊).{0,10}(?:提醒我|通知我|发给我)|\b(?:only|privately) remind me\b/iu.test(text)) return false
  return /(?:群聊|群里|群内|本群|这个群|这群|咱们群|群消息|提醒大家|通知大家|告诉大家|提醒群成员|通知群成员)|\b(?:in (?:this|the) group|remind everyone|notify the group)\b/iu.test(text)
}

export class AthenaService {
  private readonly active = new Map<string, ActiveTurn>()
  private readonly groupWorkContexts = new Map<string, BoundGroupWork>()
  private readonly rpc = harnessRpc(() => this.options.runtime())

  bindGroupWorkContext(requestId: string, scope: BoundGroupWork) {
    if (this.groupWorkContexts.has(requestId)) throw Error('群聊工作任务已存在。')
    this.groupWorkContexts.set(requestId, scope)
    return () => { this.groupWorkContexts.delete(requestId) }
  }

  constructor(private readonly options: {
    theater?(owner: string, operationId: string, args: Record<string, unknown>, signal: AbortSignal, view?: AthenaView, authored?: Deck): Promise<unknown>
    root: string
    runtime(): string | undefined
    token: string
    retrieve(source: ExternalSource, query: string, offset: number, sessionId: string, signal: AbortSignal): Promise<unknown>
    skills?(owner: string): AssistantSkill[]
    readSkill?(owner: string, id: string, work?: { sessionId: string; workspaceId: string }): Promise<{ content: string; directory?: string }>
    readSkillInstructions?(owner: string, id: string): Promise<{ content: string }>
    knowledgeFolders?(owner: string, signal: AbortSignal): Promise<KnowledgeFolder[]>
    searchKnowledgeFolder?(folderId: string, query: string, offset: number, owner: string, signal: AbortSignal): ReturnType<KnowledgeSearch['search']>
    readKnowledgeFolder?(folderId: string, id: string, offset: number, owner: string, signal: AbortSignal): Promise<unknown>
    retrieveCloudKnowledge?(source: 'knowledge' | 'document', query: string, offset: number, owner: string, signal: AbortSignal): Promise<unknown>
    navigate(command: AthenaNavigation, signal: AbortSignal, authored?: Deck): Promise<AthenaView>
    isWorkspaceCurrent(view: AthenaView, owner: string): boolean
    workspace(view: AthenaView, action: AthenaWorkspaceAction, turn: Turn, signal: AbortSignal): Promise<unknown>
    insertImage(view: AthenaView, file: StoredAttachment, page: number, turn: Turn, signal: AbortSignal): Promise<unknown>
    work?(turn: Turn): Promise<AthenaRunResult>
    groupPresentation?(input: unknown, check: () => void): Promise<StoredAttachment>
    publicGroupDownload?: PublicFileDownload
    groupSchedule?(input: { owner: string; messageId: string; text: string; schedule: Schedule; title: unknown; groupReminder?: { roomId: string; assistantId: string; body: string } },
      assertCurrent: () => void, signal: AbortSignal): Promise<NonNullable<ActiveTurn['groupSchedule']>>
    scheduleMessage?(input: {
      owner: string; requestId: string; targetId: string; targetName: string; kind: 'direct' | 'group'; text: string; title: unknown; schedule: Schedule; assistantName?: string
    }, assertCurrent: () => void, signal: AbortSignal): Promise<{ taskId: string; nextRun: number; timezone: string }>
    finish?(turn: Turn): void
  }) {}

  async models(signal: AbortSignal) {
    const result = await this.rpc<{ groups: ModelProviderGroup[] }>('llm.models', {}, undefined,
      AbortSignal.any([signal, AbortSignal.timeout(15_000)]))
    return result.groups
  }

  skills(owner: string) {
    if (!this.options.skills) throw Error('技能服务暂不可用。')
    return this.options.skills(owner)
  }

  async publishSkills(owner: string, selected: string[], ids: string[], previous: InstructionSkill[]) {
    if (!Array.isArray(ids) || ids.length > 32 || new Set(ids).size !== ids.length)
      throw Error('请选择最多 32 个不同的指令技能。')
    const snapshots = []
    for (const id of ids) {
      // Keep the exact version approved by the owner, even on devices without the package.
      const prior = previous.find(item => item.id === id)
      if (prior) { snapshots.push(prior); continue }
      const skill = this.skills(owner).find(item => item.id === id)
      const readInstructions = this.options.readSkillInstructions ?? this.options.readSkill
      if (!selected.includes(id) || !skill?.enabled || !skill.portableInstructions || !readInstructions)
        throw Error('请先选择可同步的本机技能。')
      const { content } = await readInstructions(owner, id)
      const instructions = content.replace(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/u, '').trim()
      try {
        snapshots.push(...readInstructionSkills([{ id, name: skill.name, description: skill.description, instructions }]))
      } catch (error) {
        throw Error('「' + skill.name + '」' + (error instanceof Error ? error.message : '未能同步，请检查技能内容。'))
      }
    }
    return readInstructionSkills(snapshots)
  }

  private skillList(scope: { owner?: string; skillIds?: string[] }) {
    if (!scope.owner || !scope.skillIds?.length || !this.options.skills) return
    const catalog = this.skills(scope.owner)
    return scope.skillIds.flatMap((id, index) => {
      const skill = catalog.find(item => item.id === id && item.enabled)
      return skill ? [{ key: 'S' + (index + 1), name: skill.name, description: skill.description.slice(0, 180) }] : []
    })
  }

  private async loadSkill(scope: Turn | BoundGroupWork, args: unknown, signal: AbortSignal) {
    const key = (args as { key?: unknown } | null)?.key
    const id = scope.skillIds?.find((_, i) => key === 'S' + (i + 1))
    if (!scope.owner || !id || !this.options.readSkill || !this.skillList(scope)?.some(item => item.key === key))
      throw Error('此技能未配置或已停用。')
    const work = 'workspaceId' in scope && scope.workspaceId
      ? { workspaceId: scope.workspaceId, sessionId: scope.sessionId } : undefined
    const result = await this.options.readSkill(scope.owner, id, work)
    signal.throwIfAborted()
    if (!scope.isCurrent()) throw Error('智能体技能配置已变化。')
    if (result.content.length > 100_000) throw Error('技能说明过长，请精简后重试。')
    return result
  }

  async knowledgeFolders(owner: string, signal: AbortSignal) {
    return await this.options.knowledgeFolders?.(owner, signal) ?? []
  }

  private groupAction(active: ActiveTurn | undefined, tool: unknown) {
    if (!active?.turn.groupTools?.some(name => name === tool) || !active.turn.isCurrent())
      throw Error('当前群聊消息未授权此操作，或操作已结束。')
    active.turn.signal.throwIfAborted()
    return active
  }

  private async deliverOnce(active: ActiveTurn, requestId: string, fingerprint: string, deliver: () => Promise<unknown>) {
    const existing = active.messagingReceipts.get(requestId)
    if (existing) {
      if (existing.fingerprint !== fingerprint) throw Error('请求标识已用于不同的代发操作。')
      return existing.receipt
    }
    if (active.messagingReceipts.size >= 5) throw Error('本轮主动发送消息数量已达上限。')
    const receipt = Promise.resolve().then(deliver)
    active.messagingReceipts.set(requestId, { fingerprint, receipt })
    try { return await receipt }
    catch (error) {
      active.messagingReceipts.delete(requestId)
      throw error
    }
  }

  groupComputerSignal(input: unknown, signal: AbortSignal) {
    const request = input as { agentSessionId?: unknown; op?: unknown }
    if (request?.op === 'release' || typeof request?.agentSessionId !== 'string' || !request.agentSessionId.startsWith('athena-'))
      return signal
    const active = this.groupAction([...this.active.values()].find(item => item.turn.sessionId === request.agentSessionId), 'computer_use')
    if (active.turn.primary && active.turn.ownerApps) {
      if (!active.view || !this.options.isWorkspaceCurrent(active.view, active.turn.owner) ||
          active.view.app === 'browser' || !allowsAthenaApp(active.turn.text, active.view.app, 'read', true))
        throw Error('请先打开本轮指定的应用，并保持该应用可见。')
    } else if (!active.groupDeviceStarted && !active.turn.isVisible()) throw Error('请在此电脑上保持群聊打开，再发起桌面操作。')
    active.groupDeviceStarted = true
    return AbortSignal.any([signal, active.turn.signal])
  }

  async groupBrowser(input: unknown, signal: AbortSignal, browser: {
    bindGroupBrowser(assertCurrent: () => void, signal: AbortSignal): Promise<NonNullable<ActiveTurn['groupBrowser']>>
  }) {
    const payload = input as { sessionId?: unknown }
    const active = this.groupAction([...this.active.values()].find(item => item.turn.sessionId === payload?.sessionId), 'browser_use')
    const scope = AbortSignal.any([signal, active.turn.signal])
    scope.throwIfAborted()
    if (active.operation) throw Error('请等待当前浏览器操作完成。')
    active.operation = 'group-browser'
    try {
      if (!active.view || active.view.app !== 'browser') {
        const from = active.view
        if (from ? !active.turn.primary || !active.turn.ownerApps || !this.options.isWorkspaceCurrent(from, active.turn.owner)
          : !active.turn.isVisible()) throw Error('请保持本轮获准的聊天或应用可见，再发起浏览器操作。')
        active.view = await this.options.navigate({ operation: 'open', app: 'browser', groupBrowser: true, ...(from && { from }) }, scope)
        active.groupBrowser = undefined
      }
      const view = active.view
      const assertCurrent = () => {
        this.groupAction(active, 'browser_use')
        if (!this.options.isWorkspaceCurrent(view, active.turn.owner))
          throw Error('当前浏览器已切换，请回到群聊后重试。')
      }
      active.groupBrowser ??= await browser.bindGroupBrowser(assertCurrent, scope)
      return await active.groupBrowser(input, scope)
    } finally {
      active.operation = undefined
    }
  }

  private async theaterAction(active: ActiveTurn, args: unknown, requestId: unknown, signal: AbortSignal, authored?: Deck) {
    const { turn } = active
    const { theater } = this.options
    if (turn.group || turn.groupTools?.length || !turn.primary || !turn.theater || !theater)
      throw Error('请在自己的主智能体私聊中直接提出剧院请求。')
    if (!args || typeof args !== 'object' || Array.isArray(args)) throw Error('缺少剧院操作参数。')
    const input = args as Record<string, unknown>
    validateTheaterRequest(turn.theater, turn.text, input)
    const mutation = input.action === 'reserve' || input.action === 'cancel'
    if (mutation && (typeof requestId !== 'string' || !requestId.trim() || requestId.length > 100))
      throw Error('请提供预约操作标识。')
    if (active.operation) throw Error('请等待上一项客户端操作完成。')
    if (input.action === 'cancel') {
      const candidates = active.talks?.filter(t => !input.org || t.org === input.org) ?? []
      const target = candidates.find(t => t.id === input.id && t.revision === input.revision)
      if (!target || candidates.length > 1 && !turn.text.includes(target.title) && !turn.text.includes('#' + target.id))
        throw Error('请先查看本人排期，有多场时请主人指明要取消的标题或编号。')
      input.org = target.org
    }
    const run = async () => {
      if (active.theaterReceipt && mutation) throw Error('本轮已完成一项排期变更，请勿重复操作。')
      const view = active.view
      if (!turn.isCurrent() || !active.theaterEntered && !(view ? this.options.isWorkspaceCurrent(view, turn.owner) : turn.isVisible()))
        throw Error('当前对话或工作区已切换。')
      active.operation = 'theater'
      turn.progress?.(mutation ? '正在办理演讲预约' : '正在核对剧院排期')
      try {
        const result = await theater(turn.owner, JSON.stringify([turn.id, requestId]), input, signal, view, authored) as {
          items?: Array<{ mine: boolean; id: number; revision: number; title: string; org?: string }>
          org: string; title: string; startsAt: string; endsAt: string; status: string; message?: string
        }
        if (input.action !== 'status') { active.theaterEntered = true; active.view = undefined }
        if (result.items) active.talks = result.items.filter(t => t.mine).map(t => ({ ...t, org: t.org ?? result.org }))
        if (input.action === 'reserve') active.theaterReceipt = '已预约方达剧院《' + result.title + '》，北京时间 ' +
          result.startsAt.replace('T', ' ') + ' 至 ' + result.endsAt.replace('T', ' ') + '。' +
          (result.status === 'scheduled' ? '已安排自动演讲，到点会进场播放《' + input.deckTitle +
            '》，逐页朗读备注。请保持这台电脑唤醒、客户端运行、账号在线。' : '本次仅预约了时段。')
        if (input.action === 'cancel') active.theaterReceipt = result.message
        return result
      } finally { active.operation = undefined }
    }
    return mutation ? this.deliverOnce(active, 'theater:' + requestId, JSON.stringify(['theater', input]), run) : run()
  }

  // A model can submit text, not a navigation sequence. Until every page is
  // complete no draft is persisted, no view changes, and no slot is requested.
  private stageTalk(active: ActiveTurn, args: unknown) {
    const plan = active.authoring!
    if (plan.draft) return { status: 'ready', pages: plan.draft.deck.slides.length }
    if (plan.attempts >= 4) return { status: 'failed', message: plan.issue }
    plan.attempts++
    try {
      const input = args as Record<string, unknown>
      if (input?.action !== 'compose') throw Error('请先一次性提交 compose 的全部正文和备注。')
      plan.draft = composeTheaterDeck(plan.brief, active.turn.text, input)
      return { status: 'ready', pages: plan.draft.deck.slides.length }
    } catch (error) {
      plan.issue = error instanceof Error ? error.message : '文稿内容不完整。'
      return { status: plan.attempts < 4 ? 'revise' : 'failed', message: plan.issue }
    }
  }

  private async presentDraft(active: ActiveTurn): Promise<AthenaRunResult> {
    const { turn } = active
    const { brief, draft, issue } = active.authoring!
    if (!draft) return { files: [], text: '未完成制稿，尚未预约。' + (issue ||
      (brief.title ? '未收到完整的正文和逐页备注。' : '请明确要制作的演讲主题。')) }
    const { deck, seconds } = draft
    const { signal, owner } = turn
    const booking = { action: 'reserve', title: deck.title, deckTitle: deck.title, startsAt: brief.startsAt, endsAt: brief.endsAt }
    let saved = ''
    try {
      signal.throwIfAborted()
      if (!turn.isCurrent() || !turn.isVisible() || !this.options.theater) throw Error('请回到主智能体私聊后重试。')
      validateTheaterRequest('present', turn.text, booking)
      turn.progress?.('正在保存并核对 ' + deck.slides.length + ' 页演示和讲稿')
      const view = await this.options.navigate({ operation: 'create', app: 'presentation', title: deck.title }, signal, deck)
      signal.throwIfAborted()
      if (view.app !== 'presentation' || !view.sessionId || !view.generation ||
          !turn.isCurrent() || !this.options.isWorkspaceCurrent(view, owner)) throw Error('无法确认本轮新建的文稿。')
      active.view = view
      saved = '已保存《' + deck.title + '》共 ' + deck.slides.length + ' 页，每页均有备注。预计朗读约 ' + seconds + ' 秒，不含投影和翻页准备时间。'
      await this.theaterAction(active, booking, 'authored-talk', signal, deck)
      return { files: [], text: saved + (active.theaterReceipt || '未收到预约回执，请查看排期。') }
    } catch (error) {
      signal.throwIfAborted()
      const detail = error instanceof Error ? error.message : '请核对文稿和时段。'
      return { files: [], text: (saved || '制稿未核实，尚未预约。') + (saved ? '未确认自动演讲安排。' : '') + detail }
    }
  }

  async action(value: unknown, requestSignal: AbortSignal) {
    const { turnId, operation, sessionId, source, query, title, offset = 0, app, capability, arguments: args, requestId, assetId, page = 1 } = (value ?? {}) as Record<string, unknown>
    if (operation === 'group-work-context' || operation === 'group-work-history' || operation === 'group-work-skill') {
      const scope = typeof turnId === 'string' && this.groupWorkContexts.get(turnId)
      if (!scope || scope.sessionId !== sessionId || !scope.isCurrent()) throw Error('当前群聊工作任务的授权已结束。')
      const signal = AbortSignal.any([requestSignal, scope.signal])
      signal.throwIfAborted()
      if (operation === 'group-work-context')
        return { skills: this.skillList(scope), outputFolder: scope.outputFolder, reference: scope.reference, canReadHistory: !!scope.readHistory, privateProfile: scope.privateProfile }
      if (operation === 'group-work-skill') {
        if (!scope.workspaceId) throw Error('当前工作区不可用。')
        const skill = await this.loadSkill(scope, args, signal)
        if (this.groupWorkContexts.get(turnId as string) !== scope) throw Error('工作任务已结束。')
        return skill
      }
      if (!scope.readHistory) throw Error('只能检索本轮所在的群聊。')
      const history = await scope.readHistory(groupHistoryRequest(args), signal)
      signal.throwIfAborted()
      if (!scope.isCurrent() || this.groupWorkContexts.get(turnId as string) !== scope)
        throw Error('当前群聊工作任务的授权已结束。')
      return history
    }
    const active = typeof turnId === 'string' && this.active.get(turnId)
    if (!active || !active.turn.isCurrent()) throw Error('Athena 会话已结束。')
    const { turn } = active
    const signal = AbortSignal.any([requestSignal, turn.signal])
    signal.throwIfAborted()
    if (active.authoring) {
      if (operation !== 'theater') throw Error('本轮仅接受演示正文与逐页备注，客户端将负责保存和预约。')
      return this.stageTalk(active, args)
    }
    if (operation === 'assistant-skill') {
      if (turn.group || turn.groupTools?.length) throw Error('当前任务未授权调用个人技能。')
      const skill = await this.loadSkill(turn, args, signal)
      if (this.active.get(turn.id) !== active) throw Error('会话已结束。')
      return skill
    }
    if (operation === 'group-history') {
      if (!turn.group || !turn.readGroupHistory) throw Error('只能检索本轮所在的群聊。')
      const result = await turn.readGroupHistory(groupHistoryRequest(args), signal)
      if (turn.groupWork) {
        const history = active.workHistory ??= new Map()
        for (const item of result.items) history.set(item.messageId, item)
        while (history.size > 12) history.delete(history.keys().next().value!)
      }
      return result
    }
    if (operation === 'group-progress') {
      this.groupAction(active, capability)
      const labels: Record<GroupActionTool, string> = {
        athena_group_schedule: '正在设置定时任务',
        athena_messaging: '正在处理代发消息',
        browser_use: '正在操作浏览器',
        computer_use: '正在操作本机',
        athena_client: '正在操作 EWork',
        athena_local_files: '正在读取本机文件',
        athena_share_local_file: '正在查找本机文件',
        athena_group_screenshot: '正在准备截图',
        athena_group_presentation: '正在制作演示文稿',
        athena_group_public_file: '正在取得公开群附件',
        web_search: '正在查找公开资料',
        web_fetch: '正在核对公开来源',
        athena_work: '正在工作模式执行'
      }
      turn.progress?.(labels[capability as GroupActionTool])
      return { ok: true }
    }
    if (operation === 'group-public-file') {
      this.groupAction(active, 'athena_group_public_file')
      const kind = turn.group && turn.groupRoom && turn.groupRequestId && publicGroupFileKind(turn.text)
      if (!kind) throw Error('当前主人消息未授权获取公开群附件。')
      const input = args as { url?: unknown; query?: unknown; imageIds?: unknown } | undefined
      if (!input || Object.keys(input).length !== 1 ||
          !(typeof input.url === 'string' || typeof input.query === 'string' ||
            Array.isArray(input.imageIds) && input.imageIds.length > 0 && input.imageIds.length <= 3 &&
            input.imageIds.every(id => typeof id === 'string' && /^\d{1,16}$/.test(id))))
        throw Error('请提供公开 HTTPS 地址、图片搜索关键词或本轮搜索返回的图片编号。')
      if (!active.publicGroupFile) {
        if (active.operation) throw Error('请等待本轮的上一项操作完成。')
        active.operation = operation
        try {
          if (typeof input.query === 'string') {
            const query = input.query.trim()
            if (kind !== 'image' || query.length < 2 || query.length > 160 || /[:/\\@\p{Cc}\p{Cf}]/u.test(query))
              throw Error('请使用本轮公开图片主题的简短关键词。')
            if ((active.publicImageSearches ?? 0) >= 2) throw Error('本轮已查询图片目录，请选择已有结果或其他公开来源。')
            active.publicImageSearches = (active.publicImageSearches ?? 0) + 1
            const candidates = await searchGroupPublicImages(query, signal, this.options.publicGroupDownload)
            this.groupAction(active, 'athena_group_public_file')
            active.publicImages ??= new Map()
            for (const candidate of candidates) active.publicImages.set(candidate.id, candidate)
            return { status: 'candidates', images: candidates.map(({ files: _, ...candidate }) => candidate) }
          }
          if ((active.publicGroupFileAttempts ?? 0) >= 4) throw Error('本轮已尝试多个来源，请说明实际取得的结果。')
          const imageIds = Array.isArray(input.imageIds) ? [...new Set(input.imageIds as string[])] : undefined
          const candidates = imageIds?.map(id => active.publicImages?.get(id))
          if (candidates && (kind !== 'image' || !candidates.every((item): item is GroupPublicImage => !!item)))
            throw Error('只能选择本轮搜索返回的图片编号。')
          active.publicGroupFileAttempts = (active.publicGroupFileAttempts ?? 0) + 1
          const deadline = AbortSignal.any([signal, AbortSignal.timeout(25_000)])
          const result = candidates
            ? await downloadGroupPublicImages(candidates, deadline, this.options.publicGroupDownload)
            : await readGroupPublicFile(input.url, kind, turn.text, deadline, this.options.publicGroupDownload)
          deadline.throwIfAborted()
          this.groupAction(active, 'athena_group_public_file')
          active.publicGroupFile = result
        } finally { active.operation = undefined }
      }
      const { file, source: publicSource, credit } = active.publicGroupFile
      return { status: 'ready', ...file.attachment, source: publicSource, credit }
    }
    if (operation === 'group-share-file') {
      this.groupAction(active, 'athena_share_local_file')
      if (!turn.group || !turn.groupRoom || !turn.groupRequestId || !requestsGroupFileShare(turn.text))
        throw Error('这条消息没有授权将本机文件发到本群。')
      if (active.operation) throw Error('请等待本轮的上一项操作完成。')
      active.operation = operation
      try {
        if (!active.sharedLocalFile) {
          const file = await shareGroupTaskFile(turn.text, groupFileShareInput(turn.text) ?? args, signal)
          signal.throwIfAborted()
          this.groupAction(active, 'athena_share_local_file')
          active.sharedLocalFile = file
          turn.progress?.('正在准备群附件')
        }
        return { status: 'succeeded', name: active.sharedLocalFile.attachment.name }
      } catch (error) {
        signal.throwIfAborted()
        this.groupAction(active, 'athena_share_local_file')
        const actionError = error instanceof GroupFileRequestError ? error.message : '未能读取指定的本机文件。'
        active.groupFileIssue = { actionError, ...(error instanceof GroupFileSelectionRequired && { fileCandidates: error.candidates }) }
        throw Error(actionError)
      } finally { active.operation = undefined }
    }
    if (operation === 'group-files' || operation === 'group-presentation') {
      const tool = operation === 'group-files' ? 'athena_local_files' : 'athena_group_presentation'
      const check = () => { signal.throwIfAborted(); this.groupAction(active, tool) }
      check()
      if (active.operation) throw Error('请等待本轮的上一项操作完成。')
      active.operation = operation
      try {
        if (operation === 'group-files') {
          const result = await readGroupTaskFiles(turn.text, args, signal)
          check()
          return result
        }
        if (!this.options.groupPresentation) throw Error('演示文稿导出暂不可用。')
        if (!active.groupPresentation) {
          const file = await this.options.groupPresentation(args, check)
          check()
          active.groupPresentation = file
        }
        return { status: 'succeeded', file: active.groupPresentation.attachment.name }
      } finally { active.operation = undefined }
    }
    if (operation === 'group-schedule') {
      if (!turn.groupRequestId || !this.options.groupSchedule)
        throw Error('群聊的这项能力不可用。')
      const assertCurrent = () => { signal.throwIfAborted(); this.groupAction(active, 'athena_group_schedule') }
      assertCurrent()
      if (active.groupSchedule) return active.groupSchedule
      const { groupMessage, ...schedule } = (args ?? {}) as Schedule & { groupMessage?: unknown }
      let groupReminder: { roomId: string; assistantId: string; body: string } | undefined
      if (turn.group && asksForGroupReminder(turn.text)) {
        if (!turn.groupRoom || typeof groupMessage !== 'string' || !groupMessage.trim() || groupMessage.length > 1000)
          throw Error('请提供发到本群的提醒正文。')
        groupReminder = { ...turn.groupRoom, body: groupMessage.trim() }
      }
      return active.groupSchedule = await this.options.groupSchedule({
        owner: turn.owner, messageId: turn.groupRequestId, text: turn.text, title, schedule, groupReminder
      }, assertCurrent, signal)
    }
    if (operation === 'messaging-delegation-status') {
      const { messageId } = (args ?? {}) as Record<string, unknown>
      if (turn.group || !turn.groupTaskStatus || !validIdentifier(messageId)) throw Error('请先从当前会话确认要查的派单记录。')
      const receipt = await turn.groupTaskStatus(messageId, signal)
      active.delegationReceipts.set(receipt.messageId, receipt)
      return { ...receipt, displayStatus: delegationLabels[receipt.status] }
    }
    if (operation === 'messaging-group-assistants' || operation === 'messaging-delegate') {
      if (turn.group || turn.groupTools?.length) throw Error('请在与自己智能体的私聊中派单。')
      const { targetId, assistantId, task } = (args ?? {}) as Record<string, unknown>
      if (typeof targetId !== 'string' || !targetId.startsWith('group:') || targetId.length > 220)
        throw Error('请先核实目标群聊。')
      if (operation === 'messaging-group-assistants') {
        if (!turn.listGroupAssistants) throw Error('当前会话无法读取群智能体名单。')
        const result = turn.listGroupAssistants(targetId)
        active.groupCandidates ??= new Map()
        active.groupCandidates.set(targetId, new Set(result.assistants.filter(seat => seat.enabled).map(seat => seat.id)))
        return result
      }
      if (!turn.delegate || !allowsAthenaDelegate(turn.text, turn.recentUserTexts))
        throw Error('请由用户明确授权在目标群派单。')
      if (!isMessagingGroupAssistant(assistantId) || typeof task !== 'string' || !task.trim() ||
          task.length > MESSAGING_GROUP_TASK_LIMIT || typeof requestId !== 'string' || !requestId.trim() || requestId.length > 100)
        throw Error('请提供有效的群智能体、任务和请求编号。')
      if (!active.groupCandidates?.get(targetId)?.has(assistantId)) throw Error('请先核实该群里已启用的智能体。')
      const text = task.trim()
      const fingerprint = JSON.stringify(['delegate', targetId, assistantId, text])
      return this.deliverOnce(active, requestId, fingerprint, async () => {
        const receipt = await turn.delegate!(targetId, assistantId, text, signal)
        active.delegationReceipts.set(receipt.messageId, receipt)
        return { ...receipt, displayStatus: delegationLabels[receipt.status] }
      })
    }
    const isMessagingOperation = operation === 'messaging-recipients' || operation === 'messaging-send' || operation === 'messaging-schedule-send'
    if (isMessagingOperation && (turn.group || turn.groupTools?.length)) this.groupAction(active, 'athena_messaging')
    if (operation === 'messaging-recipients') {
      if (!turn.listRecipients) throw Error('当前会话不支持查询易沟通联系人。')
      if (query !== undefined && (typeof query !== 'string' || query.length > 120 || query.includes('\0')))
        throw Error('联系人查询参数无效。')
      return turn.listRecipients(query)
    }
    if (operation === 'messaging-send') {
      const sendMessage = turn.sendMessage
      if (!sendMessage) throw Error('当前会话不支持主动发送易沟通消息。')
      const recent = turn.group ? [] : (turn.recentUserTexts ?? [])
      if (!allowsAthenaSendMessage(turn.text, recent))
        throw Error('当前用户消息未明确要求发送消息给其他联系人或群聊。')
      const { targetId, text } = (args ?? {}) as Record<string, unknown>
      if (typeof targetId !== 'string' || !targetId.trim() || targetId.length > 220 ||
          typeof text !== 'string' || !text.trim() || text.length > MESSAGING_TEXT_LIMIT ||
          typeof requestId !== 'string' || !requestId.trim() || requestId.length > 100)
        throw Error('发送消息参数无效。')
      const fingerprint = JSON.stringify(['send', targetId, text.trim()])
      return this.deliverOnce(active, requestId, fingerprint, () => sendMessage(targetId, text.trim(), signal))
    }
    if (operation === 'messaging-schedule-send') {
      const { resolveRecipient } = turn
      const { scheduleMessage } = this.options
      if (!resolveRecipient || !scheduleMessage)
        throw Error('当前会话不支持定时发送易沟通消息。')
      const recent = turn.group ? [] : (turn.recentUserTexts ?? [])
      if (!allowsAthenaScheduleMessage(turn.text, recent))
        throw Error('当前用户消息未明确要求定时发送消息给其他联系人或群聊。')
      const { targetId, text, ...schedule } = (args ?? {}) as Record<string, unknown>
      if (typeof targetId !== 'string' || !targetId.trim() || targetId.length > 220 ||
          typeof text !== 'string' || !text.trim() || text.length > MESSAGING_TEXT_LIMIT ||
          typeof requestId !== 'string' || !requestId.trim() || requestId.length > 100)
        throw Error('定时发送消息参数无效。')
      const fingerprint = JSON.stringify(['schedule', targetId, text.trim(), title ?? '', schedule])
      const assertCurrent = () => {
        signal.throwIfAborted()
        if (!turn.isCurrent()) throw Error('Athena 会话已结束。')
        if (turn.group || turn.groupTools?.length) this.groupAction(active, 'athena_messaging')
      }
      return this.deliverOnce(active, requestId, fingerprint, async () => {
        assertCurrent()
        const target = resolveRecipient(targetId)
        const saved = await scheduleMessage({
          owner: turn.owner, requestId, targetId: target.targetId, targetName: target.targetName,
          kind: target.kind, text: text.trim(), title, schedule: schedule as Schedule, assistantName: turn.profile?.name
        }, assertCurrent, signal)
        return { status: 'scheduled', ...saved, targetId: target.targetId, targetName: target.targetName, kind: target.kind }
      })
    }
    if (operation === 'theater') return this.theaterAction(active, args, requestId, signal)
    if (turn.group || turn.groupTools?.length) {
      this.groupAction(active, 'athena_client')
      if (!['open', 'create', 'use', 'catalog', 'execute'].includes(String(operation)))
        throw Error('这项 EWork 操作仅在本人智能体私聊中可用。')
    }
    if (!turn.group && operation === 'images') return { items: turn.images() }
    if (operation === 'open' || operation === 'create' || operation === 'use' || operation === 'catalog' || operation === 'execute' || operation === 'insert_image') {
      if (active.operation) throw Error('请等待上一项客户端操作完成，再继续下一步。')
      const from = active.view
      const ownerApps = !!turn.primary && !!turn.ownerApps
      if ((turn.group || turn.knowledgeFolderId || turn.cloudKnowledge) && (app === 'knowledge' || from?.app === 'knowledge'))
        throw Error('请通过当前智能体的知识库检索读取所选知识库。')
      const current = () => turn.isCurrent() && (from ? this.options.isWorkspaceCurrent(from, turn.owner) : turn.isVisible())
      if (!current()) throw Error('工作区或账号已切换。请回到 Athena 对话后重试。')
      active.operation = operation
      turn.progress?.(from?.app === 'presentation' || app === 'presentation' ? '正在操作演示文稿' : '正在操作 EWork')
      try {
        if (operation === 'open' || operation === 'create' || operation === 'use') {
          if (!ATHENA_APPS.some(item => item === app) || operation !== 'open' && !documentApps.some(item => item === app) ||
              !allowsAthenaApp(turn.text, app as AthenaApp, operation === 'create' ? 'write' : 'read', ownerApps))
            throw Error('当前消息未明确要求打开或编辑此应用。')
          const createsSpreadsheet = operation === 'create' && app === 'spreadsheet'
          const acceptsTitle = operation === 'use' || (operation === 'create' && app === 'presentation') || createsSpreadsheet || app === 'published'
          if (app === 'published' && (typeof title !== 'string' || !publishedAppTitles(turn.text).includes(title.trim())))
            throw Error('请使用本轮明确要求打开的完整应用名称。')
          if (title !== undefined && (!acceptsTitle || typeof title !== 'string' || !title.trim() || title.length > 180 ||
              !turn.text.normalize('NFKC').toLowerCase().includes(title.trim().normalize('NFKC').toLowerCase())))
            throw Error('请使用当前用户明确指定的完整项目标题。')
          const named = typeof title === 'string' ? { title: createsSpreadsheet ? workbookName(title.trim()) : title.trim() } : undefined
          const view = await this.options.navigate({ operation, app: app as AthenaApp, from, ...named }, signal)
          signal.throwIfAborted()
          if (!turn.isCurrent() || !this.options.isWorkspaceCurrent(view, turn.owner)) throw Error('工作区切换未确认。')
          if (from?.app === 'browser') active.groupBrowser = undefined
          active.view = view
          return { status: 'succeeded', app: view.app, project: !!view.sessionId, ...named }
        }
        if (!from || !allowsAthenaApp(turn.text, from.app, 'read', ownerApps)) throw Error('请先进入本轮任务指定的应用。')
        if (operation === 'catalog') return await this.options.workspace(from, { operation }, turn, signal)
        if (operation === 'execute') {
          if (typeof capability !== 'string' || !capability || capability.length > 100 || typeof requestId !== 'string' || !requestId || requestId.length > 100 ||
              !args || typeof args !== 'object' || Array.isArray(args)) throw Error('客户端操作参数无效。')
          const fingerprint = JSON.stringify([from.app, from.token ?? from.sessionId, capability, args])
          const executed = active.receipts.get(requestId)
          if (executed) {
            if (executed.fingerprint !== fingerprint) throw Error('请求标识已用于不同操作。')
            return executed.receipt
          }
          if (active.receipts.size >= 32) throw Error('本轮客户端操作数量已达上限。')
          const receipt = await this.options.workspace(from, { operation, capability, requestId, arguments: args as Record<string, unknown> }, turn, signal)
          active.receipts.set(requestId, { fingerprint, receipt })
          return receipt
        }
        if (from.app !== 'presentation' || !allowsAthenaApp(turn.text, 'presentation', 'write', ownerApps) ||
            typeof assetId !== 'string' || !assetId || assetId.length > 128 || typeof page !== 'number' || !Number.isInteger(page) || page < 1 || page > 1000)
          throw Error('演示图片插入参数无效。')
        const operationId = JSON.stringify([from.sessionId, assetId, page])
        if (active.inserted.has(operationId)) return active.inserted.get(operationId)
        if (active.inserted.size >= 32) throw Error('本轮插图数量已达上限。')
        const file = await this.loadImage(active, assetId, signal)
        if (!file || !current()) throw Error('找不到当前聊天中的这张图片，或工作区已切换。')
        const receipt = await this.options.insertImage(from, file, page, turn, signal)
        active.inserted.set(operationId, receipt)
        return receipt
      } finally { active.operation = undefined }
    }
    const maxOffset = source === 'document' && turn.cloudKnowledge ? cloudKnowledgeTextLimit : 10_000
    if (turn.group || operation !== 'search' || !sources.some(item => item === source) ||
        typeof query !== 'string' || (!query.trim() && !(source === 'messaging' && typeof title === 'string' && title.trim())) || query.length > 400 || query.includes('\0') ||
        typeof offset !== 'number' || !Number.isSafeInteger(offset) || offset < 0 || offset > maxOffset ||
        (title !== undefined && (typeof title !== 'string' || title.length > 180))) throw Error('Athena 检索参数无效。')
    if (source === 'messaging') {
      const items = turn.messages(query.trim(), typeof title === 'string' ? title.trim() : undefined, offset)
      return { items, nextOffset: items.length === 15 ? offset + items.length : null }
    }
    if (source === 'athena_history') {
      const items = turn.searchHistory(query, offset)
      return { items, nextOffset: items.length === 15 ? offset + items.length : null }
    }
    if (turn.cloudKnowledge && (source === 'knowledge' || source === 'document' || source === 'shared')) {
      if (source === 'shared') throw Error('只能读取当前智能体所选的云端知识库。')
      const result = await this.options.retrieveCloudKnowledge?.(source, query.trim(), offset, turn.owner, signal)
      signal.throwIfAborted()
      if (!turn.isCurrent() || !result) throw Error('当前智能体所选的云端知识库暂不可用。')
      return result
    }
    if (turn.knowledgeFolderId && ['knowledge', 'shared', 'document'].includes(String(source))) {
      const id = turn.knowledgeFolderId
      const result = source === 'knowledge' ? await this.options.searchKnowledgeFolder?.(id, query.trim(), offset, turn.owner, signal)
        : source === 'document' ? await this.options.readKnowledgeFolder?.(id, query.trim(), offset, turn.owner, signal) : undefined
      signal.throwIfAborted()
      if (!turn.isCurrent() || !result) throw Error('只能读取当前智能体所选的知识库文件夹。')
      return result
    }
    const result = await this.options.retrieve(source as ExternalSource, query.trim(), offset, turn.sessionId, signal)
    signal.throwIfAborted()
    return result
  }

  private async loadImage(active: ActiveTurn, id: string, signal: AbortSignal) {
    if (!/^generated-[0-3]$/u.test(id)) return active.turn.group ? undefined : active.turn.image(id)
    const path = join(active.transfer, id)
    const stat = await lstat(path).catch(() => undefined)
    if (!stat?.isFile() || stat.size > outputLimit) return undefined
    return packageAttachment('生成图片', await readFile(path, { signal }), outputLimit)
  }

  private async runWork(turn: Turn, text = turn.text, workHistory?: ActiveTurn['workHistory']): Promise<AthenaRunResult> {
    if (!turn.isCurrent() || !this.options.work) throw Error('当前工作任务的授权已结束。')
    if (!turn.group) return this.options.work(turn)
    const isCurrent = () => !!turn.isGroupWorkCurrent?.()
    if (!isCurrent()) throw Error('当前群聊工作任务的授权已结束。')
    try {
      const files = await turn.loadGroupWorkFiles?.() ?? []
      const initial = turn.source ?? turn.groupWorkSource
      const lookedUp = [...(workHistory?.values() ?? [])].slice(-4).map(item => ({ ...item, text: item.text.slice(0, 200) }))
      const source = lookedUp.length ? [initial, JSON.stringify({ lookedUp })].filter(Boolean).join('\n') : initial
      const result = await this.options.work({ ...turn, text, files, source, isCurrent, model: turn.model ?? defaultAthenaModel })
      return result
    } catch (error) {
      if (!isCurrent()) throw error
      return { groupWorkResult: { completed: false }, files: [], text: '工作执行中断。执行记录可在「来自聊天的工作」查看。' }
    }
  }

  async run(turn: Turn): Promise<AthenaRunResult> {
    if (turn.groupTools?.includes('athena_work')) return this.runWork(turn)
    if (!turn.theater && turn.primary && turn.profile && !turn.files.length && !turn.groupTools?.length &&
        !(turn.group && (turn.roundPhase || turn.collaborationRequested || turn.groupWork))) {
      const introduction = primaryIntroduction(turn.profile.name, turn.text)
      if (introduction && !turn.signal.aborted && turn.isCurrent()) return { text: introduction, files: [] }
    }
    const sessionId = turn.sessionId
    const cwd = join(this.options.root, sessionId)
    const transfer = await mkdtemp(join(tmpdir(), 'ework-athena-'))
    const active: ActiveTurn = { turn, transfer, inserted: new Map(), receipts: new Map(), messagingReceipts: new Map(), delegationReceipts: new Map() }
    this.active.set(turn.id, active)
    try {
      if (turn.theater && turn.primary && !turn.group && !turn.files.length && !turn.source) {
        const booking = !wantsTheaterDeck(turn.text) && directTheaterBooking(turn.text, turn.theater)
        if (booking) {
          try {
            await this.action({ turnId: turn.id, operation: 'theater', requestId: 'reservation', arguments: booking }, turn.signal)
            return { text: active.theaterReceipt || '未收到剧院确认，请查看排期。', files: [] }
          } catch (error) {
            if (turn.signal.aborted) throw error
            return { text: error instanceof Error ? error.message : '剧院操作未完成，请查看排期。', files: [] }
          }
        }
      }
      if (turn.primary && !turn.group && !turn.groupTools?.length && turn.theater === 'present' && this.options.theater) {
        try {
          const brief = theaterBrief(turn.text)
          if (brief) {
            active.authoring = { brief, attempts: 0 }
            turn.progress?.('正在撰写 ' + brief.pages + ' 页演示和逐页讲稿')
          }
        } catch (error) {
          return { text: (error instanceof Error ? error.message : '请核对演讲要求。') + '尚未预约。', files: [] }
        }
      }
      const requestedFile = turn.group && turn.groupTools?.includes('athena_share_local_file') && groupFileShareInput(turn.text)
      if (requestedFile) {
        await this.action({ turnId: turn.id, operation: 'group-share-file', arguments: requestedFile }, turn.signal)
        if (active.sharedLocalFile) return { text: '已找到指定文件。', files: [active.sharedLocalFile] }
      }
      const host = this.options.runtime()
      if (!host) throw Error('Athena 正在连接，请稍后重试。')
      const knowledge = turn.group && !turn.groupTools?.length ? await this.groupKnowledge(turn) : undefined
      await mkdir(cwd, { recursive: true, mode: 0o700 })
      const input = await Promise.all(turn.files.map(async ({ attachment, bytes }, index) => {
        const file = 'input-' + index + extname(attachment.name).replace(/[^.a-z0-9]/giu, '').slice(0, 16)
        await writeFile(join(transfer, file), bytes, { flag: 'wx', mode: 0o600, signal: turn.signal })
        return { file, name: attachment.name, mime: attachment.mime }
      }))
      if (knowledge && !turn.isCurrent()) throw Error('群聊智能体的知识库配置已变化。')
      const response = await fetch(new URL('/sherlock/athena/turn', host), {
        method: 'POST', redirect: 'error', signal: turn.signal,
        headers: { authorization: 'Bearer ' + this.options.token, 'content-type': 'application/json' },
        body: JSON.stringify({ sessionId, cwd, transfer, id: turn.id, text: turn.text, profile: turn.profile, model: turn.model,
          primary: turn.primary || undefined,
          ownerApps: turn.primary && turn.ownerApps || undefined,
          theater: turn.primary && !turn.group ? turn.theater : undefined,
          theaterWriting: active.authoring && theaterWritingGuide(active.authoring.brief),
          skills: !turn.group && !turn.groupTools?.length ? this.skillList(turn) : undefined,
          group: turn.group, groupContext: turn.group ? turn.groupContext : undefined,
          groupHistory: turn.group && !!turn.readGroupHistory || undefined,
          groupMemory: turn.group ? turn.groupMemory : undefined, groupTools: turn.groupTools,
          groupWork: turn.group && !!turn.groupWork && !!turn.isGroupWorkCurrent?.() || undefined,
          publicLookup: turn.group ? turn.publicLookup : undefined,
          groupReminder: turn.group && turn.groupTools?.includes('athena_group_schedule') && asksForGroupReminder(turn.text) || undefined,
          knowledgeScoped: !!(turn.knowledgeFolderId || turn.cloudKnowledge) || undefined, knowledge,
          collaborationRequested: turn.group ? turn.collaborationRequested : undefined,
          roundPhase: turn.group ? turn.roundPhase : undefined,
          source: turn.source, history: turn.history, recentUserTexts: turn.group ? undefined : turn.recentUserTexts, input })
      })
      if (active.groupSchedule) {
        await response.body?.cancel()
        const { nextRun, timezone, groupReminder } = active.groupSchedule
        const time = new Intl.DateTimeFormat('zh-CN', {
          dateStyle: 'medium', timeStyle: 'short', timeZone: timezone
        }).format(nextRun)
        const text = groupReminder
          ? `已设置本群定时提醒。下次会在 ${time}（${timezone}）由我发到这里，可以在「定时任务」中管理。`
          : `已创建定时任务。下次运行 ${time}（${timezone}），可在本机「定时任务」查看和管理。`
        return { text, files: [] }
      }
      const publicReply = publicGroupFileReply(active)
      if (publicReply) {
        await response.body?.cancel()
        turn.signal.throwIfAborted()
        if (!turn.isCurrent()) throw Error('群聊任务已结束。')
        return publicReply
      }
      if (!response.ok) {
        if (response.status === 409) {
          const detail = await response.json().catch(() => undefined)
          if (detail?.code === 'athena-session-renewal') throw new AthenaSessionRenewal('Athena 需要在新的后台会话中续接。')
        } else if (response.status === 422) {
          await response.body?.cancel()
          throw new AthenaModelUnavailable('当前助手模型不可用，请在助手设置中重新选择模型。')
        } else await response.body?.cancel()
        throw Error('Athena 暂时无法完成回复。')
      }
      const result = await response.json() as { text?: string; media?: { name: string; file: string }[]; rotate?: boolean; work?: boolean }
      if (active.authoring) {
        // Some models send a structured final answer instead of a tool call.
        if (!active.authoring.draft && !active.authoring.attempts && typeof result.text === 'string') {
          let value
          try { value = JSON.parse(result.text.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/iu, '$1')) } catch { /* No usable draft. */ }
          if (value?.slides) this.stageTalk(active, { ...value, action: 'compose' })
        }
        return { ...await this.presentDraft(active), ...(result.rotate && { rotate: true }) }
      }
      if (result.work === true && turn.group && turn.groupWork) return await this.runWork(turn, turn.groupWork, active.workHistory)
      if (knowledge && !turn.isCurrent()) throw Error('群聊智能体的知识库配置已变化。')
      const artifact = active.groupPresentation ?? active.sharedLocalFile
      if (!artifact && turn.groupTools?.includes('athena_share_local_file'))
        return { text: '', files: [], ...(active.groupFileIssue ?? { actionError: '未能确认指定的本机文件。请提供完整路径或文件名。' }),
          ...(result.rotate === true && { rotate: true }) }
      const files: StoredAttachment[] = artifact ? [artifact] : []
      for (const media of (turn.group ? [] : result.media ?? []).slice(0, MESSAGING_ATTACHMENT_COUNT)) {
        if (!/^output-[0-3]$/u.test(media.file) || typeof media.name !== 'string') continue
        const path = join(transfer, media.file)
        const stat = await lstat(path)
        if (!stat.isFile() || stat.size > outputLimit) continue
        const bytes = await readFile(path, { signal: turn.signal })
        files.push(packageAttachment(media.name, bytes, outputLimit))
      }
      const receipts = [...active.delegationReceipts.values()]
      let text = typeof result.text === 'string' ? result.text : ''
      if (active.theaterReceipt) text = active.theaterReceipt
      else if (turn.theater && turn.theater !== 'query' && /(?:已|成功|完成).{0,10}(?:预约|安排|取消|排期)|预约成功/u.test(text))
        text = '还没有收到剧院确认。请先核对排期。'
      if (turn.primary && turn.profile && !turn.group && !turn.groupTools?.length)
        text = primaryReply(turn.profile.name, turn.text, text)
      if (receipts.length) {
        const mixed = files.length || active.inserted.size || active.receipts.size ||
          [...active.messagingReceipts.values()].some(item => !item.fingerprint.startsWith('["delegate",'))
        if (mixed) {
          // Preserve results of other operations performed in this turn.
          for (const receipt of receipts) {
            text = text.replaceAll(receipt.messageId, '原派单')
            if ('refreshed' in receipt) for (const report of receipt.reports ?? []) text = text.replaceAll(report.messageId, '群内回报')
          }
          text = text.replace(/\b(?:dispatched|queued|waiting|replied|unavailable)\b/gu,
            status => delegationLabels[status as keyof typeof delegationLabels])
        } else text = receipts.map(delegationText).join('\n\n')
      }
      if (!text.trim() && !files.length) throw Error('Athena 没有返回可显示的内容。')
      return { text, files, ...(result.rotate === true && { rotate: true }) }
    } catch (error) {
      const artifact = active.groupPresentation ?? active.sharedLocalFile
      if (!turn.signal.aborted && turn.isCurrent()) {
        if (active.theaterReceipt) return { text: active.theaterReceipt, files: [] }
        const publicReply = publicGroupFileReply(active)
        if (publicReply) return publicReply
        if (active.delegationReceipts.size)
          return { text: [...active.delegationReceipts.values()].map(delegationText).join('\n\n'), files: [] }
        if (artifact) return { text: active.groupPresentation ? '演示文稿已生成。' : '已找到指定文件。', files: [artifact] }
        if (active.groupFileIssue) return { text: '', files: [], ...active.groupFileIssue }
      }
      throw error
    } finally {
      this.active.delete(turn.id)
      this.options.finish?.(turn)
      await rm(transfer, { recursive: true, force: true }).catch(() => {})
    }
  }

  private async groupKnowledge(turn: Turn & { group: true }): Promise<GroupKnowledge> {
    if (!turn.isCurrent()) throw Error('群聊智能体的知识库配置已变化。')
    const folderId = turn.knowledgeFolderId
    if (!folderId) return { status: 'unconfigured' }
    if (!turn.knowledgeQuery?.trim()) return { status: 'ready' }
    const result = await this.searchGroupKnowledge(folderId, turn.knowledgeQuery, turn.owner, turn.signal)
    if (!turn.isCurrent()) throw Error('群聊智能体的知识库配置已变化。')
    return result
  }

  async searchGroupKnowledge(folderId: string, text: string, owner: string, requestSignal: AbortSignal): Promise<GroupKnowledge> {
    const query = text.slice(0, 400).trim()
    if (!query) return { status: 'unavailable' }
    const signal = AbortSignal.any([requestSignal, AbortSignal.timeout(5500)])
    let data: Awaited<ReturnType<KnowledgeSearch['search']>> | undefined
    try {
      const folders = await this.knowledgeFolders(owner, signal)
      if (folders.some(folder => folder.id === folderId)) {
        signal.throwIfAborted()
        data = await this.options.searchKnowledgeFolder?.(folderId, query, 0, owner, signal)
      }
    } catch {
      // A failed scoped search cannot establish that the selected folder has no matches.
    }
    requestSignal.throwIfAborted()
    if (!data || signal.aborted) return { status: 'unavailable' }
    const citations = data.documents.slice(0, 5).map(({ name, excerpt, page }) =>
      ({ name: name.slice(0, 180), excerpt: excerpt.slice(0, 480), page }))
    if (citations.length) return { status: 'ready', citations }
    const coverage = data.coverage
    return { status: coverage && (coverage.pending || coverage.partial || coverage.unreadable || coverage.unsupported)
      ? 'unavailable' : 'no_hit' }
  }
}
