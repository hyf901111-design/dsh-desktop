import { isMessagingAssistant, messagingRoomAssistantPeople, MESSAGING_ATHENA } from '../../shared/messaging'
import { athenaCharacter, DEFAULT_ATHENA_PROFILE, type AthenaIdentity } from '../../shared/athena-profile'
import React, { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { createCommunityChat, type CommunityChat } from './community-chat'
import { announcementsKey, unreadTalks, type TalkReceipt } from '../../shared/theater-talks'
import { AnnouncementFeed, AnnouncementIcon, AnnouncementRow } from './announcements'
import { createPortal } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { MESSAGING_ATTACHMENT_COUNT, MESSAGING_ATTACHMENT_LIMIT, MESSAGING_FORWARD_LIMIT, messagingContactOrganizations, messagingConversationId, messagingDirectContacts, messagingGroupContacts, messagingOrganizations, recalledMessagingMessage,
  type MessagingAction, type MessagingSearchBridge, type MessagingAttachment, type MessagingContactAssistantChat, type MessagingConversation, type MessagingDraft,
  type MessagingGroupChange, type MessagingMessage, type MessagingNotificationTarget, type MessagingPerson, type MessagingRequest,
  type MessagingResult, type MessagingSnapshot, type MessagingStickerImage, type MessagingThread } from '../../shared/messaging'
import { KNOWLEDGE_FILE_DRAG_TYPE, readKnowledgeDrag } from '../../shared/knowledge-drag'
import type { WorkspaceSurfaceHost } from '../workspace-surface-host'
import { handleSegmentedTabKey, mountSegmentedTabStyles } from '../segmented-tabs'
import { reserveWorkspaceRightControl } from '../workspace-topbar'
import { showSidebarSessionSearch } from '../sidebar-session-search'
import { mountSidebarSessionSwitcher, type SwitcherRowSlot } from '../sidebar-session-switcher'
import { Avatar, ContactAssistantButton, IconButton, messageText, Modal, PersonRow, summary, timeLabel, type ThumbnailSizes } from './components'
import { AssistantSettings } from './assistant-settings'
import { ContactAvatars } from './contact-avatar'
import { Composer } from './composer'
import { recallText, restoreText, useRecallDrafts } from './recall-drafts'
import { AddContactDialog, OrganizationContacts, SidebarAddMenu } from './contacts'
import { CreateGroupDialog, GroupDetailsDialog } from './groups'
import { ConversationFiles, Messages, messageActions, messageAttachments, type MessageAccountProfile, type MessageAction, type MessageMenu, type MessageReadingPosition } from './conversation'
import { canvasPng, DraftImageEditor, draftImagePng } from './image-editor'
import { MessagingIcon } from './icons'
import { openMessagingAttachmentPreview } from './native-preview'
import { WelcomeOrbs } from './welcome-orbs'
import styles from './workspace.css?raw'

type MessagingBridge = {
  request<Action extends MessagingAction>(command: MessagingRequest<Action>): Promise<MessagingResult<Action>>
  videoSource?(id: string): Promise<string | undefined>
  filePath(file: File): string
  copyText(text: string): Promise<void>
}
type ConversationMenu = 'conversation' | 'assistant-contact'
type MenuLocation = { x: number; y: number; id: string; trigger?: HTMLElement } &
  ({ kind: MessageMenu; attachmentId?: string } | { kind: ConversationMenu })
type AssistantSettingsTarget = { type: 'assistant-settings'; accountId: string; assistantId?: string }
type DeleteTarget = { type: 'remove-conversation'; conversation: MessagingConversation }
  | { type: 'remove-assistant'; conversation: MessagingConversation; settings?: AssistantSettingsTarget }
  | { type: 'remove-messages'; conversationId: string; messageIds: string[]; batch: boolean }
type ForwardTarget = { type: 'forward'; message: MessagingMessage }
  | { type: 'forward-many'; sourceConversationId: string; messages: MessagingMessage[] }
type ForwardMode = 'merged' | 'separate'
type Dialog = { type: 'annotate'; file: MessagingAttachment } | { type: 'create-group' | 'add-contact' }
  | AssistantSettingsTarget
  | { type: 'group-details'; conversationId: string } | { type: 'reveal' | 'copy-image'; files: MessagingAttachment[] }
  | { type: 'group-private-result'; message: MessagingMessage; privateChatId?: string }
  | DeleteTarget | ForwardTarget
const emptyDraft = (conversationId: string | null): MessagingDraft => ({ conversationId, text: '', attachments: [], mentions: [] })
const emptyThread = (conversationId: string | null): MessagingThread => ({ conversationId, draft: emptyDraft(conversationId), messages: [] })
const initialSnapshot: MessagingSnapshot = { status: 'connecting', conversations: [], directory: null, addedContactIds: [], unread: 0, refreshedAt: null, accountId: null }

const messagePageSize = 100
const showInRecents = (item: MessagingConversation) => !isMessagingAssistant(item.id) || !!item.lastMessage
const receptionKey = 'reception'
const receptionBackKey = 'reception-back'
type RecentRow = MessagingConversation | typeof receptionKey | typeof announcementsKey
function groupRecents(snapshot: MessagingSnapshot) {
  const contactChats = new Map(snapshot.directory?.rooms.flatMap(room => room.contactAssistant
    ? [[messagingConversationId('group', room.id), room.contactAssistant] as const] : []))
  const reception: MessagingConversation[] = [], ordinary: MessagingConversation[] = []
  const rows: RecentRow[] = []
  let unread = 0
  for (const item of snapshot.conversations) {
    if (!showInRecents(item)) continue
    const chat = contactChats.get(item.id)
    if (chat?.requesterId && chat.ownerId === snapshot.accountId) {
      if (!reception.length) rows.push(receptionKey)
      reception.push(item)
      unread += item.unread
    } else {
      ordinary.push(item)
      rows.push(item)
    }
  }
  const latest = snapshot.talks?.[0]
  if (latest) {
    const index = rows.findIndex(row => {
      const entry = row === receptionKey ? reception[0] : row
      return entry && typeof entry !== 'string' && entry.updatedAt <= latest.updatedAt * 1000
    })
    rows.splice(index < 0 ? rows.length : index, 0, announcementsKey)
  }
  return { reception, ordinary, rows, unread, contactChats, announcements: unreadTalks(snapshot.talks) }
}

type QuickSessions = {
  sections: ReturnType<typeof groupRecents>
  snapshot: MessagingSnapshot
  current: string | null
  select(id: string, messageId?: string): Promise<void>
  setRowSlots(slots: SwitcherRowSlot[]): void
}

function AssistantBadge({ id }: { id: string }) {
  const main = id === MESSAGING_ATHENA
  return <small className="im-assistant-badge" data-main={main}>{main ? '主智能体' : '子智能体'}</small>
}

function SessionRowContent({ conversation, namesById, selfAvatar, assistant, contactAssistant, receptionUnread }: {
  conversation: MessagingConversation
  namesById: ReadonlyMap<string, string>
  selfAvatar: { accountId: string | null; conversationId: string | null; image?: string }
  assistant?: AthenaIdentity
  contactAssistant?: MessagingContactAssistantChat
  receptionUnread?: number
}) {
  const { kind, lastMessage, updatedAt } = conversation
  const reception = receptionUnread !== undefined
  const title = reception ? '智能体接待' : conversation.title
  const unread = receptionUnread ?? conversation.unread
  const self = conversation.id === selfAvatar.conversationId
  const visitor = contactAssistant?.requesterId && contactAssistant.ownerId === selfAvatar.accountId
    ? contactAssistant.requesterId : undefined
  return <span className="im-session-content">
    <span className="im-session-avatar" aria-hidden="true">
      {reception ? <span className="im-avatar im-reception-icon"><MessagingIcon name="robot" /></span>
        : visitor && contactAssistant ? <>
        <Avatar name={namesById.get(visitor) ?? title} personId={visitor} />
        <span className="im-reception-agent"><Avatar name={contactAssistant.name} athena character={contactAssistant.character}
          assistantOwnerId={contactAssistant.ownerId} appearance={contactAssistant.appearance} /></span>
      </> : <Avatar name={title} group={kind === 'group' && !contactAssistant} athena={!!(assistant ?? contactAssistant)}
        personId={conversation.id.startsWith('direct:') ? conversation.id.slice('direct:'.length) : undefined}
        assistantOwnerId={conversation.id === MESSAGING_ATHENA ? selfAvatar.accountId : contactAssistant?.ownerId}
        appearance={(assistant ?? contactAssistant)?.appearance} character={(assistant ?? contactAssistant)?.character} self={self} image={self ? selfAvatar.image : undefined} />}
      {unread > 0 && <span className="im-session-unread">{unread > 99 ? '99+' : unread}</span>}
    </span>
    <span className="im-session-text">
      {assistant ? <span className="im-assistant-name"><strong>{title}</strong><AssistantBadge id={conversation.id} /></span> : <strong>{title}</strong>}
      <small>{lastMessage && kind === 'group' && (!contactAssistant || contactAssistant.requesterId) ? `${namesById.get(conversation.id + '/' + lastMessage.senderId) ?? namesById.get(lastMessage.senderId) ?? lastMessage.senderName}：` : ''}{summary(lastMessage) || '开始沟通'}</small>
    </span>
    <span className="im-session-meta"><time>{timeLabel(updatedAt)}</time></span>
  </span>
}

export function mountMessagingWorkspace(doc: Document, host: WorkspaceSurfaceHost, bridge: MessagingBridge) {
  const win = doc.defaultView!
  const style = doc.createElement('style')
  style.textContent = styles
  doc.head.append(style)
  mountSegmentedTabStyles(doc)
  const scope = doc.createElement('section')
  scope.className = 'im-workspace'
  scope.setAttribute('aria-label', '聊天')
  const sidebar = doc.createElement('div')
  sidebar.className = 'im-sidebar-root'
  sidebar.dataset.messagingSidebar = ''
  const listeners = new Set<() => void>()
  let recent: QuickSessions | undefined
  const subscribe = (refresh: () => void) => {
    listeners.add(refresh)
    return () => { listeners.delete(refresh) }
  }
  let quickReception = false
  let rail: HTMLElement | null = null
  let disposeQuickSwitcher: (() => void) | undefined
  const updateQuickSessions = (next: QuickSessions) => {
    if (next.snapshot.accountId !== recent?.snapshot.accountId) quickReception = false
    recent = next
    listeners.forEach(listener => listener())
  }
  const quickRow = (item: RecentRow) => item === announcementsKey
    ? { key: announcementsKey, sessionId: announcementsKey, title: '公告', unread: recent?.sections.announcements ?? 0 }
    : item === receptionKey
    ? { key: receptionKey, sessionId: receptionKey, title: '智能体接待', unread: recent?.sections.unread ?? 0 }
    : { key: item.id, sessionId: item.id, title: item.title, unread: item.unread }
  const attachSidebar = () => {
    const scroll = doc.querySelector<HTMLElement>('[data-dsh-sidebar-root] [data-srb-navigation-scroll]')
    if (scroll && sidebar.parentElement !== scroll) scroll.prepend(sidebar)
    const next = scroll?.closest<HTMLElement>('[data-dsh-sidebar-root]') ?? null
    if (next !== rail) {
      disposeQuickSwitcher?.()
      rail = next
      disposeQuickSwitcher = next ? mountSidebarSessionSwitcher(next, {
        recentRows: () => {
          if (!recent) return []
          const { reception, rows } = recent.sections
          if (!reception.length) quickReception = false
          if (quickReception) return [
            { key: receptionBackKey, sessionId: receptionBackKey, title: '返回最近会话', unread: 0 },
            ...reception.map(quickRow)
          ]
          return rows.map(quickRow)
        },
        navigate(item) {
          if (item.key !== receptionKey && item.key !== receptionBackKey) return false
          quickReception = item.key === receptionKey
          return true
        },
        current: () => recent?.current,
        setRowSlots: slots => {
          if (!slots.length) quickReception = false
          recent?.setRowSlots(slots)
        },
        empty: english => {
          const status = recent?.snapshot.status ?? 'connecting'
          if (status === 'connecting') return english ? 'Loading…' : '正在加载…'
          if (status === 'signed-out') return english ? 'Sign in to use Chat' : '登录后使用聊天'
          return english ? 'No conversations yet' : '暂无会话'
        },
        subscribe,
        async open(item) {
          if (!recent || !(item.sessionId === announcementsKey ? recent.snapshot.talks?.length :
            recent.snapshot.conversations.some(conversation => conversation.id === item.sessionId))) return
          show(false)
          if (host.current()?.surface === 'messaging') await recent.select(item.sessionId)
        }
      }, 'messaging') : undefined
    }
  }
  attachSidebar()
  const observer = new win.MutationObserver(() => { if (!sidebar.isConnected) attachSidebar() })
  observer.observe(doc.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-srb-navigation-scroll'] })
  host.register('messaging', scope)
  const root = createRoot(scope)
  function searchBridge(contacts: boolean): MessagingSearchBridge {
    return {
      async search(query, before) {
        const accountId = recent?.snapshot.accountId
        if (!accountId) return {items: []}
        const page = await bridge.request({ action: 'search-chat', query, accountId, before, contacts })
        return accountId === recent?.snapshot.accountId ? page : {items: []}
      },
      async open(hit) {
        if (!hit.accountId || recent?.snapshot.accountId !== hit.accountId) throw Error('登录账号已切换。')
        const id = hit.kind === 'contact'
          ? (await bridge.request({action: 'create-direct', userId: hit.id, accountId: hit.accountId})).id
          : hit.conversationId
        if (recent?.snapshot.accountId !== hit.accountId) throw Error('登录账号已切换。')
        show(true)
        if (host.current()?.surface !== 'messaging') throw Error('暂时无法打开聊天。')
        void recent.select(id, hit.kind === 'message' ? hit.id : undefined)
      }
    }
  }
  const searchHistory = () => showSidebarSessionSearch(doc, {
    chatOnly: true, messaging: searchBridge(false), results: () => [], subscribe: () => () => {}, open: async () => {}
  })
  const community = createCommunityChat(doc)
  root.render(<Workspace bridge={bridge} sidebar={sidebar} doc={doc} community={community} updateQuickSessions={updateQuickSessions} searchHistory={searchHistory} />)
  function show(expandSidebar: boolean) {
    const entering = host.current()?.surface !== 'messaging'
    host.open('messaging')
    attachSidebar()
    if (expandSidebar && rail?.dataset.dshSidebarWide === 'false') rail.querySelector<HTMLButtonElement>('.hHd-Xa_toggle')?.click()
    if (entering && host.current()?.surface === 'messaging') {
      doc.dispatchEvent(new win.CustomEvent('sherlock:messaging-show-chat', { detail: { ensureTab: true } }))
    }
  }
  return {
    search: searchBridge(true),
    openCommunityChat: community.open,
    // Explore can use the existing account snapshot without opening a conversation.
    assistant: { request: bridge.request, getSnapshot: () => recent?.snapshot, subscribe },
    announcements: {
      getSnapshot: () => recent?.snapshot,
      subscribe,
      async read(accountId: string, items: TalkReceipt[]) {
        await bridge.request({ action: 'read-talks', accountId, items })
      },
      open(accountId: string, talkId: number) {
        if (recent?.snapshot.accountId !== accountId || !recent.snapshot.talks?.some(item => item.id === talkId)) return
        show(true)
        const detail: MessagingNotificationTarget = { conversationId: announcementsKey, accountId, talkId }
        doc.dispatchEvent(new win.CustomEvent('sherlock:messaging-open-conversation', { detail }))
      }
    },
    open() { show(true) },
    openConversation(_event: unknown, target: MessagingNotificationTarget) {
      show(true)
      doc.dispatchEvent(new win.CustomEvent('sherlock:messaging-open-conversation', { detail: target }))
    },
    changed() { doc.dispatchEvent(new win.Event('sherlock:messaging-changed')) },
    aiDraftReady(_event: unknown, value: { conversationId?: string }) {
      if (typeof value?.conversationId === 'string') {
        doc.dispatchEvent(new win.CustomEvent('sherlock:messaging-ai-draft-ready', { detail: value.conversationId }))
      }
    },
    dispose() { observer.disconnect(); disposeQuickSwitcher?.(); root.unmount(); scope.remove(); sidebar.remove(); style.remove() }
  }
}

function Workspace({ bridge, sidebar, doc, community, updateQuickSessions, searchHistory }: {
  community: CommunityChat
  searchHistory(): void
  bridge: MessagingBridge; sidebar: HTMLElement; doc: Document; updateQuickSessions(next: QuickSessions): void
}) {
  const win = doc.defaultView!
  const [active, setActive] = useState(doc.body.dataset.workspaceSurface === 'messaging')
  const dock = useSyncExternalStore(community.subscribe, community.getSnapshot)
  const visit = !active ? dock?.conversation : undefined
  const [opened, setOpened] = useState<{ visit: NonNullable<typeof visit>; id?: string; error?: string }>()
  const [retry, setRetry] = useState(0)
  const visibleDock = useRef<string>()
  const visibleThread = useRef<string | null>(null)
  const [snapshot, setSnapshot] = useState(initialSnapshot)
  const [quickRows, setQuickRows] = useState<SwitcherRowSlot[]>([])
  useLayoutEffect(() => {
    if (snapshot.unread > 0) doc.body.dataset.messagingUnread = String(snapshot.unread)
    else delete doc.body.dataset.messagingUnread
  }, [doc, snapshot.unread])
  const [accountProfile, setAccountProfile] = useState<MessageAccountProfile>()
  const [view, setView] = useState<'recent' | 'contacts' | 'reception'>('recent')
  const [mode, setMode] = useState<'dialogue' | 'files'>('dialogue')
  const tabsId = useId()
  const [searchTarget, setSearchTarget] = useState<{ id: string; conversationId: string }>()
  const contactSearchId = useId()
  const [contactQuery, setContactQuery] = useState<string | null>(null)
  const [collapsedOrganizations, setCollapsedOrganizations] = useState<Set<string>>(() => new Set())
  const [assistantsCollapsed, setAssistantsCollapsed] = useState(false)
  const assistantContactsId = useId()
  const receptionEntry = useRef<HTMLButtonElement>(null)
  const receptionBack = useRef<HTMLButtonElement>(null)
  const receptionScroll = useRef(0)
  const sections = useMemo(() => groupRecents(snapshot), [snapshot])
  const searchOpen = contactQuery !== null
  const contactInput = useRef<HTMLInputElement>(null)
  const [selection, setSelection] = useState<string | null>(null)
  const [announcementTarget, setAnnouncementTarget] = useState<{ id?: number }>()
  const [thread, setThread] = useState(emptyThread(null))
  const recalls = useRecallDrafts(win, snapshot.accountId)
  const restoredDraft = useRef<MessagingDraft>()
  const [loadingThread, setLoadingThread] = useState(false)
  const [selectedMessages, setSelectedMessages] = useState<Set<string>>()
  const [menu, setMenu] = useState<MenuLocation>()
  const [dialog, setDialog] = useState<Dialog>()
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const [dropConversation, setDropConversation] = useState<string>()
  const [loadingEarlier, setLoadingEarlier] = useState(false)
  const [exhausted, setExhausted] = useState(false)
  const accountEpoch = useRef(0)
  const account = useRef<unknown>(undefined)
  const snapshotSerial = useRef(0)
  const threadSerial = useRef(0)
  const historyRevision = useRef(0)
  const earlierOperation = useRef<{ revision: number }>()
  const selected = useRef(selection)
  const rendered = useRef(thread)
  const readingPositions = useRef(new Map<string, { position: MessageReadingPosition; messages: MessagingMessage[]; joinNotice?: MessagingThread['joinNotice']; joinNotices?: MessagingThread['joinNotices'] }>())
  const thumbnailSizes = useRef<ThumbnailSizes>(new Map())
  const edits = useRef(new Map<string, MessagingDraft>())
  const timers = useRef(new Map<string, number>())
  const saves = useRef(new Map<string, Promise<unknown>>())
  const statusTimer = useRef(0)
  const menuBox = useRef<HTMLDivElement>(null)
  const chatScope = useRef<HTMLDivElement>(null)
  const header = useRef<HTMLElement>(null)
  const activeRef = useRef(active)
  const operation = useRef(false)
  const rememberReadingPosition = useCallback((position: MessageReadingPosition | undefined) => {
    if (!selection || rendered.current.conversationId !== selection) return
    if (position) readingPositions.current.set(selection, { position, messages: rendered.current.messages, joinNotice: rendered.current.joinNotice, joinNotices: rendered.current.joinNotices })
    else readingPositions.current.delete(selection)
  }, [selection])

  useLayoutEffect(() => {
    updateQuickSessions({ snapshot, sections, current: active ? selection : null, setRowSlots: setQuickRows, select: (id, messageId) => {
      selectView(sections.reception.some(item => item.id === id) ? 'reception' : 'recent')
      return select(id, messageId)
    } })
  }, [active, snapshot, sections, selection, updateQuickSessions])

  useLayoutEffect(() => {
    if (searchOpen) contactInput.current?.focus({ preventScroll: true })
  }, [searchOpen])

  useLayoutEffect(() => {
    const bar = header.current
    if (!active || !bar) return
    const layout = () => reserveWorkspaceRightControl(bar)
    const observer = new win.ResizeObserver(layout)
    observer.observe(bar)
    win.addEventListener('sherlock:global-right-panel-state', layout)
    layout()
    return () => {
      observer.disconnect()
      win.removeEventListener('sherlock:global-right-panel-state', layout)
    }
  }, [active, win])

  function isReading(id: string | null) {
    return !!id && (activeRef.current || (visibleDock.current === id && !!community.getSnapshot()?.visible))
  }
  function publishThread(id: string | null) {
    // A docked thread participates in read receipts and notifications. Only
    // Chat owns the workspace's current-conversation context for AI actions.
    const context = activeRef.current ? id : null
    if (doc.body.dataset.eworkMessagingConversation !== (context ?? undefined)) {
      if (context !== null) doc.body.dataset.eworkMessagingConversation = context
      else delete doc.body.dataset.eworkMessagingConversation
      doc.dispatchEvent(new win.Event('sherlock:messaging-context-change'))
    }
    if (visibleThread.current === id) return
    visibleThread.current = id
    void bridge.request({ action: 'set-visible-thread', conversationId: id }).catch(() => {})
  }

  function preview(attachment: MessagingAttachment) {
    if (!openMessagingAttachmentPreview(doc, attachment))
      tell('右侧屏暂时无法打开这个文件')
  }

  function tell(message: string) {
    setStatus(message)
    win.clearTimeout(statusTimer.current)
    statusTimer.current = win.setTimeout(() => setStatus(''), 4500)
  }
  function errorMessage(error: unknown, fallback: string) {
    // Electron wraps handler errors. Keep structured diagnostics out of the surface.
    const details = error instanceof Error ? error.message : String(error)
    const message = details.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '')
    return /[\p{Script=Han}]/u.test(message) && message.length <= 120 ? message : fallback
  }
  const load = useCallback((attachmentId: string) => bridge.request({ action: 'preview-attachment', attachmentId }), [bridge])

  function applyThread(next: MessagingThread) {
    const reading = next.conversationId ? readingPositions.current.get(next.conversationId) : undefined
    if (reading) {
      reading.messages = next.messages
      reading.joinNotice = next.joinNotice
      reading.joinNotices = next.joinNotices
    }
    rendered.current = next
    setThread(next)
  }

  function closeConversation(id: string) {
    recalls.forget(id)
    readingPositions.current.delete(id)
    if (selected.current !== id) return
    selected.current = null
    threadSerial.current++
    historyRevision.current++
    publishThread(null)
    setSelection(null); setMenu(undefined); setSelectedMessages(undefined)
    setLoadingThread(false); setLoadingEarlier(false); setExhausted(false)
    applyThread(emptyThread(null))
  }

  function flush(id: string): Promise<unknown> {
    const timer = timers.current.get(id)
    if (timer) { win.clearTimeout(timer); timers.current.delete(id) }
    const saved = edits.current.get(id)
    if (!saved) return saves.current.get(id) ?? Promise.resolve()
    const epoch = accountEpoch.current
    const previous = saves.current.get(id) ?? Promise.resolve()
    const next = previous.catch(() => {}).then(() => {
      if (epoch !== accountEpoch.current) return
      return bridge.request({ action: 'save-draft', conversationId: id, text: saved.text, replyTo: saved.replyTo ?? null, mentions: saved.mentions })
    })
    saves.current.set(id, next)
    void next.then(() => {
      if (saves.current.get(id) === next) saves.current.delete(id)
      if (edits.current.get(id) === saved) edits.current.delete(id)
    }, error => {
      if (saves.current.get(id) === next) saves.current.delete(id)
      if (epoch === accountEpoch.current && selected.current === id) tell(errorMessage(error, '草稿暂时无法保存'))
    })
    return next
  }

  function updateDraft(patch: Partial<MessagingDraft>) {
    const id = selected.current
    if (!id || rendered.current.conversationId !== id) return
    const draft = { ...rendered.current.draft, ...patch }
    applyThread({ ...rendered.current, draft })
    edits.current.set(id, draft)
    win.clearTimeout(timers.current.get(id))
    timers.current.set(id, win.setTimeout(() => { void flush(id).catch(() => {}) }, 160))
  }

  async function readThread(id: string, keepEarlier: boolean) {
    const epoch = accountEpoch.current
    const serial = ++threadSerial.current
    const cached = rendered.current.conversationId === id ? rendered.current.messages : []
    const reconcile = keepEarlier && (cached.length >= messagePageSize || (cached.length > 0 && readingPositions.current.has(id)))
    const result = await bridge.request({ action: 'thread', conversationId: id,
      reconcileSince: reconcile ? cached[0]?.createdAt : undefined,
      reconcileIds: reconcile ? cached.map(message => message.id) : undefined })
    if (epoch !== accountEpoch.current || selected.current !== id || serial !== threadSerial.current) return
    const pending = edits.current.get(id)
    const old = rendered.current.conversationId === id ? rendered.current : emptyThread(id)
    const merged = new Map<string, MessagingMessage>()
    const recalled = new Set(result.recalledIds)
    const removed = new Set(result.removedIds)
    const start = result.messages[0]
    if (keepEarlier && start) {
      for (const message of old.messages) {
        if (!removed.has(message.id) &&
          (message.createdAt < start.createdAt || (message.createdAt === start.createdAt && message.id < start.id)))
          merged.set(message.id, recalled.has(message.id) ? recalledMessagingMessage(message) : message)
      }
    }
    result.messages.forEach(message => merged.set(message.id, message))
    const draft = pending ? { ...pending, attachments: result.draft.attachments } : result.draft
    if (draft.replyTo && (removed.has(draft.replyTo) || merged.get(draft.replyTo)?.recalled)) {
      draft.replyTo = undefined
      if (pending) edits.current.set(id, draft)
    }
    applyThread({ ...result, messages: [...merged.values()], draft })
    setLoadingThread(false)
    if (removed.size) setSelectedMessages(previous => previous && new Set([...previous].filter(message => !removed.has(message))))
  }

  async function refresh(network = false) {
    const epoch = accountEpoch.current
    const serial = ++snapshotSerial.current
    try {
      const data = await bridge.request({ action: network ? 'refresh' : 'snapshot' })
      if (epoch !== accountEpoch.current || serial !== snapshotSerial.current) return
      setSnapshot(data)
      const id = selected.current
      if (!id || !isReading(id) || data.status === 'signed-out') return
      if (!data.conversations.some(item => item.id === id)) {
        closeConversation(id)
        return
      }
      await readThread(id, true)
      if (epoch === accountEpoch.current && selected.current === id && isReading(id) && doc.hasFocus() &&
          data.conversations.some(item => item.id === id && item.unread)) {
        const marked = await bridge.request({ action: 'mark-read', conversationId: id })
        if (epoch === accountEpoch.current && selected.current === id && serial === snapshotSerial.current) {
          setSnapshot(marked)
        }
      }
    } catch (error) {
      if (epoch === accountEpoch.current && serial === snapshotSerial.current && activeRef.current && network)
        tell(errorMessage(error, '暂时无法连接聊天'))
    }
  }

  useEffect(() => {
    const surfaceChanged = () => {
      const open = doc.body.dataset.workspaceSurface === 'messaging'
      activeRef.current = open
      setActive(open)
      publishThread(open ? selected.current : null)
      if (open) void refresh(true)
      else {
        if (selected.current) void flush(selected.current).catch(() => {})
        setContactQuery(null)
        setMenu(undefined); setDialog(undefined); setSelectedMessages(undefined)
      }
    }
    const changed = () => { void refresh() }
    const showRecent = () => selectView('recent')
    const openConversation = (event: Event) => {
      const { accountId, conversationId, talkId } = (event as CustomEvent<MessagingNotificationTarget>).detail
      if (!activeRef.current || (account.current && account.current !== accountId)) return
      selectView('recent')
      void select(conversationId, undefined, false, talkId)
    }
    const aiDraftReady = (event: Event) => {
      const id = (event as CustomEvent<string>).detail
      if (id !== selected.current || !activeRef.current) return
      if (edits.current.has(id)) {
        tell('输入框有正在编辑的内容，请核对当前草稿')
      } else {
        tell('AI 已写入草稿，确认后可发送')
        void refresh()
      }
    }
    const flushDraftOnFocusChange = (event: FocusEvent) => {
      if (!(event.target instanceof win.HTMLElement) || !event.target.matches('.im-composer textarea')) return
      const id = selected.current
      if (id) void flush(id).catch(() => {})
    }
    const onAccount = (event: Event) => {
      const detail = (event as CustomEvent<{ accountId?: string | null; username?: string; displayName?: string; avatar?: HTMLElement }>).detail
      const id = detail?.accountId ?? null
      const image = detail?.avatar?.querySelector('img')?.getAttribute('src') || undefined
      setAccountProfile(id ? { id, username: detail.username, displayName: detail.displayName,
        image: image?.startsWith('data:image/png;base64,') ? image : undefined } : undefined)
      if (account.current === id) return
      if (community.getSnapshot()?.conversation.accountId !== id) community.getSnapshot()?.conversation.dismiss()
      doc.dispatchEvent(new win.Event('sherlock:messaging-account-changed'))
      account.current = id
      setSearchTarget(undefined)
      accountEpoch.current++
      selected.current = null
      recalls.forget()
      restoredDraft.current = undefined
      readingPositions.current.clear()
      thumbnailSizes.current = new Map()
      publishThread(null)
      operation.current = false
      timers.current.forEach(timer => win.clearTimeout(timer))
      timers.current.clear(); edits.current.clear(); saves.current.clear()
      setBusy(false); setLoadingThread(false); setLoadingEarlier(false); setExhausted(false); setStatus('')
      setSelection(null); applyThread(emptyThread(null)); setSnapshot(initialSnapshot)
      setDialog(undefined); setMenu(undefined); setSelectedMessages(undefined); selectView('recent'); setMode('dialogue')
      setCollapsedOrganizations(new Set())
      setAssistantsCollapsed(false)
      receptionScroll.current = 0
      doc.body.removeAttribute('data-messaging-unread')
      // The navigation rail also shows recent conversations outside Chat.
      void refresh(activeRef.current)
    }
    doc.addEventListener('sherlock:workspace-surface-change', surfaceChanged)
    doc.addEventListener('sherlock:messaging-changed', changed)
    doc.addEventListener('sherlock:messaging-show-recent', showRecent)
    doc.addEventListener('sherlock:messaging-open-conversation', openConversation)
    doc.addEventListener('sherlock:messaging-ai-draft-ready', aiDraftReady)
    doc.addEventListener('focusout', flushDraftOnFocusChange)
    win.addEventListener('sherlock:account-state', onAccount)
    win.addEventListener('focus', changed)
    void bridge.request({ action: 'set-visible-thread', conversationId: null }).catch(() => {})
    win.dispatchEvent(new win.Event('sherlock:account-state-request'))
    void refresh(activeRef.current)
    return () => {
      accountEpoch.current++
      timers.current.forEach(timer => win.clearTimeout(timer))
      win.clearTimeout(statusTimer.current)
      publishThread(null)
      doc.body.removeAttribute('data-messaging-unread')
      doc.removeEventListener('sherlock:workspace-surface-change', surfaceChanged)
      doc.removeEventListener('sherlock:messaging-changed', changed)
      doc.removeEventListener('sherlock:messaging-show-recent', showRecent)
      doc.removeEventListener('sherlock:messaging-open-conversation', openConversation)
      doc.removeEventListener('sherlock:messaging-ai-draft-ready', aiDraftReady)
      doc.removeEventListener('focusout', flushDraftOnFocusChange)
      win.removeEventListener('sherlock:account-state', onAccount)
      win.removeEventListener('focus', changed)
    }
  }, [])

  useEffect(() => {
    if (!menu) return
    const onOutside = (event: PointerEvent) => {
      if (!menuBox.current?.contains(event.target as Node)) setMenu(undefined)
    }
    doc.addEventListener('pointerdown', onOutside, true)
    const node = menuBox.current
    node?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({ preventScroll: true })
    return () => doc.removeEventListener('pointerdown', onOutside, true)
  }, [doc, menu])

  async function select(id: string, messageId?: string, openingDock = false, talkId?: number) {
    setSearchTarget(messageId ? { id: messageId, conversationId: id } : undefined)
    if (messageId) setSelectedMessages(undefined)
    const epoch = accountEpoch.current
    const alreadySelected = selected.current === id
    const reading = readingPositions.current.get(id)
    setMode('dialogue')
    if (id === announcementsKey) {
      // A system feed has no writable thread. Keep the previous draft, but
      // never send the synthetic row id to message, draft or assistant APIs.
      if (selected.current) void flush(selected.current).catch(() => {})
      selected.current = null
      historyRevision.current++
      threadSerial.current++
      publishThread(null)
      setSelection(id); setMenu(undefined); setDialog(undefined); setSelectedMessages(undefined)
      setLoadingThread(false); setLoadingEarlier(false); setExhausted(false)
      applyThread(emptyThread(null))
      setAnnouncementTarget({ id: Number.isSafeInteger(talkId) ? talkId : undefined })
      return
    }
    if (!alreadySelected) {
      if (selected.current) void flush(selected.current).catch(() => {})
      historyRevision.current++
      selected.current = id
      publishThread(activeRef.current ? id : null)
      setSelection(id); setMenu(undefined); setSelectedMessages(undefined)
      setLoadingThread(!reading); setExhausted(false); setLoadingEarlier(false)
      const local = edits.current.get(id)
      applyThread({ ...emptyThread(id), ...(local ? { draft: local } : {}),
        ...(reading ? { messages: reading.messages, joinNotice: reading.joinNotice, joinNotices: reading.joinNotices } : {}) })
    }
    try {
      await readThread(id, alreadySelected || !!reading)
      // Explicitly opening the conversation counts as reading even while the
      // receiving window is still taking focus from a desktop notification.
      if (epoch === accountEpoch.current && selected.current === id && activeRef.current) {
        const next = await bridge.request({ action: 'mark-read', conversationId: id })
        if (epoch === accountEpoch.current && selected.current === id) {
          setSnapshot(next)
        }
      }
    } catch (error) {
      if (epoch === accountEpoch.current && selected.current === id) {
        setLoadingThread(false)
        if (openingDock) throw error
        tell(errorMessage(error, '暂时无法打开此会话'))
      }
    }
  }

  async function viewGroupResult(message: MessagingMessage, privateChatId?: string) {
    if (!accountId) return
    const epoch = accountEpoch.current
    const conversation = selected.current
    try {
      const result = await bridge.request({ action: 'view-group-result', accountId, messageId: message.id })
      if (epoch !== accountEpoch.current || conversation !== selected.current) return
      if (result) setDialog({ type: 'group-private-result', message: result, privateChatId })
      else if (privateChatId) await select(privateChatId)
      else tell('这条私聊结果已不可用。')
    } catch (error) {
      if (epoch === accountEpoch.current && conversation === selected.current) tell(errorMessage(error, '暂时无法查看结果。'))
    }
  }

  async function run<T>(work: () => Promise<T>, fallback: string): Promise<T | undefined> {
    const epoch = accountEpoch.current
    try {
      const result = await work()
      return epoch === accountEpoch.current ? result : undefined
    } catch (error) {
      if (epoch === accountEpoch.current) tell(errorMessage(error, fallback))
      return undefined
    }
  }

  function selectView(next: typeof view) {
    setView(next)
    if (next !== 'contacts') setContactQuery(null)
  }

  async function createDirect(userId: string) {
    const created = await run(() => bridge.request({ action: 'create-direct', userId }), '暂时无法打开会话')
    if (created) { setDialog(undefined); selectView('recent'); await select(created.id) }
  }
  function requestAssistant(accountId: string, ownerId: string) {
    return bridge.request({ action: 'open-contact-assistant', accountId, ownerId })
  }
  async function openContactAssistant(ownerId: string) {
    const accountId = snapshot.accountId
    if (!accountId) return
    const created = await run(() => requestAssistant(accountId, ownerId), '暂时无法打开对方的主智能体')
    if (created && activeRef.current) { selectView('recent'); await select(created.id) }
  }
  async function createGroup(title: string, userIds: string[], assistantIds: string[]) {
    const epoch = accountEpoch.current
    const created = await bridge.request({ action: 'create-group', title, userIds, ...(assistantIds.length && { assistantIds }) })
    if (epoch !== accountEpoch.current || !activeRef.current) return
    setDialog(undefined); selectView('recent')
    await select(created.id)
  }

  async function manageGroup(conversationId: string, change: MessagingGroupChange) {
    const epoch = accountEpoch.current
    await bridge.request({ action: 'manage-group', conversationId, change })
    if (epoch !== accountEpoch.current || !activeRef.current || selected.current !== conversationId) return
    await refresh()
    if (epoch === accountEpoch.current && change.operation === 'leave') tell('已退出群组')
  }

  async function earlier(targetId?: string): Promise<boolean> {
    const id = selected.current
    if (!id || !rendered.current.messages.length) return false
    if (targetId && rendered.current.messages.some(message => message.id === targetId)) return true
    const revision = historyRevision.current
    if (earlierOperation.current?.revision === revision) return false
    if (exhausted) {
      if (targetId) tell('这条引用消息已不在本机记录中。')
      return false
    }
    const epoch = accountEpoch.current
    const operation = { revision }
    const currentHistory = () => selected.current === id && historyRevision.current === revision && accountEpoch.current === epoch
    earlierOperation.current = operation
    setLoadingEarlier(true)
    try {
      const missingQuote = () => tell(rendered.current.groupHistorySyncIncomplete
        ? '群聊历史仍在同步，请稍后再查看这条引用。' : '这条引用消息已不在本机记录中。')
      if (targetId) {
        const { exists } = await bridge.request({ action: 'has-message', conversationId: id, messageId: targetId })
        if (!currentHistory()) return false
        if (!exists) {
          missingQuote()
          return false
        }
      }
      do {
        const first = rendered.current.messages[0]
        if (!first) break
        const result = await bridge.request({ action: 'thread', conversationId: id,
          before: { createdAt: first.createdAt, id: first.id } })
        if (!currentHistory()) return false
        const current = rendered.current
        const present = new Set(current.messages.map(message => message.id))
        const older = result.messages.filter(message => !present.has(message.id))
        if (older.length) applyThread({ ...current, messages: [...older, ...current.messages] })
        const reachedStart = result.messages.length < messagePageSize
        if (reachedStart && !result.groupHistorySyncIncomplete) setExhausted(true)
        if (targetId && rendered.current.messages.some(message => message.id === targetId)) return true
        if (reachedStart || !older.length) break
      } while (targetId)
      if (targetId) missingQuote()
    } catch (error) {
      if (currentHistory()) tell(errorMessage(error, targetId ? '暂时无法定位引用消息' : '暂时无法查看更早的消息'))
    } finally {
      if (earlierOperation.current === operation) {
        earlierOperation.current = undefined
        if (currentHistory()) setLoadingEarlier(false)
      }
    }
    return false
  }

  async function draftWork(work: (id: string) => Promise<MessagingDraft>, fallback: string): Promise<boolean> {
    const id = selected.current
    if (!id || operation.current) return false
    const epoch = accountEpoch.current
    operation.current = true; setBusy(true)
    try {
      await flush(id)
      if (epoch !== accountEpoch.current) return false
      const result = await work(id)
      if (epoch === accountEpoch.current && selected.current === id)
        applyThread({ ...rendered.current, draft: result })
      return epoch === accountEpoch.current
    } catch (error) {
      if (epoch === accountEpoch.current) tell(errorMessage(error, fallback))
      return false
    } finally {
      if (epoch === accountEpoch.current) { operation.current = false; setBusy(false) }
    }
  }

  async function send() {
    const id = selected.current
    const { draft } = rendered.current
    if (!id || draft.conversationId !== id || operation.current || (!draft.text.trim() && !draft.attachments.length)) return
    const epoch = accountEpoch.current
    operation.current = true; setBusy(true)
    try {
      await flush(id)
      if (epoch !== accountEpoch.current) return
      await bridge.request({ action: 'send', conversationId: id, text: draft.text, replyTo: draft.replyTo,
        mentions: draft.mentions, attachmentIds: draft.attachments.map(attachment => attachment.id) })
      if (epoch !== accountEpoch.current) return
      if (selected.current === id) applyThread({ ...rendered.current, draft: emptyDraft(id) })
      await refresh()
    } catch (error) {
      if (epoch === accountEpoch.current) tell(errorMessage(error, '消息未能发送，草稿已保留'))
    } finally {
      if (epoch === accountEpoch.current) { operation.current = false; setBusy(false) }
    }
  }

  async function sendSticker(conversationId: string, accountId: string, image: MessagingStickerImage) {
    if (selected.current !== conversationId || operation.current) return
    if (await run(() => bridge.request({ action: 'send-sticker', conversationId, accountId, image }), '暂时无法发送表情')) await refresh()
  }

  async function revealAttachment(attachment: MessagingAttachment) {
    const result = await run(() => bridge.request({ action: 'reveal-attachment', attachmentId: attachment.id }), '暂时无法打开文件所在文件夹')
    if (result) setDialog(current => current?.type === 'reveal' ? undefined : current)
  }

  async function copyAttachmentImage(attachment: MessagingAttachment) {
    const epoch = accountEpoch.current
    const copied = await run(async () => {
      const png = (attachment.mime.toLowerCase() === 'image/png'
        ? load(attachment.id).then(({ bytes }) => {
          if (!bytes) throw Error('暂时无法读取图片')
          return new Blob([new Uint8Array(bytes)], { type: 'image/png' })
        })
        : draftImagePng(attachment, load, doc).then(canvasPng)).then(blob => {
        if (epoch !== accountEpoch.current) throw Error('登录账号已切换')
        return blob
      })
      // Start the clipboard operation during the click even when the image needs downloading.
      void png.catch(() => {})
      await win.navigator.clipboard.write([new ClipboardItem({ 'image/png': png })])
      return true
    }, '无法复制图片')
    if (copied) {
      if (dialog?.type === 'copy-image') setDialog(current => current === dialog ? undefined : current)
      tell('已复制图片')
    }
  }

  function perform(message: MessagingMessage, action: MessageAction, attachmentId?: string) {
    setMenu(undefined)
    if (!canCompose && (action === 'reply' || action === 'retry')) return
    if (action === 'reply') {
      updateDraft({ replyTo: message.id })
      chatScope.current?.querySelector('textarea')?.focus()
    } else if (action === 'copy') {
      void run(async () => { await bridge.copyText(messageText(message)); tell('已复制文字') }, '无法写入剪贴板')
    } else if (action === 'retry') {
      void run(async () => { await bridge.request({ action: 'retry', messageId: message.id }); await refresh() }, '重试失败')
    } else if (action === 'recall') {
      const epoch = accountEpoch.current
      const original = recallText(message, snapshot.accountId)
      void run(async () => {
        const result = await bridge.request({ action: 'recall-message', messageId: message.id })
        if (epoch !== accountEpoch.current) return
        if (original && result.accountId === original.senderId) recalls.remember(original)
        await refresh()
      }, '暂时无法撤回消息')
    } else if (action === 'reveal' || action === 'copy-image') {
      const { images, files } = messageAttachments(message, attachmentId)
      const choices = action === 'copy-image' ? images : files
      if (choices.length === 1) void (action === 'copy-image' ? copyAttachmentImage : revealAttachment)(choices[0]!)
      else if (choices.length > 1) setDialog({ type: action, files: choices })
    } else if (action === 'select') {
      setSelectedMessages(new Set([message.id]))
    } else if (action === 'remove') {
      setDialog({ type: 'remove-messages', conversationId: message.conversationId, messageIds: [message.id], batch: false })
    } else {
      setDialog({ type: 'forward', message })
    }
  }

  async function deleteLocal(target: DeleteTarget) {
    const epoch = accountEpoch.current
    const accountId = snapshot.accountId
    if (!accountId) throw Error('请先登录 EWork。')
    const removingConversation = target.type !== 'remove-messages'
    const id = 'conversation' in target ? target.conversation.id : target.conversationId
    await flush(id).catch(() => {})
    if (epoch !== accountEpoch.current) return
    const result = target.type === 'remove-assistant'
      ? await bridge.request({ action: 'remove-assistant', accountId, assistantId: id })
      : target.type === 'remove-conversation' ? await bridge.request({ action: 'remove-conversation', accountId, conversationId: id })
        : await bridge.request({ action: 'remove-messages', accountId, conversationId: id, messageIds: target.messageIds })
    if (epoch !== accountEpoch.current) return
    snapshotSerial.current++
    setSnapshot(result)
    if (removingConversation) {
      edits.current.delete(id)
      closeConversation(id)
    } else if (target.type === 'remove-messages') {
      recalls.forget(id, target.messageIds)
    }
    if (target.type === 'remove-messages' && selected.current === id) {
      threadSerial.current++
      historyRevision.current++
      setLoadingEarlier(false); setExhausted(false); setSelectedMessages(undefined)
      const removed = new Set(target.messageIds)
      const { draft, messages } = rendered.current
      const pending = edits.current.get(id)
      if (pending?.replyTo && removed.has(pending.replyTo)) edits.current.set(id, { ...pending, replyTo: undefined })
      applyThread({ ...rendered.current, messages: messages.filter(entry => !removed.has(entry.id)),
        draft: draft.replyTo && removed.has(draft.replyTo) ? { ...draft, replyTo: undefined } : draft })
    }
    setDialog(undefined)
    tell(target.type === 'remove-assistant' ? '已删除智能体' : target.type === 'remove-conversation'
      ? '已删除会话' : target.batch ? `已删除 ${target.messageIds.length} 条消息` : '已删除消息')
    await refresh()
  }

  function toggleMessage(id: string) {
    setSelectedMessages(previous => {
      if (!previous) return previous
      const next = new Set(previous)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function endMessageSelection() {
    setSelectedMessages(undefined)
    chatScope.current?.querySelector<HTMLElement>('.im-messages-scroller')?.focus({ preventScroll: true })
  }
  async function forward(target: ForwardTarget, destination: { direct: boolean; id: string }, mode: ForwardMode) {
    const epoch = accountEpoch.current
    const accountId = snapshot.accountId
    if (!accountId) throw Error('请先登录 EWork。')
    const conversationId = destination.direct
      ? (await bridge.request({ action: 'create-direct', userId: destination.id })).id
      : destination.id
    if (epoch !== accountEpoch.current) return
    if (target.type === 'forward-many') {
      await bridge.request({ action: mode === 'separate' ? 'forward-each' : 'forward-many', accountId, conversationId,
        sourceConversationId: target.sourceConversationId, messageIds: target.messages.map(message => message.id) })
    } else {
      await bridge.request({ action: 'forward', conversationId, messageId: target.message.id })
    }
    if (epoch !== accountEpoch.current) return
    setDialog(current => current === target ? undefined : current)
    if (target.type === 'forward-many' && selected.current === target.sourceConversationId) endMessageSelection()
    tell(conversationId === messagingConversationId('direct', accountId) ? '已发送给自己' : '已加入发送队列')
    await refresh()
  }

  const directory = snapshot.directory
  const contacts = directory?.contacts ?? []
  const externalContacts = directory?.externalContacts ?? []
  const directContacts = messagingDirectContacts(directory)
  const contactAssistants = useMemo(() => new Map(directory?.contactAssistants?.map(item => [item.ownerId, item])), [directory])
  const { contactChats } = sections
  const assistants = useMemo(() => new Map<string, AthenaIdentity>([
    [MESSAGING_ATHENA, snapshot.assistant ?? DEFAULT_ATHENA_PROFILE],
    ...(snapshot.subAssistants ?? []).map(item => [item.id, item] as const)
  ]), [snapshot.assistant, snapshot.subAssistants])
  const namesById = useMemo(() => {
    const people = directory ? [directory.self, ...messagingDirectContacts(directory),
      ...directory.rooms.flatMap(room => room.externalMembers ?? [])] : []
    const names = new Map([...people.map(person => [person.id, person.name] as const), ...[...assistants].map(([id, identity]) => [id, identity.name] as const)])
    for (const room of directory?.rooms ?? []) {
      const scope = messagingConversationId('group', room.id) + '/'
      for (const seat of room.assistants ?? []) names.set(scope + seat.id, seat.name)
      // The primary name already includes its owner's display name.
      const chat = room.contactAssistant
      if (chat) names.set(scope + chat.id, chat.name)
    }
    return names
  }, [directory, assistants])
  const displayedMessages = useMemo(() => thread.messages.map(message => {
    const name = namesById.get(message.conversationId + '/' + message.senderId) ?? namesById.get(message.senderId)
    return name && name !== message.senderName ? { ...message, senderName: name } : message
  }), [namesById, thread.messages])
  const selectedRows = selectedMessages ? displayedMessages.filter(message => selectedMessages.has(message.id)) : []
  const forwardDisabled = selectedRows.length < 2 ? '请至少选择两条消息' :
    selectedRows.length > MESSAGING_FORWARD_LIMIT ? `一次最多转发 ${MESSAGING_FORWARD_LIMIT} 条消息` :
      selectedRows.some(message => message.groupPrivateResult) ? '请在私聊结果上预览并分享' :
        selectedRows.some(message => message.status !== 'sent' || message.recalled) ? '只能转发已发送且未撤回的消息' : undefined
  const externalIds = new Set(externalContacts.map(person => person.id))
  const searchTerm = contactQuery?.trim().toLowerCase() ?? ''
  const matchesSearch = (person: { name: string }) => person.name.toLowerCase().includes(searchTerm)
  const accountId = snapshot.accountId
  const contactAvatarRevisions = useMemo(() => {
    const revisions = new Map<string, string>()
    for (const person of [...messagingDirectContacts(directory), ...(directory?.personalContacts ?? []),
      ...(directory?.rooms.flatMap(room => room.externalMembers ?? []) ?? [])]) {
      if (person.avatarRevision) revisions.set(person.id, person.avatarRevision)
    }
    return revisions
  }, [directory])
  const loadContactAvatar = useMemo(() => {
    const requests = new Map<string, Promise<string | undefined>>()
    return (personId: string, revision: string) => {
      const key = personId + '/' + revision
      const started = requests.get(key)
      if (started) return started
      const request = accountId ? bridge.request({ action: 'contact-avatar', accountId, personId, revision })
        .then(({ image }) => image) : Promise.resolve(undefined)
      requests.set(key, request)
      if (requests.size > 128) {
        const oldest = requests.keys().next().value
        if (oldest) requests.delete(oldest)
      }
      void request.then(image => { if (!image && requests.get(key) === request) requests.delete(key) },
        () => { if (requests.get(key) === request) requests.delete(key) })
      return request
    }
  }, [accountId, bridge])
  const selfId = accountId ? messagingConversationId('direct', accountId) : null
  const selfAvatar = { accountId, conversationId: selfId, image: accountProfile?.id === accountId ? accountProfile.image : undefined }
  const self = snapshot.accountId ? { id: snapshot.accountId, name: directory?.self.name ||
    (accountProfile?.id === snapshot.accountId ? accountProfile.displayName : '') || '我' } : undefined
  const showSelfContact = self && (matchesSearch(self) || '自己'.includes(searchTerm))
  const personalContacts = directory?.personalContacts ?? []
  const addedIds = new Set([...snapshot.addedContactIds, ...externalContacts.filter(person => person.added).map(person => person.id),
    ...personalContacts.map(person => person.id)])
  const directIds = new Set(directContacts.map(person => person.id))
  const addedContacts = [...directContacts, ...personalContacts.filter(person => !directIds.has(person.id))]
    .filter(person => addedIds.has(person.id) && matchesSearch(person))
  const organizationContacts = contacts.filter(person => !addedIds.has(person.id) && matchesSearch(person))
  const organizations = messagingOrganizations(directory)
  const byOrganization = new Map(organizations.map(organization => [organization.id, [] as MessagingPerson[]]))
  const ungroupedContacts: MessagingPerson[] = []
  for (const contact of organizationContacts) {
    const memberships = messagingContactOrganizations(contact, organizations)
    if (!memberships.length) ungroupedContacts.push(contact)
    for (const membership of memberships) byOrganization.get(membership.id)?.push(contact)
  }
  const groupContacts = messagingGroupContacts(directory)
  const current = snapshot.conversations.find(item => item.id === selection)
  const reactionApi = useMemo(() => {
    const id = current?.id
    if (!accountId || !id) return undefined
    return {
      list: (messageIds: string[]) => bridge.request({ action: 'list-reactions', accountId, conversationId: id, messageIds }),
      set: (messageId: string, emoji: string, active: boolean) =>
        bridge.request({ action: 'set-reaction', accountId, conversationId: id, messageId, emoji, active })
    }
  }, [accountId, bridge, current?.id])
  const viewingAnnouncements = selection === announcementsKey && !!snapshot.talks?.length
  useEffect(() => {
    if (selection === announcementsKey && !snapshot.talks?.length) setSelection(null)
  }, [selection, snapshot.talks])
  async function readAnnouncements(items: TalkReceipt[]) {
    if (!accountId || !activeRef.current) return
    const epoch = accountEpoch.current
    try {
      await bridge.request({ action: 'read-talks', accountId, items })
      if (epoch === accountEpoch.current) await refresh()
    } catch {
      if (epoch === accountEpoch.current) tell('公告已读状态未能同步')
    }
  }
  const conversationTitle = viewingAnnouncements ? '公告' : current?.id === selfId ? self?.name ?? current.title : current?.title ?? '聊天'
  const contactChat = current && contactChats.get(current.id)
  // Resolve the same contact-assistant room used by the IM contact shortcut.
  // A delayed reply from a previous click must not replace another visitor.
  useEffect(() => {
    setOpened(undefined)
    if (!visit) return
    const epoch = accountEpoch.current
    const opening = visit
    const { accountId, peer } = opening
    let cancelled = false
    const valid = () => !cancelled && !activeRef.current && epoch === accountEpoch.current &&
      community.getSnapshot()?.conversation === visit
    async function open() {
      const { id } = await requestAssistant(accountId, peer.id)
      if (!valid()) return
      const data = await bridge.request({ action: 'snapshot' })
      if (!valid()) return
      const room = data.directory?.rooms.find(item => messagingConversationId('group', item.id) === id)
      const chat = room?.contactAssistant
      if (data.accountId !== accountId || !data.conversations.some(item => item.id === id) ||
          chat?.ownerId !== peer.id || (chat.requesterId && chat.requesterId !== accountId))
        throw Error('对方的数字分身暂不可聊天。')
      setSnapshot(data)
      selectView('recent')
      await select(id, undefined, true)
      if (valid()) setOpened({ visit: opening, id })
    }
    void open().catch(error => {
      if (valid()) setOpened({ visit, error: errorMessage(error, '暂时无法打开对话') })
    })
    return () => { cancelled = true }
  }, [visit, retry, community])
  const resolved = visit && opened?.visit === visit ? opened : undefined
  const inDock = !!(visit && resolved?.id && accountId === visit.accountId && current?.id === resolved.id &&
    thread.conversationId === current.id && contactChat?.ownerId === visit.peer.id &&
    (!contactChat.requesterId || contactChat.requesterId === accountId))
  const readingDock = inDock && dock?.visible ? resolved?.id : undefined
  useLayoutEffect(() => {
    visibleDock.current = readingDock
    if (!readingDock) return
    publishThread(readingDock)
    void refresh()
    visit?.target.querySelector<HTMLTextAreaElement>('.im-composer textarea')?.focus({ preventScroll: true })
    return () => {
      visibleDock.current = undefined
      if (!activeRef.current) publishThread(null)
      void flush(readingDock).catch(() => {})
      setDialog(undefined); setMenu(undefined); setSelectedMessages(undefined)
    }
  }, [readingDock, visit])
  const participatingOwner = contactChat?.requesterId && contactChat.ownerId === snapshot.accountId
  useLayoutEffect(() => {
    if (participatingOwner) setView('reception')
  }, [participatingOwner, selection])
  useLayoutEffect(() => {
    if (view === 'reception' && !sections.reception.length) setView('recent')
  }, [view, sections.reception.length])
  const legacyContactOwner = directory?.contactParticipation && contactChat && !contactChat.requesterId && contactChat.ownerId
  const groupRoom = current?.kind === 'group' && !contactChat
    ? directory?.rooms.find(room => messagingConversationId('group', room.id) === current.id) : undefined
  const people = groupRoom ? [
    ...contacts.filter(person => groupRoom.memberIds.includes(person.id)),
    ...(groupRoom.externalMembers ?? []),
    ...messagingRoomAssistantPeople(groupRoom)
  ] : []
  const allPeople = directory ? [directory.self, ...(groupRoom ? people : directContacts)] : []
  const groupExternalIds = new Set([...externalIds, ...(groupRoom?.externalMembers ?? []).map(person => person.id)])
  const athena = snapshot.conversations.find(item => item.id === MESSAGING_ATHENA)
  const myAssistants: MessagingPerson[] = athena ? [...assistants].map(([id, identity]) =>
    ({ id, name: identity.name, assistantCharacter: identity.character,
      ...(id === MESSAGING_ATHENA && { assistantOwnerId: accountId ?? undefined, appearance: identity.appearance }) })) : []
  const assistantsExpanded = !!searchTerm || !assistantsCollapsed
  const assistantContacts = [...assistants].filter(([id, identity]) => {
    if (id === MESSAGING_ATHENA && !athena) return false
    const role = athenaCharacter(identity.character)
    return !searchTerm || [identity.name, role?.name, role?.englishName].some(name => name?.toLowerCase().includes(searchTerm))
  })
  const assistant = current && assistants.get(current.id)
  const recent = sections.ordinary
  const quickConversations = quickRows.length ? new Map(snapshot.conversations.map(item => [item.id, item])) : null
  const messageMenu = menu && (menu.kind === 'context' || menu.kind === 'more') ? menu : undefined
  const chosenMessage = messageMenu && thread.messages.find(message => message.id === messageMenu.id)
  const chosenConversation = menu && !messageMenu ? snapshot.conversations.find(item => item.id === menu.id) : undefined
  const deletingAssistant = menu?.kind === 'assistant-contact'
  const settings = dialog?.type === 'assistant-settings' ? dialog : dialog?.type === 'remove-assistant' ? dialog.settings : undefined
  const settingsAssistant = settings?.assistantId && settings.assistantId !== MESSAGING_ATHENA
    ? snapshot.conversations.find(item => item.id === settings.assistantId) : undefined
  const signedIn = snapshot.status !== 'signed-out'
  const permitted = signedIn && snapshot.status !== 'organization-required'
  const organizationTitle = athena ? `选择 ${athena.title} 开始对话` : '加入组织后开始沟通'
  const showWelcome = !current && permitted && snapshot.status !== 'connecting'
  const canCompose = assistant || current?.id === selfId ? !!snapshot.accountId : permitted &&
    (contactChat ? !contactChat.unavailable : current?.kind === 'group' ? !!groupRoom :
      snapshot.status !== 'online' || directContacts.some(person => messagingConversationId('direct', person.id) === current?.id))

  useEffect(() => {
    if (dialog?.type === 'group-details' && (!groupRoom || current?.id !== dialog.conversationId)) setDialog(undefined)
  }, [current?.id, dialog, groupRoom])
  useLayoutEffect(() => {
    const draft = restoredDraft.current
    if (!draft) return
    restoredDraft.current = undefined
    if (!isReading(draft.conversationId) || draft !== thread.draft || selected.current !== draft.conversationId) return
    const field = chatScope.current?.querySelector<HTMLTextAreaElement>('.im-composer textarea')
    if (!field || field.value !== draft.text) return
    field.focus({ preventScroll: true })
    field.setSelectionRange(draft.text.length, draft.text.length)
    field.scrollTop = field.scrollHeight
  }, [thread.draft])

  function editAgain(message: MessagingMessage) {
    const entry = recalls.find(message)
    const id = message.conversationId
    if (!entry || !isReading(id) || !canCompose || operation.current || selected.current !== id ||
        rendered.current.conversationId !== id || !rendered.current.messages.some(row => row.id === message.id && row.recalled)) return
    try {
      const { draft, messages } = rendered.current
      updateDraft(restoreText(entry, draft, people, messages))
      restoredDraft.current = rendered.current.draft
      recalls.forget(id, [message.id])
    } catch (error) {
      tell(errorMessage(error, '暂时无法恢复原文'))
    }
  }

  const canLoadEarlier = !exhausted && thread.messages.length >= messagePageSize
  const addFiles = (files: File[]) => draftWork(async id => {
    const rest = MESSAGING_ATTACHMENT_COUNT - rendered.current.draft.attachments.length
    const staged = files.filter(item => item.size <= MESSAGING_ATTACHMENT_LIMIT).slice(0, rest)
    if (!staged.length) throw new Error('添加失败，单个附件最大 20 MB')
    const entries = staged.map(item => ({ file: item, path: bridge.filePath(item) }))
    const paths = entries.flatMap(entry => entry.path ? [entry.path] : [])
    let updated = paths.length ? await bridge.request({ action: 'attach-files', conversationId: id, paths }) : undefined
    const data = await Promise.all(entries.filter(entry => !entry.path).map(async ({ file }) =>
      ({ name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) })))
    if (data.length) updated = await bridge.request({ action: 'attach-data', conversationId: id, files: data })
    if (staged.length < files.length) tell('部分附件超过数量或大小限制')
    return updated ?? rendered.current.draft
  }, '添加附件失败')
  const dropScope = active && mode === 'dialogue' && canCompose && !contactChat && !busy && !selectedMessages && !dialog &&
    thread.draft.attachments.length < MESSAGING_ATTACHMENT_COUNT ? current?.id : undefined
  const showDrop = !!dropScope && dropConversation === dropScope

  useEffect(() => {
    if (!dropConversation) return
    const clearDrop = () => setDropConversation(undefined)
    if (dropConversation !== dropScope) { clearDrop(); return }
    doc.addEventListener('dragend', clearDrop)
    win.addEventListener('blur', clearDrop)
    return () => {
      doc.removeEventListener('dragend', clearDrop)
      win.removeEventListener('blur', clearDrop)
    }
  }, [doc, win, dropConversation, dropScope])

  function overConversation(event: React.DragEvent<HTMLDivElement>) {
    const transfer = event.dataTransfer
    if (!transfer.types.includes('Files') && !transfer.types.includes(KNOWLEDGE_FILE_DRAG_TYPE)) return
    event.preventDefault()
    event.stopPropagation()
    transfer.dropEffect = dropScope ? 'copy' : 'none'
    setDropConversation(dropScope)
  }

  function dropInConversation(event: React.DragEvent<HTMLDivElement>) {
    const transfer = event.dataTransfer
    const knowledge = transfer.types.includes(KNOWLEDGE_FILE_DRAG_TYPE)
    if (!knowledge && !transfer.types.includes('Files')) return
    event.preventDefault()
    event.stopPropagation()
    setDropConversation(undefined)
    if (!dropScope) return
    if (knowledge) {
      const file = readKnowledgeDrag(transfer)
      if (file) void draftWork(conversationId => bridge.request({ action: 'attach-knowledge-file', conversationId,
        fileId: file.id }), '暂时无法添加知识库附件')
      else tell('无法读取拖入的知识库文件')
    } else if (transfer.files.length) void addFiles(Array.from(transfer.files))
  }

  const saveAttachment = (attachment: MessagingAttachment) => void run(async () => {
    const result = await bridge.request({ action: 'save-attachment', attachmentId: attachment.id })
    return result.ok
  }, '暂时无法保存该文件').then(saved => { if (saved) tell('附件已保存') })
  const showMenu = (message: MessagingMessage, event: React.MouseEvent<HTMLElement>, attachmentId?: string) => {
    const kind = event.type === 'contextmenu' ? 'context' : 'more'
    const anchor = event.currentTarget.getBoundingClientRect()
    const width = 184
    const height = messageActions(message, kind, canCompose, snapshot.accountId, attachmentId).length * 34 + 12
    const pointer = kind === 'context' && (event.clientX !== 0 || event.clientY !== 0)
    const x = pointer ? event.clientX : anchor.right - width
    const y = pointer ? event.clientY
      : anchor.bottom + height + 12 <= win.innerHeight ? anchor.bottom + 4 : anchor.top - height - 4
    setMenu({ id: message.id, kind, attachmentId, trigger: kind === 'more' ? event.currentTarget : undefined,
      x: Math.max(8, Math.min(x, win.innerWidth - width - 8)),
      y: Math.max(8, Math.min(y, win.innerHeight - height - 8)) })
  }

  function showConversationMenu(id: string, kind: ConversationMenu, trigger: HTMLElement, point?: { x: number; y: number }) {
    const anchor = trigger.getBoundingClientRect()
    setMenu({ id, kind, trigger,
      x: Math.max(8, Math.min(point?.x ?? anchor.left, win.innerWidth - 192)),
      y: Math.max(8, Math.min(point?.y ?? anchor.bottom, win.innerHeight - 56)) })
  }

  function conversationMenuProps(id: string, kind: ConversationMenu = 'conversation'): React.ButtonHTMLAttributes<HTMLButtonElement> {
    if (kind === 'assistant-contact' && id === MESSAGING_ATHENA) return {}
    return {
      'aria-haspopup': 'menu',
      'aria-expanded': menu?.kind === kind && menu.id === id,
      onContextMenu: event => {
        event.preventDefault()
        showConversationMenu(id, kind, event.currentTarget, event.clientX || event.clientY ? { x: event.clientX, y: event.clientY } : undefined)
      },
      onKeyDown: event => {
        if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return
        event.preventDefault()
        showConversationMenu(id, kind, event.currentTarget)
      }
    }
  }

  function navigateReception(enter: boolean) {
    const scroll = sidebar.parentElement
    if (scroll && enter) receptionScroll.current = scroll.scrollTop
    selectView(enter ? 'reception' : 'recent')
    win.requestAnimationFrame(() => {
      if (scroll) scroll.scrollTop = enter ? 0 : receptionScroll.current
      const button = enter ? receptionBack.current : receptionEntry.current
      button?.focus({ preventScroll: true })
    })
  }

  const receptionContent = sections.reception[0] && <SessionRowContent conversation={sections.reception[0]}
    receptionUnread={sections.unread} namesById={namesById} selfAvatar={selfAvatar} />
  const backContent = <span className="im-reception-back"><MessagingIcon name="right" />智能体接待
    <span>{sections.reception.length}</span></span>
  function directAssistantShortcut(item: MessagingConversation) {
    if (!accountId || item.kind !== 'direct' || !item.id.startsWith('direct:') || item.readOnly) return null
    const ownerId = item.id.slice('direct:'.length)
    const mine = ownerId === accountId
    const identity = mine ? athena && assistants.get(MESSAGING_ATHENA)
      : directory?.organization && contactAssistants.get(ownerId)
    if (!identity) return null
    return <ContactAssistantButton identity={identity} contactName={namesById.get(ownerId) ?? item.title}
      open={() => {
        if (mine) { selectView('recent'); void select(MESSAGING_ATHENA) }
        else void openContactAssistant(ownerId)
      }} />
  }

  const sessionRow = (item: MessagingConversation) =>
    <button key={item.id} type="button" className="im-session" aria-current={item.id === selection ? 'true' : undefined}
      title={item.title} aria-label={item.unread ? `${item.title}，${item.unread} 条未读` : item.title} onClick={() => void select(item.id)}
      {...conversationMenuProps(item.id)}>
      <SessionRowContent conversation={item} namesById={namesById} selfAvatar={selfAvatar}
        assistant={assistants.get(item.id)} contactAssistant={contactChats.get(item.id)} />
    </button>

  function showThread(layout: React.ReactNode) {
    if (!visit) return layout
    const { peer, target, dismiss } = visit
    const identity = inDock && contactChat ? contactChat : peer
    const error = resolved?.error || (resolved?.id && !inDock ? '对方的数字分身暂不可聊天。' : '')
    return createPortal(<>
      <header className="im-community-heading">
        <Avatar name={identity.name} athena character={identity.character} assistantOwnerId={peer.id} appearance={identity.appearance} />
        <strong title={identity.name}>{identity.name}</strong>
        <IconButton icon="close" label="关闭对话" onClick={dismiss} />
      </header>
      {inDock ? layout : <div className="im-community-status" role="status">
        {error || '正在打开对话…'}
        {error && <button type="button" className="im-secondary" onClick={() => setRetry(n => n + 1)}>重试</button>}
      </div>}
    </>, target)
  }
  return <ContactAvatars.Provider value={accountId ? { accountId, revisions: contactAvatarRevisions, load: loadContactAvatar } : null}>
    {quickRows.map(({ host, key }) => {
      if (key === announcementsKey) return createPortal(<AnnouncementRow talks={snapshot.talks ?? []} />, host, key)
      if (key === receptionKey) return createPortal(receptionContent, host, key)
      if (key === receptionBackKey) return createPortal(backContent, host, key)
      const item = quickConversations?.get(key)
      return item && createPortal(<SessionRowContent conversation={item} namesById={namesById} selfAvatar={selfAvatar}
        assistant={assistants.get(item.id)} contactAssistant={contactChats.get(item.id)} />, host, key)
    })}
    {createPortal(active && <div className="im-sidebar" aria-label="聊天会话和联系人">
      {view === 'reception' ? <>
        <button type="button" className="im-reception-return" ref={receptionBack} aria-label="返回最近会话" title="返回最近会话"
          onClick={() => navigateReception(false)}>{backContent}</button>
        <div className="im-recent im-reception-rows" aria-label="智能体接待">{sections.reception.map(sessionRow)}</div>
      </> : <>
      <div className="im-sidebar-heading">
        <div className="im-sidebar-tabs" role="tablist" aria-label="聊天侧边栏" onKeyDown={event => {
          if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
            event.preventDefault()
            const next = view === 'recent' ? 'contacts' : 'recent'
            selectView(next)
            event.currentTarget.querySelectorAll<HTMLButtonElement>('[role=tab]')[next === 'recent' ? 0 : 1]?.focus()
          }
        }}>
          <button type="button" role="tab" aria-selected={view === 'recent'} tabIndex={view === 'recent' ? 0 : -1}
            aria-label={view === 'contacts' && snapshot.unread > 0 ? `最近会话，${snapshot.unread} 条未读消息` : undefined}
            onClick={() => selectView('recent')}>
            最近会话{view === 'contacts' && snapshot.unread > 0 && <span className="im-recent-unread" aria-hidden="true" />}
          </button>
          <button type="button" role="tab" aria-selected={view === 'contacts'} tabIndex={view === 'contacts' ? 0 : -1} onClick={() => selectView('contacts')}>联系人</button>
        </div>
        <div className="im-sidebar-actions">
          {view === 'recent' && <IconButton icon="search"
            label={doc.documentElement.dataset.odysseyLocale === 'en' ? 'Search chat history' : '搜索聊天记录'}
            disabled={!accountId} onClick={searchHistory} />}
          {view === 'contacts' && <IconButton icon="search" label="搜索联系人" id={`${contactSearchId}-toggle`}
            aria-controls={contactSearchId} aria-expanded={searchOpen} onClick={() => setContactQuery(value => value === null ? '' : null)} />}
          <SidebarAddMenu disabled={!signedIn || snapshot.status === 'connecting'} canCreate={snapshot.status === 'online'}
            create={() => setDialog({ type: 'create-group' })} add={() => setDialog({ type: 'add-contact' })}
            createAssistant={accountId && athena ? () => setDialog({ type: 'assistant-settings', accountId }) : undefined} />
        </div>
      </div>
      {view === 'recent' ? <div className="im-recent" aria-label="最近会话">
        {sections.rows.map(item => item === announcementsKey
          ? <button key={item} type="button" className="im-session" aria-current={viewingAnnouncements ? 'true' : undefined}
              aria-label={sections.announcements ? `公告，${sections.announcements} 条未读` : '公告'} title="公告"
              onClick={() => void select(item)}>
              <AnnouncementRow talks={snapshot.talks ?? []} />
            </button>
          : item === receptionKey
          ? <button key={receptionKey} type="button" className="im-session" ref={receptionEntry}
              aria-label={`智能体接待，${sections.reception.length} 个会话，${sections.unread} 条未读`}
              aria-current={participatingOwner ? 'true' : undefined} onClick={() => navigateReception(true)}>
              {receptionContent}
            </button>
          : sessionRow(item))}
        {!sections.rows.length && <p className="im-sidebar-empty">{snapshot.status === 'connecting' ? '正在加载…' : '暂无会话'}</p>}
      </div> : <>
        <div id={contactSearchId} className="im-contact-search" data-open={searchOpen} aria-hidden={!searchOpen}>
          <div>
            <label className="im-search">
              <input ref={contactInput} aria-label="搜索联系人" placeholder="搜索联系人" disabled={!searchOpen}
                value={contactQuery ?? ''} onChange={event => setContactQuery(event.target.value)} onKeyDown={event => {
                  if (event.key !== 'Escape' || event.nativeEvent.isComposing) return
                  event.preventDefault()
                  event.stopPropagation()
                  doc.getElementById(`${contactSearchId}-toggle`)?.focus({ preventScroll: true })
                  setContactQuery(null)
                }} />
            </label>
          </div>
        </div>
        <div className="im-contacts" aria-label="联系人">
          {showSelfContact && <button type="button" className="im-person-row"
            aria-current={selection === selfId ? 'true' : undefined} onClick={() => void createDirect(self.id)}>
            <Avatar name={self.name} self image={selfAvatar.image} />
            <span>{self.name}</span><small className="im-person-detail">自己</small>
          </button>}
          {accountId && !!assistantContacts.length && <section className="im-organization-contacts" aria-label="我的智能体">
            <h3 className="im-org-label">{searchTerm ? <span>我的智能体</span> :
              <button type="button" className="im-org-toggle" aria-controls={assistantContactsId} aria-expanded={assistantsExpanded}
                onClick={() => setAssistantsCollapsed(value => !value)}><span>我的智能体</span><MessagingIcon name="right" /></button>}
            </h3>
            <div className="im-organized-members" id={assistantContactsId} hidden={!assistantsExpanded}>
              {assistantsExpanded && assistantContacts.map(([id, identity]) => <div className="im-assistant-contact-row" key={id}>
                <button type="button" className="im-person-row im-athena-contact"
                  title={identity.name} aria-current={selection === id ? 'true' : undefined} onClick={() => void select(id)} {...conversationMenuProps(id, 'assistant-contact')}>
                  <Avatar name={identity.name} athena character={identity.character}
                    assistantOwnerId={id === MESSAGING_ATHENA ? accountId : undefined} appearance={identity.appearance} />
                  <span className="im-assistant-name"><span>{identity.name}</span><AssistantBadge id={id} /></span>
                </button>
                <IconButton icon="settings" label={id === MESSAGING_ATHENA ? '助手设置' : `${identity.name} 的助手设置`}
                  className="im-assistant-gear" aria-haspopup="dialog" onClick={() => setDialog({ type: 'assistant-settings', accountId, assistantId: id })} />
              </div>)}
            </div>
          </section>}
          {addedContacts.length > 0 && <section className="im-added-contacts" aria-label="已添加联系人">
            <p className="im-org-label">已添加</p>
            {addedContacts.map(person => <PersonRow key={person.id} person={person}
              detail={externalIds.has(person.id) ? '跨组织' : undefined} disabled={!permitted || !directIds.has(person.id)}
              onClick={() => void createDirect(person.id)} assistant={contactAssistants.has(person.id) ? {
                identity: contactAssistants.get(person.id)!, open: () => void openContactAssistant(person.id)
              } : undefined} />)}
          </section>}
          {organizations.map(({ id, name }) => {
            const members = byOrganization.get(id) ?? []
            if (searchTerm && !members.length) return null
            return <OrganizationContacts key={id} name={name} people={members}
              expanded={!!searchTerm || !collapsedOrganizations.has(id)}
              toggle={searchTerm ? undefined : () => setCollapsedOrganizations(previous => {
                const next = new Set(previous)
                if (next.has(id)) next.delete(id)
                else next.add(id)
                return next
              })} open={personId => void createDirect(personId)} contactAssistants={contactAssistants}
              openAssistant={personId => void openContactAssistant(personId)} />
          })}
          {ungroupedContacts.length > 0 && <OrganizationContacts name="组织联系人" people={ungroupedContacts}
            open={personId => void createDirect(personId)} contactAssistants={contactAssistants}
            openAssistant={personId => void openContactAssistant(personId)} />}
          {!assistantContacts.length && !showSelfContact && !addedContacts.length && !organizationContacts.length && <p className="im-sidebar-empty">{searchTerm ? '没有匹配的联系人' : '暂无联系人'}</p>}
        </div>
      </>}
      </>}
    </div>, sidebar)}
    {showThread(<>
    <div className="im-layout" ref={chatScope} onKeyDown={event => {
      if (event.key !== 'Escape' || event.nativeEvent.isComposing || dialog || event.defaultPrevented) return
      if (menu || selectedMessages) {
        event.preventDefault(); event.stopPropagation()
        if (menu) setMenu(undefined)
        else endMessageSelection()
      } else if (visit) {
        event.preventDefault(); event.stopPropagation()
        visit.dismiss()
      }
    }}>
      <div className="im-conversation">
        {!visit && <header className="im-header workspace-app-topbar" ref={header}>
          <div className="workspace-app-title workspace-app-heading" title={conversationTitle}>
            {viewingAnnouncements ? <AnnouncementIcon /> :
              <MessagingIcon name={groupRoom || current?.kind === 'group' && !contactChat ? 'people' : 'chat'} />}<span>{conversationTitle}</span>
          </div>
          {snapshot.status === 'offline' && <button type="button" className="im-network-status" onClick={() => void refresh(true)}>离线 · 重连</button>}
          {snapshot.recording && <button type="button" className="im-recording-stop"
            onClick={() => void run(() => bridge.request({ action: 'stop-recording' }), '暂时无法结束录屏')}>结束录屏</button>}
          {snapshot.recordingPreview && <button type="button" className="im-recording-preview"
            onClick={() => void run(() => bridge.request({ action: 'show-recording-preview' }), '暂时无法打开录屏预览')}>录屏预览</button>}
          <span className="im-window-move" data-odyssey-window-move="" aria-hidden="true" />
          {current && directAssistantShortcut(current)}
          {current && !contactChat && <div className="im-header-tabs odyssey-segmented-tabs" role="tablist" aria-label="会话内容"
            onKeyDown={event => handleSegmentedTabKey(event, event.currentTarget)}>
            <span className="odyssey-segmented-thumb" aria-hidden="true" />
            <button type="button" role="tab" id={`${tabsId}-dialogue`} aria-controls={`${tabsId}-panel`}
              aria-selected={mode === 'dialogue'} tabIndex={mode === 'dialogue' ? 0 : -1} onClick={() => setMode('dialogue')}>
              聊天
            </button>
            <button type="button" role="tab" id={`${tabsId}-files`} aria-controls={`${tabsId}-panel`}
              aria-selected={mode === 'files'} tabIndex={mode === 'files' ? 0 : -1}
              onClick={() => { setMode('files'); setMenu(undefined); setSelectedMessages(undefined) }}>
              文件
            </button>
          </div>}
          {current && groupRoom && <IconButton icon="people" label="群资料和成员" className="im-members-button"
            onClick={() => setDialog({ type: 'group-details', conversationId: current.id })} />}
        </header>}
        <div className="im-conversation-content" id={`${tabsId}-panel`} role={current && !contactChat ? 'tabpanel' : undefined}
          aria-labelledby={current && !contactChat ? `${tabsId}-${mode}` : undefined}
          onDragOver={overConversation}
          onDragLeave={event => {
            if (!(event.relatedTarget instanceof win.Node) || !event.currentTarget.contains(event.relatedTarget))
              setDropConversation(undefined)
          }}
          onDrop={dropInConversation}>
          {showDrop && <div className="im-drop-hint" aria-hidden="true">
            <MessagingIcon name="clip" />松开鼠标添加附件
          </div>}
          {viewingAnnouncements && signedIn ? active && <AnnouncementFeed key={accountId} talks={snapshot.talks!}
            target={announcementTarget} onRead={readAnnouncements} /> : current && signedIn ? mode === 'dialogue' || contactChat ? <>
            <Messages key={`${accountId}:${current.id}`} messages={displayedMessages} accountId={snapshot.accountId ?? directory?.self.id}
              conversationId={current.id} group={current.kind === 'group' && !contactChat} people={allPeople} directory={directory}
              searchTarget={searchTarget?.conversationId === current.id ? searchTarget : undefined}
              onSearchHandled={() => setSearchTarget(undefined)}
              joinNotice={contactChat ? undefined : thread.joinNotice} joinNotices={thread.joinNotices}
              groupAssistantTyping={thread.groupAssistantTyping} groupAssistantProgress={thread.groupAssistantProgress}
              groupAssistantProgressById={thread.groupAssistantProgressById}
              reactionApi={reactionApi} report={error => tell(errorMessage(error, '暂时无法添加表情回应。'))}
              accountProfile={accountProfile} active={active || !!readingDock} canSend={canCompose} athenaPending={thread.athenaPending} assistant={contactChat ?? assistant}
              contactChat={!!contactChat} openContactAssistant={id => void openContactAssistant(id)}
              canLoadEarlier={canLoadEarlier} loadingEarlier={loadingEarlier} loading={loadingThread} selectedMenu={chosenMessage?.id} load={load} videoSource={bridge.videoSource}
              selectedMessages={selectedMessages} toggleMessage={toggleMessage}
              readingPosition={readingPositions.current.get(current.id)?.position} onReadingPosition={rememberReadingPosition} thumbnailSizes={thumbnailSizes.current}
              reedit={canCompose && !busy && !loadingThread ? message => recalls.find(message) && (() => editAgain(message)) : undefined}
              preview={preview} save={saveAttachment} menu={showMenu} perform={perform} earlier={() => void earlier()} locateReply={earlier}
              previewGroupResult={message => void viewGroupResult(message)}
              openGroupPrivateChat={(message, id) => void viewGroupResult(message, id)} />
            {selectedMessages ? <div className="im-selection-bar im-reading" role="group" aria-label="批量消息操作">
              <span role="status">已选 {selectedMessages.size} 条消息</span>
              <button type="button" className="im-secondary" onClick={endMessageSelection}>取消多选</button>
              <button type="button" className="im-secondary im-forward-selection" disabled={!!forwardDisabled}
                title={forwardDisabled} onClick={() => setDialog({ type: 'forward-many', sourceConversationId: current.id, messages: selectedRows })}>
                <MessagingIcon name="forward" />转发
              </button>
              <button type="button" className="im-secondary im-delete-selection" disabled={!selectedMessages.size}
                onClick={() => setDialog({ type: 'remove-messages', conversationId: current.id, messageIds: [...selectedMessages], batch: true })}>
                <MessagingIcon name="trash" />删除
              </button>
            </div> : canCompose && accountId ? <div className="im-composer-wrap im-reading">
              {legacyContactOwner && <div className="im-contact-audience">
                旧会话仅你可见。<button type="button" onClick={() => void openContactAssistant(legacyContactOwner)}>打开主人可参与的新会话</button>
              </div>}
              {contactChat?.requesterId && <div className="im-contact-audience">
                {participatingOwner ? '你将以本人身份回复，对方可以看到你的消息' : '智能体主人可查看本次会话并参与回复'}
              </div>}
              <Composer key={current.id} draft={thread.draft} busy={busy} people={people} group={current.kind === 'group' && !contactChat} textOnly={!!contactChat}
                reply={displayedMessages.find(message => message.id === thread.draft.replyTo)}
                change={updateDraft} send={() => void send()} choose={() => void draftWork(id => bridge.request({ action: 'choose-files', conversationId: id }), '暂时无法选择附件')}
                paste={files => void addFiles(files)}
                remove={attachmentId => void draftWork(id => bridge.request({ action: 'remove-attachment', conversationId: id, attachmentId }), '移除附件失败')}
                preview={preview} annotate={image => setDialog({ type: 'annotate', file: image })}
                copyImage={image => void copyAttachmentImage(image)}
                capture={recording => void draftWork(id => bridge.request({ action: recording ? 'capture-recording' : 'capture-screenshot', conversationId: id }), recording ? '暂时无法录屏' : '暂时无法截图')}
                load={load} report={tell} stickers={{
                  list: () => bridge.request({ action: 'list-stickers', accountId }),
                  save: image => bridge.request({ action: 'save-sticker', accountId, image }),
                  remove: stickerId => bridge.request({ action: 'remove-sticker', accountId, stickerId }),
                  send: image => void sendSticker(current.id, accountId, image)
                }} />
            </div> : <div className="im-composer-wrap im-reading im-read-only">{contactChat ? '对方的主智能体暂不可聊天' : '仅可查看这台设备上的会话记录'}</div>}
          </> : <ConversationFiles messages={displayedMessages} load={load} preview={preview} save={saveAttachment} earlier={() => void earlier()} canLoadEarlier={canLoadEarlier} /> :
            <div className="im-empty">
              {showWelcome ? <WelcomeOrbs />
                : <span className="im-empty-icon"><MessagingIcon name={snapshot.status === 'organization-required' ? 'people' : 'chat'} /></span>}
              <strong className={showWelcome ? 'im-welcome-label' : undefined}>{snapshot.status === 'signed-out' ? '登录后使用聊天' : snapshot.status === 'organization-required'
                ? organizationTitle : snapshot.status === 'connecting' ? '正在加载聊天…' : '选择会话开始沟通'}</strong>
              {snapshot.status === 'organization-required' && <p>可通过左侧加号添加联系人。加入组织后可发起会话。</p>}
              {snapshot.status === 'signed-out' && <button type="button" className="im-primary im-login" onClick={() => win.dispatchEvent(new win.CustomEvent('sherlock:account-open'))}>登录</button>}
            </div>}
        </div>
      </div>
      {status && <div className="im-toast" role="status">{status}</div>}
    </div>
    {menu && (chosenMessage || chosenConversation) && (active || readingDock) && createPortal(<div className="im-context" ref={menuBox} role="menu"
      aria-label={chosenConversation ? `${chosenConversation.title}${deletingAssistant ? '智能体操作' : '会话操作'}` : '消息操作'}
      style={{ left: menu.x, top: menu.y }} onKeyDown={event => {
        if (event.key === 'Escape') {
          event.preventDefault()
          setMenu(undefined)
          menu.trigger?.focus({ preventScroll: true })
          return
        }
        if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return
        event.preventDefault()
        const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')]
        const index = buttons.indexOf(doc.activeElement as HTMLButtonElement)
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1
          : (index + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length
        buttons[next]?.focus()
      }}>
      {chosenMessage && messageMenu && messageActions(chosenMessage, messageMenu.kind, canCompose, snapshot.accountId, messageMenu.attachmentId)
        .map(item => <button key={item.action} type="button" role="menuitem" data-danger={item.action === 'remove'} disabled={!!item.unavailable} title={item.unavailable}
          onClick={() => perform(chosenMessage, item.action, messageMenu.attachmentId)}><MessagingIcon name={item.icon} />{item.label}</button>)}
      {chosenConversation && <button type="button" role="menuitem" data-danger="true" onClick={() => {
        setMenu(undefined); setDialog({ type: deletingAssistant ? 'remove-assistant' : 'remove-conversation', conversation: chosenConversation })
      }}><MessagingIcon name="trash" />{deletingAssistant ? '删除智能体' : '删除会话'}</button>}
    </div>, doc.body)}
    {settings && settings.accountId === accountId &&
      <AssistantSettings key={settings.assistantId ?? 'new'} accountId={settings.accountId} assistantId={settings.assistantId} request={bridge.request}
        accountSync={snapshot.assistantAccountSync} skillCatalog={snapshot.directory?.assistantSkillCatalog}
        cloudKnowledgeAvailable={!!snapshot.directory?.cloudKnowledge}
        primaryAssistantName={(snapshot.assistant ?? DEFAULT_ATHENA_PROFILE).name}
        dismiss={() => setDialog(current => current === settings ? undefined : current)}
        remove={settingsAssistant ? () => setDialog({ type: 'remove-assistant', conversation: settingsAssistant, settings }) : undefined}
        saved={created => {
          setDialog(current => current === settings ? undefined : current)
          if (created) {
            snapshotSerial.current++
            selectView('contacts'); setContactQuery(null)
            void select(created.id)
          } else void refresh()
        }} />}
    {(dialog?.type === 'reveal' || dialog?.type === 'copy-image') && <Modal
      name={dialog.type === 'copy-image' ? '选择要复制的图片' : '打开文件所在文件夹'} dismiss={() => setDialog(undefined)}>
      <div className="im-dialog-list im-reveal-files">
        {dialog.files.map(file => <button type="button" key={file.id} title={file.name}
          onClick={() => void (dialog.type === 'copy-image' ? copyAttachmentImage : revealAttachment)(file)}>
          <MessagingIcon name={dialog.type === 'copy-image' ? 'copy' : 'folder'} /><span>{file.name}</span>
        </button>)}
      </div>
    </Modal>}
    {dialog?.type === 'annotate' && <DraftImageEditor file={dialog.file} load={load} close={() => setDialog(undefined)}
      replace={async blob => {
        const bytes = new Uint8Array(await blob.arrayBuffer())
        const name = dialog.file.name.replace(/\.[^.]*$/, '') + '（已标注）.png'
        return draftWork(conversationId => bridge.request({ action: 'replace-draft-attachment', conversationId,
          attachmentId: dialog.file.id, name, bytes }), '标注图片暂时无法保存')
      }} />}
    {dialog?.type === 'create-group' && <CreateGroupDialog contacts={[...myAssistants, ...groupContacts]} externalIds={externalIds} create={createGroup}
      dismiss={() => setDialog(undefined)} errorText={error => errorMessage(error, '群组创建失败，请重试。')} />}
    {dialog?.type === 'add-contact' && <AddContactDialog
      request={(publicId, contactId) => contactId
        ? bridge.request({ action: 'add-contact', publicId, contactId })
        : bridge.request({ action: 'lookup-contact', publicId })}
      errorText={error => errorMessage(error, '暂时无法完成联系人操作，请稍后再试。')}
      dismiss={() => setDialog(undefined)} added={person => {
        if (!activeRef.current) return
        setDialog(undefined)
        selectView('contacts')
        setContactQuery(null)
        tell(`已添加 ${person.name}`)
        void refresh()
      }} />}
    {dialog?.type === 'group-details' && directory && groupRoom && current?.id === dialog.conversationId &&
      <GroupDetailsDialog key={dialog.conversationId} room={groupRoom} self={directory.self} selfImage={selfAvatar.image} people={people}
        contacts={groupContacts} assistants={myAssistants} externalIds={groupExternalIds}
        online={snapshot.status === 'online'} manage={change => manageGroup(dialog.conversationId, change)}
        errorText={error => errorMessage(error, '暂时无法更新群组，请重试。')} dismiss={() => setDialog(undefined)} />}
    {(dialog?.type === 'forward' || dialog?.type === 'forward-many') && <ForwardDialog conversations={recent.filter(item =>
      !item.readOnly && !isMessagingAssistant(item.id) && !contactChats.has(item.id))}
      additional={[...(self ? [self] : []), ...directContacts].filter(person => !recent.some(item => item.id === messagingConversationId('direct', person.id)))}
      target={dialog} forward={(destination, mode) => forward(dialog, destination, mode)}
      errorText={error => errorMessage(error, '暂时无法转发，请重试。')} dismiss={() => setDialog(undefined)} />}
    {dialog?.type === 'group-private-result' && accountId && <GroupPrivateResultDialog
      key={dialog.message.id} message={dialog.message} dismiss={() => setDialog(undefined)} preview={preview}
      openPrivateChat={dialog.privateChatId ? () => {
        setDialog(undefined)
        void select(dialog.privateChatId!)
      } : undefined}
      describeError={error => errorMessage(error, '暂时无法处理此结果。')}
      choose={async () => bridge.request({ action: 'choose-group-result-file', messageId: dialog.message.id, accountId })}
      share={async () => {
        const message = await bridge.request({ action: 'share-group-result', messageId: dialog.message.id, accountId })
        setDialog(undefined)
        tell(message.status === 'sent' ? '已分享到原群。' : message.status === 'failed' ? '发送失败，可在原群重试。' : '已加入原群的发送队列。')
        await refresh()
      }} />}
    {(dialog?.type === 'remove-conversation' || dialog?.type === 'remove-assistant' || dialog?.type === 'remove-messages') &&
      <DeleteDialog target={dialog} dismiss={() => setDialog(dialog.type === 'remove-assistant' ? dialog.settings : undefined)} confirm={deleteLocal}
        errorText={error => errorMessage(error, '暂时无法删除，请重试。')} />}
    </>)}
  </ContactAvatars.Provider>
}

function GroupPrivateResultDialog({ message, dismiss, preview, choose, share, describeError, openPrivateChat }: {
  message: MessagingMessage
  dismiss: () => void
  preview: (file: MessagingAttachment) => void
  choose: () => Promise<MessagingMessage | null>
  share: () => Promise<void>
  describeError: (error: unknown) => string
  openPrivateChat?: () => void
}) {
  const [attachments, setAttachments] = useState(message.attachments)
  const [page, setPage] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [confirming, setConfirming] = useState(false)
  const result = message.groupPrivateResult
  if (!result) return null
  const directory = result.kind === 'directory' ? result.directory : undefined
  const candidates = result.kind === 'file-choice' ? result.candidates : []
  const pageSize = 25
  const pages = Math.max(1, Math.ceil((directory?.items.length ?? 0) / pageSize))
  const labels = { file: '文件', directory: '文件夹', application: '应用' }
  const titles = { directory: '本机目录清单', screenshot: '本机截图', work: '工作结果', 'file-choice': '本机文件结果' }
  const canShare = result.shareAllowed !== false && !openPrivateChat
  const hasResult = !!directory || attachments.length > 0 || result.kind === 'work' && !!message.text
  async function submit(operation: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    setError('')
    try { await operation() }
    catch (error) { setError(describeError(error)) }
    finally { setBusy(false) }
  }
  return <Modal name={titles[result.kind]} className="im-group-private-result" dismiss={() => { if (!busy) dismiss() }}>
    <div className="im-group-result-origin"><span>仅你可见</span><span>来自 {result.roomName}</span></div>
    {directory && <>
      <div className="im-group-result-counts">共 {directory.total} 项
        {directory.counts.directories > 0 && <> · {directory.counts.directories} 个文件夹</>}
        {directory.counts.files > 0 && <> · {directory.counts.files} 个文件</>}
        {directory.counts.applications > 0 && <> · {directory.counts.applications} 个应用</>}
      </div>
      {directory.truncated && <p>目前展示已读取的部分条目。</p>}
      <ul className="im-group-result-list" aria-label="目录条目">
        {directory.items.slice(page * pageSize, (page + 1) * pageSize).map(item =>
          <li key={item.name}><small>{labels[item.type]}</small><span>{item.name}</span></li>)}
      </ul>
      {pages > 1 && <div className="im-group-result-pages" aria-label="目录分页">
        <button type="button" className="im-secondary" disabled={!page} onClick={() => setPage(page - 1)}>上一页</button>
        <span>{page + 1} / {pages}</span>
        <button type="button" className="im-secondary" disabled={page + 1 === pages} onClick={() => setPage(page + 1)}>下一页</button>
      </div>}
    </>}
    {candidates.length > 0 && <ul className="im-group-result-list" aria-label="候选文件">
      {candidates.map((name, index) => <li key={index}>{name}</li>)}
    </ul>}
    {result.kind === 'work' && message.text && <div className="im-group-result-text">{message.text}</div>}
    {attachments.map(file => <button type="button" key={file.id} className="im-secondary"
      onClick={() => preview(file)}>预览 {file.name}</button>)}
    {error && <p className="im-contact-error" role="alert">{error}</p>}
    {confirming && <p className="im-group-result-confirm">确认后，当前结果将发送到「{result.roomName}」，群成员均可查看。</p>}
    <div className="im-group-result-actions">
      {canShare && !confirming && result.kind === 'file-choice' && <button type="button" className="im-secondary" disabled={busy}
        onClick={() => void submit(async () => { const selected = await choose(); if (selected) setAttachments(selected.attachments) })}>
        {attachments.length ? '重新选择文件' : '选择要分享的文件'}
      </button>}
      {openPrivateChat && <button type="button" className="im-secondary" onClick={openPrivateChat}>前往私聊</button>}
      {canShare && !confirming && <button type="button" className="im-secondary" disabled={busy || !hasResult}
        onClick={() => setConfirming(true)}>分享到原群…</button>}
      {confirming ? <>
        <button type="button" className="im-secondary" disabled={busy} onClick={() => setConfirming(false)}>返回查看</button>
        <button type="button" className="im-primary" disabled={busy} onClick={() => void submit(share)}>确认分享</button>
      </> : <button type="button" className="im-primary" disabled={busy} onClick={dismiss}>关闭</button>}
    </div>
  </Modal>
}

function DeleteDialog({ target, dismiss, confirm, errorText }: {
  target: DeleteTarget; dismiss: () => void; confirm: (target: DeleteTarget) => Promise<void>; errorText: (error: unknown) => string
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const assistant = target.type === 'remove-assistant'
  const whole = target.type !== 'remove-messages'
  const name = assistant ? '删除智能体' : target.type === 'remove-conversation' ? '删除会话' : target.batch ? '删除所选消息' : '删除本地消息'
  const close = () => { if (!busy) dismiss() }
  return <Modal name={name} dismiss={close}>
    <p className="im-dialog-text">{whole
      ? assistant ? `将删除「${target.conversation.title}」及其私聊记录、草稿和记忆。同步后，它会退出所有已加入的群聊，已发送的群消息会保留。`
        : `将「${target.conversation.title}」从会话列表移除，并清空这台设备上的聊天记录和草稿。`
      : target.batch ? `将从这台设备删除所选的 ${target.messageIds.length} 条消息。` : '将从这台设备删除这条消息。'}
    {target.type === 'remove-conversation' && isMessagingAssistant(target.conversation.id)
      ? '智能体及其设置会保留，你可以从联系人重新发起会话。'
      : !assistant && '其他成员仍可查看自己的记录。'}</p>
    {error && <p className="im-contact-error" role="alert">{error}</p>}
    <footer><button type="button" className="im-secondary" autoFocus disabled={busy} onClick={close}>取消</button>
      <button type="button" className="im-primary im-danger" disabled={busy} onClick={async () => {
        setBusy(true); setError('')
        try { await confirm(target) } catch (failure) { setError(errorText(failure)); setBusy(false) }
      }}>{busy ? '正在删除…' : '确认删除'}</button></footer>
  </Modal>
}

function ForwardDialog({ conversations, additional, target, forward, dismiss, errorText }: {
  conversations: MessagingConversation[]; additional: { id: string; name: string }[];
  target: ForwardTarget; forward: (destination: { direct: boolean; id: string }, mode: ForwardMode) => Promise<void>;
  dismiss: () => void; errorText: (error: unknown) => string
}) {
  const [query, setQuery] = useState('')
  const [choice, setChoice] = useState<{ direct: boolean; id: string }>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [mode, setMode] = useState<ForwardMode>('merged')
  const modeGroup = useId()
  const messages = target.type === 'forward-many' ? target.messages : undefined
  const close = () => { if (!busy) dismiss() }
  return <Modal name="转发消息" dismiss={close}>
    {messages && <fieldset className="im-forward-mode" disabled={busy}>
      <legend>转发方式</legend>
      <div>
        <label><input type="radio" name={modeGroup} checked={mode === 'merged'} onChange={() => { setMode('merged'); setError('') }} />合并转发</label>
        <label><input type="radio" name={modeGroup} checked={mode === 'separate'} onChange={() => { setMode('separate'); setError('') }} />逐条转发</label>
      </div>
    </fieldset>}
    {messages && <section className="im-forward-review" aria-label="转发预览">
      <strong>{messages.length} 条聊天记录</strong>
      {messages.slice(0, 3).map(message => <p title={summary(message)} key={message.id}>
        {message.senderName}：{summary(message)}
      </p>)}
    </section>}
    <label className="im-search"><MessagingIcon name="search" /><input autoFocus aria-label="搜索会话或联系人" placeholder="搜索会话或联系人"
      disabled={busy} value={query} onChange={event => setQuery(event.target.value)} /></label>
    <div className="im-dialog-list">
      {conversations.filter(item => item.title.toLowerCase().includes(query.toLowerCase())).map(item =>
        <PersonRow key={item.id} person={{ id: item.id, name: item.title }} selected={choice?.id === item.id} onClick={() => setChoice({ id: item.id, direct: false })} />)}
      {additional.filter(person => person.name.toLowerCase().includes(query.toLowerCase())).map(person =>
        <PersonRow key={person.id} person={person} selected={choice?.id === person.id} onClick={() => setChoice({ id: person.id, direct: true })} />)}
    </div>
    {error && <p className="im-contact-error" role="alert">{error}</p>}
    <footer><button type="button" className="im-secondary" disabled={busy} onClick={close}>取消</button>
      <button type="button" className="im-primary" disabled={!choice || busy} onClick={() => {
        if (!choice || busy) return
        setBusy(true); setError('')
        void forward(choice, mode).catch(failure => setError(errorText(failure))).finally(() => setBusy(false))
      }}>{busy ? '正在转发…' : messages ? '发送' : '转发'}</button></footer>
  </Modal>
}
