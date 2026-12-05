import React, { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { MESSAGING_ATTACHMENT_COUNT, MESSAGING_ATTACHMENT_LIMIT, messagingConversationId, messagingDirectContacts, messagingGroupContacts, recalledMessagingMessage,
  type MessagingAction, type MessagingAttachment, type MessagingConversation, type MessagingDraft,
  type MessagingGroupChange, type MessagingMessage, type MessagingNotificationTarget, type MessagingRequest, type MessagingResult, type MessagingSnapshot, type MessagingThread } from '../../shared/messaging'
import type { WorkspaceSurfaceHost } from '../workspace-surface-host'
import { handleSegmentedTabKey, mountSegmentedTabStyles } from '../segmented-tabs'
import { reserveWorkspaceRightControl } from '../workspace-topbar'
import { Avatar, IconButton, Modal, PersonRow, summary, timeLabel } from './components'
import { Composer } from './composer'
import { AddContactDialog, SidebarAddMenu } from './contacts'
import { CreateGroupDialog, GroupDetailsDialog } from './groups'
import { ConversationFiles, Messages, messageActions, type MessageAccountProfile, type MessageAction, type MessageMenu } from './conversation'
import { canvasPng, DraftImageEditor, draftImagePng } from './image-editor'
import { MessagingIcon } from './icons'
import { openMessagingAttachmentPreview } from './native-preview'
import { WelcomeOrbs } from './welcome-orbs'
import styles from './workspace.css?raw'

type MessagingBridge = {
  request<Action extends MessagingAction>(command: MessagingRequest<Action>): Promise<MessagingResult<Action>>
  filePath(file: File): string
  copyText(text: string): Promise<void>
}
type MenuLocation = { x: number; y: number; id: string; kind: MessageMenu; trigger?: HTMLElement }
type Dialog = { type: 'annotate'; file: MessagingAttachment } | { type: 'create-group' | 'add-contact' }
  | { type: 'group-details'; conversationId: string } | { type: 'forward' | 'remove' | 'reveal'; message: MessagingMessage }
const emptyDraft = (conversationId: string | null): MessagingDraft => ({ conversationId, text: '', attachments: [], mentions: [] })
const emptyThread = (conversationId: string | null): MessagingThread => ({ conversationId, draft: emptyDraft(conversationId), messages: [] })
const initialSnapshot: MessagingSnapshot = { status: 'connecting', conversations: [], directory: null, addedContactIds: [], unread: 0, refreshedAt: null, accountId: null }

const messagePageSize = 100
export function mountMessagingWorkspace(doc: Document, host: WorkspaceSurfaceHost, bridge: MessagingBridge) {
  const win = doc.defaultView!
  const style = doc.createElement('style')
  style.textContent = styles
  doc.head.append(style)
  mountSegmentedTabStyles(doc)
  const scope = doc.createElement('section')
  scope.className = 'im-workspace'
  scope.setAttribute('aria-label', '易沟通')
  const sidebar = doc.createElement('div')
  sidebar.className = 'im-sidebar-root'
  sidebar.dataset.messagingSidebar = ''
  const attachSidebar = () => {
    const scroll = doc.querySelector<HTMLElement>('[data-dsh-sidebar-root] [data-srb-navigation-scroll]')
    if (scroll && sidebar.parentElement !== scroll) scroll.prepend(sidebar)
  }
  attachSidebar()
  const observer = new win.MutationObserver(() => { if (!sidebar.isConnected) attachSidebar() })
  observer.observe(doc.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-srb-navigation-scroll'] })
  host.register('messaging', scope)
  const root = createRoot(scope)
  root.render(<Workspace bridge={bridge} sidebar={sidebar} doc={doc} />)
  function open() {
    const entering = host.current()?.surface !== 'messaging'
    host.open('messaging')
    attachSidebar()
    const rail = sidebar.closest<HTMLElement>('[data-dsh-sidebar-root]')
    if (rail?.dataset.dshSidebarWide === 'false') rail.querySelector<HTMLButtonElement>('.hHd-Xa_toggle')?.click()
    if (entering && host.current()?.surface === 'messaging') {
      doc.dispatchEvent(new win.CustomEvent('sherlock:messaging-show-chat', { detail: { ensureTab: true } }))
    }
  }
  return {
    open,
    openConversation(_event: unknown, target: MessagingNotificationTarget) {
      open()
      doc.dispatchEvent(new win.CustomEvent('sherlock:messaging-open-conversation', { detail: target }))
    },
    changed() { doc.dispatchEvent(new win.Event('sherlock:messaging-changed')) },
    aiDraftReady(_event: unknown, value: { conversationId?: string }) {
      if (typeof value?.conversationId === 'string') {
        doc.dispatchEvent(new win.CustomEvent('sherlock:messaging-ai-draft-ready', { detail: value.conversationId }))
      }
    },
    dispose() { observer.disconnect(); root.unmount(); scope.remove(); sidebar.remove(); style.remove() }
  }
}

function Workspace({ bridge, sidebar, doc }: { bridge: MessagingBridge; sidebar: HTMLElement; doc: Document }) {
  const win = doc.defaultView!
  const [active, setActive] = useState(doc.body.dataset.workspaceSurface === 'messaging')
  const [snapshot, setSnapshot] = useState(initialSnapshot)
  useLayoutEffect(() => {
    if (snapshot.unread > 0) doc.body.dataset.messagingUnread = String(snapshot.unread)
    else delete doc.body.dataset.messagingUnread
  }, [doc, snapshot.unread])
  const [accountProfile, setAccountProfile] = useState<MessageAccountProfile>()
  const [view, setView] = useState<'recent' | 'contacts'>('recent')
  const [mode, setMode] = useState<'dialogue' | 'files'>('dialogue')
  const tabsId = useId()
  const contactSearchId = useId()
  const [contactQuery, setContactQuery] = useState<string | null>(null)
  const searchOpen = contactQuery !== null
  const contactInput = useRef<HTMLInputElement>(null)
  const [selection, setSelection] = useState<string | null>(null)
  const [thread, setThread] = useState(emptyThread(null))
  const [menu, setMenu] = useState<MenuLocation>()
  const [dialog, setDialog] = useState<Dialog>()
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const [loadingEarlier, setLoadingEarlier] = useState(false)
  const [exhausted, setExhausted] = useState(false)
  const accountEpoch = useRef(0)
  const account = useRef<unknown>(undefined)
  const snapshotSerial = useRef(0)
  const threadSerial = useRef(0)
  const selected = useRef(selection)
  const rendered = useRef(thread)
  const edits = useRef(new Map<string, MessagingDraft>())
  const timers = useRef(new Map<string, number>())
  const saves = useRef(new Map<string, Promise<unknown>>())
  const statusTimer = useRef(0)
  const menuBox = useRef<HTMLDivElement>(null)
  const chatScope = useRef<HTMLDivElement>(null)
  const header = useRef<HTMLElement>(null)
  const activeRef = useRef(active)
  const operation = useRef(false)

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

  function publishThread(id: string | null) {
    if (doc.body.dataset.eworkMessagingConversation === (id ?? undefined)) return
    if (id) doc.body.dataset.eworkMessagingConversation = id
    else delete doc.body.dataset.eworkMessagingConversation
    doc.dispatchEvent(new win.Event('sherlock:messaging-context-change'))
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
    rendered.current = next
    setThread(next)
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
    const reconcileSince = keepEarlier && rendered.current.conversationId === id && rendered.current.messages.length > messagePageSize
      ? rendered.current.messages[0]?.createdAt : undefined
    const result = await bridge.request({ action: 'thread', conversationId: id, reconcileSince })
    if (epoch !== accountEpoch.current || selected.current !== id || serial !== threadSerial.current) return
    const pending = edits.current.get(id)
    const old = rendered.current.conversationId === id ? rendered.current : emptyThread(id)
    const merged = new Map<string, MessagingMessage>()
    const recalled = new Set(result.recalledIds)
    const start = result.messages[0]
    if (keepEarlier && start) {
      for (const message of old.messages) {
        if (message.createdAt < start.createdAt || (message.createdAt === start.createdAt && message.id < start.id))
          merged.set(message.id, recalled.has(message.id) ? recalledMessagingMessage(message) : message)
      }
    }
    result.messages.forEach(message => merged.set(message.id, message))
    const draft = pending ? { ...pending, attachments: result.draft.attachments } : result.draft
    if (draft.replyTo && merged.get(draft.replyTo)?.recalled) {
      draft.replyTo = undefined
      if (pending) edits.current.set(id, draft)
    }
    applyThread({ ...result, messages: [...merged.values()], draft })
  }

  async function refresh(network = false) {
    const epoch = accountEpoch.current
    const serial = ++snapshotSerial.current
    try {
      const data = await bridge.request({ action: network ? 'refresh' : 'snapshot' })
      if (epoch !== accountEpoch.current || serial !== snapshotSerial.current) return
      setSnapshot(data)
      const id = selected.current
      if (!id || !activeRef.current || data.status === 'signed-out') return
      await readThread(id, true)
      if (epoch === accountEpoch.current && selected.current === id && activeRef.current && doc.hasFocus() &&
          data.conversations.some(item => item.id === id && item.unread)) {
        const marked = await bridge.request({ action: 'mark-read', conversationId: id })
        if (epoch === accountEpoch.current && selected.current === id && serial === snapshotSerial.current) {
          setSnapshot(marked)
        }
      }
    } catch (error) {
      if (epoch === accountEpoch.current && serial === snapshotSerial.current && activeRef.current && network)
        tell(errorMessage(error, '暂时无法连接易沟通'))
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
        setMenu(undefined); setDialog(undefined)
      }
    }
    const changed = () => { void refresh() }
    const openConversation = (event: Event) => {
      const { accountId, conversationId } = (event as CustomEvent<MessagingNotificationTarget>).detail
      if (!activeRef.current || (account.current && account.current !== accountId)) return
      selectView('recent')
      void select(conversationId)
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
      account.current = id
      accountEpoch.current++
      selected.current = null
      publishThread(null)
      operation.current = false
      timers.current.forEach(timer => win.clearTimeout(timer))
      timers.current.clear(); edits.current.clear(); saves.current.clear()
      setBusy(false); setLoadingEarlier(false); setExhausted(false); setStatus('')
      setSelection(null); applyThread(emptyThread(null)); setSnapshot(initialSnapshot)
      setDialog(undefined); setMenu(undefined); selectView('recent'); setMode('dialogue')
      doc.body.removeAttribute('data-messaging-unread')
      if (activeRef.current) void refresh(true)
    }
    doc.addEventListener('sherlock:workspace-surface-change', surfaceChanged)
    doc.addEventListener('sherlock:messaging-changed', changed)
    doc.addEventListener('sherlock:messaging-open-conversation', openConversation)
    doc.addEventListener('sherlock:messaging-ai-draft-ready', aiDraftReady)
    doc.addEventListener('focusout', flushDraftOnFocusChange)
    win.addEventListener('sherlock:account-state', onAccount)
    win.addEventListener('focus', changed)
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

  async function select(id: string) {
    const epoch = accountEpoch.current
    const alreadySelected = selected.current === id
    setMode('dialogue')
    if (!alreadySelected) {
      if (selected.current) void flush(selected.current).catch(() => {})
      selected.current = id
      publishThread(activeRef.current ? id : null)
      setSelection(id); setMenu(undefined)
      setExhausted(false); setLoadingEarlier(false)
      const local = edits.current.get(id)
      applyThread({ ...emptyThread(id), ...(local ? { draft: local } : {}) })
    }
    try {
      await readThread(id, alreadySelected)
      // Explicitly opening the conversation counts as reading even while the
      // receiving window is still taking focus from a desktop notification.
      if (epoch === accountEpoch.current && selected.current === id && activeRef.current) {
        const next = await bridge.request({ action: 'mark-read', conversationId: id })
        if (epoch === accountEpoch.current && selected.current === id) {
          setSnapshot(next)
        }
      }
    } catch (error) {
      if (selected.current === id) tell(errorMessage(error, '暂时无法打开此会话'))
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
    if (next === 'recent') setContactQuery(null)
  }

  async function createDirect(userId: string) {
    const created = await run(() => bridge.request({ action: 'create-direct', userId }), '暂时无法打开会话')
    if (created) { setDialog(undefined); selectView('recent'); await select(created.id) }
  }
  async function createGroup(title: string, userIds: string[]) {
    const epoch = accountEpoch.current
    const created = await bridge.request({ action: 'create-group', title, userIds })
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

  async function earlier() {
    const id = selected.current
    const first = rendered.current.messages[0]
    if (!id || !first || loadingEarlier || exhausted) return
    setLoadingEarlier(true)
    const result = await run(() => bridge.request({ action: 'thread', conversationId: id,
      before: { createdAt: first.createdAt, id: first.id } }), '暂时无法查看更早的消息')
    if (selected.current !== id) return
    setLoadingEarlier(false)
    if (!result) return
    if (result.messages.length < messagePageSize) setExhausted(true)
    const current = rendered.current
    const present = new Set(current.messages.map(message => message.id))
    applyThread({ ...current, messages: [...result.messages.filter(message => !present.has(message.id)), ...current.messages] })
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

  async function revealAttachment(attachment: MessagingAttachment) {
    const result = await run(() => bridge.request({ action: 'reveal-attachment', attachmentId: attachment.id }), '暂时无法打开文件所在文件夹')
    if (result) setDialog(current => current?.type === 'reveal' ? undefined : current)
  }

  function perform(message: MessagingMessage, action: MessageAction) {
    setMenu(undefined)
    if (!canCompose && (action === 'reply' || action === 'retry')) return
    if (action === 'reply') {
      updateDraft({ replyTo: message.id })
      chatScope.current?.querySelector('textarea')?.focus()
    } else if (action === 'copy') {
      void run(async () => { await bridge.copyText(message.text); tell('已复制文字') }, '无法写入剪贴板')
    } else if (action === 'retry') {
      void run(async () => { await bridge.request({ action: 'retry', messageId: message.id }); await refresh() }, '重试失败')
    } else if (action === 'recall') {
      void run(async () => {
        await bridge.request({ action: 'recall-message', messageId: message.id })
        await refresh()
      }, '暂时无法撤回消息')
    } else if (action === 'reveal') {
      if (message.attachments.length === 1) void revealAttachment(message.attachments[0]!)
      else setDialog({ type: 'reveal', message })
    } else {
      setDialog({ type: action, message })
    }
  }

  async function remove(message: MessagingMessage) {
    const result = await run(() => bridge.request({ action: 'remove-message', messageId: message.id }), '暂时无法删除消息')
    if (!result) return
    if (rendered.current.draft.replyTo === message.id) updateDraft({ replyTo: undefined })
    applyThread({ ...rendered.current, messages: rendered.current.messages.filter(entry => entry.id !== message.id) })
    setDialog(undefined)
    await refresh()
  }
  async function forward(message: MessagingMessage, id: string) {
    const result = await run(() => bridge.request({ action: 'forward', conversationId: id, messageId: message.id }), '转发失败')
    if (result) { setDialog(undefined); tell('已加入发送队列'); await refresh() }
  }

  const directory = snapshot.directory
  const contacts = directory?.contacts ?? []
  const externalContacts = directory?.externalContacts ?? []
  const directContacts = messagingDirectContacts(directory)
  const namesById = useMemo(() => {
    if (!directory) return new Map<string, string>()
    const people = [directory.self, ...messagingDirectContacts(directory),
      ...directory.rooms.flatMap(room => room.externalMembers ?? [])]
    return new Map(people.map(person => [person.id, person.name]))
  }, [directory])
  const displayedMessages = useMemo(() => thread.messages.map(message => {
    const name = namesById.get(message.senderId)
    return name && name !== message.senderName ? { ...message, senderName: name } : message
  }), [namesById, thread.messages])
  const externalIds = new Set(externalContacts.map(person => person.id))
  const searchTerm = contactQuery?.trim().toLowerCase() ?? ''
  const matchesSearch = (person: { name: string }) => person.name.toLowerCase().includes(searchTerm)
  const addedIds = new Set([...snapshot.addedContactIds, ...externalContacts.filter(person => person.added).map(person => person.id)])
  const addedContacts = directContacts.filter(person => addedIds.has(person.id) && matchesSearch(person))
  const organizationContacts = contacts.filter(person => !addedIds.has(person.id) && matchesSearch(person))
  const groupContacts = messagingGroupContacts(directory)
  const current = snapshot.conversations.find(item => item.id === selection)
  const conversationTitle = current?.title ?? '易沟通'
  const groupRoom = current?.kind === 'group'
    ? directory?.rooms.find(room => messagingConversationId('group', room.id) === current.id) : undefined
  const people = groupRoom ? [
    ...contacts.filter(person => groupRoom.memberIds.includes(person.id)),
    ...(groupRoom.externalMembers ?? [])
  ] : []
  const allPeople = directory ? [directory.self, ...(groupRoom ? people : directContacts)] : []
  const groupExternalIds = new Set([...externalIds, ...(groupRoom?.externalMembers ?? []).map(person => person.id)])
  const chosenMessage = thread.messages.find(message => message.id === menu?.id)
  const recent = snapshot.conversations
  const signedIn = snapshot.status !== 'signed-out'
  const permitted = signedIn && snapshot.status !== 'organization-required'
  const showWelcome = !current && permitted && snapshot.status !== 'connecting'
  const canCompose = permitted && (current?.kind === 'group' ? !!groupRoom :
    snapshot.status !== 'online' || directContacts.some(person => messagingConversationId('direct', person.id) === current?.id))

  useEffect(() => {
    if (dialog?.type === 'group-details' && (!groupRoom || current?.id !== dialog.conversationId)) setDialog(undefined)
  }, [current?.id, dialog, groupRoom])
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
  const saveAttachment = (attachment: MessagingAttachment) => void run(async () => {
    const result = await bridge.request({ action: 'save-attachment', attachmentId: attachment.id })
    return result.ok
  }, '暂时无法保存该文件').then(saved => { if (saved) tell('附件已保存') })
  const showMenu = (message: MessagingMessage, event: React.MouseEvent<HTMLElement>) => {
    const kind = event.type === 'contextmenu' ? 'context' : 'more'
    const anchor = event.currentTarget.getBoundingClientRect()
    const width = 184
    const height = messageActions(message, kind, canCompose, snapshot.accountId).length * 34 + 12
    const x = kind === 'context' ? event.clientX : anchor.right - width
    const y = kind === 'context' ? event.clientY
      : anchor.bottom + height + 12 <= win.innerHeight ? anchor.bottom + 4 : anchor.top - height - 4
    setMenu({ id: message.id, kind, ...(kind === 'more' && { trigger: event.currentTarget }),
      x: Math.max(8, Math.min(x, win.innerWidth - width - 8)),
      y: Math.max(8, Math.min(y, win.innerHeight - height - 8)) })
  }

  return <>
    {createPortal(active && <div className="im-sidebar" aria-label="易沟通会话和联系人">
      <div className="im-sidebar-heading">
        <div className="im-sidebar-tabs" role="tablist" aria-label="易沟通侧边栏" onKeyDown={event => {
          if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
            event.preventDefault()
            const next = view === 'recent' ? 'contacts' : 'recent'
            selectView(next)
            event.currentTarget.querySelectorAll<HTMLButtonElement>('[role=tab]')[next === 'recent' ? 0 : 1]?.focus()
          }
        }}>
          <button type="button" role="tab" aria-selected={view === 'recent'} tabIndex={view === 'recent' ? 0 : -1} onClick={() => selectView('recent')}>最近会话</button>
          <button type="button" role="tab" aria-selected={view === 'contacts'} tabIndex={view === 'contacts' ? 0 : -1} onClick={() => selectView('contacts')}>联系人</button>
        </div>
        <div className="im-sidebar-actions">
          {view === 'contacts' && <IconButton icon="search" label="搜索联系人" id={`${contactSearchId}-toggle`}
            aria-controls={contactSearchId} aria-expanded={searchOpen} onClick={() => setContactQuery(value => value === null ? '' : null)} />}
          <SidebarAddMenu disabled={!permitted || snapshot.status === 'connecting'} canCreate={snapshot.status === 'online'}
            create={() => setDialog({ type: 'create-group' })} add={() => setDialog({ type: 'add-contact' })} />
        </div>
      </div>
      {view === 'recent' ? <div className="im-recent" aria-label="最近会话">
        {recent.map(item => <button key={item.id} type="button" className="im-session" aria-current={item.id === selection ? 'true' : undefined}
          aria-label={item.unread ? `${item.title}，${item.unread} 条未读` : item.title} onClick={() => void select(item.id)}>
          <Avatar name={item.title} group={item.kind === 'group'} />
          <span className="im-session-text">
            <strong>{item.title}</strong>
            <small>{item.lastMessage && item.kind === 'group' ? `${namesById.get(item.lastMessage.senderId) ?? item.lastMessage.senderName}：` : ''}{summary(item.lastMessage) || '开始沟通'}</small>
          </span>
          <span className="im-session-meta"><time>{timeLabel(item.updatedAt)}</time>{item.unread > 0 && <i />}</span>
        </button>)}
        {!recent.length && <p className="im-sidebar-empty">{snapshot.status === 'connecting' ? '正在加载…' : '暂无会话'}</p>}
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
          {addedContacts.length > 0 && <section className="im-added-contacts" aria-label="已添加联系人">
            <p className="im-org-label">已添加</p>
            {addedContacts.map(person => <PersonRow key={person.id} person={person}
              detail={externalIds.has(person.id) ? '跨组织' : undefined} onClick={() => void createDirect(person.id)} />)}
          </section>}
          {directory?.organization && (!addedContacts.length || organizationContacts.length > 0) && <p className="im-org-label">{directory.organization.name}</p>}
          {organizationContacts.map(person => <PersonRow key={person.id} person={person} onClick={() => void createDirect(person.id)} />)}
          {!addedContacts.length && !organizationContacts.length && <p className="im-sidebar-empty">{searchTerm ? '没有匹配的联系人' : '暂无联系人'}</p>}
        </div>
      </>}
    </div>, sidebar)}
    <div className="im-layout" ref={chatScope} onKeyDown={event => {
      if (event.key !== 'Escape' || dialog || event.defaultPrevented) return
      if (menu) { event.stopPropagation(); setMenu(undefined) }
    }}>
      <div className="im-conversation">
        <header className="im-header workspace-app-topbar" ref={header}>
          <div className="workspace-app-title workspace-app-heading" title={conversationTitle}>
            <MessagingIcon name="chat" /><span>{conversationTitle}</span>
          </div>
          {snapshot.status === 'offline' && <button type="button" className="im-network-status" onClick={() => void refresh(true)}>离线 · 重连</button>}
          <span className="im-window-move" data-odyssey-window-move="" aria-hidden="true" />
          {current && <div className="im-header-tabs odyssey-segmented-tabs" role="tablist" aria-label="会话内容"
            onKeyDown={event => handleSegmentedTabKey(event, event.currentTarget)}>
            <span className="odyssey-segmented-thumb" aria-hidden="true" />
            <button type="button" role="tab" id={`${tabsId}-dialogue`} aria-controls={`${tabsId}-panel`}
              aria-selected={mode === 'dialogue'} tabIndex={mode === 'dialogue' ? 0 : -1} onClick={() => setMode('dialogue')}>
              沟通
            </button>
            <button type="button" role="tab" id={`${tabsId}-files`} aria-controls={`${tabsId}-panel`}
              aria-selected={mode === 'files'} tabIndex={mode === 'files' ? 0 : -1} onClick={() => { setMode('files'); setMenu(undefined) }}>
              文件
            </button>
          </div>}
          {current && groupRoom && <IconButton icon="people" label="群资料和成员" className="im-members-button"
            onClick={() => setDialog({ type: 'group-details', conversationId: current.id })} />}
        </header>
        <div className="im-conversation-content" id={`${tabsId}-panel`} role={current && 'tabpanel'}
          aria-labelledby={current ? `${tabsId}-${mode}` : undefined}>
          {current && signedIn ? mode === 'dialogue' ? <>
            <Messages key={current.id} messages={displayedMessages} accountId={snapshot.accountId ?? directory?.self.id}
              conversationId={current.id} group={current.kind === 'group'} people={allPeople} organization={directory?.organization?.name} organizationContacts={contacts}
              accountProfile={accountProfile} active={active} canSend={canCompose}
              canLoadEarlier={canLoadEarlier} loadingEarlier={loadingEarlier} selectedMenu={menu?.id} load={load}
              preview={preview} menu={showMenu} perform={perform} earlier={() => void earlier()} />
            {canCompose ? <div className="im-composer-wrap im-reading">
              <Composer key={current.id} draft={thread.draft} busy={busy} people={people} group={current.kind === 'group'}
                reply={displayedMessages.find(message => message.id === thread.draft.replyTo)}
                change={updateDraft} send={() => void send()} choose={() => void draftWork(id => bridge.request({ action: 'choose-files', conversationId: id }), '暂时无法选择附件')}
                attach={files => void addFiles(files)} paste={files => void addFiles(files)}
                remove={attachmentId => void draftWork(id => bridge.request({ action: 'remove-attachment', conversationId: id, attachmentId }), '移除附件失败')}
                preview={preview} annotate={image => setDialog({ type: 'annotate', file: image })}
                copyImage={image => void run(async () => {
                  const canvas = await draftImagePng(image, load, doc)
                  await win.navigator.clipboard.write([new ClipboardItem({ 'image/png': await canvasPng(canvas) })])
                  tell('已复制图片')
                }, '无法复制图片')}
                capture={recording => void draftWork(id => bridge.request({ action: recording ? 'capture-recording' : 'capture-screenshot', conversationId: id }), recording ? '暂时无法录屏' : '暂时无法截图')}
                load={load} report={tell} />
            </div> : <div className="im-composer-wrap im-reading im-read-only">仅可查看这台设备上的会话记录</div>}
          </> : <ConversationFiles messages={displayedMessages} load={load} preview={preview} save={saveAttachment} earlier={() => void earlier()} canLoadEarlier={canLoadEarlier} /> :
            <div className="im-empty">
              {showWelcome ? <WelcomeOrbs />
                : <span className="im-empty-icon"><MessagingIcon name={snapshot.status === 'organization-required' ? 'people' : 'chat'} /></span>}
              <strong>{snapshot.status === 'signed-out' ? '登录后使用易沟通' : snapshot.status === 'organization-required'
                ? '加入组织后开始沟通' : snapshot.status === 'connecting' ? '正在加载易沟通…' : '选择会话开始沟通'}</strong>
              {snapshot.status === 'organization-required' && <p>请联系管理员将你的账号加入组织。</p>}
              {snapshot.status === 'signed-out' && <button type="button" className="im-primary" onClick={() => win.dispatchEvent(new win.CustomEvent('sherlock:account-open'))}>登录</button>}
            </div>}
        </div>
      </div>
      {status && <div className="im-toast" role="status">{status}</div>}
    </div>
    {menu && chosenMessage && active && createPortal(<div className="im-context" ref={menuBox} role="menu" aria-label="消息操作"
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
      {messageActions(chosenMessage, menu.kind, canCompose, snapshot.accountId).map(item => <button key={item.action} type="button" role="menuitem" data-danger={item.action === 'remove'} disabled={!!item.unavailable} title={item.unavailable}
        onClick={() => perform(chosenMessage, item.action)}><MessagingIcon name={item.icon} />{item.label}</button>)}
    </div>, doc.body)}
    {dialog?.type === 'reveal' && <Modal name="打开文件所在文件夹" dismiss={() => setDialog(undefined)}>
      <div className="im-dialog-list im-reveal-files">
        {dialog.message.attachments.map(file => <button type="button" key={file.id} title={file.name} onClick={() => void revealAttachment(file)}>
          <MessagingIcon name="folder" /><span>{file.name}</span>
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
    {dialog?.type === 'create-group' && <CreateGroupDialog contacts={groupContacts} externalIds={externalIds} create={createGroup}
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
      <GroupDetailsDialog key={dialog.conversationId} room={groupRoom} self={directory.self} people={people}
        contacts={groupContacts} externalIds={groupExternalIds}
        online={snapshot.status === 'online'} manage={change => manageGroup(dialog.conversationId, change)}
        errorText={error => errorMessage(error, '暂时无法更新群组，请重试。')} dismiss={() => setDialog(undefined)} />}
    {dialog?.type === 'forward' && <ForwardDialog conversations={recent.filter(item => !item.readOnly)}
      additional={directContacts.filter(person => !recent.some(item => item.id === messagingConversationId('direct', person.id)))}
      forward={async (target, id) => {
        if (!target) { await forward(dialog.message, id); return }
        const created = await run(() => bridge.request({ action: 'create-direct', userId: id }), '暂时无法打开目标会话')
        if (created) await forward(dialog.message, created.id)
      }} dismiss={() => setDialog(undefined)} />}
    {dialog?.type === 'remove' && <Modal name="删除本地消息" dismiss={() => setDialog(undefined)}>
      <p className="im-dialog-text">这条消息会从你的这台设备上删除。其他成员仍可查看自己的记录。</p>
      <footer><button type="button" className="im-secondary" onClick={() => setDialog(undefined)}>取消</button>
        <button type="button" className="im-primary im-danger" onClick={() => void remove(dialog.message)}>确认删除</button></footer>
    </Modal>}
  </>
}

function ForwardDialog({ conversations, additional, forward, dismiss }: {
  conversations: MessagingConversation[]; additional: { id: string; name: string }[];
  forward: (newDirect: boolean, id: string) => Promise<void>; dismiss: () => void
}) {
  const [query, setQuery] = useState('')
  const [choice, setChoice] = useState<{ direct: boolean; id: string }>()
  const [busy, setBusy] = useState(false)
  return <Modal name="转发消息" dismiss={dismiss}>
    <label className="im-search"><MessagingIcon name="search" /><input autoFocus aria-label="搜索会话或联系人" placeholder="搜索会话或联系人"
      value={query} onChange={event => setQuery(event.target.value)} /></label>
    <div className="im-dialog-list">
      {conversations.filter(item => item.title.toLowerCase().includes(query.toLowerCase())).map(item =>
        <PersonRow key={item.id} person={{ id: item.id, name: item.title }} selected={choice?.id === item.id} onClick={() => setChoice({ id: item.id, direct: false })} />)}
      {additional.filter(person => person.name.toLowerCase().includes(query.toLowerCase())).map(person =>
        <PersonRow key={person.id} person={person} selected={choice?.id === person.id} onClick={() => setChoice({ id: person.id, direct: true })} />)}
    </div>
    <footer><button type="button" className="im-secondary" onClick={dismiss}>取消</button>
      <button type="button" className="im-primary" disabled={!choice || busy} onClick={() => {
        if (!choice || busy) return
        setBusy(true)
        void forward(choice.direct, choice.id).finally(() => setBusy(false))
      }}>转发</button></footer>
  </Modal>
}
