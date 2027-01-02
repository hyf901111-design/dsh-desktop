import { createHash, randomUUID } from 'node:crypto'
import { resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { isDeepStrictEqual } from 'node:util'
import { allowsAthenaDelegate, allowsAthenaSendMessage, athenaDelegationDraft } from '../../../packages/dsh-research-task-runtime/athena-intent.js'
import { primaryReply, twinStyle } from '../../../packages/dsh-research-task-runtime/primary-identity.js'
import { classifyResearchCreationRequest } from '../../../packages/dsh-research-task-runtime/component-delivery-intent.js'
import { isKnowledgeFileId } from '../../shared/knowledge-drag'
import { unreadTalks, type TalkAnnouncement } from '../../shared/theater-talks'
import { voicePreference, type TwinVoice } from '../../shared/twin-voice'
import { ATHENA_PERSONA_LIMIT, assistantGroupPermissions, athenaKnowledgeFields, normalizeAthenaProfile, type AthenaProfile } from '../../shared/athena-profile'
import { adjustedPersona, groupOwnerDirection, ownerDirection, type OwnerDirection } from './owner-directions'
import { theaterClarification, theaterDirection } from './theater-direction'
import { isMessagingEmoji } from '../../shared/messaging-emoji'
import {
  ATHENA_PERSON, MESSAGING_ATHENA, ownsRoomAssistant, canRecallMessagingMessage, formatProactiveAgentMessage, isMessagingAssistant, isMessagingGroupAssistant, isMessagingPublicId, messagingConversationId, messagingDirectContacts, messagingGroupContacts, parseProactiveAgentMessage, MESSAGING_ATTACHMENT_COUNT,
  MESSAGING_FORWARD_LIMIT, MESSAGING_GROUP_MEMBER_LIMIT, MESSAGING_REACTION_BATCH, MESSAGING_REACTION_LIMIT, MESSAGING_STICKER_BYTES, MESSAGING_TEXT_LIMIT,
  type MessagingAttachment, type MessagingDirectory, type MessagingDraft, type MessagingForwardedChild,
  type MessagingForwardedEntry, type MessagingForwardedRecord, type MessagingGroupChange,
  type MessagingGroupPrivateResult, type MessagingMessage, type MessagingRequest, type MessagingRoom, type MessagingRoomAssistant,
  type MessagingSnapshot, type MessagingStickerImage, type MessagingWireMessage
} from '../../shared/messaging'
import { attachmentName, canPreview, canOpen, packageAttachment, readAttachment } from './attachments'
import { isAssistantWorkRevision, type AssistantWorkRevision } from './assistant-work'
import { AthenaModelUnavailable, AthenaSessionRenewal } from './athena'
import { MessagingCloud, MessagingCloudError, validAvatarRevision, validIdentifier, validateMergedMessage } from './cloud'
import { MessagingStore, type StoredAttachment } from './store'
import { asksForGroupHistory, assignedGroupTask, explicitlyMentionsGroupAssistant, groupActionIsPrivate, groupActionRequest, groupAssistantInstructions, groupAssistantReply, groupDirectoryRequest, groupParticipants, groupResultIsPrivateOnly, groupWorkNeedsPreview, normalizeGroupMentions, ownerActionTools, primaryOwnerAppTools, requestedGroupCollaboration, usesPublicGroupTools, type GroupActionTool } from './group-assistant-turn'
import { asksGroupCapabilities, fallbackGroupSummary, groupContextMode, groupEvidence, groupGreetingReply, groupKnowledgeQuery, groupReferenceQueries, isGroupGreeting, requestsGroupKnowledge, selectGroupReference, type GroupHistoryRequest, type GroupHistoryResult } from './group-context'
import { readGroupTaskFiles } from './group-task-files'
import { syncMessagingHistory } from './history-sync'
import { syncAccountAssistants } from './assistant-sync'
import { interpretAssistantBrief, proposeAssistant, type InterpretBrief } from './assistant-plan'
import { TwinSummaries, type TwinModel } from './twin-summary'
import { assistantPersona, assistantPlanDraft } from '../../shared/assistant-plan'
import { skillsForCatalog } from '../../shared/assistant-guides'
import type { MessagingCapabilityScope } from './capabilities'

type PrivateWork = { id: string; revision?: AssistantWorkRevision; finalizing?: true }
type GroupTyping = { conversationId: string; messageId: string; progress?: string }
type LocalGroupRequest = { text: string; action?: ReturnType<typeof groupActionRequest>; ownerApps?: true; expiresAt: number }
type GroupKnowledgeRequest = NonNullable<Awaited<ReturnType<MessagingCloud['inbox']>>['knowledgeRequests']>[number]

type Session = {
  accountId: string
  generation: number
  store: MessagingStore
  abort: AbortController
  status: MessagingSnapshot['status']
  refreshedAt: number | null
  failures: number
  directoryRefreshedAt: number
  directoryRevision: number
  roomOperations: Map<string, Promise<MessagingRoom | null>>
  visibleThread?: string
  theaterDraft?: { id: string; text: string; sessionId: string; expires: number }
  localGroupActions: Map<string, Map<string, LocalGroupRequest>>
  groupAssistantRuns: Map<string, { profileId?: string; abort: AbortController }>
  groupKnowledgeRuns?: Set<string>
  localGroupTyping: Map<string, GroupTyping>
  remoteGroupTyping?: { conversationId: string; assistantIds: string[] }
  groupTypingUnsupported?: true
  historyPending?: Promise<void>
  historySyncIncomplete?: boolean
  historyRetryAt?: number
  historyDownloads?: Map<string, Promise<StoredAttachment>>
  assistantSyncPending?: Promise<void>
  assistantSyncNextAt?: number
  assistantSyncStatus?: 'pending' | 'synced'
  assistantSyncQueued?: boolean
  assistantSyncRevision?: number
  twin?: TwinSummaries
  twinSummaryRevision?: number
  reactionRevision?: number
  reactionUnavailableUntil?: number
  assistantTurns: Map<string, { abort: AbortController; tail: Promise<void>; progress?: string; work?: PrivateWork }>
  error?: string
  pending?: { done: Promise<void>; refreshesDirectory: boolean }
}

export type MessagingIncomingNotice = {
  accountId: string
  title: string
  count: number
  message: MessagingMessage
}

type Options = {
  root: string
  account: {
    readonly accountId?: string
    readonly messagingDisplayName?: string
    readonly generation: number
    readonly authenticated: boolean
    subscribeSessionChanged(listener: () => void): () => void
  }
  athena?: import('./athena').AthenaService
  assistantMemories?: import('../memory/assistant-memories').AssistantMemories
  interpretBrief?: InterpretBrief
  twin?: TwinModel
  legacyVoice?(accountId: string): TwinVoice | undefined
  cloud: MessagingCloud
  changed(): void
  unreadChanged?(count: number): void
  received?(notice: MessagingIncomingNotice): void
  receivedAnnouncement?(accountId: string, talk: TalkAnnouncement): void
  aiDraftReady?(conversationId: string): void
  foreground(): boolean
  chooseFiles(): Promise<string[]>
  readKnowledgeAttachment?(id: string, signal: AbortSignal): Promise<StoredAttachment>
  saveFile(name: string, bytes: Uint8Array, ensureCurrent: () => void): Promise<string | null>
  openFile(name: string, bytes: Uint8Array, ensureCurrent: () => void): Promise<void>
  revealFile(file: StoredAttachment, path: string | undefined, ensureCurrent: () => void): Promise<void>
  capture(kind: 'screenshot' | 'recording', signal: AbortSignal): Promise<StoredAttachment | null>
  recordingActive?(): boolean
  stopRecording?(): Promise<void>
  recordingPreviewAvailable?(): boolean
  showRecordingPreview?(): void
}

const athenaTopicCommand = /^\s*\/(?:新话题|新主题|new-topic|new)(?=\s|$)\s*/iu

function requireId(value: unknown) {
  if (!validIdentifier(value)) throw Error('标识无效。')
  return value
}

function requireText(value: unknown, limit: number, name: string) {
  if (typeof value !== 'string' || value.length > limit) throw Error(`${name}最多支持 ${limit} 个字符。`)
  return value
}

function packageSticker(image: MessagingStickerImage): StoredAttachment {
  const name = attachmentName(requireText(image?.name, 80, '表情名称'))
  if (!(image?.bytes instanceof Uint8Array) || !image.bytes.length || image.bytes.length > MESSAGING_STICKER_BYTES)
    throw Error('表情图片无效或未完成压缩。')
  const file = packageAttachment(`${name}.webp`, image.bytes)
  if (file.attachment.mime !== 'image/webp') throw Error('表情图片格式无效。')
  return file
}

function optionalReply(value: unknown) {
  return value === undefined || value === null ? undefined : requireId(value)
}

function ids(value: unknown, max: number) {
  if (!Array.isArray(value) || value.length > max) throw Error('选中的项目过多。')
  return [...new Set(value.map(requireId))]
}

function groupAssistantIds(value: unknown): string[] {
  if (value === undefined) return []
  if (!Array.isArray(value) || value.length >= MESSAGING_GROUP_MEMBER_LIMIT || !value.every(isMessagingAssistant))
    throw Error('所选智能体无效。')
  return [...new Set(value)]
}

function groupChange(value: unknown): MessagingGroupChange {
  const change = value as Partial<{ operation: string; name: unknown; memberId: unknown; memberIds: unknown; assistantIds: unknown }> | null
  switch (change?.operation) {
    case 'rename': {
      const name = requireText(change.name, 120, '群聊名称').trim()
      if (!name || /\p{Cc}/u.test(name)) throw Error('请输入有效群聊名称。')
      return { operation: 'rename', name }
    }
    case 'invite': {
      const memberIds = ids(change.memberIds, MESSAGING_GROUP_MEMBER_LIMIT - 1)
      const assistantIds = groupAssistantIds(change.assistantIds)
      if (!memberIds.length && !assistantIds.length) throw Error('请选择要邀请的联系人或智能体。')
      if (memberIds.length + assistantIds.length >= MESSAGING_GROUP_MEMBER_LIMIT) throw new MessagingCloudError(409, 'ROOM_MEMBER_LIMIT_REACHED')
      return { operation: 'invite', memberIds, assistantIds }
    }
    case 'remove':
      return { operation: 'remove', memberId: requireId(change.memberId) }
    case 'leave':
      return { operation: 'leave' }
    default:
      throw Error('无效的群聊管理操作。')
  }
}

const inactiveRoom = '当前已不在该群聊，只能查看本机历史。'
const privateGroupReply = '本轮操作结果已放到请求者与我的私聊。'
const privateScreenshotReply = '截图已放到请求者与我的私聊，预览并确认后即可分享到本群。'
const foregroundInboxInterval = 1500
const backgroundInboxInterval = 5000
const directoryRefreshInterval = 30_000

function conversationTarget(request: { conversationId?: unknown }): string | null {
  if (request.conversationId === null || request.conversationId === undefined) return null
  if (isMessagingAssistant(request.conversationId)) return request.conversationId
  if (typeof request.conversationId !== 'string' || !/^(direct|group):[\w-]{1,128}$/u.test(request.conversationId))
    throw Error('会话标识无效。')
  return request.conversationId
}

function messageConversation(message: MessagingWireMessage, accountId: string) {
  if (message.roomId) return messagingConversationId('group', message.roomId)
  if (message.recipientId && (message.senderId === accountId || message.recipientId === accountId))
    return messagingConversationId('direct', message.senderId === accountId ? message.recipientId : message.senderId)
  throw Error('收件箱包含当前账号无法查看的消息。')
}

function groupAssistantReplyId(assistantId: string, messageId: string) {
  const hex = createHash('sha256').update(`${assistantId}:${messageId}`).digest('hex')
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20, 32)].join('-')
}

function localReactionConversation(session: Session, conversationId: string) {
  return isMessagingAssistant(conversationId) || conversationId === messagingConversationId('direct', session.accountId)
}

function groupPermissionProblem(profile: AthenaProfile, tools: GroupActionTool[]) {
  const rules = assistantGroupPermissions(profile)
  if (tools.includes('athena_work') && !(rules.device && rules.readFiles && rules.screenshot))
    return '完整工作模式需要允许群聊设备操作、本机文件读取和截图。'
  if (!rules.screenshot && tools.includes('athena_group_screenshot')) return '此智能体的群聊截图已关闭。'
  if (!rules.readFiles && tools.includes('athena_local_files')) return '此智能体的群聊本机文件读取已关闭。'
  if (!rules.share && tools.includes('athena_share_local_file')) return '此智能体的群聊本机文件分享已关闭。'
  if (!rules.device && tools.some(tool => tool === 'computer_use' || tool === 'browser_use' || tool === 'athena_client' || tool === 'athena_work'))
    return '此智能体的群聊设备和应用操作已关闭。'
  return undefined
}

function groupDeviceStatus(tools: GroupActionTool[]) {
  if (tools.includes('athena_group_screenshot')) return '本机截图 · 仅本人预览'
  if (tools.includes('athena_group_public_file')) return '查找公开素材 · 交付到本群'
  if (groupActionIsPrivate(tools)) return '本机操作 · 结果发私聊'
  if (tools.includes('athena_share_local_file')) return '本机查找文件 · 发到本群'
  if (tools.includes('athena_work')) return '正在工作模式执行'
  if (tools.includes('athena_group_presentation')) return '制作演示文稿 · 交付到本群'
  return '本机执行本轮请求'
}

function requestsLocalGroupAccess(tools: GroupActionTool[]) {
  return tools.some(tool => tool === 'athena_local_files' || tool === 'athena_share_local_file' ||
    tool === 'athena_group_screenshot' || tool === 'computer_use' || tool === 'browser_use' || tool === 'athena_work')
}

function describeGroupCapabilities(profile: AthenaProfile, owner: boolean) {
  const canSearch = owner || profile.shareGroupKnowledge === true
  const common = '我可以根据本群消息回答、总结和协作。' + (canSearch && profile.cloudKnowledge
    ? '也可以在主人离线时查阅所选云端知识库。'
    : canSearch && profile.knowledgeFolderId ? '知识库检索需要主人配置知识库的设备在线。' : '')
  if (!owner) return common + ' 本机资料和设备操作需由智能体所有者在自己的客户端发起。'
  const permissions = assistantGroupPermissions(profile)
  const enabled = [
    '按你的要求查找公开资料并将图片或 PDF 发到本群',
    !groupPermissionProblem(profile, ['athena_work']) && '在你发出明确任务时使用工作模式',
    permissions.readFiles && '读取本机资料',
    permissions.device && '操作获授权的设备或应用',
    permissions.share && '确认后分享本机结果',
    permissions.screenshot && '截图并私聊预览'
  ].filter(Boolean)
  return common + (enabled.length ? ` 你的客户端目前允许我${enabled.join('、')}。实际执行时会显示结果去向。` : ' 你可在智能体设置中启用所需的本机能力。')
}

export class MessagingService {
  private readonly startedAt = Math.floor(Date.now() / 1000)
  private session?: Session
  private timer?: NodeJS.Timeout
  private stopped = false
  private publishedUnread?: number
  private readonly unsubscribe: () => void

  constructor(private readonly options: Options) {
    this.unsubscribe = options.account.subscribeSessionChanged(() => this.reconcile())
    this.reconcile()
  }

  async previewAttachment(attachmentId: string) {
    const session = this.ensureSession()
    if (!session) throw Error('请登录 EWork 后查看聊天附件。')
    // History may arrive before inbox delivery, with metadata but no local bytes.
    const file = await this.readChatAttachment(session, requireId(attachmentId))
    this.current(session)
    return {
      file,
      available: () => {
        try {
          this.current(session)
          return session.store.hasAttachment(attachmentId)
        } catch { return false }
      }
    }
  }

  stop() {
    if (this.stopped) return
    this.stopped = true
    this.unsubscribe()
    clearTimeout(this.timer)
    this.closeSession()
    this.publishUnread()
  }

  checkNow() {
    this.session?.twin?.checkNow()
    this.schedule(0)
  }

  pendingAssistants() {
    const session = this.ensureSession()
    return session ? [...session.assistantTurns.keys()].flatMap(id => {
      const profile = session.store.athenaProfile(id)
      return profile ? [{ id, title: profile.name }] : []
    }) : []
  }

  townStudioAgents(accountId: string) {
    const session = this.ensureSession()
    if (session?.accountId !== accountId || !this.options.athena) return
    return session.store.subAssistants()
  }

  primaryTownAvatar(accountId: string) {
    const session = this.ensureSession()
    if (session?.accountId !== accountId) return
    const { character, appearance } = session.store.athenaProfile()
    return { character, appearance }
  }

  reportTheaterTask(owner: string, text: string) {
    const session = this.ensureSession()
    if (!session || session.accountId !== owner) return
    const { store } = session
    const id = MESSAGING_ATHENA
    const conversation = store.conversation(id)
    if (!conversation) return
    const { title, kind, memberIds } = conversation
    if (store.storeReceived({
      id: randomUUID(), senderId: id, senderName: store.athenaProfile().name, conversationId: id,
      createdAt: Date.now(), status: 'sent', mentions: [], text: text.slice(0, MESSAGING_TEXT_LIMIT), attachments: [],
    }, { id, title, kind, memberIds }, [], session.visibleThread !== id, store.athenaTopicId(id))) this.options.changed()
  }

  primaryVoice(accountId: string, change?: TwinVoice): TwinVoice | undefined {
    const session = this.ensureSession()
    if (!session || session.accountId !== accountId || !this.options.athena) return
    const profile = session.store.athenaProfile()
    // A voice-only edit must not recreate an assistant, reset chat history
    // or publish unrelated settings from an older dialog snapshot.
    if (change !== undefined && change !== profile.voice) {
      if (voicePreference(change) !== change) return
      session.store.saveAthenaProfile({ ...profile, voice: change })
      this.queueAssistantSync(session)
      return change
    }
    return voicePreference(profile.voice)
  }

  capabilityScope(conversationId: string): MessagingCapabilityScope | undefined {
    if (isMessagingAssistant(conversationId)) return undefined
    const session = this.ensureSession()
    const conversation = session?.store.conversation(conversationId)
    if (!session || !conversation) return undefined
    const { accountId, store } = session
    const ensureCurrent = () => this.current(session)
    return {
      accountId,
      conversationId,
      isCurrent: () => session === this.session && !session.abort.signal.aborted &&
        session.generation === this.options.account.generation && session.accountId === this.options.account.accountId,
      conversation: () => {
        ensureCurrent()
        const current = store.conversation(conversationId)
        if (!current) throw Error('聊天会话已失效。')
        return { title: current.title, kind: current.kind }
      },
      messages: before => {
        ensureCurrent()
        if (before) {
          const message = store.message(before.id)
          if (message?.conversationId !== conversationId || message.createdAt !== before.createdAt) throw Error('消息分页位置已变化。')
        }
        return store.thread(conversationId, before).messages
      },
      message: id => {
        ensureCurrent()
        const entry = store.message(id)
        return entry?.conversationId === conversationId ? entry : undefined
      },
      draft: () => {
        ensureCurrent()
        return store.draft(conversationId)
      },
      save: draft => {
        ensureCurrent()
        if (draft.conversationId !== conversationId) throw Error('聊天会话已变化。')
        if (conversation.kind === 'group' && !store.activeRoom(conversationId)) throw Error(inactiveRoom)
        store.saveDraft(draft)
        this.options.changed()
        this.options.aiDraftReady?.(conversationId)
      }
    }
  }

  private closeSession() {
    const session = this.session
    this.session = undefined
    session?.abort.abort()
    if (session) void this.options.assistantMemories?.clear()
    session?.store.close()
  }

  private publishUnread(session?: Session) {
    if (!this.options.unreadChanged) return
    const count = session ? session.store.unreadCount() + unreadTalks(session.store.announcements()) : 0
    if (count === this.publishedUnread) return
    this.publishedUnread = count
    this.options.unreadChanged(count)
  }

  private unreadStateChanged(session: Session) {
    this.publishUnread(session)
    this.options.changed()
  }

  private reconcile() {
    if (this.stopped) return
    clearTimeout(this.timer)
    this.closeSession()
    this.publishUnread()
    this.options.changed()
    this.schedule(150)
  }

  private ensureSession(): Session | undefined {
    const { account } = this.options
    if (this.stopped || !account.authenticated || !account.accountId) return undefined
    if (this.session && this.session.accountId === account.accountId && this.session.generation === account.generation)
      return this.session
    this.closeSession()
    const session: Session = this.session = {
      accountId: account.accountId,
      generation: account.generation,
      store: new MessagingStore(this.options.root, account.accountId, account.messagingDisplayName),
      abort: new AbortController(),
      status: 'connecting',
      refreshedAt: null,
      failures: 0,
      directoryRefreshedAt: 0,
      directoryRevision: 0,
      roomOperations: new Map(),
      localGroupActions: new Map(),
      groupAssistantRuns: new Map(),
      localGroupTyping: new Map(),
      assistantTurns: new Map()
    }
    if (this.options.athena && this.options.legacyVoice) {
      const primary = session.store.athenaProfile()
      if (primary.voice === undefined) {
        const previous = voicePreference(this.options.legacyVoice(session.accountId))
        if (previous !== 'auto') session.store.saveAthenaProfile({ ...primary, voice: previous })
      }
    }
    if (this.options.athena) session.store.openConversation({
      id: MESSAGING_ATHENA, kind: 'direct', title: session.store.athenaProfile().name, memberIds: [account.accountId, ATHENA_PERSON.id]
    }, 0)
    const { athena, assistantMemories, twin } = this.options
    if (athena && twin) session.twin = new TwinSummaries({
      ...twin, store: session.store, signal: session.abort.signal,
      load: async signal => {
        this.current(session)
        const profile = session.store.athenaProfile()
        const [memory, folders] = await Promise.all([
          assistantMemories?.request(session.accountId, MESSAGING_ATHENA,
            () => this.assistantMemoryAvailable(session, MESSAGING_ATHENA), { type: 'document-read' }).catch(() => undefined),
          profile.cloudKnowledge ? undefined : athena.knowledgeFolders(session.accountId, signal).catch(() => undefined)
        ])
        this.current(session)
        let skills
        try { if (profile.skillIds?.length) skills = athena.skills(session.accountId) } catch { /* offline catalog */ }
        return { profile, memory, folders, skills, cloudAvailable: !!session.store.directory()?.cloudKnowledge }
      },
      changed: () => {
        session.twinSummaryRevision = (session.twinSummaryRevision ?? 0) + 1
        this.options.changed()
      }
    })
    this.publishUnread(session)
    return session
  }

  async groupReminder(input: Record<string, unknown>, owner: string, requestSignal?: AbortSignal) {
    const session = this.ensureSession()
    if (!session || session.accountId !== owner) throw Error('EWork 账号已切换，本次操作已取消。')
    const signal = AbortSignal.any([session.abort.signal, ...(requestSignal ? [requestSignal] : []), AbortSignal.timeout(10_000)])
    const result = await this.options.cloud.groupReminder(input, signal)
    this.current(session)
    return result
  }

  private proactiveSession(owner: string) {
    const session = this.ensureSession()
    if (!session || session.accountId !== owner) throw Error('EWork 账号已切换，本次操作已取消。')
    const directory = session.store.directory()
    if (!directory?.organization) throw Error('当前账号尚未连接组织通讯录，暂无法发送给其他联系人或群聊。')
    return { session, directory }
  }

  listProactiveRecipients(owner: string, query?: string) {
    const { session, directory } = this.proactiveSession(owner)
    const orgNames = new Map((directory.organizations ?? [directory.organization!]).map(org => [org.id, org.name]))
    const externalIds = new Set((directory.externalContacts ?? []).map(person => person.id))
    const seen = new Set<string>()
    const items: Array<{ targetId: string; kind: 'direct' | 'group'; name: string; detail?: string; memberCount?: number }> = []
    for (const person of messagingDirectContacts(directory)) {
      if (person.id === session.accountId || isMessagingAssistant(person.id) || seen.has(person.id)) continue
      seen.add(person.id)
      const orgs = 'organizationIds' in person && Array.isArray(person.organizationIds)
        ? person.organizationIds.map(id => orgNames.get(id)).filter((name): name is string => !!name)
        : []
      const detail = orgs.length ? orgs.join(' / ') : externalIds.has(person.id) ? '外部联系人' : directory.organization?.name
      items.push({ targetId: messagingConversationId('direct', person.id), kind: 'direct', name: person.name, ...(detail ? { detail } : {}) })
    }
    for (const room of directory.rooms) {
      if (room.contactAssistant || !room.memberIds.includes(session.accountId)) continue
      items.push({ targetId: messagingConversationId('group', room.id), kind: 'group', name: room.name, memberCount: room.memberIds.length })
    }
    const needle = typeof query === 'string' ? query.trim().normalize('NFKC').toLowerCase() : ''
    if (!needle) return { items: items.slice(0, 30), total: items.length }
    const score = (item: typeof items[number]) => {
      const name = item.name.normalize('NFKC').toLowerCase()
      const detail = (item.detail ?? '').normalize('NFKC').toLowerCase()
      const rawId = item.targetId.slice(item.kind.length + 1).toLowerCase()
      if (name === needle || rawId === needle || item.targetId.toLowerCase() === needle) return 0
      if (name.startsWith(needle)) return 1
      if (name.includes(needle)) return 2
      if (detail.includes(needle) || rawId.includes(needle)) return 3
      return 99
    }
    const matched = items.map(item => ({ item, rank: score(item) })).filter(entry => entry.rank < 99)
      .sort((a, b) => a.rank - b.rank || a.item.name.localeCompare(b.item.name, 'zh-CN'))
      .map(entry => entry.item)
    return { items: matched.slice(0, 30), total: matched.length }
  }

  private resolveProactiveTarget(session: Session, directory: MessagingDirectory, targetId: string) {
    if (typeof targetId !== 'string' || (!targetId.startsWith('direct:') && !targetId.startsWith('group:')))
      throw Error('收件人标识无效，请先查询联系人或群聊列表。')
    if (targetId.startsWith('direct:')) {
      const userId = targetId.slice('direct:'.length)
      if (!userId || userId === session.accountId || isMessagingAssistant(targetId))
        throw Error('只能发给通讯录中的其他联系人或群聊。')
      const person = messagingDirectContacts(directory).find(contact => contact.id === userId)
      if (!person) throw Error('通讯录中找不到该联系人，请先核对收件人。')
      const existing = session.store.conversation(targetId)
      if (!existing) {
        session.store.openConversation({ id: targetId, kind: 'direct', title: person.name, memberIds: [session.accountId, userId] }, Date.now())
      }
      return { targetId, conversationId: targetId, kind: 'direct' as const, targetName: person.name }
    }
    const roomId = targetId.slice('group:'.length)
    const room = directory.rooms.find(item => !item.contactAssistant && item.id === roomId && item.memberIds.includes(session.accountId))
    if (!room) throw Error('找不到该群聊，或你已不在群聊中。')
    const existing = session.store.conversation(targetId)
    if (existing?.readOnly) throw Error(inactiveRoom)
    if (!existing) {
      session.store.openConversation({ id: targetId, kind: 'group', title: room.name, memberIds: room.memberIds, ownerId: room.ownerId }, Date.now())
    }
    return { targetId, conversationId: targetId, kind: 'group' as const, targetName: room.name }
  }

  resolveProactiveRecipient(owner: string, targetId: string) {
    const { session, directory } = this.proactiveSession(owner)
    const target = this.resolveProactiveTarget(session, directory, targetId)
    return { targetId: target.targetId, kind: target.kind, targetName: target.targetName }
  }

  async sendProactiveMessage(owner: string, targetId: string, text: string, signal?: AbortSignal, assistantName?: string) {
    signal?.throwIfAborted()
    const { session, directory } = this.proactiveSession(owner)
    const raw = requireText(text, MESSAGING_TEXT_LIMIT, '消息').trim()
    if (!raw) throw Error('消息内容不能为空。')
    const body = requireText(formatProactiveAgentMessage(raw, assistantName), MESSAGING_TEXT_LIMIT, '消息')
    const target = this.resolveProactiveTarget(session, directory, targetId)
    const message = this.compose(session, target.conversationId, body, [], [], undefined)
    this.queue(session, message, false)
    if (message.status === 'queued') {
      try {
        await this.synchronize(session, target.kind === 'group')
      } catch {
        // Offline or transient failure leaves the message safely queued in outbox.
      }
    }
    this.current(session)
    const saved = session.store.message(message.id)
    if (saved?.status === 'failed') throw Error('消息发送失败，请检查网络或对方状态后重试。')
    const status: 'sent' | 'queued' = saved?.status === 'sent' ? 'sent' : 'queued'
    return {
      status,
      messageId: message.id,
      conversationId: target.conversationId,
      targetId: target.targetId,
      targetName: target.targetName,
      kind: target.kind,
      createdAt: message.createdAt
    }
  }

  listProactiveGroupAssistants(owner: string, targetId: string) {
    const { session, directory } = this.proactiveSession(owner)
    const room = targetId.startsWith('group:') && directory.rooms.find(item =>
      item.id === targetId.slice('group:'.length) && item.memberIds.includes(session.accountId))
    if (!room) throw Error('派单目标必须是已加入的群聊。')
    const assistants = (room.assistants ?? []).map(seat => ({
      id: seat.id, name: seat.name, enabled: this.groupMentionAllowed(session, seat)
    }))
    return { group: room.name, assistants }
  }

  async delegateGroupTask(owner: string, targetId: string, assistantId: string, task: string, assistantName: string, signal: AbortSignal) {
    signal.throwIfAborted()
    const { session, directory } = this.proactiveSession(owner)
    const target = this.resolveProactiveTarget(session, directory, targetId)
    const room = target.kind === 'group' && session.store.activeRoom(target.conversationId)
    const seat = room && room.assistants?.find(item => item.id === assistantId)
    if (!seat || !this.groupMentionAllowed(session, seat)) throw Error('该智能体已不在这个群，或已关闭群聊提及。')
    const body = requireText(formatProactiveAgentMessage(`@${seat.name} ${task}`, assistantName), MESSAGING_TEXT_LIMIT, '任务')
    const message = this.compose(session, target.conversationId, body, [], [seat.id], undefined, false)
    this.queue(session, message, false)
    try { await this.synchronize(session, true) } catch { /* The outbox retains unsent work. */ }
    this.current(session)
    const saved = session.store.message(message.id)
    const status: 'dispatched' | 'queued' | 'unavailable' = saved?.status === 'sent' && saved.mentions.includes(seat.id) ? 'dispatched'
      : saved?.status === 'queued' ? 'queued' : 'unavailable'
    return { status, messageId: message.id, group: target.targetName, assistant: seat.name }
  }

  async groupTaskStatus(owner: string, messageId: string, signal: AbortSignal) {
    signal.throwIfAborted()
    const { session } = this.proactiveSession(owner)
    const sent = session.store.message(messageId)
    if (!sent?.roomId || sent.senderId !== owner || !parseProactiveAgentMessage(sent.text).agentName ||
        !sent.mentions.some(isMessagingGroupAssistant) || !session.store.activeRoom(sent.conversationId))
      throw Error('找不到这个账号派发的群任务。')
    const refreshed = await this.synchronize(session).then(() => true, () => false)
    signal.throwIfAborted()
    this.current(session)
    const message = session.store.message(messageId)
    const room = session.store.activeRoom(sent.conversationId)
    if (!room || !message || message.recalled || message.status === 'failed' || !message.mentions.some(isMessagingGroupAssistant))
      return { messageId, status: 'unavailable' as const, refreshed }
    const reports = session.store.groupAssistantRoundReplies(sent.conversationId, messageId)
      .filter(reply => reply.status === 'sent' && !reply.recalled).slice(-8)
      .map(reply => ({ messageId: reply.id, assistant: reply.senderName, text: reply.text.slice(0, 640),
        attachments: reply.attachments.map(file => file.name) }))
    const available = room.assistants?.some(seat => message.mentions.includes(seat.id))
    const status = reports.length ? 'replied' as const : !available ? 'unavailable' as const
      : message.status === 'queued' ? 'queued' as const : 'waiting' as const
    return { messageId, group: room.name, status, reports, refreshed }
  }

  private current(session: Session) {
    if (session !== this.session || session.abort.signal.aborted ||
        session.accountId !== this.options.account.accountId || session.generation !== this.options.account.generation)
      throw Error('EWork 账号已切换，本次操作已取消。')
  }

  private assistantMemoryAvailable(session: Session, assistantId: string) {
    return session === this.session && !session.abort.signal.aborted && this.options.account.authenticated &&
      session.accountId === this.options.account.accountId && session.generation === this.options.account.generation &&
      !!session.store.athenaProfile(assistantId)
  }

  // Settings changes are handled outside the model. Use the same account
  // store, invalidation and sync queue as a save in the settings dialog.
  private async applyOwnerDirection(session: Session, message: MessagingMessage, direction: OwnerDirection, current: () => boolean) {
    const { store, accountId } = session
    const valid = () => {
      if (!current() || !this.assistantMemoryAvailable(session, MESSAGING_ATHENA)) return false
      const original = store.message(message.id)
      return original?.senderId === accountId && original.status === 'sent' && !original.recalled &&
        original.text === message.text && !original.forwarded && !original.groupContinuation
    }
    if (!valid()) return '消息或账号已变化，这次没有保存。'
    if (direction.kind === 'clarify') return direction.reply
    let receipt: string
    if (direction.kind === 'persona') {
      const profile = store.athenaProfile(MESSAGING_ATHENA)!
      const persona = adjustedPersona(profile.persona, direction, !!message.roomId)
      if (persona === profile.persona) return '这条角色设定已经生效，无需重复修改。'
      if (persona.length > ATHENA_PERSONA_LIMIT) return '角色设定已超出长度限制，没有保存。请精简后再试。'
      try {
        store.saveAthenaProfile(normalizeAthenaProfile({ ...profile, persona }), MESSAGING_ATHENA)
      } catch {
        return '角色设定未能保存，请稍后重试。'
      }
      const style = /^你是(?:一个)?(.{1,24})的(?:数字)?分身$/u.exec(direction.content)?.[1]
      const scope = message.roomId ? '群聊' : '私聊'
      receipt = '已更新' + scope + '角色设定。' + (style ? '以后我会用' + style + '的风格回应。'
        : direction.content.length <= 80 ? '以后会按「' + direction.content + '」的要求回应。' : '以后会按新的' + direction.setting + '回应。')
    } else {
      const memories = this.options.assistantMemories
      if (!memories) return '记忆功能暂不可用，这次没有保存。'
      try {
        const result = await memories.saveExplicit(accountId, MESSAGING_ATHENA,
          () => this.assistantMemoryAvailable(session, MESSAGING_ATHENA), message.id, direction.content, valid)
        if (result === 'disabled') return '记忆已关闭，这次没有保存。可以在智能体设置中开启记忆。'
        if (result === 'unchanged') return '这条内容已经在我的记忆里了。'
        if (result !== 'saved') return '没有确认记忆写入成功，请检查记忆设置。'
      } catch {
        return '记忆未能保存，请检查内容或稍后重试。'
      }
      receipt = message.roomId || direction.content.length > 80
        ? '已写入我的长期记忆。' : '已写入长期记忆，我会记住「' + direction.content + '」。'
    }
    this.current(session)
    session.twin?.invalidate()
    this.queueAssistantSync(session)
    this.options.changed()
    return receipt
  }

  private schedule(after: number) {
    clearTimeout(this.timer)
    if (this.stopped) return
    this.timer = setTimeout(() => {
      try {
        const session = this.ensureSession()
        if (session) void this.synchronize(session)
      } catch (error) {
        console.warn('[messaging] unable to open local cache', error instanceof Error ? error.message : 'unknown error')
        this.schedule(30_000)
      }
    }, after)
    this.timer.unref()
  }

  private snapshot(session = this.ensureSession()): MessagingSnapshot {
    if (!session) return {
      status: this.options.account.authenticated ? 'connecting' : 'signed-out',
      accountId: null, directory: null, addedContactIds: [], conversations: [], unread: 0, refreshedAt: null
    }
    const conversations = session.store.conversations()
    const talks = session.store.announcements()
    const cached = session.store.directory()
    const directory = cached && { ...cached, rooms: cached.rooms.map(room => !room.assistants ? room : {
      ...room, assistants: room.assistants.map(assistant => {
        const { groupMentionEnabled, ...identity } = assistant
        return this.groupMentionAllowed(session, assistant) ? identity : { ...identity, groupMentionEnabled: false as const }
      })
    }) }
    const { character, name, appearance } = session.store.athenaProfile()
    return {
      status: session.status,
      accountId: session.accountId,
      directory,
      addedContactIds: session.store.addedContactIds(directory),
      conversations,
      ...(talks.length && { talks }),
      unread: conversations.reduce((total, conversation) => total + conversation.unread, unreadTalks(talks)),
      refreshedAt: session.refreshedAt,
      ...(this.options.athena ? { assistant: { character, name, ...(appearance && { appearance }) }, subAssistants: session.store.subAssistants() } : {}),
      ...(session.twinSummaryRevision && { twinSummaryRevision: session.twinSummaryRevision }),
      ...(directory?.assistantSync && this.options.athena ? {
        assistantAccountSync: { status: session.assistantSyncStatus ?? 'pending', revision: session.assistantSyncRevision ?? 0 }
      } : {}),
      ...(this.options.recordingActive?.() ? { recording: true } : {}),
      ...(this.options.recordingPreviewAvailable?.() ? { recordingPreview: true } : {}),
      error: session.error
    }
  }

  private synchronize(session: Session, forceDirectory = false): Promise<void> {
    if (session.pending) {
      const { done, refreshesDirectory } = session.pending
      if (!forceDirectory || refreshesDirectory) return done
      return done.then(() => {
        if (this.session === session) return this.synchronize(session, true)
      })
    }
    const refreshesDirectory = forceDirectory || session.status !== 'online' ||
      Date.now() - session.directoryRefreshedAt >= directoryRefreshInterval
    const done = this.syncCurrent(session, refreshesDirectory).then(() => {
      session.failures = 0
    }).catch(error => {
      if (this.session !== session) return
      session.failures++
      session.status = error instanceof MessagingCloudError && error.code === 'MESSAGING_ORGANIZATION_REQUIRED'
        ? 'organization-required' : 'offline'
      session.error = error instanceof MessagingCloudError ? error.message : '连接暂时中断，已保存本机消息。'
      this.options.changed()
    }).finally(() => {
      if (this.session !== session) return
      session.pending = undefined
      const delay = session.status === 'offline' ? Math.min(60_000, 4000 * 2 ** Math.min(session.failures, 4)) :
        session.status !== 'online' ? 25_000 :
        this.options.foreground() ? foregroundInboxInterval : backgroundInboxInterval
      this.schedule(delay)
    })
    session.pending = { done, refreshesDirectory }
    return done
  }

  private async refreshDirectory(session: Session) {
    const signal = session.abort.signal
    let response: MessagingDirectory & { talks?: TalkAnnouncement[] }
    let revision: number
    do {
      revision = session.directoryRevision
      response = await this.options.cloud.directory(signal)
      this.current(session)
    } while (revision !== session.directoryRevision)
    const { talks, ...directory } = response
    if (directory.self.id !== session.accountId) throw Error('聊天账号与当前账号不一致。')
    const known = talks && session.store.announcements()
    const announcementsChanged = !!talks && !isDeepStrictEqual(talks, known)
    if (announcementsChanged) {
      session.store.saveAnnouncements(talks)
      this.publishUnread(session)
      // A batch received in the background needs at most one native banner.
      // Don't replay old reservations on sign-in or on every directory poll.
      if (this.options.receivedAnnouncement && !this.options.foreground()) {
        const latest = talks.find(talk => talk.unread && talk.updatedAt >= this.startedAt &&
          !known?.some(old => old.id === talk.id && old.revision >= talk.revision))
        if (latest) {
          try { this.options.receivedAnnouncement(session.accountId, latest) }
          catch (error) { console.warn('[messaging] unable to show announcement', error) }
        }
      }
    }
    const previous = session.store.storedDirectory()
    const changed = JSON.stringify(previous) !== JSON.stringify(directory)
    if (changed) {
      if (directory.historySync && directory.rooms.some(room => !previous?.rooms.some(prior => prior.id === room.id)))
        session.historySyncIncomplete = true
      session.store.saveDirectory(directory)
    }
    const status = directory.organization ? 'online' : 'organization-required'
    const statusChanged = session.status !== status || !!session.error
    session.status = status
    session.error = undefined
    session.directoryRefreshedAt = Date.now()
    if (changed || statusChanged || announcementsChanged) this.options.changed()
    return directory
  }

  private async syncCurrent(session: Session, refreshesDirectory: boolean) {
    const cached = refreshesDirectory ? null : session.store.directory()
    const directory = cached ?? await this.refreshDirectory(session)
    this.current(session)
    this.synchronizeAssistants(session, directory)
    if (directory.organization) {
      // A slow attachment upload must not hold up the current inbox read.
      const results = await Promise.allSettled([this.receiveInbox(session, directory), this.flushOutbox(session)])
      this.runGroupAssistants(session)
      if (directory.historySync) this.synchronizeHistory(session, directory)
      for (const result of results) if (result.status === 'rejected') throw result.reason
    } else if (directory.historySync) this.synchronizeHistory(session, directory)
    session.refreshedAt = Date.now()
  }

  private synchronizeHistory(session: Session, directory: MessagingDirectory) {
    if (session.historyPending || (session.historyRetryAt ?? 0) > Date.now()) return
    session.historyPending = syncMessagingHistory({
      owner: session.accountId, store: session.store, cloud: this.options.cloud, signal: session.abort.signal,
      current: () => this.current(session), changed: () => this.unreadStateChanged(session)
    }, directory, () => this.refreshDirectory(session)).then(hasMore => {
      const completed = !hasMore && session.historySyncIncomplete !== false
      session.historySyncIncomplete = hasMore
      session.historyRetryAt = undefined
      if (completed) this.options.changed()
    }).catch(error => {
      if (session.abort.signal.aborted) return
      const status = error instanceof MessagingCloudError ? error.status : 0
      session.historySyncIncomplete = true
      session.historyRetryAt = Date.now() + (status === 404 ? 300_000 : status === 429 ? 60_000 : 15_000)
    }).finally(() => { session.historyPending = undefined })
  }

  private synchronizeAssistants(session: Session, directory = session.store.directory()) {
    if (!directory?.assistantSync || !this.options.athena || session.assistantSyncPending ||
        (session.assistantSyncNextAt ?? 0) > Date.now()) return
    const setStatus = (status: 'pending' | 'synced', after: number) => {
      if (session.abort.signal.aborted) return
      session.assistantSyncNextAt = Date.now() + after
      if (session.assistantSyncQueued) return
      if (session.assistantSyncStatus === status) return
      session.assistantSyncStatus = status
      this.options.changed()
    }
    session.assistantSyncPending = syncAccountAssistants({
      owner: session.accountId, store: session.store, memories: this.options.assistantMemories,
      memoryPages: directory.assistantMemoryPages, appearance: directory.assistantAppearance, voice: directory.assistantVoice,
      outfitCount: directory.assistantOutfitCount,
      nativeSkills: directory.assistantSkillCatalog?.native,
      cloud: this.options.cloud, signal: session.abort.signal,
      current: () => this.current(session),
      memoryAvailable: id => this.assistantMemoryAvailable(session, id),
      deleteAssistant: id => {
        this.removeConversation(session, id, true)
        session.store.markAssistantSyncDeleted(id)
      },
      changed: () => {
        session.assistantSyncRevision = (session.assistantSyncRevision ?? 0) + 1
        this.options.changed()
      }
    }).then(settled => setStatus(settled ? 'synced' : 'pending', settled ? 15_000 : 1500)).catch(error => {
      const status = error instanceof MessagingCloudError ? error.status : 0
      setStatus('pending', status === 409 ? 1500 : status === 429 ? 60_000 : 15_000)
    }).finally(() => {
      session.assistantSyncPending = undefined
      if (!session.assistantSyncQueued || session.abort.signal.aborted) return
      session.assistantSyncQueued = false
      session.assistantSyncNextAt = undefined
      this.synchronizeAssistants(session)
    })
  }

  private queueAssistantSync(session: Session) {
    if (!session.store.directory()?.assistantSync) return
    session.assistantSyncStatus = 'pending'
    session.assistantSyncNextAt = undefined
    session.assistantSyncQueued = !!session.assistantSyncPending
    this.synchronizeAssistants(session)
    this.options.changed()
  }

  private async readChatAttachment(session: Session, id: string) {
    this.current(session)
    const local = session.store.attachment(id)
    if (local) return local
    const attachment = session.store.historyAttachment(id)
    if (!attachment) throw Error('本机尚未下载此附件。')
    const downloads = session.historyDownloads ??= new Map()
    const existing = downloads.get(id)
    if (existing) return existing
    const pending = this.options.cloud.downloadHistoryAttachment(attachment, session.abort.signal).then(file => {
      this.current(session)
      if (!session.store.restoreHistoryAttachment(file)) throw Error('附件所在的消息已移除。')
      return file
    }).finally(() => { downloads.delete(id) })
    downloads.set(id, pending)
    return pending
  }

  private async receiveInbox(session: Session, directory: MessagingDirectory) {
    const signal = session.abort.signal
    let checkedUnknownGroupScope = false
    // Yield to the next refresh after three full pages, keeping local actions responsive.
    for (let page = 0; page < 3; page++) {
      const visible = session.visibleThread
      const watchedRoom = visible && directory.rooms.find(room => (room.assistants?.length || room.contactAssistant) &&
        messagingConversationId('group', room.id) === visible)
      const result = await this.options.cloud.inbox(signal, watchedRoom ? watchedRoom.id : undefined).catch(error => {
        if (!signal.aborted) this.updateRemoteGroupTyping(session, visible, [])
        throw error
      })
      const { messages, recalls, assistantTyping, knowledgeRequests = [] } = result
      this.current(session)
      this.updateRemoteGroupTyping(session, visible, assistantTyping)
      // Group delivery and newly joined members can arrive before the next directory refresh.
      const needsGroupDirectory = messages.some(wire => {
        if (!wire.roomId) return false
        const room = directory.rooms.find(item => item.id === wire.roomId)
        return !room || wire.mentions.some(id => isMessagingGroupAssistant(id) &&
          !room.assistants?.some(seat => seat.id === id) && room.contactAssistant?.id !== id)
      }) ||
        knowledgeRequests.some(request => !directory.rooms.some(room => room.id === request.roomId &&
          room.memberIds.includes(request.requesterId) && room.assistants?.some(seat =>
            seat.id === request.assistantId && seat.profileId === request.profileId && seat.ownerId === session.accountId)))
      if (!checkedUnknownGroupScope && needsGroupDirectory) {
        directory = await this.refreshDirectory(session)
        this.current(session)
        if (!directory.organization) return
        checkedUnknownGroupScope = true
      }
      this.relayGroupKnowledge(session, knowledgeRequests)
      if (!messages.length && !recalls.length) break
      const directContacts = new Map(messagingDirectContacts(directory).map(contact => [contact.id, contact]))
      let changed = false
      for (const id of recalls) changed = session.store.recallMessage(id) || changed
      const ack: string[] = []
      const incoming = new Map<string, MessagingIncomingNotice>()
      let failed: unknown
      for (const wire of messages) {
        try {
          const conversationId = messageConversation(wire, session.accountId)
          if (session.store.historyConversationDeleted(conversationId, wire.createdAt)) {
            ack.push(wire.id)
            continue
          }
          if (!session.store.received(wire.id)) {
            const downloads: StoredAttachment[] = []
            for (const attachment of wire.attachments) {
              if (!session.store.attachment(attachment.id)) {
                downloads.push(await this.options.cloud.download(attachment, signal))
                this.current(session)
              }
            }
            const existing = session.store.conversation(conversationId)
            const contact = directContacts.get(conversationId.slice('direct:'.length))
            const room = wire.roomId && !existing ? session.store.activeRoom(conversationId) : undefined
            const conversation = existing ?? (wire.roomId
              ? { id: conversationId, kind: 'group' as const, title: room?.name ?? '群聊',
                  memberIds: room?.memberIds ?? [], ownerId: room?.ownerId }
              : {
                  id: conversationId, kind: 'direct' as const, title: contact?.name ?? wire.senderName,
                  memberIds: [session.accountId, conversationId.slice('direct:'.length)], ownerId: undefined
                })
            const message: MessagingMessage = { ...wire, conversationId, status: 'sent' }
            const fromAnotherUser = wire.senderId !== session.accountId
            const stored = session.store.storeReceived(message, {
              id: conversation.id, title: conversation.title, kind: conversation.kind, memberIds: conversation.memberIds,
              ownerId: conversation.ownerId
            }, downloads, fromAnotherUser)
            changed = stored || changed
            if (stored && fromAnotherUser) {
              const prior = incoming.get(conversationId)
              incoming.set(conversationId, {
                accountId: session.accountId,
                title: conversation.title,
                count: (prior?.count ?? 0) + 1,
                message: prior && prior.message.createdAt > message.createdAt ? prior.message : message
              })
            }
          }
          const message = wire.roomId && wire.mentions.length ? session.store.message(wire.id) : undefined
          if (message) {
            const groupKnowledgeAssignments = wire.groupKnowledgeAssignments ?? message.groupKnowledgeAssignments
            session.store.rememberGroupAssistantRequests(message.id, this.groupAssistantRequests(session, { ...message, groupKnowledgeAssignments }))
          }
          ack.push(wire.id)
        } catch (error) {
          this.current(session)
          failed ??= error
        }
      }
      if (changed) this.unreadStateChanged(session)
      for (const notice of incoming.values()) {
        // Keep unread until the renderer actually confirms reading. Only the
        // banner is suppressed for the thread currently on screen and focused.
        if (session.visibleThread === notice.message.conversationId && this.options.foreground()) continue
        try { this.options.received?.(notice) }
        catch (error) { console.warn('[messaging] unable to show desktop notification', error) }
      }
      // All listed messages and their attachments are on disk before the first ACK.
      if (ack.length || recalls.length) await this.options.cloud.ack(ack, signal, recalls)
      this.current(session)
      if (failed) throw failed
      if (messages.length < 100 && recalls.length < 100) break
    }
  }

  private relayGroupKnowledge(session: Session, requests: GroupKnowledgeRequest[]) {
    if (!requests.length) return
    const runs = session.groupKnowledgeRuns ??= new Set()
    for (const request of requests) {
      if (runs.has(request.id)) continue
      runs.add(request.id)
      void this.answerGroupKnowledge(session, request).catch(() => {
        // An unacknowledged request can be offered again by the inbox.
      }).finally(() => runs.delete(request.id))
    }
  }

  private async answerGroupKnowledge(session: Session, request: GroupKnowledgeRequest) {
    const { athena, cloud } = this.options
    const { store, accountId, abort: { signal } } = session
    const authorised = () => {
      this.current(session)
      if (request.requesterId === accountId) return false
      const room = store.activeRoom(messagingConversationId('group', request.roomId))
      const seat = room?.assistants?.find(item => item.id === request.assistantId && item.ownerId === accountId &&
        item.profileId === request.profileId)
      const profile = seat && store.athenaProfile(seat.profileId)
      return room?.memberIds.includes(request.requesterId) && seat && this.groupMentionAllowed(session, seat) &&
        profile?.shareGroupKnowledge === true && !profile.cloudKnowledge && profile.knowledgeFolderId === request.folderId
    }
    const result = athena && authorised() && await athena.searchGroupKnowledge(request.folderId, request.query, accountId, signal)
    const allowed = authorised()
    const items = allowed && result && result.status === 'ready'
      ? (result.citations ?? []).filter(item => item.name.trim() && item.excerpt.trim())
        .map(({ name, excerpt }) => ({ title: name, text: excerpt }))
      : []
    const available = !!(allowed && result && (result.status === 'ready' || result.status === 'no_hit'))
    await cloud.answerGroupKnowledge(request.id, { available, items }, signal)
  }

  private updateRemoteGroupTyping(session: Session, conversationId: string | undefined, assistantIds: string[]) {
    if (conversationId !== session.visibleThread) return
    const previous = session.remoteGroupTyping
    if (previous?.conversationId === conversationId && previous?.assistantIds.join(',') === assistantIds.join(',')) return
    session.remoteGroupTyping = conversationId && assistantIds.length ? { conversationId, assistantIds } : undefined
    if (previous || session.remoteGroupTyping) this.options.changed()
  }

  private beginGroupTyping(session: Session, roomId: string, conversationId: string, assistantId: string, messageId: string) {
    const typing: GroupTyping = { conversationId, messageId }
    session.localGroupTyping.set(assistantId, typing)
    this.options.changed()
    const signal = session.abort.signal
    let publishing = Promise.resolve()
    let announced = false
    const publish = (active: boolean) => {
      publishing = publishing.then(async () => {
        if (signal.aborted || session.groupTypingUnsupported || (active ? session.localGroupTyping.get(assistantId) !== typing : !announced)) return
        if (active) announced = true
        await this.options.cloud.assistantTyping(roomId, assistantId, messageId, active,
          AbortSignal.any([signal, AbortSignal.timeout(4000)]))
      }).catch(error => {
        if (error instanceof MessagingCloudError && error.status === 404) session.groupTypingUnsupported = true
      })
    }
    publish(true)
    const heartbeat = setInterval(() => publish(true), 15_000)
    return {
      progress: (label: string) => {
        if (signal.aborted || session.localGroupTyping.get(assistantId) !== typing || typing.progress === label) return
        typing.progress = label
        this.options.changed()
      },
      stop: () => {
        clearInterval(heartbeat)
        if (session.localGroupTyping.get(assistantId) === typing) session.localGroupTyping.delete(assistantId)
        publish(false)
        if (!signal.aborted) this.options.changed()
      }
    }
  }

  private groupAssistantRequests(session: Session, message: MessagingMessage) {
    if (!this.options.athena || !message.roomId || !message.mentions.length || message.recalled) return []
    const room = session.store.activeRoom(message.conversationId)
    return (room?.assistants ?? []).filter(assistant => assistant.ownerId === session.accountId && assistant.id !== message.senderId &&
      message.mentions.includes(assistant.id) && !message.groupKnowledgeAssignments?.includes(assistant.id) &&
      this.groupMentionAllowed(session, assistant))
      .map(assistant => ({ assistantId: assistant.id, replyId: groupAssistantReplyId(assistant.id, message.id) }))
  }

  private groupMentionAllowed(session: Session, assistant: MessagingRoomAssistant) {
    const profile = assistant.ownerId === session.accountId ? session.store.athenaProfile(assistant.profileId) : undefined
    return (profile?.groupMentionEnabled ?? assistant.groupMentionEnabled) !== false
  }

  private runGroupAssistants(session: Session) {
    const { athena } = this.options
    const { store, accountId } = session
    if (!athena || session.abort.signal.aborted) return
    for (const job of store.nextGroupAssistantRequests()) {
      const { assistantId, message, replyId } = job
      if (session.groupAssistantRuns.has(assistantId)) continue
      const run: { profileId?: string; abort: AbortController } = { abort: new AbortController() }
      const signal = AbortSignal.any([session.abort.signal, run.abort.signal])
      const runJob = async () => {
        this.current(session)
        const { id, conversationId, roomId } = message
        const groupRoom = () => store.activeRoom(conversationId)
        const member = () => groupRoom()?.assistants?.find(item => item.id === assistantId && item.ownerId === accountId &&
          this.groupMentionAllowed(session, item))
        const assistant = member()
        run.profileId = assistant?.profileId
        const profile = assistant && store.athenaProfile(assistant.profileId)
        if (assistant && session.historyPending && session.historySyncIncomplete !== false) {
          await Promise.race([session.historyPending, delay(1500, undefined, { signal, ref: false })])
          this.current(session)
        }
        const currentMessage = store.message(id)
        if (!currentMessage || currentMessage.recalled || currentMessage.groupKnowledgeAssignments?.includes(assistantId) || !member()) {
          store.finishGroupAssistantRequest(id, assistantId)
          return true
        }
        const quoted = message.replyTo ? store.message(message.replyTo) : undefined
        const readable = (entry: MessagingMessage | undefined): entry is MessagingMessage =>
          !!entry && entry.conversationId === conversationId && entry.status === 'sent' && !entry.recalled &&
          !entry.groupPrivateResult && entry.createdAt <= message.createdAt && entry.id !== id
        const quote = readable(quoted) ? quoted : undefined
        if (!assistant || !profile || !roomId || message.recalled || store.message(replyId)) {
          store.finishGroupAssistantRequest(id, assistantId)
          return true
        }
        const excerpt = groupEvidence
        let correctionTargets: Set<string> | undefined
        let priorDispatch: MessagingMessage | undefined
        let root = message
        if (message.groupContinuation) {
          const original = store.message(message.groupContinuation)
          const delegation = message.replyTo && store.message(message.replyTo)
          if (store.removed(message.groupContinuation) || original?.recalled ||
              message.replyTo && (store.removed(message.replyTo) || delegation && delegation.recalled)) {
            store.finishGroupAssistantRequest(id, assistantId)
            return true
          }
          // The final contribution, original request and earlier reports can arrive in separate inbox pages.
          if (!original || !delegation) return false
          if (original.conversationId !== conversationId || delegation.conversationId !== conversationId ||
              delegation.senderId !== assistantId || !delegation.groupAssignments?.length) {
            store.finishGroupAssistantRequest(id, assistantId)
            return true
          }
          if (delegation.replyTo === original.id) {
            correctionTargets = new Set(delegation.groupAssignments.map(item => item.assistantId))
          } else {
            // A correction is tied to the preceding round's final report.
            const previous = delegation.replyTo && store.message(delegation.replyTo)
            const first = previous && previous.replyTo && store.message(previous.replyTo)
            if (!previous || !first) {
              if (delegation.replyTo && !store.removed(delegation.replyTo) &&
                  (!previous || previous.replyTo && !store.removed(previous.replyTo))) return false
              store.finishGroupAssistantRequest(id, assistantId)
              return true
            }
            if (previous.groupContinuation !== original.id || first.replyTo !== original.id || first.senderId !== assistantId ||
                previous.conversationId !== conversationId || first.conversationId !== conversationId || previous.recalled || first.recalled ||
                !first.groupAssignments?.length) {
              store.finishGroupAssistantRequest(id, assistantId)
              return true
            }
            priorDispatch = first
          }
          root = original
        } else for (let hop = 0; hop < MESSAGING_GROUP_MEMBER_LIMIT; hop++) {
          if (!isMessagingGroupAssistant(root.senderId)) break
          const parent = root.replyTo && store.message(root.replyTo)
          if (!parent || parent.recalled || parent.conversationId !== conversationId) break
          root = parent
        }
        const continuation = !!message.groupContinuation
        const task = isMessagingGroupAssistant(message.senderId) &&
          (message.groupAssignments?.find(item => item.assistantId === assistantId)?.task ?? assignedGroupTask(message.text, assistant.name))
        const instruction = continuation ? root.text : task || message.text.trim() || (quote && message.attachments.length
          ? `用附件回复了这条消息：${message.attachments.map(file => file.name).join('、')}` : '')
        if (!instruction) {
          store.finishGroupAssistantRequest(id, assistantId)
          return true
        }
        const roundReplies = store.groupAssistantRoundReplies(conversationId, root.id)
        // Wait for the Worker to accept contributors’ replies before summarizing.
        if (job.summary && roundReplies.some(entry => entry.status === 'queued')) return false
        const acceptedReports = message.groupReportIds
        if (acceptedReports?.some(reportId => !store.message(reportId) && !store.removed(reportId))) return false
        const reports = roundReplies.filter(entry => entry.status === 'sent' && !entry.recalled &&
          (!continuation || entry.replyTo === message.replyTo && (!acceptedReports || acceptedReports.includes(entry.id))))
        if (priorDispatch) {
          const prior = priorDispatch
          const updated = new Set(reports.map(entry => entry.senderId))
          reports.unshift(...roundReplies.filter(entry => entry.replyTo === prior.id && entry.status === 'sent' &&
            !entry.recalled && !updated.has(entry.senderId) && prior.groupAssignments?.some(item => item.assistantId === entry.senderId)))
        }
        const alreadyAsked = new Set([assistantId, ...root.mentions])
        for (const report of reports) {
          alreadyAsked.add(report.senderId)
          for (const mention of report.mentions) alreadyAsked.add(mention)
        }
        alreadyAsked.add(message.senderId)
        for (const mention of message.mentions) alreadyAsked.add(mention)
        const canParticipate = (item: NonNullable<MessagingRoom['assistants']>[number]) =>
          item.ownerId !== accountId || !!store.athenaProfile(item.profileId)
        const room = groupRoom()!
        const activeSeats = new Set(room.assistants?.filter(canParticipate).map(item => item.id))
        const participants = groupParticipants(room, store.directory()).filter(participant => activeSeats.has(participant.id))
        const lead = participants.find(item => item.id === assistantId)!
        const addressed = groupAssistantInstructions(continuation ? root.text : message.text, participants,
          continuation ? undefined : quote?.senderId)
        const direct = addressed.get(assistantId)
        const addressedAction = continuation ? undefined : direct ? groupActionRequest('@' + lead.name + ' ' + direct, participants)
          : groupActionRequest(message.text, participants, quote?.senderId)
        const localRequests = session.localGroupActions.get(id)
        const local = localRequests?.get(assistantId)
        const ownerRequest = message.senderId === accountId && message.mentions.includes(assistantId)
        const direction = ownerRequest && assistant.profileId === MESSAGING_ATHENA && !room.contactAssistant &&
          !continuation && !task && !job.summary && !message.forwarded && direct && addressed.size === 1 &&
          message.mentions.length === 1
          ? groupOwnerDirection(normalizeGroupMentions(message.text, participants).text, lead.name, quote?.senderId === assistantId) : undefined
        const localKnowledgeFolder = ownerRequest && !profile.cloudKnowledge ? profile.knowledgeFolderId : undefined
        const localRequest = ownerRequest && local && Date.now() <= local.expiresAt ? local : undefined
        localRequests?.delete(assistantId)
        if (localRequests && !localRequests.size) session.localGroupActions.delete(id)
        const publicAction = addressedAction?.assistantId === assistantId && usesPublicGroupTools(addressedAction.tools)
          ? addressedAction : undefined
        const candidateAction = ownerRequest && !direction ? localRequest?.action ?? publicAction : undefined
        const memories = this.options.assistantMemories
        const messageBody = direct ?? instruction.replaceAll(`@${assistant.name}`, '').trim()
        const knowledgeQuery = groupKnowledgeQuery(messageBody)
        const groupMemory = !!memories && !isGroupGreeting(messageBody) && message.senderId === accountId && message.mentions.includes(assistantId) &&
          explicitlyMentionsGroupAssistant(message.text, participants, assistantId)
        // Keep owner-addressed turns out of the runtime session used for other members and handoffs.
        const runtimeSeat = groupMemory || (localKnowledgeFolder && knowledgeQuery) ? 'group-memory:' + assistantId : assistantId
        const primary = message.mentions.find(target => isMessagingGroupAssistant(target))
        const canPlan = !direction && !groupResultIsPrivateOnly(messageBody) && !groupWorkNeedsPreview(messageBody) &&
          (!candidateAction || candidateAction.tools.some(tool => tool === 'athena_work' || tool === 'athena_group_presentation'))
        const requested = !continuation && canPlan && !isMessagingGroupAssistant(message.senderId) && primary === assistantId && addressed.size <= 1
          ? requestedGroupCollaboration(message.text, lead, participants) : undefined
        const eligibleIds = () => new Set((groupRoom()?.assistants ?? []).filter(item => canParticipate(item) &&
          this.groupMentionAllowed(session, item) && item.id !== assistantId &&
          (continuation ? correctionTargets?.has(item.id) : !alreadyAsked.has(item.id)) &&
          (!requested || requested === 'everyone' || requested.has(item.id))).map(item => item.id))
        const eligible = eligibleIds()
        const planning = !!requested && eligible.size > 0
        const groupAction = planning ? undefined : candidateAction
        const permissionProblem = groupAction && groupPermissionProblem(profile, groupAction.tools)
        const explicitWork = groupAction?.tools.includes('athena_work')
        const continuedAction = continuation && root.senderId === accountId && root.mentions.includes(assistantId) &&
          !groupWorkNeedsPreview(messageBody) && groupActionRequest('@' + lead.name + ' ' + messageBody, participants)
        const continuedWork = continuedAction && continuedAction.tools.some(tool => tool === 'athena_work' || tool === 'athena_group_presentation')
        const groupWork = !localRequest?.ownerApps && !direction && !explicitWork && !permissionProblem && !planning && !groupPermissionProblem(profile, ['athena_work'])
          ? continuedWork ? messageBody : localRequest?.text : undefined
        const publicLookup = !groupAction && addressedAction?.assistantId === assistantId &&
          !addressedAction.tools.includes('athena_group_public_file') && usesPublicGroupTools(addressedAction.tools)
        const candidates = participants.filter(item => eligible.has(item.id)).map(({ key, name, alias }) => ({ key, name, alias }))
        const activeMembers = participants.filter(item => alreadyAsked.has(item.id))
        const responded = new Set(reports.map(report => report.senderId))
        if (isMessagingGroupAssistant(root.senderId)) responded.add(root.senderId)
        if (isMessagingGroupAssistant(message.senderId)) responded.add(message.senderId)
        const awaiting = activeMembers.filter(item => item.id !== assistantId && !responded.has(item.id)).map(item => item.name)
        const roundPhase = continuation ? 'closing' : activeMembers.length > 1 ? awaiting.length ? 'working' : 'closing' : undefined
        const presentation = groupAction?.tools.includes('athena_group_presentation')
        const publicFile = groupAction?.tools.includes('athena_group_public_file')
        const groupContext = !continuation && task ? 'handoff' : asksForGroupHistory(messageBody) ? 'summary' : groupContextMode(messageBody, quote)
        let source: string | undefined
        let summaryFallback: string | undefined
        const canReadHistory = !groupAction || presentation || explicitWork || !publicFile && usesPublicGroupTools(groupAction.tools)
        const historySyncIncomplete = () => !!store.directory()?.historySync && session.historySyncIncomplete !== false
        if (!direction && (canReadHistory || groupWork)) {
          const expanded = groupContext === 'summary'
          const replyChain: MessagingMessage[] = []
          const seen = new Set([id, root.id, ...(quote ? [quote.id] : [])])
          // Walk the quoted message's parents independently of the recent window.
          for (let parentId = quote?.replyTo; parentId && replyChain.length < 4;) {
            const parent = store.message(parentId)
            if (!readable(parent) || seen.has(parentId)) break
            replyChain.push(parent)
            seen.add(parentId)
            parentId = parent.replyTo
          }
          const greeting = isGroupGreeting(messageBody)
          const recent = greeting ? [] : store.groupAssistantHistory(message, (expanded ? 13 : 7) + seen.size)
            .filter(entry => !seen.has(entry.id))
          const related = greeting ? [] : groupReferenceQueries(messageBody).flatMap(query =>
            store.groupAssistantHistory(message, 3, undefined, query))
          const evidence = selectGroupReference({ mode: groupContext, request: message, original: root.id !== id ? root : undefined,
            quote: greeting ? undefined : quote, replyChain, recent, related, candidates, syncIncomplete: historySyncIncomplete(),
            progress: roundPhase ? { awaiting, reports, final: continuation } : undefined })
          if (expanded) summaryFallback = fallbackGroupSummary(evidence.recent, evidence.olderMessagesOmitted || evidence.historySyncIncomplete)
          if (!greeting || candidates.length) source = JSON.stringify(evidence)
        }
        const active = AbortSignal.any([signal, AbortSignal.timeout((groupAction || groupWork ? 15 : 5) * 60_000)])
        const scopeCurrent = () => {
          const latest = store.athenaProfile(assistant.profileId)
          return !!latest && (!ownerRequest || isDeepStrictEqual(latest.skillIds, profile.skillIds)) &&
            (!localKnowledgeFolder || (latest.knowledgeFolderId === localKnowledgeFolder && !latest.cloudKnowledge)) &&
            (!groupAction || !groupPermissionProblem(latest, groupAction.tools))
        }
        const isCurrent = () => {
          if (signal.aborted || !member() || !scopeCurrent()) return false
          const current = store.message(id)
          return !!current && !current.recalled && (!continuation || !!store.message(root.id) && !store.message(root.id)?.recalled &&
            reports.every(report => !!store.message(report.id) && !store.message(report.id)?.recalled))
        }
        const isGroupWorkCurrent = () => {
          const latest = store.athenaProfile(assistant.profileId)
          return isCurrent() && !!latest && !groupPermissionProblem(latest, ['athena_work'])
        }
        const loadGroupWorkFiles = async () => {
          if (!isGroupWorkCurrent()) throw Error('群聊工作任务的授权已结束。')
          const files = continuation ? root.attachments : [...message.attachments, ...(quote?.attachments ?? [])]
          const ids = [...new Set(files.map(file => file.id))].slice(0, MESSAGING_ATTACHMENT_COUNT)
          return Promise.all(ids.map(fileId => this.readChatAttachment(session, fileId)))
        }
        const readGroupHistory = async ({ query, before, messageId }: GroupHistoryRequest, readSignal: AbortSignal): Promise<GroupHistoryResult> => {
          if (historySyncIncomplete() && session.historyPending)
            await Promise.race([session.historyPending, delay(1500, undefined, { signal: readSignal, ref: false })])
          readSignal.throwIfAborted()
          this.current(session)
          if (!isCurrent()) throw Error('本群历史已不可用。')
          const syncIncomplete = historySyncIncomplete()
          if (messageId) {
            const entry = store.message(messageId)
            return { items: readable(entry) ? [excerpt(entry, MESSAGING_TEXT_LIMIT)] : [], nextBefore: null, syncIncomplete }
          }
          const cursor = before ? store.message(before) : undefined
          if (before && (!cursor || cursor.conversationId !== conversationId || cursor.createdAt > message.createdAt))
            throw Error('群聊历史分页位置已不可用。')
          const pageSize = 12
          const rows = store.groupAssistantHistory(message, pageSize + 1, cursor, query)
          const items: GroupHistoryResult['items'] = []
          let remaining = 8 * 1024
          for (const row of rows.slice(0, pageSize)) {
            const item = excerpt(row, 560)
            remaining -= Buffer.byteLength(JSON.stringify(item)) + 1
            if (remaining < 0 && items.length) break
            items.push(item)
          }
          return { items, nextBefore: rows.length > items.length ? items.at(-1)!.messageId : null, syncIncomplete }
        }
        const typing = this.beginGroupTyping(session, roomId, conversationId, assistantId, id)
        if (continuation) typing.progress('正在汇总协作者回报')
        const request = (sessionId: string) => {
          if (groupMemory) memories.bind(accountId, assistant.profileId, sessionId,
            () => this.assistantMemoryAvailable(session, assistant.profileId), true)
          return athena.run({
            group: true, groupMemory: groupMemory || undefined, groupContext, sessionId, id: replyId, owner: accountId,
            primary: assistant.profileId === MESSAGING_ATHENA,
            ownerApps: groupAction && assistant.profileId === MESSAGING_ATHENA ? localRequest?.ownerApps : undefined,
            text: groupAction?.task ?? (addressed.size > 1 ? direct ?? instruction : instruction),
            source: canReadHistory ? source : undefined, files: [],
            groupTools: groupAction?.tools ?? (continuation && groupWork ? ['athena_work'] : undefined),
            progress: groupAction || groupWork ? typing.progress : undefined,
            groupWork, groupWorkSource: groupWork && !canReadHistory ? source : undefined,
            isGroupWorkCurrent, loadGroupWorkFiles, publicLookup: publicLookup || undefined,
            groupRequestId: groupAction ? id : undefined,
            groupRoom: groupAction ? { roomId, assistantId } : undefined,
            ...(groupAction?.tools.includes('athena_messaging') ? {
              listRecipients: (query?: string) => {
                this.current(session)
                return this.listProactiveRecipients(accountId, query)
              },
              resolveRecipient: (targetId: string) => {
                this.current(session)
                return this.resolveProactiveRecipient(accountId, targetId)
              },
              sendMessage: (targetId: string, text: string, sendSignal: AbortSignal) => {
                this.current(session)
                return this.sendProactiveMessage(accountId, targetId, text, sendSignal, profile.name)
              }
            } : {}),
            collaborationRequested: planning || undefined,
            roundPhase: groupAction ? undefined : roundPhase,
            ...(ownerRequest && profile.skillIds && { skillIds: profile.skillIds }),
            profile: { name: profile.name, persona: assistant.profileId === MESSAGING_ATHENA ? twinStyle(profile.persona, true) : '' },
            model: profile.model, signal: active,
            isVisible: () => session.visibleThread === conversationId && this.options.foreground(),
            knowledgeFolderId: groupAction ? undefined : localKnowledgeFolder,
            knowledgeQuery,
            readGroupHistory: canReadHistory ? readGroupHistory : undefined,
            isCurrent
          })
        }
        let reply: MessagingMessage | undefined
        let groupFiles: StoredAttachment[] = []
        let privateDelivery: MessagingMessage | undefined
        let privateFiles: StoredAttachment[] = []
        let workExecuted = false
        const privateMetadata = { assistantId, requestId: id, roomId, roomName: room.name,
          shareAllowed: !groupResultIsPrivateOnly(groupAction?.task ?? messageBody) }
        const deliverPrivately = (text: string, result?: MessagingGroupPrivateResult, files: StoredAttachment[] = []) => {
          privateFiles = files
          privateDelivery = {
            id: randomUUID(), senderId: assistant.profileId, senderName: profile.name, conversationId: assistant.profileId,
            status: 'sent', createdAt: Math.max(Date.now(), message.createdAt + 1), mentions: [],
            text, attachments: files.map(file => file.attachment),
            groupPrivateResult: result ?? { ...privateMetadata, kind: 'work', shareAllowed: false }
          }
          return { text: result?.kind === 'screenshot' && privateMetadata.shareAllowed ? privateScreenshotReply : privateGroupReply, mentions: [] }
        }
        try {
          let response: Pick<MessagingMessage, 'text' | 'mentions' | 'groupAssignments'>
          let failed = false
          try {
            const directoryRequest = groupAction?.tools.includes('athena_local_files') && groupDirectoryRequest(groupAction.task)
            if (direction) {
              response = { text: await this.applyOwnerDirection(session, message, direction, isCurrent), mentions: [] }
            } else if (permissionProblem) {
              failed = true
              response = { text: permissionProblem + '可由本人在智能体设置中调整。', mentions: [] }
            } else if (!task && !groupAction && isGroupGreeting(messageBody)) {
              response = { text: groupGreetingReply(messageBody), mentions: [] }
            } else if (!task && !groupAction && asksGroupCapabilities(messageBody)) {
              response = { text: describeGroupCapabilities(profile, message.senderId === accountId), mentions: [] }
            } else if (message.senderId === accountId && quote?.senderId === assistantId &&
                (quote.text === privateGroupReply || quote.text === privateScreenshotReply) &&
                /^(?:请)?(?:把结果)?发(?:到)?(?:本群|群里|这个群)[。！!]?$/u.test(messageBody)) {
              response = { text: '请在私聊中打开结果，预览内容后确认分享到本群。', mentions: [] }
            } else if (!groupAction && addressedAction?.tools.includes('athena_group_public_file')) {
              response = { text: '查找并发布公开附件需要由这位智能体的主人直接委托。', mentions: [] }
            } else if (!planning && !groupAction && !groupWork && requestsLocalGroupAccess(addressedAction?.tools ?? ownerActionTools(messageBody))) {
              response = { text: '本机操作需由此智能体的所有者在本机打开本群，直接提交并授权本轮请求。', mentions: [] }
            } else if (groupAction?.tools.includes('athena_group_screenshot')) {
              typing.progress(groupDeviceStatus(groupAction.tools))
              const file = await this.options.capture('screenshot', active)
              response = file
                ? deliverPrivately('截图已就绪，仅本人可预览。', { ...privateMetadata, kind: 'screenshot' }, [file])
                : { text: '本次截图已取消。', mentions: [] }
            } else if (groupAction && directoryRequest) {
              typing.progress(groupDeviceStatus(groupAction.tools))
              const directory = await readGroupTaskFiles(groupAction.task, { ...directoryRequest, limit: 500 }, active)
              if (!('items' in directory)) throw Error('未返回目录清单。')
              response = deliverPrivately('本机目录清单已就绪。', { ...privateMetadata, kind: 'directory', directory })
            } else {
              if (groupAction) typing.progress(groupDeviceStatus(groupAction.tools))
              let result: Awaited<ReturnType<typeof request>>
              try { result = await request(store.athenaSessionId(undefined, runtimeSeat)) }
              catch (error) {
                if (!(error instanceof AthenaSessionRenewal) || active.aborted) throw error
                result = await request(store.athenaSessionId('fresh', runtimeSeat))
              }
              const canDelegate = !groupAction && !result.groupWorkResult && !result.files.length && !groupResultIsPrivateOnly(messageBody)
              response = groupAssistantReply(result.text, participants, canDelegate ? eligibleIds() : new Set(), planning ? requested : undefined)
              if (assistant.profileId === MESSAGING_ATHENA && !groupAction && !result.groupWorkResult && !response.mentions.length)
                response.text = primaryReply(profile.name, direct ?? instruction, response.text)
              if (result.groupWorkResult) {
                workExecuted = true
                const { completed, needsPreview, privateText } = result.groupWorkResult
                failed = !completed
                if (completed && (needsPreview || groupWorkNeedsPreview(groupAction?.task ?? messageBody))) {
                  response = deliverPrivately((privateText || result.text).trim().slice(0, MESSAGING_TEXT_LIMIT),
                    { ...privateMetadata, kind: 'work' }, result.files)
                } else {
                  groupFiles = completed ? result.files : []
                  response = { text: result.text.trim().slice(0, MESSAGING_TEXT_LIMIT), mentions: [] }
                }
              } else if (groupAction && result.fileCandidates?.length) {
                response = deliverPrivately('请选择一份文件，在确认前仅本人可见。', {
                  ...privateMetadata, kind: 'file-choice', candidates: result.fileCandidates
                })
              } else if (groupAction && result.actionError) {
                response = deliverPrivately(result.actionError, groupAction.tools.includes('athena_share_local_file')
                  ? { ...privateMetadata, kind: 'file-choice', candidates: [] } : undefined)
              } else if (groupAction && result.files.length && groupActionIsPrivate(groupAction.tools)) {
                response = deliverPrivately('本机资料生成的文件已放到私聊。', { ...privateMetadata, kind: 'file-choice', candidates: [] }, result.files)
              } else if (groupAction && result.files.length) {
                groupFiles = result.files
                response = {
                  text: presentation ? '演示文稿已生成。'
                    : groupAction.tools.includes('athena_share_local_file') ? '已找到指定的本机文件。' : result.text || '已生成以下文件。',
                  mentions: []
                }
              } else if (publicFile) {
                response = { text: '这次没有取得可发送的公开附件。', mentions: [] }
              } else if (presentation) {
                response = { text: '这次没有生成可交付的演示文稿。', mentions: [] }
              } else if (groupAction && groupActionIsPrivate(groupAction.tools)) {
                response = deliverPrivately(response.text || '已结束本轮操作。')
              }
            }
          } catch {
            failed = true
            response = publicFile ? { text: '这次没有取得可发送的公开附件。', mentions: [] }
              : explicitWork ? { text: '工作执行中断，未交付结果。', mentions: [] }
              : groupAction ? deliverPrivately('本机操作未完成。请检查文件是否存在、系统权限或在当前设备重试。')
              : { text: summaryFallback ?? '暂时无法回复，请稍后再试。', mentions: [] }
          }
          this.current(session)
          const available = member()
          const original = store.message(id)
          reply = response.text && available && original && !original.recalled && (permissionProblem || scopeCurrent()) ? {
            id: replyId, senderId: assistantId, senderName: available.name, roomId, conversationId, replyTo: id,
            ...response, attachments: groupFiles.map(file => file.attachment), createdAt: Math.max(Date.now(), message.createdAt + 1), status: 'queued',
            ...(failed && (task || continuation) && { groupRunFailed: true }),
            ...(!groupAction && localKnowledgeFolder && { groupKnowledgeScope: localKnowledgeFolder })
          } : undefined
          const allowed = member() && (!workExecuted || isGroupWorkCurrent())
          const delivered = allowed
            ? store.finishGroupAssistantRequest(id, assistantId, reply, groupFiles, privateDelivery, privateFiles)
            : store.finishGroupAssistantRequest(id, assistantId)
          if (delivered && privateDelivery) this.unreadStateChanged(session)
        } finally {
          typing.stop()
        }
        if (reply) {
          await this.synchronize(session)
          this.current(session)
          if (session.status === 'online' && store.message(reply.id)?.status === 'queued') {
            await this.synchronize(session)
            this.current(session)
          }
          if (store.message(reply.id)?.status === 'queued') return false
        }
        return true
      }
      let advanced = false
      session.groupAssistantRuns.set(assistantId, run)
      void Promise.resolve().then(async () => { advanced = await runJob() }).catch(error => {
        if (!signal.aborted) console.warn('[messaging] could not process group assistant reply', error instanceof Error ? error.message : 'unknown error')
      }).finally(() => {
        session.groupAssistantRuns.delete(assistantId)
        if (advanced) this.runGroupAssistants(session)
      })
    }
  }

  private updateDirectory(session: Session, directory: MessagingDirectory) {
    session.store.saveDirectory(directory)
    session.directoryRevision++
  }

  private refreshAfterRoomChange(session: Session) {
    void (session.pending?.done ?? Promise.resolve()).then(() => {
      if (this.session === session) return this.synchronize(session, true)
    })
  }

  refreshAnnouncements() {
    const session = this.ensureSession()
    if (session) this.refreshAfterRoomChange(session)
  }

  private groupAssistantInputs(store: MessagingStore, profileIds: string[]) {
    return profileIds.map(profileId => {
      const profile = this.options.athena && store.athenaProfile(profileId)
      if (!profile) throw Error('只能添加自己账号中的智能体。')
      return { id: `assistant-${randomUUID()}`, profileId, name: profile.name, character: profile.character }
    })
  }

  private async manageRoom(session: Session, conversationId: string, change: MessagingGroupChange) {
    if (!conversationId.startsWith('group:')) throw Error('只能管理群聊。')
    const pending = session.roomOperations.get(conversationId)
    const operation = (pending?.catch(() => {}) ?? Promise.resolve()).then(async () => {
      this.current(session)
      const directory = session.store.directory()
      if (!directory?.organization) throw Error('当前账号尚未连接组织通讯录。')
      const room = session.store.activeRoom(conversationId, directory)
      if (!room) {
        if (change.operation === 'leave') return null
        throw Error(inactiveRoom)
      }
      const requiresOwner = change.operation === 'rename' ||
        (change.operation === 'remove' && !ownsRoomAssistant(room, session.accountId, change.memberId))
      if (requiresOwner && room.ownerId && room.ownerId !== session.accountId)
        throw new MessagingCloudError(403, 'ROOM_MANAGEMENT_FORBIDDEN')
      if (change.operation === 'remove' && change.memberId === session.accountId)
        throw Error('如需离开群聊，请使用退出群聊。')
      let request: Parameters<MessagingCloud['manageRoom']>[1]
      if (change.operation === 'invite') {
        const { memberIds, assistantIds = [] } = change
        if (memberIds.some(id => !messagingGroupContacts(directory).some(person => person.id === id)))
          throw new MessagingCloudError(403, 'ROOM_MEMBERS_UNAVAILABLE')
        const newProfiles = assistantIds.filter(id => !room.assistants?.some(seat => seat.ownerId === session.accountId && seat.profileId === id))
        const assistants = this.groupAssistantInputs(session.store, newProfiles)
        if (!memberIds.length && !assistants.length) return room
        request = { operation: 'invite', memberIds, ...(assistants.length && { assistants }) }
      } else request = change
      let updated: MessagingRoom | null
      try {
        updated = await this.options.cloud.manageRoom(room.id, request, session.abort.signal)
      } catch (error) {
        this.current(session)
        if (error instanceof MessagingCloudError && ['ROOM_NOT_FOUND', 'ROOM_MANAGEMENT_FORBIDDEN', 'ROOM_MEMBERS_UNAVAILABLE'].includes(error.code))
          this.refreshAfterRoomChange(session)
        throw error
      }
      this.current(session)
      const latest = session.store.directory()
      if (latest?.organization?.id !== directory.organization.id || latest.self.id !== session.accountId ||
        updated && !updated.memberIds.includes(session.accountId)) throw Error('组织通讯录已变化，请刷新群聊后重试。')
      const rooms = updated
        ? latest.rooms.map(item => item.id === room.id ? updated : item)
        : latest.rooms.filter(item => item.id !== room.id)
      if (updated && !rooms.some(item => item.id === room.id)) throw Error(inactiveRoom)
      this.updateDirectory(session, { ...latest, rooms })
      this.options.changed()
      this.refreshAfterRoomChange(session)
      return updated
    })
    session.roomOperations.set(conversationId, operation)
    try {
      return await operation
    } finally {
      if (session.roomOperations.get(conversationId) === operation) session.roomOperations.delete(conversationId)
    }
  }

  private checkOutboxRoom(session: Session, message: MessagingMessage, attempts: number) {
    if (!message.roomId) return true
    const room = session.store.activeRoom(message.conversationId)
    const assistant = room?.assistants?.find(member => member.id === message.senderId && member.ownerId === session.accountId)
    const removed = isMessagingGroupAssistant(message.senderId) && !assistant
    const changedScope = message.groupKnowledgeScope && (!assistant || session.store.athenaProfile(assistant.profileId)?.knowledgeFolderId !== message.groupKnowledgeScope)
    if (room && !removed && !changedScope) return true
    if (session.store.message(message.id)?.status === 'queued') {
      const error = removed ? '智能体已不在群内。' : changedScope ? '智能体的知识库配置已变化。' : inactiveRoom
      session.store.updateOutbox({ ...message, status: 'failed', error }, 0, attempts)
      this.options.changed()
    }
    return false
  }

  private async uploadOutboxFiles(session: Session, message: MessagingMessage, attempts: number) {
    for (const attachment of message.attachments) {
      if (!session.store.message(message.id) || !this.checkOutboxRoom(session, message, attempts)) return false
      const file = session.store.attachment(attachment.id)
      if (!file) {
        session.store.updateOutbox({ ...message, status: 'failed', error: '本机附件已不可用。' }, 0, attempts)
        this.options.changed()
        return false
      }
      await this.options.cloud.upload(file, session.abort.signal)
      this.current(session)
    }
    if (session.store.message(message.id)?.status !== 'queued') return false
    session.store.markUploaded(message.id, true)
    return true
  }

  private async flushOutbox(session: Session) {
    const cloud = this.options.cloud
    const signal = session.abort.signal
    for (const { message, attempts, uploaded } of session.store.outbox(Date.now())) {
      try {
        if (!this.checkOutboxRoom(session, message, attempts)) continue
        if (!uploaded && !await this.uploadOutboxFiles(session, message, attempts)) continue
        if (session.store.message(message.id)?.status !== 'queued' || !this.checkOutboxRoom(session, message, attempts)) continue
        let wire: MessagingWireMessage
        try {
          // The server may already have delivered this ID and collected the attachment.
          wire = await cloud.send(message, signal)
        } catch (error) {
          this.current(session)
          if (!uploaded || !message.attachments.length || !(error instanceof MessagingCloudError) ||
            error.code !== 'MESSAGE_TARGET_UNAVAILABLE') throw error
          session.store.markUploaded(message.id, false)
          if (!await this.uploadOutboxFiles(session, message, attempts) || !this.checkOutboxRoom(session, message, attempts)) continue
          wire = await cloud.send(message, signal)
        }
        this.current(session)
        if (session.store.message(message.id)?.status === 'queued') {
          session.store.acknowledgeOutgoing(message, wire, this.groupAssistantRequests(session, { ...message, ...wire }))
          this.options.changed()
        }
      } catch (error) {
        this.current(session)
        if (session.store.message(message.id)?.status !== 'queued') continue
        if (error instanceof MessagingCloudError && error.code === 'MESSAGE_RECALLED') {
          if (session.store.recallMessage(message.id)) this.options.changed()
          continue
        }
        if (error instanceof MessagingCloudError && error.permanent) {
          session.store.updateOutbox({ ...message, status: 'failed', error: error.message }, 0, attempts + 1)
          this.options.changed()
          continue
        }
        const backoff = Math.min(120_000, 2000 * 2 ** Math.min(attempts, 6))
        session.store.updateOutbox(message, Date.now() + backoff, attempts + 1)
        throw error
      }
    }
  }

  private requireConversation(session: Session, candidate: string | null) {
    if (!candidate || !session.store.conversation(candidate)) throw Error('请先打开一个有效会话。')
    return candidate
  }

  private compose(session: Session, conversationId: string, text: string, attachments: MessagingAttachment[],
    mentions: string[], replyTo: string | undefined, normalizeMentions = true) {
    const directory = session.store.directory()
    const athena = isMessagingAssistant(conversationId)
    const self = conversationId === messagingConversationId('direct', session.accountId)
    if (!athena && !self && !directory?.organization) throw Error('当前账号尚未连接组织通讯录。')
    const conversation = session.store.conversation(conversationId)!
    if (conversation.readOnly) throw Error(inactiveRoom)
    const source = replyTo ? session.store.message(replyTo) : undefined
    if (replyTo && (source?.conversationId !== conversationId || source.recalled))
      throw Error('只能回复当前会话中的消息。')
    const room = conversation.kind === 'group' ? session.store.activeRoom(conversationId) : undefined
    if (room?.contactAssistant?.unavailable) throw Error('对方的主智能体暂不可聊天。')
    if (room?.contactAssistant && (attachments.length || mentions.length)) throw Error('智能体私聊目前支持文字消息。')
    const roomAssistants = room?.assistants ?? []
    if (mentions.some(id => !conversation.memberIds.includes(id) && !roomAssistants.some(assistant => assistant.id === id)))
      throw Error('只能提及当前会话中的成员。')
    if (normalizeMentions && roomAssistants.length && /[@＠]/u.test(text)) {
      const normalized = normalizeGroupMentions(text, groupParticipants(room, directory))
      text = normalized.text
      mentions = [...new Set([...mentions, ...normalized.mentions])]
    }
    const quotedAssistant = source && source.status !== 'failed' && roomAssistants.find(assistant => assistant.id === source.senderId)
    if (quotedAssistant && !mentions.some(isMessagingGroupAssistant)) mentions = [...mentions, quotedAssistant.id]
    const muted = new Set(roomAssistants.filter(assistant => !this.groupMentionAllowed(session, assistant)).map(assistant => assistant.id))
    if (muted.size) mentions = mentions.filter(id => !muted.has(id))
    if (!text.trim() && !attachments.length) throw Error('请输入消息或添加附件。')
    const target = conversationId.slice(conversation.kind.length + 1)
    return {
      id: randomUUID(), senderId: session.accountId, senderName: directory?.self.name ?? '我',
      ...(!athena && (conversation.kind === 'direct' ? { recipientId: target } : { roomId: target })),
      text, mentions, attachments, replyTo, createdAt: Date.now(), conversationId, status: athena || self ? 'sent' : 'queued'
    } satisfies MessagingMessage
  }

  private groupPrivateResult(session: Session, messageId: string, viewing = false) {
    const message = session.store.message(messageId)
    const result = message?.groupPrivateResult
    if (!message || !result || message.recalled || message.senderId !== message.conversationId ||
        !isMessagingAssistant(message.conversationId) ||
        !viewing && (!this.options.foreground() || session.visibleThread !== message.conversationId))
      throw Error('请在本机打开智能体的私聊结果后再分享。')
    const conversationId = messagingConversationId('group', result.roomId)
    const room = session.store.activeRoom(conversationId)
    const request = session.store.message(result.requestId)
    const assistant = room?.assistants?.find(item => item.id === result.assistantId && item.ownerId === session.accountId &&
      item.profileId === message.conversationId)
    const profile = assistant && session.store.athenaProfile(assistant.profileId)
    const originAvailable = !!(profile && room && request && request.conversationId === conversationId &&
      request.senderId === session.accountId && !request.recalled && request.mentions.includes(result.assistantId))
    if (!originAvailable && !viewing)
      throw Error('原群聊、智能体或本轮授权已不可用。')
    const participants = groupParticipants(room, session.store.directory())
    const parent = request?.replyTo ? session.store.message(request.replyTo) : undefined
    const task = request && (groupAssistantInstructions(request.text, participants, parent?.senderId).get(result.assistantId) ?? request.text)
    const privateOnly = result.shareAllowed === false || !!task && groupResultIsPrivateOnly(task)
    if (privateOnly && !viewing) throw Error('本轮结果仅本人可见。')
    const shareAllowed = originAvailable && !!profile && assistantGroupPermissions(profile).share && !privateOnly
    if (!shareAllowed && !viewing) throw Error('此智能体的群聊本机文件分享已关闭。')
    return { message, result: { ...result, shareAllowed }, conversationId }
  }

  private shareGroupPrivateResult(session: Session, messageId: string) {
    const { message, result, conversationId } = this.groupPrivateResult(session, messageId)
    const id = groupAssistantReplyId('private-share:' + session.accountId, message.id)
    const existing = session.store.message(id)
    if (existing) return existing
    if (session.store.removed(id)) throw Error('此结果的群消息已移除。')
    let text = ''
    const files: StoredAttachment[] = []
    if (result.kind === 'directory') {
      const { counts, items, truncated } = result.directory
      const labels = { directory: '文件夹', file: '文件', application: '应用' }
      const heading = `本机目录清单（文件夹 ${counts.directories}，文件 ${counts.files}，应用 ${counts.applications}）`
      const list = items.map(item => `[${labels[item.type]}] ${item.name.replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069]/gu, ' ')}`)
      text = [heading, ...list, ...(truncated ? ['清单仅包含已预览的部分条目。'] : [])].join('\n')
      if (text.length > MESSAGING_TEXT_LIMIT) {
        files.push(packageAttachment('目录清单.txt', Buffer.from(text, 'utf8')))
        text = heading
      }
    } else {
      if (result.kind === 'work') text = message.text
      if (!text && !message.attachments.length) throw Error('请先选择要分享的文件。')
      for (const attachment of message.attachments) {
        const file = session.store.attachment(attachment.id)
        if (!file) throw Error('本机附件已不可用。')
        files.push(packageAttachment(file.attachment.name, file.bytes))
      }
    }
    const post = this.compose(session, conversationId, text, files.map(file => file.attachment), [], result.requestId)
    return this.queue(session, { ...post, id, mentions: [] }, false, files)
  }

  private sendToAthena(session: Session, message: MessagingMessage, sticker?: StoredAttachment) {
    const { athena } = this.options
    const { store, assistantTurns } = session
    const assistantId = message.conversationId
    const profile = store.athenaProfile(assistantId)
    if (!athena || !profile) throw Error('当前智能体不可用。')
    const { name, persona, model, knowledgeFolderId, cloudKnowledge } = profile
    const sameAssistantScope = () => {
      const latest = store.athenaProfile(assistantId)
      return !!latest && isDeepStrictEqual(latest.skillIds, profile.skillIds) && latest.knowledgeFolderId === knowledgeFolderId && !!latest.cloudKnowledge === !!cloudKnowledge
    }
    const topic = athenaTopicCommand.exec(message.text)
    const instruction = topic ? message.text.slice(topic[0].length) : message.text
    const direction = assistantId === MESSAGING_ATHENA && message.senderId === session.accountId && !message.forwarded
      ? ownerDirection(instruction) : undefined
    const visible = session.visibleThread === assistantId && this.options.foreground()
    const delegation = allowsAthenaDelegate(instruction)
    const delegationDraft = athenaDelegationDraft(instruction, !!message.replyTo)
    const outbound = instruction.replace(/(?:发给我|发到这里|发到当前私聊)(?=[。！？，,\s]*$)/u, '')
    const ordinaryFile = classifyResearchCreationRequest(instruction, 'file') && !delegation &&
      !allowsAthenaSendMessage(outbound) && !/(?:在|用)\s*(?:EWork|当前(?:演示|表格|工作簿|笔记))|现有(?:演示|表格|工作簿)/iu.test(instruction)
    const ownRequest = !direction && visible && !delegation && !delegationDraft && !message.forwarded &&
      assistantId === MESSAGING_ATHENA && message.senderId === session.accountId
    const draft = session.theaterDraft
    if (assistantId === MESSAGING_ATHENA) session.theaterDraft = undefined
    const original = draft && store.message(draft.id)
    const continuation = ownRequest && !topic && !message.replyTo && draft && draft.expires > Date.now() &&
      draft.sessionId === store.athenaSessionId(undefined, assistantId) && original && !original.recalled && original.senderId === session.accountId &&
      /^(?:主题|标题|演讲题目|时间|日期|定在|用|就用|同名|PPT|《|今天|明天|后天|本周|下周|周|\d)/iu.test(instruction.trim()) &&
      !/(?:取消|不用|等等|算了|不约|让别人|不要|先别|[?？])/u.test(instruction)
    const theaterText = continuation ? draft.text + '，' + instruction : instruction
    const theater = ownRequest ? theaterDirection(theaterText) : undefined
    const clarification = theaterClarification(theaterText, theater)
    const appTools = ownRequest && !theater ? primaryOwnerAppTools(instruction) : undefined
    const requestedTools: GroupActionTool[] = !direction && visible && !delegation && !delegationDraft
      ? theater ? ['athena_client'] : appTools ?? (ordinaryFile ? ['athena_work'] : ownerActionTools(instruction))
      : []
    const privateWork = requestedTools.includes('athena_work')
    const needsOwnerScope = requestedTools.some(tool => !['athena_client', 'web_search', 'web_fetch'].includes(tool))
    const files = sticker ? [sticker] : message.attachments.map(file => store.attachment(file.id)).filter(file => file !== undefined)
    const topicOnly = !!topic && !instruction && !files.length
    const pendingTurn = assistantTurns.get(assistantId)
    const currentWork = pendingTurn?.work
    const quotedWork = message.replyTo && (message.replyTo === currentWork?.id || message.replyTo === currentWork?.revision?.id)
    const canRevise = !direction && !theater && visible && currentWork && !currentWork.finalizing && !topic && !files.length && !delegation && !delegationDraft &&
      !allowsAthenaSendMessage(outbound) && (!message.replyTo || quotedWork) && isAssistantWorkRevision(instruction)
    store.enqueue(message, !sticker, sticker && [sticker])
    this.checkNow()
    if (canRevise) {
      currentWork.revision = { id: message.id,
        text: [currentWork.revision?.text, instruction].filter(Boolean).join('\n').slice(-MESSAGING_TEXT_LIMIT) }
      const currentTopic = store.athenaTopicId(assistantId)
      if (currentTopic) store.recordAthenaTopicMessage(currentTopic, message.id)
      pendingTurn.progress = '正在按新要求继续'
      this.options.changed()
      return message
    }
    const abort = pendingTurn?.abort ?? new AbortController()
    const signal = AbortSignal.any([session.abort.signal, abort.signal])
    let received = false
    const run = (pendingTurn?.tail ?? Promise.resolve()).then(async () => {
      if (signal.aborted) return
      this.current(session)
      if (!store.message(message.id) || !sameAssistantScope()) return
      const active = AbortSignal.any([signal, AbortSignal.timeout(15 * 60_000)])
      let reply: Awaited<ReturnType<typeof athena.run>>
      let executingSession: string | undefined
      let work: PrivateWork | undefined
      let topicId: string | undefined
      try {
        const sessionId = store.athenaSessionId(topic ? 'fresh' : undefined, assistantId, topic ? message.id : undefined)
        executingSession = sessionId
        topicId = topic ? message.id : store.athenaTopicId(assistantId)
        // Record a turn only as it runs, so queued messages and late replies stay in their own topic.
        if (topicId && !topicOnly) store.recordAthenaTopicMessage(topicId, message.id)
        const currentPending = assistantTurns.get(assistantId)
        if (privateWork && currentPending) {
          work = { id: message.id }
          currentPending.work = work
        }
        const recent = store.athenaRecentMessages(assistantId, topicId).map(item =>
          item.id === topicId ? { ...item, text: item.text.replace(athenaTopicCommand, '') } : item)
        const quote = message.replyTo ? store.message(message.replyTo) : undefined
        const quoted = quote?.conversationId === assistantId && !quote.recalled ? quote : undefined
        const workUsesHistory = privateWork && !topic && /上(?:面|文|一条)|刚(?:刚|才)|前面|这份|这张|这些|之前|继续|聊过|我们讨论|\b(?:earlier|previous|above|continue)\b/iu.test(instruction)
        const workRecent = workUsesHistory && !quoted
          ? recent.filter(item => item.id !== message.id && !item.recalled && item.status === 'sent' && item.text.trim()).slice(-4)
          : []
        const workSource = [quoted?.text.slice(0, 1600), ...workRecent.map(item =>
          (item.senderId === session.accountId ? '用户' : name) + '：' + item.text.slice(0, 360))].filter(Boolean).join('\n')
        const workFiles = [...files]
        const reference = quoted ?? (workUsesHistory && !files.length &&
          /(?:这份|刚(?:才|刚)那份|上(?:一|面那)份)(?:文件|资料|文档|表格)|这张(?:图|照片)|上面的附件/u.test(instruction)
          ? [...recent].reverse().find(item => item.id !== message.id && !item.recalled && item.status === 'sent' && item.attachments.length) : undefined)
        if (privateWork && reference) {
          const seen = new Set(files.map(file => file.attachment.id))
          for (const attachment of reference.attachments) {
            if (workFiles.length >= MESSAGING_ATTACHMENT_COUNT) break
            if (seen.has(attachment.id)) continue
            const file = store.attachment(attachment.id)
            if (file) workFiles.push(file)
          }
        }
        const imageRefs = new Map<string, { id: string; name: string; context?: string; messageId: string }>()
        const addImages = (item: MessagingMessage, context?: string) => {
          if (item.recalled) return
          for (const file of item.attachments) if (file.mime.startsWith('image/') && !imageRefs.has(file.id) && imageRefs.size < 24)
            imageRefs.set(file.id, { id: file.id, name: file.name, context, messageId: item.id })
        }
        addImages(message, '本轮附件')
        if (quoted) addImages(quoted, '本轮引用：' + quoted.text.slice(0, 160))
        for (let i = recent.length - 1; i >= 0 && imageRefs.size < 24; i--) {
          const item = recent[i]!
          if (item.createdAt > message.createdAt && item.senderId !== assistantId) continue
          const request = item.senderId === assistantId && recent[i - 1]?.senderId === session.accountId ? recent[i - 1]?.text : undefined
          addImages(item, (item.text || request)?.slice(0, 160))
        }
        const request = (target: string) => {
          executingSession = target
          const history = store.athenaResume(assistantId) ? recent.filter(item => !item.recalled && !!item.text.trim() && item.id !== message.id &&
            (item.createdAt <= message.createdAt || item.senderId === assistantId)).slice(-8).map(item => ({ id: item.id,
              speaker: item.senderId === assistantId ? name : '用户', text: item.text.slice(0, 420) })) : undefined
          const recentUserTexts = recent
            .filter(item => !item.recalled && item.senderId === session.accountId && item.id !== message.id && item.createdAt <= message.createdAt && !!item.text.trim())
            .slice(-3)
            .map(item => item.text.slice(0, 500))
          if (!needsOwnerScope) this.options.assistantMemories?.bind(session.accountId, assistantId, target,
            () => this.assistantMemoryAvailable(session, assistantId))
          return athena.run({
            sessionId: target, id: message.id, owner: session.accountId, text: theater ? theaterText : instruction,
            primary: assistantId === MESSAGING_ATHENA,
            ownerApps: appTools ? true : undefined,
            theater,
            source: privateWork ? workSource || undefined : needsOwnerScope ? undefined : quoted?.text,
            files: privateWork ? workFiles : files,
            history: needsOwnerScope || delegationDraft === 'fresh' ? undefined : history,
            recentUserTexts: needsOwnerScope || delegationDraft === 'fresh' ? undefined : recentUserTexts,
            groupTools: needsOwnerScope ? requestedTools.filter(tool => !(quoted?.text || files.length) || !['web_search', 'web_fetch'].includes(tool)) : undefined,
            groupRequestId: needsOwnerScope ? message.id : undefined,
            ...(work && { workRevision: () => work?.revision, finalizeWork: () => { work!.finalizing = true } }),
            progress: label => {
              const pending = assistantTurns.get(assistantId)
              if (signal.aborted || !pending || pending.abort !== abort || pending.progress === label) return
              pending.progress = label
              this.options.changed()
            },
            ...(profile.skillIds && { skillIds: profile.skillIds }),
            profile: { name, persona: assistantId === MESSAGING_ATHENA
              ? twinStyle(store.athenaProfile(assistantId)?.persona ?? persona, false) : persona },
            model, knowledgeFolderId: needsOwnerScope ? undefined : knowledgeFolderId,
            cloudKnowledge: cloudKnowledge || undefined,
            searchHistory: (query, offset) => {
              this.current(session)
              return store.athenaHistory(query, offset, assistantId)
            },
            images: () => [...imageRefs.values()].filter(ref => {
              const item = store.message(ref.messageId)
              return item?.conversationId === assistantId && !item.recalled
            }).map(({ id, name, context }) => ({ id, name, context })),
            image: id => {
              this.current(session)
              const ref = imageRefs.get(id)
              const item = ref && store.message(ref.messageId)
              if (item?.conversationId === assistantId && !item.recalled && item.attachments.some(file => file.id === id)) return store.attachment(id)
            },
            isCurrent: () => !signal.aborted && store.athenaSessionId(undefined, assistantId) === target && sameAssistantScope(),
            messages: (query, title, offset) => {
              this.current(session)
              return store.searchMessages(query, title, offset, assistantId)
            },
            listRecipients: query => {
              this.current(session)
              return this.listProactiveRecipients(session.accountId, query)
            },
            listGroupAssistants: targetId => this.listProactiveGroupAssistants(session.accountId, targetId),
            groupTaskStatus: (messageId, checkSignal) => this.groupTaskStatus(session.accountId, messageId, checkSignal),
            delegate: (targetId, seat, task, dispatchSignal) =>
              this.delegateGroupTask(session.accountId, targetId, seat, task, name, dispatchSignal),
            resolveRecipient: targetId => {
              this.current(session)
              return this.resolveProactiveRecipient(session.accountId, targetId)
            },
            sendMessage: (targetId, text, sendSignal) => {
              this.current(session)
              return this.sendProactiveMessage(session.accountId, targetId, text, sendSignal, name)
            },
            isVisible: () => session.visibleThread === assistantId && this.options.foreground(),
            signal: active
          })
        }
        if (direction) reply = { text: await this.applyOwnerDirection(session, message, direction,
          () => !active.aborted && store.athenaSessionId(undefined, assistantId) === sessionId && sameAssistantScope()), files: [] }
        else if (clarification) {
          if (theaterText.length < 4000)
            session.theaterDraft = { id: message.id, text: theaterText, sessionId, expires: Date.now() + 5 * 60_000 }
          reply = { text: clarification, files: [] }
        }
        else if (topicOnly) reply = { text: '已开始新话题。仍可随时让我查之前的聊天。', files: [] }
        else {
          try { reply = await request(sessionId) }
          catch (error) {
            if (!(error instanceof AthenaSessionRenewal)) throw error
            active.throwIfAborted()
            this.current(session)
            if (!store.message(message.id) || store.athenaSessionId(undefined, assistantId) !== sessionId) return
            reply = await request(store.athenaSessionId(topic ? 'fresh' : 'resume', assistantId))
          }
        }
      } catch (error) {
        reply = { text: error instanceof AthenaModelUnavailable ? error.message : '这次没能完成回复。请稍后重新发送。', files: [] }
      }
      if (signal.aborted) return
      this.current(session)
      if (executingSession && executingSession !== store.athenaSessionId(undefined, assistantId)) return
      const conversation = store.conversation(assistantId)
      if (!conversation) return
      const { id, title, kind, memberIds } = conversation
      received = store.storeReceived({
        id: randomUUID(), senderId: assistantId, senderName: name, conversationId: id,
        createdAt: Math.max(Date.now(), message.createdAt + 1), status: 'sent', mentions: [], replyTo: work?.revision?.id ?? message.id,
        text: reply.text.slice(0, MESSAGING_TEXT_LIMIT),
        attachments: reply.files.map(file => file.attachment)
      }, { id, title, kind, memberIds }, reply.files, session.visibleThread !== id, topicOnly ? undefined : topicId)
      if (received && reply.rotate) store.athenaSessionId('resume', assistantId)
    }).catch(error => {
      if (!signal.aborted) console.warn('[messaging] could not store Athena reply', error instanceof Error ? error.message : 'unknown error')
    }).finally(() => {
      const pending = assistantTurns.get(assistantId)
      const settled = pending?.tail === run
      const cleared = pending?.abort === abort && !!pending.progress
      if (settled) assistantTurns.delete(assistantId)
      else if (pending && pending.abort === abort) {
        pending.progress = undefined
        pending.work = undefined
      }
      if (signal.aborted) return
      if (received) {
        this.unreadStateChanged(session)
        this.checkNow()
      } else if (settled || cleared) this.options.changed()
    })
    assistantTurns.set(assistantId, { tail: run, abort, progress: pendingTurn?.progress, work: pendingTurn?.work })
    this.options.changed()
    return message
  }

  private queue(session: Session, message: MessagingMessage, consumeDraft: boolean, files?: StoredAttachment[]) {
    session.store.enqueue(message, consumeDraft, files)
    if (consumeDraft && message.roomId && message.mentions.length && session.visibleThread === message.conversationId && this.options.foreground()) {
      const room = session.store.activeRoom(message.conversationId)
      const participants = groupParticipants(room, session.store.directory())
      const quote = message.replyTo && session.store.message(message.replyTo)
      const replyTarget = quote && quote.status === 'sent' && !quote.recalled && quote.conversationId === message.conversationId &&
        participants.some(participant => participant.id === quote.senderId) &&
        message.mentions.every(id => id === quote.senderId || !isMessagingGroupAssistant(id)) ? quote.senderId : undefined
      const original = groupActionRequest(message.text, participants, replyTarget)
      const authored = groupAssistantInstructions(message.text, participants, replyTarget)
      const requests = new Map<string, LocalGroupRequest>()
      for (const seat of room?.assistants ?? []) {
        if (seat.ownerId !== session.accountId || !message.mentions.includes(seat.id)) continue
        const direct = authored.get(seat.id)
        const appTools = seat.profileId === MESSAGING_ATHENA && message.senderId === session.accountId && !message.forwarded &&
          !room?.contactAssistant && !message.groupContinuation && direct && authored.size === 1 &&
          (replyTarget === seat.id || /^\s*(?:请\s*|please\s+)?[@＠]/iu.test(message.text)) &&
          !original?.tools.some(tool => tool === 'athena_messaging' || tool === 'athena_share_local_file' || tool === 'athena_group_public_file')
          ? primaryOwnerAppTools(direct) : undefined
        const action = appTools && direct ? { assistantId: seat.id, task: direct, tools: appTools } :
          original?.assistantId === seat.id && authored.size <= 1 ? original :
          direct ? groupActionRequest('@' + seat.name + ' ' + direct, participants) : undefined
        const text = direct ?? action?.task
        if (!text || requestsGroupKnowledge(text) && !action?.tools.includes('athena_work')) continue
        requests.set(seat.id, { text, action, ownerApps: appTools ? true : undefined, expiresAt: Date.now() + 5 * 60_000 })
      }
      if (requests.size) {
        const local = session.localGroupActions
        if (local.size >= 64) local.delete(local.keys().next().value!)
        local.set(message.id, requests)
      }
    }
    this.options.changed()
    if (message.status === 'queued') void this.synchronize(session, !!message.roomId)
    else this.checkNow()
    return message
  }

  private copyForForward(session: Session, original: MessagingMessage) {
    const files = session.store.copyAttachments(original)
    const attachments = files.map(file => file.attachment)
    if (!original.forwarded) return { files, attachments }
    const copies = new Map(original.attachments.map((attachment, index) => [attachment.id, attachments[index]!.id]))
    const copyRecord = ({ forwarded, forwardedChildren }: MessagingForwardedRecord): MessagingForwardedRecord => ({
      forwarded: {
        title: forwarded.title,
        messages: forwarded.messages.map(entry => ({
          ...entry,
          attachmentIds: entry.attachmentIds.map(id => {
            const copyId = copies.get(id)
            if (!copyId) throw Error('转发的消息附件不完整。')
            return copyId
          })
        }))
      },
      ...(forwardedChildren && { forwardedChildren: forwardedChildren.map(child => ({ index: child.index, ...copyRecord(child) })) })
    })
    return { files, attachments, record: copyRecord({ forwarded: original.forwarded, forwardedChildren: original.forwardedChildren }) }
  }

  private prepareMergedForward(session: Session, conversationId: string, title: string, originals: MessagingMessage[]) {
    const attachmentCount = originals.reduce((count, original) => count + original.attachments.length, 0)
    if (attachmentCount > MESSAGING_ATTACHMENT_COUNT) throw Error(`合并转发最多支持 ${MESSAGING_ATTACHMENT_COUNT} 个附件。`)
    const files: StoredAttachment[] = []
    const entries: MessagingForwardedEntry[] = []
    const forwardedChildren: MessagingForwardedChild[] = []
    for (const original of originals) {
      const copy = this.copyForForward(session, original)
      files.push(...copy.files)
      if (copy.record) forwardedChildren.push({ index: entries.length, ...copy.record })
      entries.push({
        senderName: original.senderName,
        text: copy.record ? `[聊天记录] ${copy.record.forwarded.title}` : original.text,
        createdAt: original.createdAt,
        attachmentIds: copy.attachments.map(file => file.id)
      })
    }
    const message = {
      ...this.compose(session, conversationId, `聊天记录 · ${entries.length} 条消息`, files.map(file => file.attachment), [], undefined),
      forwarded: { title, messages: entries },
      ...(forwardedChildren.length ? { forwardedChildren } : {})
    }
    validateMergedMessage(message)
    return { message, files }
  }

  private prepareForward(session: Session, conversationId: string, original: MessagingMessage) {
    const { files, attachments, record } = this.copyForForward(session, original)
    const text = record ? `聊天记录 · ${record.forwarded.messages.length} 条消息` : original.text
    const message = { ...this.compose(session, conversationId, text, attachments, [], undefined), ...record }
    if (record) validateMergedMessage(message)
    return { message, files }
  }

  private async draftAttachments(session: Session, conversationId: string | null, paths: string[]) {
    this.current(session)
    const available = MESSAGING_ATTACHMENT_COUNT - session.store.draft(conversationId).attachments.length
    if (!Array.isArray(paths) || paths.length > available ||
        paths.some(path => typeof path !== 'string' || !path || path.length > 4096 || path.includes('\0')))
      throw Error('每条消息最多添加 4 个有效附件。')
    const files = await Promise.all(paths.map(async path => ({ ...await readAttachment(path), sourcePath: resolve(path) })))
    this.current(session)
    return this.finishAttachments(session, conversationId, files)
  }

  private finishAttachments(session: Session, conversationId: string | null, files: StoredAttachment[]): MessagingDraft {
    if (conversationId) this.requireConversation(session, conversationId)
    const draft = files.length ? session.store.addDraftAttachments(conversationId, files) : session.store.draft(conversationId)
    if (files.length) this.options.changed()
    return draft
  }

  private async resolveContact(session: Session, publicId: unknown, expectedContactId?: string) {
    if (!isMessagingPublicId(publicId)) throw Error('请输入 10 位数字用户 ID。')
    const match = await this.options.cloud.resolveContact(publicId, session.abort.signal, expectedContactId)
    const { contact, organizationId, external, added } = match
    this.current(session)
    if (contact.id === session.accountId) throw Error('这是你自己的用户 ID。')
    if (expectedContactId && expectedContactId !== contact.id) throw Error('联系人信息已变化，请重新查找。')
    const store = session.store
    if (organizationId === null) {
      if (expectedContactId) {
        if (!added) throw Error('联系人添加暂未确认，请稍后重试。')
        await session.pending
        this.current(session)
        const directory = store.directory()
        if (directory) {
          const contacts = (directory.personalContacts ?? []).filter(person => person.id !== contact.id)
          this.updateDirectory(session, { ...directory, personalContacts: [...contacts, contact] })
          this.options.changed()
        }
      }
      return { contact, external, added }
    }
    if (external && expectedContactId) {
      // Let any directory request started before the confirmed addition finish first.
      await session.pending
      this.current(session)
    }
    const matchesDirectory = (directory: ReturnType<MessagingStore['directory']>) =>
      directory?.organization?.id === organizationId && (external || directory.contacts.some(person => person.id === contact.id))
    let directory = store.directory()
    if (!matchesDirectory(directory)) {
      await this.synchronize(session, true)
      this.current(session)
      directory = store.directory()
    }
    if (!directory || !matchesDirectory(directory)) throw Error('通讯录已更新，请重新查找联系人。')
    if (!external) {
      if (expectedContactId && store.addContact(organizationId, contact.id)) this.options.changed()
      return { contact, external, added: !!expectedContactId || store.addedContactIds(directory).includes(contact.id) }
    }
    if (expectedContactId) {
      if (!added) throw Error('跨组织联系人添加暂未确认，请稍后重试。')
      const externalContacts = (directory.externalContacts ?? []).filter(person => person.id !== contact.id)
      this.updateDirectory(session, { ...directory, externalContacts: [...externalContacts, { ...contact, added }] })
      this.options.changed()
      void this.synchronize(session)
    }
    return { contact, external, added }
  }

  private removeConversation(session: Session, id: string, removeAssistant = false) {
    if (!session.store.removeConversation(id, { removeAssistant })) return
    this.checkNow()
    if (isMessagingAssistant(id)) {
      if (removeAssistant) {
        for (const run of session.groupAssistantRuns.values()) if (run.profileId === id) run.abort.abort()
        this.options.assistantMemories?.forget(id)
      }
      session.assistantTurns.get(id)?.abort.abort()
      session.assistantTurns.delete(id)
      if (session.visibleThread === id) session.visibleThread = undefined
    }
    this.unreadStateChanged(session)
  }

  async request(raw: unknown) {
    if (!raw || typeof raw !== 'object' || !('action' in raw)) throw Error('无效的聊天请求。')
    const request = raw as MessagingRequest
    const session = this.ensureSession()
    if (request.action === 'snapshot') return this.snapshot(session)
    if (request.action === 'primary-assistant-identity') {
      if (!session) return null
      const { name, character } = session.store.athenaProfile()
      return { name, character }
    }
    if (request.action === 'refresh') {
      if (session) {
        await this.synchronize(session, true)
        this.current(session)
      }
      return this.snapshot(session)
    }
    if (request.action === 'directory' && !session) return null
    if (request.action === 'set-visible-thread' && request.conversationId === null && !session) return { ok: true }
    if (!session) throw Error('请先登录 EWork。')
    this.current(session)
    const store = session.store
    const conversationId = conversationTarget(request as { conversationId?: unknown })
    if (conversationId && request.action !== 'remove-conversation') this.requireConversation(session, conversationId)
    if ((request.action === 'list-stickers' || request.action === 'save-sticker' || request.action === 'remove-sticker' ||
      request.action === 'send-sticker') && request.accountId !== session.accountId) throw Error('登录账号已切换，请重新打开表情面板。')

    switch (request.action) {
      case 'contact-avatar': {
        if (request.accountId !== session.accountId) throw Error('登录账号已切换。')
        const { personId, revision } = request
        if (!validIdentifier(personId) || !validAvatarRevision(revision)) throw Error('联系人头像请求无效。')
        const visible = () => {
          const directory = store.directory()
          return directory && [...messagingDirectContacts(directory), ...(directory.personalContacts ?? []),
            ...directory.rooms.flatMap(room => room.externalMembers ?? [])].some(person =>
            person.id === personId && person.avatarRevision === revision)
        }
        if (!visible()) return {}
        const bytes = await this.options.cloud.avatar(session.abort.signal, personId, revision)
        this.current(session)
        return bytes && visible() ? { image: 'data:image/png;base64,' + bytes.toString('base64') } : {}
      }
      case 'athena-twin-summary': {
        if (request.accountId !== session.accountId) throw Error('登录账号已切换，请重新打开分身。')
        if (request.locale !== 'zh' && request.locale !== 'en') throw Error('不支持的分身语言。')
        const result = await session.twin?.get(request.locale)
        this.current(session)
        return result ?? null
      }
      case 'plan-assistant': {
        if (request.accountId !== session.accountId) throw Error('登录账号已切换，请重新打开助手设置。')
        const { assistantId, brief } = request
        const creating = assistantId === undefined
        const existing = !creating && isMessagingAssistant(assistantId) ? store.athenaProfile(assistantId) : undefined
        if (!creating && !existing) throw Error('找不到该智能体。')
        const athena = this.options.athena
        if (!athena) throw Error('个人助手当前不可用。')
        const draft = assistantId === MESSAGING_ATHENA && existing
          ? { ...request.draft, name: existing.name }
          : request.draft
        normalizeAthenaProfile({ ...assistantPlanDraft(draft), persona: assistantPersona(brief) })
        const signal = AbortSignal.any([session.abort.signal, AbortSignal.timeout(15_000)])
        const [intent, folders, memory] = await Promise.all([
          interpretAssistantBrief(brief, this.options.interpretBrief, signal),
          athena.knowledgeFolders(session.accountId, signal).catch(() => undefined),
          creating ? { enabled: true, count: 0 } : this.options.assistantMemories?.request(session.accountId, assistantId,
            () => this.assistantMemoryAvailable(session, assistantId), { type: 'document-read' })
            .then(value => value.error ? undefined : { enabled: value.enabled, count: value.rows.length }).catch(() => undefined)
        ])
        this.current(session)
        if (!creating && !isDeepStrictEqual(existing, store.athenaProfile(assistantId)))
          throw Error('智能体设置已变更，请重新打开设置。')
        let skills
        try { skills = athena.skills(session.accountId) } catch { /* preserve the selection if the local catalog is offline */ }
        return proposeAssistant(brief, draft, {
          creating, primary: assistantId === MESSAGING_ATHENA, folders, skills, memory,
          cloudAvailable: !!store.directory()?.cloudKnowledge,
          published: existing?.instructionSkills?.filter(({ id }) => !request.retainedSkillIds || request.retainedSkillIds.includes(id))
            .map(({ id, name }) => ({ id, name })) ?? []
        }, intent)
      }
      case 'athena-memory': {
        if (request.accountId !== session.accountId) throw Error('登录账号已切换，请重新打开助手设置。')
        const { assistantId, command } = request
        if (!isMessagingAssistant(assistantId) || !store.athenaProfile(assistantId)) throw Error('找不到该智能体。')
        const memories = this.options.assistantMemories
        if (!memories) throw Error('本地记忆暂不可用。')
        const document = await memories.request(session.accountId, assistantId,
          () => this.assistantMemoryAvailable(session, assistantId), command)
        this.current(session)
        if (command.type !== 'document-read') {
          if (assistantId === MESSAGING_ATHENA) session.twin?.invalidate()
          this.queueAssistantSync(session)
        }
        return document
      }
      case 'athena-profile':
      case 'athena-skills':
      case 'athena-models':
      case 'athena-knowledge-folders':
      case 'create-assistant':
      case 'remove-assistant':
      case 'save-athena-profile': {
        if (!this.options.athena) throw Error('个人助手当前不可用。')
        if (request.accountId !== session.accountId) throw Error('登录账号已切换，请重新打开助手设置。')
        if (request.action === 'athena-skills') return this.options.athena.skills(session.accountId)
        if (request.action === 'athena-models') {
          const groups = await this.options.athena.models(session.abort.signal)
          this.current(session)
          return groups
        }
        if (request.action === 'athena-knowledge-folders') {
          const folders = await this.options.athena.knowledgeFolders(session.accountId, session.abort.signal)
          this.current(session)
          return folders
        }
        if (request.action === 'remove-assistant') {
          const { assistantId } = request
          if (!isMessagingAssistant(assistantId) || assistantId === MESSAGING_ATHENA) throw Error('只能删除自己创建的子智能体。')
          this.removeConversation(session, assistantId, true)
          this.queueAssistantSync(session)
          return this.snapshot(session)
        }
        const creating = request.action === 'create-assistant'
        const assistantId = creating || request.assistantId === undefined ? MESSAGING_ATHENA : request.assistantId
        const existing = isMessagingAssistant(assistantId) ? store.athenaProfile(assistantId) : undefined
        if (!creating && !existing) throw Error('找不到该智能体。')
        if (request.action === 'athena-profile') return existing!
        const primary = !creating && assistantId === MESSAGING_ATHENA
        let profile = normalizeAthenaProfile(primary ? { ...request.profile, name: existing!.name } : request.profile)
        if (profile.appearance && (creating || assistantId !== MESSAGING_ATHENA)) throw Error('只有主智能体可以设置数字形象。')
        if (profile.voice && !primary) throw Error('只有主智能体可以设置分身音色。')
        if (request.action === 'save-athena-profile' && existing && request.initialProfile) {
          const before = normalizeAthenaProfile(primary ? { ...request.initialProfile, name: existing!.name } : request.initialProfile)
          const keepKnowledge = athenaKnowledgeFields.every(key => isDeepStrictEqual(profile[key], before[key]))
          profile = normalizeAthenaProfile(Object.fromEntries(
            (['character', 'name', 'persona', 'appearance', 'voice', 'model', 'skillIds', 'groupPermissions', 'groupMentionEnabled', 'groupSharedMemory', ...athenaKnowledgeFields] as const)
              .map(key => [key, athenaKnowledgeFields.some(field => field === key)
                ? (keepKnowledge ? existing[key] : profile[key])
                : (isDeepStrictEqual(profile[key], before[key]) ? existing[key] : profile[key])])
          ))
        }
        // Editors that only know about names or capabilities must not
        // remove the user's saved avatar or change a sub-assistant's style.
        if (assistantId === MESSAGING_ATHENA && !creating && existing?.appearance && !profile.appearance)
          profile.appearance = existing.appearance
        if (primary && existing?.voice && !profile.voice) profile.voice = existing.voice
        // A selection has the same meaning in both editors. Only the main process can
        // read a newly selected package, and only approved text can leave this device.
        const addedSkills = profile.skillIds?.filter(id => creating || !existing?.skillIds?.includes(id)) ?? []
        const catalog = addedSkills.length ? this.options.athena.skills(session.accountId) : []
        const additions = addedSkills.map(id => {
          const skill = catalog.find(item => item.id === id && item.enabled)
          if (!skill) throw Error('所选技能已停用或移除，请重新选择。')
          return skill
        })
        delete profile.instructionSkills
        const prior = existing?.instructionSkills ?? []
        // Keep existing snapshots on devices without the package. Editing a role or
        // avatar alone must never publish an old, explicitly local selection.
        const retained = prior.filter(s => !existing?.skillIds?.includes(s.id) || profile.skillIds?.includes(s.id))
        const selectedInstructions = request.publishSkillIds ?? retained.map(item => item.id)
        if (!Array.isArray(selectedInstructions) || new Set(selectedInstructions).size !== selectedInstructions.length)
          throw Error('技能选择无效，请重新选择。')
        const publishIds = new Set(selectedInstructions)
        for (const skill of additions) if (skill.portableInstructions) publishIds.add(skill.id)
        let published = prior
        if (!isDeepStrictEqual([...publishIds], prior.map(item => item.id))) {
          if (!creating && request.initialProfile && !isDeepStrictEqual(request.initialProfile.instructionSkills ?? [], prior))
            throw Error('其他设备已修改技能，请重新打开设置。')
          published = await this.options.athena.publishSkills(session.accountId, profile.skillIds ?? [], [...publishIds], prior)
          this.current(session)
        }
        if (published.length) profile.instructionSkills = published
        // Include the portable guides when checking the service's size and
        // count limits, before persisting the profile or creating an agent.
        const syncCatalog = store.directory()?.assistantSkillCatalog
        if (syncCatalog) skillsForCatalog(profile, syncCatalog.native)
        const previous = creating ? undefined : existing?.model
        const model = profile.model
        if (model && (model.provider !== previous?.provider || model.model !== previous.model)) {
          const groups = await this.options.athena.models(session.abort.signal)
          this.current(session)
          if (!groups.some(group => group.id === model.provider && group.models.some(option => option.id === model.model)))
            throw Error('所选模型已不在模型列表中，请重新选择。')
        }
        const enablingKnowledgeShare = profile.shareGroupKnowledge === true && (creating || existing?.shareGroupKnowledge !== true)
        const enablingContactShare = profile.shareContactCloudKnowledge === true && existing?.shareContactCloudKnowledge !== true
        if (profile.shareContactCloudKnowledge && (creating || assistantId !== MESSAGING_ATHENA))
          throw Error('只有主智能体支持联系人私聊查库。')
        if (profile.cloudKnowledge && (creating || !existing?.cloudKnowledge || enablingKnowledgeShare || enablingContactShare) && !store.directory()?.cloudKnowledge)
          throw Error('聊天服务暂未开通云端知识库。')
        if (profile.knowledgeFolderId && (creating || profile.knowledgeFolderId !== existing?.knowledgeFolderId || enablingKnowledgeShare)) {
          const folders = await this.options.athena.knowledgeFolders(session.accountId, session.abort.signal)
          this.current(session)
          if (!folders.some(folder => folder.id === profile.knowledgeFolderId)) throw Error('所选知识库文件夹已不可用，请重新选择。')
        }
        if (creating) {
          const conversation = store.createAssistant(profile, session.accountId)
          this.queueAssistantSync(session)
          this.options.changed()
          return conversation
        }
        const latest = store.athenaProfile(assistantId)
        if (!latest) throw Error('找不到该智能体。')
        if (!isDeepStrictEqual(latest, existing)) throw Error('其他设备更新了智能体设置，请再次保存以合并修改。')
        store.saveAthenaProfile(profile, assistantId)
        if (assistantId === MESSAGING_ATHENA && !isDeepStrictEqual(latest, profile)) session.twin?.invalidate()
        if (!isDeepStrictEqual(latest.skillIds, profile.skillIds) || latest.knowledgeFolderId !== profile.knowledgeFolderId || !!latest.cloudKnowledge !== !!profile.cloudKnowledge)
          store.athenaSessionId('fresh', assistantId)
        this.queueAssistantSync(session)
        this.options.changed()
        return profile
      }
      case 'lookup-contact':
        return this.resolveContact(session, request.publicId)
      case 'add-contact':
        return this.resolveContact(session, request.publicId, requireId(request.contactId))
      case 'directory': {
        const directory = store.directory()
        if (request.query === undefined || !directory) return directory
        const query = requireText(request.query, 180, '搜索词').trim().toLowerCase()
        return {
          ...directory,
          contacts: directory.contacts.filter(person => person.name.toLowerCase().includes(query)),
          externalContacts: directory.externalContacts?.filter(person => person.name.toLowerCase().includes(query)),
          personalContacts: directory.personalContacts?.filter(person => person.name.toLowerCase().includes(query)),
          rooms: directory.rooms.filter(room => room.name.toLowerCase().includes(query))
        }
      }
      case 'search-chat': {
        if (request.accountId !== session.accountId) throw Error('登录账号已切换。')
        const { query, before, contacts } = request
        if (typeof query !== 'string' || query.length > 400 || query.includes('\0') || typeof contacts !== 'boolean')
          throw Error('搜索内容无效。')
        if (before !== undefined && (!before || !Number.isSafeInteger(before.createdAt) || before.createdAt < 0 || !validIdentifier(before.id)))
          throw Error('消息分页位置无效。')
        return store.searchChat(query, contacts, before)
      }
      case 'create-direct': {
        if (request.accountId !== undefined && request.accountId !== session.accountId) throw Error('登录账号已切换。')
        const userId = requireId(request.userId)
        const directory = store.directory()
        const self = userId === session.accountId
        const person = self ? directory?.self ?? { id: userId, name: '我' }
          : messagingDirectContacts(directory).find(contact => contact.id === userId) ?? directory?.personalContacts?.find(contact => contact.id === userId)
        if (!person || (!self && !directory?.organization)) throw Error('请先在通讯录中找到或添加联系人。')
        const id = messagingConversationId('direct', userId)
        const conversation = store.openConversation({ id, kind: 'direct', title: person.name, memberIds: self ? [userId] : [session.accountId, userId] }, Date.now())
        this.options.changed()
        return conversation
      }
      case 'open-contact-assistant': {
        if (request.accountId !== session.accountId) throw Error('登录账号已切换。')
        const ownerId = requireId(request.ownerId)
        const directory = store.directory()
        if (!directory?.organization || !directory.contactAssistants?.some(assistant => assistant.ownerId === ownerId))
          throw Error('对方的主智能体暂不可聊天。')
        const room = await this.options.cloud.openContactAssistant(ownerId, session.abort.signal)
        this.current(session)
        const latest = store.directory()
        if (latest?.organization?.id !== directory.organization.id || !room.memberIds.includes(session.accountId) ||
          (room.contactAssistant?.requesterId && room.contactAssistant.requesterId !== session.accountId))
          throw Error('通讯录已变化，请刷新后重试。')
        this.updateDirectory(session, { ...latest, rooms: [...latest.rooms.filter(item => item.id !== room.id), room] })
        const conversation = store.openConversation({ id: messagingConversationId('group', room.id), title: room.name,
          kind: 'group', memberIds: room.memberIds }, Date.now())
        this.options.changed()
        return conversation
      }
      case 'create-group': {
        const directory = store.directory()
        const title = requireText(request.title, 120, '群聊名称').trim()
        const members = ids(request.userIds, MESSAGING_GROUP_MEMBER_LIMIT - 1).filter(id => id !== session.accountId)
        const assistants = this.groupAssistantInputs(store, groupAssistantIds(request.assistantIds))
        if (!directory?.organization || !title || members.length + assistants.length < 1 ||
          members.length + assistants.length >= MESSAGING_GROUP_MEMBER_LIMIT ||
          members.some(id => !messagingGroupContacts(directory).some(contact => contact.id === id)))
          throw Error('请输入群聊名称并选择联系人。')
        const room = await this.options.cloud.createRoom(randomUUID(), title, members, session.abort.signal, assistants)
        this.current(session)
        const latest = store.directory()
        if (latest?.organization?.id !== directory.organization.id) throw Error('组织通讯录已变化，请刷新群聊后重试。')
        this.updateDirectory(session, { ...latest, rooms: [...latest.rooms.filter(item => item.id !== room.id), room] })
        const conversation = store.openConversation({
          id: messagingConversationId('group', room.id), title: room.name, kind: 'group', memberIds: room.memberIds, ownerId: room.ownerId
        }, Date.now())
        this.options.changed()
        return conversation
      }
      case 'manage-group':
        return this.manageRoom(session, this.requireConversation(session, conversationId), groupChange(request.change))
      case 'thread': {
        const { before, reconcileSince } = request
        if (before !== undefined && (!before || !Number.isSafeInteger(before.createdAt) || before.createdAt < 0 || !validIdentifier(before.id)))
          throw Error('消息分页位置无效。')
        if (reconcileSince !== undefined && (!Number.isSafeInteger(reconcileSince) || reconcileSince < 0))
          throw Error('消息分页位置无效。')
        const reconcileIds = request.reconcileIds === undefined ? undefined : ids(request.reconcileIds, Number.MAX_SAFE_INTEGER)
        const thread = store.thread(conversationId, before, reconcileSince, reconcileIds)
        const pending = !before && conversationId ? session.assistantTurns.get(conversationId) : undefined
        if (pending && conversationId) {
          thread.athenaPending = true
          if (pending.progress) thread.groupAssistantProgress = { assistantId: conversationId, label: pending.progress }
        }
        const room = conversationId?.startsWith('group:') ? store.activeRoom(conversationId) : undefined
        if (room && store.directory()?.historySync && session.historySyncIncomplete !== false)
          thread.groupHistorySyncIncomplete = true
        if (!before && conversationId?.startsWith('group:')) {
          const remote = session.remoteGroupTyping
          if (room?.contactAssistant && remote?.conversationId === conversationId && remote.assistantIds.includes(room.contactAssistant.id))
            thread.athenaPending = true
          const progressById: Record<string, string> = {}
          const typing = room?.assistants?.filter(assistant => {
            if (assistant.ownerId !== session.accountId)
              return remote?.conversationId === conversationId && remote.assistantIds.includes(assistant.id)
            const local = session.localGroupTyping.get(assistant.id)
            if (local?.conversationId !== conversationId) return false
            const trigger = store.message(local.messageId)
            if (!trigger || trigger.recalled) return false
            if (local.progress) progressById[assistant.id] = local.progress
            return true
          })
          if (typing?.length) {
            thread.groupAssistantTyping = typing.map(assistant => assistant.id)
            const progress = Object.entries(progressById)
            if (progress.length) thread.groupAssistantProgressById = progressById
            if (progress.length === 1) thread.groupAssistantProgress = { assistantId: progress[0]![0], label: progress[0]![1] }
          }
        }
        return thread
      }
      case 'has-message': {
        const message = store.message(requireId(request.messageId))
        return { exists: !!conversationId && message?.conversationId === conversationId }
      }
      case 'list-reactions': {
        if (request.accountId !== session.accountId) throw Error('登录账号已切换。')
        const id = this.requireConversation(session, conversationId)
        const targets = ids(request.messageIds, MESSAGING_REACTION_BATCH).flatMap(messageId => {
          const message = store.message(messageId)
          return message?.conversationId === id && message.status === 'sent' && !message.recalled ? [message] : []
        })
        const remote = targets.filter(message => message.recallUntil === undefined || message.recallUntil > Date.now())
        if (remote.length && !localReactionConversation(session, id) && !store.conversation(id)?.readOnly &&
          (session.reactionUnavailableUntil ?? 0) < Date.now() && session.status === 'online') {
          const revision = session.reactionRevision
          const states = await this.options.cloud.listReactions(remote.map(message => message.id),
            AbortSignal.any([session.abort.signal, AbortSignal.timeout(4000)])).catch(() => null)
          this.current(session)
          if (states === undefined) session.reactionUnavailableUntil = Date.now() + 60_000
          if (states && revision === session.reactionRevision && !store.conversation(id)?.readOnly) store.saveReactions(states)
        }
        return { messages: targets.map(({ id }) => ({ id, reactions: store.reactions(id) })), recent: store.recentReactions() }
      }
      case 'set-reaction': {
        if (request.accountId !== session.accountId) throw Error('登录账号已切换。')
        const id = this.requireConversation(session, conversationId)
        const { emoji, active } = request
        if (!isMessagingEmoji(emoji) || typeof active !== 'boolean') throw Error('表情回应无效。')
        const message = store.message(requireId(request.messageId))
        if (message?.conversationId !== id || message.status !== 'sent' || message.recalled || store.conversation(id)?.readOnly)
          throw Error('这条消息已无法添加表情回应。')
        let reactions
        if (localReactionConversation(session, id)) {
          reactions = store.reactions(message.id).filter(item => item.userId !== session.accountId || item.emoji !== emoji)
          if (active) {
            if (reactions.length >= MESSAGING_REACTION_LIMIT) throw new MessagingCloudError(409, 'MESSAGE_REACTION_LIMIT')
            reactions.push({ emoji, userId: session.accountId, name: store.directory()?.self.name ?? '我' })
          }
        } else {
          session.reactionRevision = (session.reactionRevision ?? 0) + 1
          reactions = await this.options.cloud.setReaction(message.id, emoji, active,
            AbortSignal.any([session.abort.signal, AbortSignal.timeout(8000)]))
          this.current(session)
          session.reactionRevision++
        }
        store.saveReactions([{ id: message.id, reactions }])
        return { reactions, recent: store.recentReactions(active ? emoji : undefined) }
      }
      case 'set-visible-thread':
        if ((conversationId ?? undefined) !== session.visibleThread) session.remoteGroupTyping = undefined
        session.visibleThread = conversationId ?? undefined
        return { ok: true }
      case 'mark-read':
        if (store.markRead(this.requireConversation(session, conversationId))) this.unreadStateChanged(session)
        return this.snapshot(session)
      case 'read-talks': {
        if (request.accountId !== session.accountId) throw Error('登录账号已切换。')
        if (!Array.isArray(request.items) || !request.items.length || request.items.length > 100 ||
            !request.items.every(item => Number.isSafeInteger(item?.id) && Number.isSafeInteger(item?.revision)))
          throw Error('无效的公告记录。')
        const revisions = new Map(request.items.map(({ id, revision }) => [id, revision]))
        const items = store.announcements().filter(talk => talk.unread && talk.revision === revisions.get(talk.id))
          .map(({ id, revision }) => ({ id, revision }))
        if (!items.length) return this.snapshot(session)
        await this.options.cloud.markTalks(items, session.abort.signal)
        this.current(session)
        // Re-read after the network call. A cancellation or a newer time may
        // have arrived while we were acknowledging the previous revision.
        const sent = new Map(items.map(item => [item.id, item.revision]))
        store.saveAnnouncements(store.announcements().map(talk => sent.get(talk.id) === talk.revision
          ? { ...talk, unread: false } : talk))
        session.directoryRevision++
        this.unreadStateChanged(session)
        return this.snapshot(session)
      }
      case 'save-draft': {
        const draft = store.draft(conversationId)
        const mentions = request.mentions === undefined ? draft.mentions : ids(request.mentions, 30)
        const reply = request.replyTo === undefined ? draft.replyTo : optionalReply(request.replyTo)
        const replyTo = reply && (store.message(reply)?.recalled || store.removed(reply)) ? undefined : reply
        return store.saveDraft({ ...draft, text: requireText(request.text, MESSAGING_TEXT_LIMIT, '消息'), mentions, replyTo })
      }
      case 'send': {
        const id = this.requireConversation(session, conversationId)
        const draft = store.draft(id)
        const selected = request.attachmentIds === undefined ? draft.attachments.map(attachment => attachment.id) :
          ids(request.attachmentIds, MESSAGING_ATTACHMENT_COUNT)
        const attachments = selected.map(attachmentId => {
          const attachment = draft.attachments.find(item => item.id === attachmentId)
          if (!attachment) throw Error('这封草稿未包含所选附件。')
          return attachment
        })
        const mentions = request.mentions === undefined ? draft.mentions : ids(request.mentions, 30)
        const reply = request.replyTo === undefined ? draft.replyTo : optionalReply(request.replyTo)
        const message = this.compose(session, id, requireText(request.text, MESSAGING_TEXT_LIMIT, '消息'), attachments, mentions, reply)
        return isMessagingAssistant(id) ? this.sendToAthena(session, message) : this.queue(session, message, true)
      }
      case 'view-group-result': {
        if (request.accountId !== session.accountId) throw Error('登录账号已切换。')
        const message = store.message(requireId(request.messageId))
        if (!message || message.recalled) return null
        let delivery = message
        if (message.roomId && message.replyTo && isMessagingGroupAssistant(message.senderId)) {
          const original = store.message(message.replyTo)
          const seat = store.activeRoom(message.conversationId)?.assistants?.find(item =>
            item.id === message.senderId && item.ownerId === session.accountId)
          if (!seat || !original || original.recalled || original.senderId !== session.accountId ||
              original.conversationId !== message.conversationId) return null
          const match = store.groupPrivateDelivery(seat.profileId, original.id, seat.id)
          if (!match) return null
          delivery = match
        }
        const result = this.groupPrivateResult(session, delivery.id, true)
        return { ...result.message, groupPrivateResult: result.result }
      }
      case 'choose-group-result-file': {
        if (request.accountId !== session.accountId) throw Error('登录账号已切换。')
        const messageId = requireId(request.messageId)
        if (this.groupPrivateResult(session, messageId).result.kind !== 'file-choice') throw Error('该结果无需选择文件。')
        const paths = await this.options.chooseFiles()
        if (!paths.length) return null
        if (paths.length !== 1) throw Error('请选择一份文件。')
        const file = await readAttachment(paths[0]!, undefined, true)
        this.current(session)
        const { message } = this.groupPrivateResult(session, messageId)
        const updated = store.setGroupResultAttachment(message, file)
        this.options.changed()
        return updated
      }
      case 'share-group-result':
        if (request.accountId !== session.accountId) throw Error('登录账号已切换。')
        return this.shareGroupPrivateResult(session, requireId(request.messageId))
      case 'list-stickers':
        return store.stickers()
      case 'save-sticker': {
        const file = packageSticker(request.image)
        return store.saveSticker({ name: file.attachment.name.slice(0, -'.webp'.length), bytes: file.bytes })
      }
      case 'remove-sticker':
        store.removeSticker(requireId(request.stickerId))
        return { ok: true }
      case 'send-sticker': {
        const id = this.requireConversation(session, conversationId)
        const file = packageSticker(request.image)
        const message = this.compose(session, id, '', [file.attachment], [], undefined)
        return isMessagingAssistant(id) ? this.sendToAthena(session, message, file) : this.queue(session, message, false, [file])
      }
      case 'forward': {
        const id = this.requireConversation(session, conversationId)
        if (isMessagingAssistant(id)) throw Error('请直接向智能体发送消息。')
        const original = store.message(requireId(request.messageId))
        if (!original || original.recalled) throw Error('找不到要转发的消息。')
        if (original.groupPrivateResult) throw Error('请通过私聊结果上的分享按钮选择并确认。')
        for (const attachment of original.attachments) await this.readChatAttachment(session, attachment.id)
        this.current(session)
        const current = store.message(original.id)
        if (!current || current.recalled) throw Error('找不到要转发的消息。')
        const { message, files } = this.prepareForward(session, id, original)
        return this.queue(session, message, false, files)
      }
      case 'forward-each':
      case 'forward-many': {
        if (request.accountId !== session.accountId) throw Error('登录账号已切换，请重新选择会话。')
        const id = this.requireConversation(session, conversationId)
        if (isMessagingAssistant(id)) throw Error('请直接向智能体发送消息。')
        const sourceId = conversationTarget({ conversationId: request.sourceConversationId })
        const source = sourceId && store.conversation(sourceId)
        if (!source) throw Error('找不到要转发的源会话。')
        if (!Array.isArray(request.messageIds) || request.messageIds.length > MESSAGING_FORWARD_LIMIT)
          throw Error(`一次最多转发 ${MESSAGING_FORWARD_LIMIT} 条消息。`)
        const selected = ids(request.messageIds, MESSAGING_FORWARD_LIMIT)
        if (selected.length < 2) throw Error('请选择至少两条消息批量转发。')
        const originals = selected.map(messageId => {
          const original = store.message(messageId)
          if (!original || original.conversationId !== sourceId) throw Error('只能批量转发同一源会话中的消息。')
          if (original.status !== 'sent' || original.recalled) throw Error('只能转发已发送且未撤回的消息。')
          if (original.groupPrivateResult) throw Error('请通过私聊结果上的分享按钮选择并确认。')
          return original
        }).sort((left, right) => left.createdAt - right.createdAt || left.id.localeCompare(right.id))
        for (const original of originals) {
          for (const attachment of original.attachments) await this.readChatAttachment(session, attachment.id)
        }
        this.current(session)
        if (originals.some(original => {
          const current = store.message(original.id)
          return !current || current.recalled
        })) throw Error('要转发的消息已移除。')
        if (request.action === 'forward-many') {
          const { message, files } = this.prepareMergedForward(session, id, source.title, originals)
          return this.queue(session, message, false, files)
        }
        const forwardBatchId = randomUUID()
        const createdAt = Date.now()
        const messages = store.enqueueForwards(originals, (original, index) => {
          const { message, files } = this.prepareForward(session, id, original)
          return { message: { ...message, createdAt: createdAt + index, forwardBatchId }, files }
        })
        this.options.changed()
        if (messages[0]?.status === 'queued') void this.synchronize(session, !!messages[0].roomId)
        else this.checkNow()
        return messages
      }
      case 'retry': {
        const message = store.message(requireId(request.messageId))
        if (!message || message.status === 'sent') throw Error('找不到待发送的消息。')
        if (message.roomId && !store.activeRoom(message.conversationId)) throw Error(inactiveRoom)
        const queued = { ...message, status: 'queued' as const, error: undefined }
        store.updateOutbox(queued, 0, 0)
        this.options.changed()
        void this.synchronize(session, !!queued.roomId)
        return queued
      }
      case 'remove-message': {
        const id = requireId(request.messageId)
        const scope = store.message(id)?.conversationId
        if (store.removeMessage(id)) {
          if (isMessagingAssistant(scope)) store.athenaSessionId('resume', scope)
          this.unreadStateChanged(session)
          this.checkNow()
        }
        return this.snapshot(session)
      }
      case 'remove-messages':
      case 'remove-conversation': {
        if (request.accountId !== session.accountId) throw Error('登录账号已切换，请重新选择会话。')
        if (!conversationId) throw Error('请先打开一个有效会话。')
        if (request.action === 'remove-conversation') {
          this.removeConversation(session, conversationId)
        } else if (store.removeMessages(conversationId, ids(request.messageIds, Number.MAX_SAFE_INTEGER))) {
          if (isMessagingAssistant(conversationId)) store.athenaSessionId('resume', conversationId)
          this.unreadStateChanged(session)
          this.checkNow()
        }
        return this.snapshot(session)
      }
      case 'recall-message': {
        const message = store.message(requireId(request.messageId))
        if (!message || !canRecallMessagingMessage(message, session.accountId)) throw Error('这条消息已无法撤回。')
        await this.options.cloud.recall(message.id, session.abort.signal)
        this.current(session)
        if (store.recallMessage(message.id)) this.unreadStateChanged(session)
        return this.snapshot(session)
      }
      case 'choose-files': {
        const paths = await this.options.chooseFiles()
        return this.draftAttachments(session, conversationId, paths)
      }
      case 'attach-files':
        return this.draftAttachments(session, conversationId, request.paths)
      case 'attach-knowledge-file': {
        const id = this.requireConversation(session, conversationId)
        if (!isKnowledgeFileId(request.fileId) || !this.options.readKnowledgeAttachment)
          throw Error('知识库文件无效或不可用。')
        if (store.draft(id).attachments.length >= MESSAGING_ATTACHMENT_COUNT)
          throw Error('每条消息最多添加 4 个附件。')
        const file = await this.options.readKnowledgeAttachment(request.fileId, session.abort.signal)
        this.current(session)
        return this.finishAttachments(session, id, [file])
      }
      case 'attach-data': {
        const available = MESSAGING_ATTACHMENT_COUNT - store.draft(conversationId).attachments.length
        if (!Array.isArray(request.files) || request.files.length > available ||
            request.files.some(file => !file || typeof file.name !== 'string' || !(file.bytes instanceof Uint8Array)))
          throw Error('剪贴板附件无效或数量超过上限。')
        return this.finishAttachments(session, conversationId, request.files.map(file => packageAttachment(file.name, file.bytes)))
      }
      case 'remove-attachment': {
        const draft = store.removeDraftAttachment(conversationId, requireId(request.attachmentId))
        this.options.changed()
        return draft
      }
      case 'replace-draft-attachment': {
        const id = requireId(request.attachmentId)
        if (typeof request.name !== 'string' || !(request.bytes instanceof Uint8Array)) throw Error('图片数据无效。')
        const previous = store.draft(conversationId).attachments.find(attachment => attachment.id === id)
        const asset = packageAttachment(request.name, request.bytes)
        if (!previous?.mime.startsWith('image/') || !asset.attachment.mime.startsWith('image/') || !canPreview(asset))
          throw Error('只能替换草稿中的图片。')
        const draft = store.replaceDraftAttachment(conversationId, id, asset)
        this.options.changed()
        return draft
      }
      case 'preview-attachment': {
        const file = await this.readChatAttachment(session, requireId(request.attachmentId))
        this.current(session)
        return { attachment: file.attachment, bytes: canPreview(file) ? file.bytes : null }
      }
      case 'open-attachment': {
        const file = await this.readChatAttachment(session, requireId(request.attachmentId))
        this.current(session)
        if (!canOpen(file)) throw Error('请先保存此类型的附件。')
        await this.options.openFile(attachmentName(file.attachment.name), file.bytes, () => this.current(session))
        this.current(session)
        return { ok: true }
      }
      case 'save-attachment': {
        const file = await this.readChatAttachment(session, requireId(request.attachmentId))
        this.current(session)
        const path = await this.options.saveFile(attachmentName(file.attachment.name), file.bytes, () => this.current(session))
        this.current(session)
        if (path && store.hasAttachment(file.attachment.id)) store.rememberAttachmentPath(file.attachment.id, path)
        return { ok: Boolean(path) }
      }
      case 'reveal-attachment': {
        const file = await this.readChatAttachment(session, requireId(request.attachmentId))
        this.current(session)
        await this.options.revealFile(file, store.attachmentPath(file.attachment.id), () => {
          this.current(session)
          if (!store.hasAttachment(file.attachment.id)) throw Error('本机已移除此附件。')
        })
        return { ok: true }
      }
      case 'capture-screenshot':
      case 'capture-recording': {
        if (store.draft(conversationId).attachments.length >= MESSAGING_ATTACHMENT_COUNT) throw Error('每条消息最多添加 4 个附件。')
        const file = await this.options.capture(request.action === 'capture-screenshot' ? 'screenshot' : 'recording', session.abort.signal)
        this.current(session)
        return this.finishAttachments(session, conversationId, file ? [file] : [])
      }
      case 'stop-recording':
        await this.options.stopRecording?.()
        return { ok: true }
      case 'show-recording-preview':
        this.options.showRecordingPreview?.()
        return { ok: true }
      default:
        throw Error('无效的聊天请求。')
    }
  }
}
