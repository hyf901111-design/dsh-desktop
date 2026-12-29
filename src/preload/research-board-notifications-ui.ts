import { chestNotificationMessage } from '../shared/cyclops-reward'
import { talkKey, talkLabels, talkTime, unreadTalks, type TalkAnnouncement, type TalkReceipt } from '../shared/theater-talks'
import { feedbackImagePicker } from './problem-feedback-images'
import { MAX_FEEDBACK_IMAGES, isFeedbackImage } from '../../packages/dsh-research-collaboration/feedback-images.js'
import { isFeedbackLog } from '../../packages/dsh-research-collaboration/feedback-log.js'
import { feedbackLogFilename, feedbackLogImportEvent, isFeedbackSessionId, readSessionFeedbackLog } from './session-feedback-log'
import centerStyles from './notification-center.css?inline'
import closeIcon from './notification-assets/close.svg?inline'
import emptyIcon from './notification-assets/empty.svg?inline'
import unreadIcon from './notification-assets/unread.svg?inline'
import type { UpdateStatus } from '../shared/contracts'
import { installSidebarNoticeStyles, noticeIcon, positionSidebarNotice } from './sidebar-notice'
import { updateErrorCopy, updateErrorStage, updateMessage } from './update-view'
import { normalizeUpdateNotification, readUpdateNotification, saveUpdateNotification, updateNotificationVersionInstalled } from './update-notification-store'
import { boardEditTime } from './research-board-presentation'
import {
  OPEN_NOTIFICATION_CENTER,
  type Notification,
  type NotificationCenterTarget,
  type ResearchBoardsBridge,
  type ResearchBoardsState
} from '../shared/research-boards'
import {
  boardButton,
  boardDialog,
  boardRoleLabel,
  installBoardUiStyles,
  requestBoardPageAction,
  unwrapBoardReply
} from './research-board-dialogs'
export type TalkNotifications = {
  getSnapshot(): { accountId: string | null; talks?: TalkAnnouncement[] } | undefined
  subscribe(listener: () => void): () => void
  read(accountId: string, items: TalkReceipt[]): Promise<void>
  open(accountId: string, talkId: number): void
}

export function mountResearchBoardNotifications(
  doc: Document,
  bridge: ResearchBoardsBridge,
  revealWorkspace?: () => void,
  loadFeedbackLog: (sessionId: string, signal: AbortSignal) => Promise<string> =
    (sessionId, signal) => readSessionFeedbackLog(doc.location.origin, sessionId,
      AbortSignal.any([signal, AbortSignal.timeout(25_000)])),
  announcements?: TalkNotifications
) {
  const win = doc.defaultView!
  installBoardUiStyles(doc)
  installSidebarNoticeStyles(doc)
  const styleId = 'sherlock-notification-center-style'
  if (!doc.getElementById(styleId)) {
    const style = doc.createElement('style')
    style.id = styleId
    style.textContent = centerStyles
    doc.head.append(style)
  }
  let state: ResearchBoardsState | undefined,
    bell: HTMLButtonElement | undefined,
    panel: HTMLElement | undefined,
    bubble: HTMLElement | undefined,
    filter: 'all' | 'unread' = 'all',
    disposed = false,
    lastSeq = -1,
    account = '',
    shown = new Map<string, number>(),
    queue: Notification[] = [],
    burst = 0,
    aggregate: Notification[] = []
  let panelSignature = ''
  function talks() {
    const snapshot = announcements?.getSnapshot()
    return account && account === snapshot?.accountId ? snapshot.talks ?? [] : []
  }
  function centerItems(): Notification[] {
    if (!state?.account.user) return []
    const regular = state.notifications.notifications
    const events = talks().map((talk): Notification => ({
      type: 'theaterTalk', notificationId: talkKey(talk), eventVersion: talk.revision,
      boardId: '', boardTitle: '方达剧院 · ' + talkLabels[talk.kind], createdAt: talk.updatedAt * 1000,
      readAt: talk.unread ? null : talk.updatedAt * 1000
    }))
    return events.length ? [...events, ...regular].sort((a, b) => b.createdAt - a.createdAt) : regular
  }
  let renderedFilter: 'all' | 'unread' | undefined
  let loadFailed = false
  let reconnecting = false
  const marking = new Set<{ ids: string[]; version?: string; all: boolean }>()
  let feedback: { text: string; retry?: () => Promise<void> } | undefined
  let feedbackAttachmentDialog: ReturnType<typeof boardDialog> | undefined
  let problemForm: HTMLFormElement | undefined
  let importProblemLog: ((sessionId: string) => Promise<void>) | undefined
  let pendingLog: AbortController | undefined
  let feedbackToast: HTMLElement | undefined
  let feedbackTimer: number | undefined
  let latestUpdateSeenAt: number | undefined
  const invitationStates = new Map<string, { pending?: 'accept' | 'decline'; failed?: 'accept' | 'decline'; error?: string }>()
  let activeNotification: Notification | undefined
  let latestUpdate = readUpdateNotification(win.localStorage)
  let liveUpdatePhase: UpdateStatus['phase'] | undefined
  let updateReadVersion = ''
  try { updateReadVersion = win.localStorage.getItem('ework.update.read') ?? '' } catch {}
  let countdown: ReturnType<typeof setTimeout> | undefined,
    remaining = 10000,
    started = 0,
    hover = false,
    focused = false
  const call = <T = unknown>(action: string, input: unknown = {}) =>
    unwrapBoardReply<T>(bridge.invoke(action, input))
  function persist() {
    try {
      win.localStorage.setItem(
        `sherlock.boards.displayed.${account}`,
        JSON.stringify([...shown].slice(-500))
      )
    } catch {}
  }
  function anchor(el: HTMLElement) {
    if (el.classList.contains('ework-sidebar-notice')) { positionSidebarNotice(doc, el); return }
    const sidebar = doc.querySelector<HTMLElement>('[data-dsh-sidebar-root]')
    const bounds = (doc.querySelector<HTMLElement>('.VOzbGW_nav') ?? sidebar)?.getBoundingClientRect()
    const width = Math.min(420, win.innerWidth - 24)
    el.style.left = `${Math.max(12, Math.min((bounds?.left ?? 0) + 18, win.innerWidth - width - 12))}px`
    // The footer stacks differently in the compact rail. Keep the whole
    // toggle clickable and let the list shrink on shorter windows.
    const rect = bell?.getBoundingClientRect()
    const bottom = rect?.height ? Math.max(12, Math.ceil(win.innerHeight - rect.top) + 10)
      : Math.min(82, Math.max(12, win.innerHeight - 112))
    el.style.bottom = `${bottom}px`
    el.style.maxHeight = `calc(100vh - ${bottom + 12}px)`
  }
  function pending(n: Notification) {
    return n.invitation?.status === 'pending'
  }
  function closeBubble(next = true) {
    clearTimeout(countdown)
    countdown = undefined
    bubble?.remove()
    bubble = undefined
    activeNotification = undefined
    aggregate = []
    if (next) showNext()
  }
  function pause() {
    if (countdown) {
      remaining = Math.max(0, remaining - (Date.now() - started))
      clearTimeout(countdown)
      countdown = undefined
    }
  }
  function resume() {
    if (doc.visibilityState === 'hidden' || hover || focused || !bubble || bubble.hasAttribute('data-notice-unpositioned') || countdown || ['downloading', 'preparing', 'downloaded', 'installing'].includes(liveUpdatePhase ?? '')) return
    for (const item of activeNotification ? [activeNotification] : aggregate) shown.set(item.notificationId, item.eventVersion)
    persist()
    started = Date.now()
    countdown = setTimeout(() => closeBubble(), remaining)
  }
  async function respond(
    n: Notification,
    decision: 'accept' | 'decline',
    root: HTMLElement
  ) {
    pause()
    const buttons = [...root.querySelectorAll('button')]
    buttons.forEach((b) => (b.disabled = true))
    root.querySelector('[role=status]')?.remove()
    const status = doc.createElement('p')
    status.role = 'status'
    root.append(status)
    status.textContent = decision === 'accept' ? '加入中…' : '处理中…'
    const pendingAction = root.closest('.srb-bubble')
      ? buttons[decision === 'accept' ? buttons.length - 1 : 0]
      : undefined
    const actionLabel = pendingAction?.textContent ?? ''
    if (pendingAction) {
      status.hidden = true
      pendingAction.textContent = status.textContent
    }
    try {
      const result = await replyToInvitation(n, decision)
      if (n.invitation)
        n.invitation.status =
          result.invitation?.status ??
          (decision === 'accept' ? 'accepted' : 'declined')
      status.textContent = decision === 'accept' ? '已加入' : '已拒绝'
      if (root.closest('.srb-bubble')) {
        root.replaceWith(record(n, true))
        setBubbleHeading(n)
      }
      root.querySelector('.srb-notification-actions')?.remove()
      if (decision === 'accept')
        root.append(
          boardButton(doc, '打开看板', () =>
            openBoardDestination(n.boardId).catch((e) => {
              status.textContent = e.message
            })
          )
        )
      if (panel && root.closest('.srb-bubble')) renderPanel()
      await refresh()
    } catch (error) {
      const e = error as Error & {
        details?: { invitation?: { status: string } }
      }
      if (e.details?.invitation && n.invitation) {
        n.invitation.status = e.details.invitation.status
        root.querySelector('.srb-notification-actions')?.remove()
      }
      if (pendingAction) pendingAction.textContent = actionLabel
      status.hidden = false
      status.textContent = e.message
      buttons.forEach((b) => (b.disabled = false))
    } finally {
      remaining = 10000
      resume()
    }
  }
  function icon(source: string, size: number, className = '') {
    const image = doc.createElement('img')
    image.src = source
    image.alt = ''
    image.width = size
    image.height = size
    if (className) image.className = className
    return image
  }
  function appendLines(row: HTMLElement, title: HTMLElement, subtitle: HTMLElement, createdAt?: number) {
    const lines = doc.createElement('div')
    lines.className = 'srb-notification-lines'
    const time = doc.createElement('time')
    time.className = 'srb-notification-time'
    const date = new Date(createdAt ?? NaN)
    if (Number.isFinite(date.getTime())) {
      const relative = boardEditTime(createdAt)
      time.textContent = relative === '刚刚' ? relative : relative + '前'
      time.title = date.toLocaleString()
      time.dateTime = date.toISOString()
    }
    const meta = doc.createElement('div')
    meta.className = 'srb-notification-meta'
    lines.append(title, time, subtitle, meta)
    if (row.dataset.unread === 'true') row.append(icon(unreadIcon, 5, 'srb-notification-unread'))
    row.append(lines)
    return meta
  }
  function clearFeedbackToast() {
    win.clearTimeout(feedbackTimer)
    feedbackToast?.remove()
    feedbackToast = undefined
  }
  function showFeedbackToast(message: string) {
    clearFeedbackToast()
    const toast = doc.createElement('div')
    toast.className = 'srb-notifications-toast'
    toast.role = 'status'
    toast.textContent = message
    feedbackToast = toast
    doc.body.append(toast)
    feedbackTimer = win.setTimeout(clearFeedbackToast, 2400)
  }
  async function respondInCenter(n: Notification, decision: 'accept' | 'decline') {
    if (invitationStates.get(n.notificationId)?.pending) return
    const operation = { pending: decision }
    invitationStates.set(n.notificationId, operation)
    renderPanel()
    try {
      const result = await replyToInvitation(n, decision)
      if (invitationStates.get(n.notificationId) !== operation) return
      if (n.invitation) n.invitation.status = result.invitation?.status ?? (decision === 'accept' ? 'accepted' : 'declined')
      invitationStates.delete(n.notificationId)
      renderPanel()
      void refresh().catch(() => {})
    } catch (error) {
      if (invitationStates.get(n.notificationId) !== operation) return
      const details = (error as Error & { details?: { invitation?: { status: string } } }).details
      if (details?.invitation && n.invitation) n.invitation.status = details.invitation.status
      invitationStates.set(n.notificationId, { failed: decision, error: decision === 'accept' ? '加入失败，请重试。' : '拒绝失败，请重试。' })
      renderPanel()
    }
  }
  function replyToInvitation(n: Notification, decision: 'accept' | 'decline') {
    return call<{ invitation: { status: string } }>('invitation.respond', {
      invitationId: n.invitation?.invitationId ?? n.invitation?.id,
      version: n.invitation?.version,
      decision
    })
  }
  async function openBoardDestination(boardId: string) {
    const openedPanel = panel
    await requestBoardPageAction(doc, 'open', boardId)
    if (panel !== openedPanel) return
    revealWorkspace?.()
    if (openedPanel) closePanel()
  }
  function appendCenterRecord(row: HTMLElement, n: Notification, title: HTMLElement, subtitle: HTMLElement) {
    const status = n.invitation?.status
    const operation = pending(n) ? invitationStates.get(n.notificationId) : undefined
    if (status === 'accepted') {
      row.dataset.openBoard = ''
      const open = async () => {
        const openedPanel = panel
        try {
          await openBoardDestination(n.boardId)
        } catch {
          if (panel === openedPanel) {
            feedback = { text: '打开看板失败，请重试。', retry: open }
            renderPanel()
          }
        }
      }
      const titleButton = boardButton(doc, n.boardTitle, open, '打开看板')
      titleButton.className = 'srb-notification-open'
      titleButton.title = n.boardTitle
      title.replaceChildren(titleButton)
      row.addEventListener('click', event => {
        if (!(event.target as Element).closest('button')) void open()
      })
    } else title.title = n.boardTitle
    subtitle.title = subtitle.textContent ?? ''
    const meta = appendLines(row, title, subtitle, n.createdAt)
    if (!n.readAt) appendMarkRead(meta, () => markRead([n.notificationId]), isMarkingMessage(n.notificationId))
    else meta.textContent = ({ accepted: '已加入', declined: '已拒绝', cancelled: '已撤销', expired: '已过期' } as Record<string, string>)[status ?? ''] ?? ''

    if (operation?.error) {
      const message = doc.createElement('p')
      message.className = 'srb-notification-error'
      message.role = 'alert'
      message.textContent = operation.error
      row.append(message)
    }
    if (pending(n)) {
      const actions = doc.createElement('div')
      actions.className = 'srb-notification-invitation-actions'
      const accept = boardButton(doc, operation?.pending === 'accept' ? '加入中…' : operation?.failed === 'accept' ? '重试加入' : '接受', () => respondInCenter(n, 'accept'))
      accept.className = 'srb-primary'
      const decline = boardButton(doc, operation?.pending === 'decline' ? '处理中…' : operation?.failed === 'decline' ? '重试拒绝' : '拒绝', () => respondInCenter(n, 'decline'))
      accept.disabled = decline.disabled = !!operation?.pending
      actions.append(accept, decline)
      row.append(actions)
    } else if (status === 'expired') {
      const disabled = boardButton(doc, '打开看板', () => {})
      disabled.disabled = true
      if (!n.readAt) meta.prepend(doc.createTextNode('已过期'))
      meta.append(disabled)
    }
    return row
  }
  function record(n: Notification, compact = false) {
    const row = doc.createElement('article')
    row.className = 'srb-notification'
    row.dataset.notificationId = n.notificationId
    row.dataset.unread = String(!n.readAt)
    if (!compact && !n.readAt && n.type !== 'theaterTalk') {
      row.addEventListener('click', () => {
        if (!n.readAt) void markRead([n.notificationId])
      })
    }
    const title = doc.createElement('p')
    title.textContent = n.boardTitle
    title.className = 'srb-notification-title'
    const actor = n.actor as { username?: string; userId?: string } | undefined
    const subtitle = doc.createElement('p')
    subtitle.className = 'srb-notification-subtitle'
    if (n.type === 'theaterTalk' && announcements) {
      const talk = talks().find(item => talkKey(item) === n.notificationId)
      if (talk) {
        const owner = account
        const open = () => {
          if (owner !== account || disposed) return
          closePanel()
          announcements!.open(owner, talk.id)
        }
        row.dataset.theaterTalk = String(talk.id)
        const button = boardButton(doc, n.boardTitle, open, '在公告中查看' + talk.title)
        button.className = 'srb-notification-open'
        title.replaceChildren(button)
        subtitle.textContent = talk.title + ' · ' + talk.speaker + '\n' + talkTime(talk) + ' 北京时间'
        row.addEventListener('click', event => {
          if (!(event.target as Element).closest('button')) open()
        })
        return appendCenterRecord(row, n, title, subtitle)
      }
    }
    if (n.type === 'quotaReset') {
      if (n.category === 'adminBroadcast') row.dataset.adminBroadcast = ''
      if (n.category === 'cyclopsChest') {
        row.dataset.cyclopsChest = ''
        subtitle.textContent = chestNotificationMessage(n)
      } else subtitle.textContent = typeof n.message === 'string' ? n.message : ''
      return appendCenterRecord(row, n, title, subtitle)
    }
    if (n.type === 'feedback') {
      row.dataset.problemFeedback = ''
      title.textContent = `${actor?.username ?? '用户'} 的问题反馈`
      subtitle.textContent = typeof n.message === 'string' ? n.message : ''
      const meta = appendLines(row, title, subtitle, n.createdAt)
      if (typeof n.logHash === 'string' && /^[a-f0-9]{64}$/u.test(n.logHash)) {
        const button = boardButton(doc, '查看会话日志', async () => {
          closePanel()
          const preview = boardDialog(doc, '会话诊断日志')
          feedbackAttachmentDialog = preview
          preview.dialog.addEventListener('close', () => {
            if (feedbackAttachmentDialog === preview) feedbackAttachmentDialog = undefined
          }, { once: true })
          await preview.run(async () => {
            const { log } = await call<{ log: string }>('notifications.feedbackLog', { notificationId: n.notificationId })
            if (!preview.dialog.isConnected) return
            if (!isFeedbackLog(log)) throw Error('无法读取会话日志。')
            const contents = doc.createElement('pre')
            contents.className = 'srb-feedback-log-content'
            contents.textContent = log
            preview.body.append(contents)
          }, '正在加载日志…')
        })
        button.className = 'srb-feedback-log-action'
        meta.parentElement?.append(button)
      }
      if (Array.isArray(n.imageHashes) && n.imageHashes.length) {
        const links = doc.createElement('div')
        links.className = 'srb-feedback-images'
        n.imageHashes.slice(0, MAX_FEEDBACK_IMAGES).forEach((_, position) => {
          const label = '查看图片 ' + (position + 1)
          links.append(boardButton(doc, label, async () => {
            closePanel()
            const preview = boardDialog(doc, label)
            feedbackAttachmentDialog = preview
            preview.dialog.dataset.imagePreviewDialog = ''
            preview.dialog.classList.add('srb-feedback-image-dialog')
            preview.dialog.addEventListener('close', () => {
              if (feedbackAttachmentDialog === preview) feedbackAttachmentDialog = undefined
            }, { once: true })
            await preview.run(async () => {
              const result = await call<{ image: string }>('notifications.feedbackImage', { notificationId: n.notificationId, position })
              if (!preview.dialog.isConnected) return
              if (!isFeedbackImage(result.image)) throw new Error('无法读取这张图片。')
              const image = doc.createElement('img')
              image.alt = label
              image.src = result.image
              preview.body.append(image)
            }, '正在加载图片…')
          }))
        })
        meta.parentElement?.append(links)
      }
      if (!n.readAt) appendMarkRead(meta, () => markRead([n.notificationId]), isMarkingMessage(n.notificationId))
      return row
    }
    const ownResult = actor?.userId === state?.account.user?.userId
    const result =
      n.invitation?.status === 'accepted'
        ? '接受'
        : n.invitation?.status === 'declined'
          ? '拒绝'
          : '处理'
    subtitle.textContent =
      n.type === 'invitationResult'
        ? ownResult
          ? n.invitation?.status === 'accepted'
            ? '你已加入这份协作看板'
            : `你已${result}邀请`
          : `${actor?.username ?? '成员'}${result}了你的邀请`
        : n.type === 'invitation'
          ? `${actor?.username ?? '成员'} 邀请你加入 · ${boardRoleLabel(String(n.invitation?.role ?? 'editor'))}`
          : ({
              memberRemoved: '你已被移出协作',
              sharingCancelled: '共享已取消',
              roleChanged: '协作权限已变更',
              invitationCancelled: '协作邀请已撤销',
              boardArchived: '协作看板已归档',
              boardRestored: '协作看板已恢复',
              sharingReopened: '协作看板重新开放'
            }[n.type] ?? '协作状态更新')
    if (!compact) return appendCenterRecord(row, n, title, subtitle)
    const time = doc.createElement('small')
    time.textContent = boardEditTime(n.createdAt)
    time.title = new Date(n.createdAt).toLocaleString()
    if (compact) {
      title.textContent = pending(n) ? `${actor?.username ?? '成员'} · ${n.boardTitle}` : `${n.boardTitle} · 协作`
      subtitle.textContent = pending(n) ? `${boardRoleLabel(String(n.invitation?.role ?? 'editor'))} · ${boardEditTime(n.createdAt)}` : subtitle.textContent
      row.append(title)
      if (pending(n)) row.append(subtitle)
    } else row.append(title, subtitle, time)
    if (pending(n)) {
      const controls = doc.createElement('div')
      controls.className = 'srb-notification-actions'
      controls.append(
        boardButton(doc, '拒绝', () => respond(n, 'decline', row)),
        boardButton(doc, '接受', () => respond(n, 'accept', row))
      )
      controls.lastElementChild?.classList.add('srb-primary')
      row.append(controls)
    } else {
      const status = doc.createElement('p')
      status.textContent =
        (
          {
            accepted: '已加入',
            declined: '已拒绝',
            cancelled: '已撤销',
            expired: '已过期'
          } as Record<string, string>
        )[String(n.invitation?.status)] ?? ''
      status.className = 'srb-notification-status'
      const footer = doc.createElement('div')
      footer.className = 'srb-notification-footer'
      if (!compact || n.invitation?.status !== 'accepted') footer.append(status)
      footer.classList.add('ework-notice-actions')
      row.append(footer)
      if (n.invitation?.status === 'accepted') {
        footer.append(
          boardButton(doc, '打开看板', () =>
            openBoardDestination(n.boardId)
          )
        )
        if (compact) footer.lastElementChild?.classList.add('ework-notice-primary')
      }
    }
    return row
  }
  function updateRecord() {
    const row = doc.createElement('article')
    const version = latestUpdate?.availableVersion ?? ''
    row.className = 'srb-notification'
    row.dataset.updateNotification = version
    row.dataset.unread = String(updateUnread())
    const title = doc.createElement('p')
    title.className = 'srb-notification-title'
    title.textContent = `版本更新 · ${version}`
    const message = doc.createElement('p')
    message.className = 'srb-notification-subtitle'
    message.textContent = latestUpdate && liveUpdatePhase === latestUpdate.phase ? updateMessage(latestUpdate, 'zh') : ''
    const actions = appendLines(row, title, message, latestUpdateSeenAt)
    const details = () => {
      const browserPage = doc.querySelector('.eb-root:not([hidden])[data-native-page=true]')
      closePanel()
      revealWorkspace?.()
      if (!browserPage && latestUpdate?.releaseNotes && liveUpdatePhase === latestUpdate.phase &&
          ['available', 'downloading', 'preparing', 'downloaded', 'error'].includes(latestUpdate.phase)) {
        doc.dispatchEvent(new win.CustomEvent('ework-update-action', { detail: 'show' }))
      } else doc.dispatchEvent(new win.Event('ework-open-about'))
    }
    actions.append(boardButton(doc, '详情', details))
    row.addEventListener('click', event => {
      if (updateUnread()) void markRead([], version)
      if (!(event.target as Element).closest('button')) details()
    })
    if (liveUpdatePhase === latestUpdate?.phase && (latestUpdate?.phase === 'available' || latestUpdate?.phase === 'downloaded' || latestUpdate?.phase === 'error')) actions.append(boardButton(doc, latestUpdate.phase === 'downloaded' ? '重启更新' : latestUpdate.phase === 'available' ? '更新' : updateErrorCopy(latestUpdate, 'zh').retryLabel, () => { doc.dispatchEvent(new win.CustomEvent('ework-update-action', { detail: latestUpdate?.phase === 'downloaded' ? 'install' : latestUpdate?.phase === 'error' ? 'retry' : 'download' })) }))
    if (updateUnread()) appendMarkRead(actions, () => markRead([], version), [...marking].some(operation => operation.version === version))
    return row
  }
  function isMarkingMessage(id: string) {
    return [...marking].some(operation => operation.ids.includes(id))
  }
  function appendMarkRead(parent: HTMLElement, onRead: () => Promise<void>, pending = false) {
    const button = boardButton(doc, pending ? '标记中…' : '标为已读', onRead, '标记已读')
    button.classList.add('srb-notification-mark-read')
    button.disabled = pending
    parent.append(button)
  }
  function updateUnread() {
    return !!latestUpdate?.availableVersion && latestUpdate.availableVersion !== updateReadVersion
  }
  let leaving: HTMLElement | undefined
  let swing: Animation | undefined
  const motion = () => !win.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  function toggleFromBell() {
    const icon = bell?.querySelector<HTMLElement>('.srb-bell-icon')
    swing?.cancel()
    if (icon && motion()) {
      swing = icon.animate?.([0, -16, 13, -8, 4, 0].map(angle => ({
        transformOrigin: '50% 15%', transform: `rotate(${angle}deg)`, easing: 'ease-in-out'
      })), 370)
    }
    openPanel()
  }
  function closePanel() {
    const current = panel
    panel = undefined
    panelSignature = ''
    renderedFilter = undefined
    feedback = undefined
    clearFeedbackToast()
    bell?.setAttribute('aria-expanded', 'false')
    bell?.focus()
    if (!current) return
    // The native browser layer owns the whole fade. Restoring this copy would
    // briefly expose only the part of the panel outside the live webpage.
    if (current.dataset.browserProjected === 'true') { current.remove(); return }
    current.inert = true
    current.setAttribute('aria-hidden', 'true')
    const fade = motion() && current.animate?.(
      [{opacity: win.getComputedStyle(current).opacity}, {opacity: 0}],
      {duration: 125, easing: 'ease-in', fill: 'forwards'})
    if (!fade) { current.remove(); return }
    leaving = current
    fade.onfinish = fade.oncancel = () => {
      current.remove()
      if (leaving === current) leaving = undefined
    }
  }
  async function markAllRead() {
    const ids = centerItems().filter(n => !n.readAt).map(n => n.notificationId)
    await markRead(ids, updateUnread() ? latestUpdate?.availableVersion : undefined, true)
  }
  async function markRead(ids: string[], version?: string, all = false) {
    ids = ids.filter(id => !isMarkingMessage(id))
    if (version === updateReadVersion || version !== latestUpdate?.availableVersion) version = undefined
    if (!ids.length && !version) return
    const openedPanel = panel, owner = account, generation = state?.account.generation
    const operation = { ids, version, all }
    marking.add(operation)
    feedback = undefined
    renderPanel()
    const current = () => !disposed && marking.has(operation) && owner === account && generation === state?.account.generation
    try {
      const receipts = talks().filter(talk => talk.unread && ids.includes(talkKey(talk))).map(({ id, revision }) => ({ id, revision }))
      const regular = ids.filter(id => !id.startsWith('theater:'))
      if (receipts.length) await announcements?.read(owner, receipts)
      for (let start = 0; start < regular.length; start += 100) {
        if (!current()) return
        await call('notifications.read', { notificationIds: regular.slice(start, start + 100) })
      }
      if (!current()) return
      if (version && version === latestUpdate?.availableVersion) {
        updateReadVersion = version
        try { win.localStorage.setItem('ework.update.read', version) } catch {}
      }
      if (regular.length) await refresh()
      reconcile()
      if (all && panel === openedPanel && current()) showFeedbackToast('已全部标为已读')
    } catch {
      if (openedPanel && panel === openedPanel && current()) {
        feedback = { text: '标记已读失败，请重试。', retry: all ? markAllRead : () => markRead(ids, version) }
      }
    } finally {
      if (marking.delete(operation) && !disposed) renderPanel()
    }
  }
  async function retryConnection() {
    if (reconnecting) return
    reconnecting = true
    loadFailed = false
    renderPanel()
    try {
      await call('boards.refresh')
      await refresh()
    } catch {
      loadFailed = true
    } finally {
      reconnecting = false
      renderPanel()
    }
  }
  function clearProblemLogImport() {
    pendingLog?.abort()
    pendingLog = undefined
    importProblemLog = undefined
  }
  function activeFeedbackComposer() {
    const visible = [...doc.querySelectorAll<HTMLTextAreaElement>('textarea[data-odyssey-file-reference-session]')]
      .filter(input => !input.closest('[hidden], [inert], [aria-hidden=true], [data-workspace-surface-hidden], [data-odyssey-subagent-panel]'))
    return visible.find(input => input === doc.activeElement) ??
      visible.find(input => input.closest('#odyssey-right-workspace-panel')) ?? visible[0]
  }
  function openProblemForm() {
    if (!panel || !account || problemForm) return
    const form = doc.createElement('form')
    problemForm = form
    form.className = 'srb-problem-form'
    const label = doc.createElement('label')
    label.textContent = '问题反馈'
    const input = doc.createElement('textarea')
    input.maxLength = 2000
    input.placeholder = '请描述遇到的问题'
    label.append(input)
    const status = doc.createElement('p')
    status.role = 'status'
    const actions = doc.createElement('div')
    const leave = () => {
      clearProblemLogImport()
      problemForm = undefined
      panelSignature = ''
      renderPanel()
      panel?.querySelector<HTMLButtonElement>('[data-problem-feedback-entry]')?.focus()
    }
    const back = boardButton(doc, '返回', leave)
    const send = doc.createElement('button')
    send.type = 'submit'
    send.className = 'srb-primary'
    send.textContent = '发送反馈'
    send.disabled = true
    let operationId = win.crypto.randomUUID()
    let log: string | undefined
    const logAttachment = doc.createElement('div')
    logAttachment.className = 'srb-problem-log'
    const currentSession = activeFeedbackComposer()?.dataset.odysseyFileReferenceSession
    let feedbackSessionId = isFeedbackSessionId(currentSession) ? currentSession : undefined
    const attach = boardButton(doc, '导入当前会话日志', () => {
      if (feedbackSessionId) void importProblemLog?.(feedbackSessionId)
    })
    attach.className = 'srb-problem-import'
    attach.hidden = !feedbackSessionId
    const picker = feedbackImagePicker(doc, form, status, update)
    function update(contentChanged: boolean) {
      if (contentChanged) operationId = win.crypto.randomUUID()
      attach.hidden = !!log || !feedbackSessionId
      attach.disabled = !!pendingLog
      send.disabled = !!pendingLog || picker.busy || (!input.value.trim() && !picker.images.length && !log)
    }
    function renderLog() {
      logAttachment.replaceChildren()
      if (!log) return
      const details = doc.createElement('details')
      const summary = doc.createElement('summary')
      summary.textContent = feedbackLogFilename
      const contents = doc.createElement('pre')
      contents.className = 'srb-feedback-log-content'
      contents.textContent = log
      details.append(summary, contents)
      const remove = boardButton(doc, '移除日志', () => {
        pendingLog?.abort()
        pendingLog = undefined
        log = undefined
        status.textContent = ''
        renderLog()
        update(true)
        input.focus()
      })
      logAttachment.append(details, remove)
    }
    importProblemLog = async sessionId => {
      if (form.inert) return
      if (feedbackSessionId && feedbackSessionId !== sessionId) {
        log = undefined
        renderLog()
        update(true)
      }
      feedbackSessionId = sessionId
      pendingLog?.abort()
      const request = new win.AbortController()
      pendingLog = request
      status.textContent = '正在导入会话日志…'
      update(false)
      try {
        const next = await loadFeedbackLog(sessionId, request.signal)
        if (pendingLog !== request || problemForm !== form) return
        if (!isFeedbackLog(next)) throw Error('Invalid feedback log')
        const changed = log !== next
        log = next
        renderLog()
        status.textContent = '会话日志已添加'
        update(changed)
      } catch {
        if (pendingLog === request && problemForm === form) {
          status.textContent = '会话日志导入失败，可点击导入按钮重试。'
        }
      } finally {
        if (pendingLog === request && problemForm === form) {
          pendingLog = undefined
          update(false)
        }
      }
    }
    input.oninput = () => update(true)
    form.onsubmit = async event => {
      event.preventDefault()
      if (send.disabled || form.inert) return
      form.inert = true
      send.disabled = true
      status.textContent = '正在发送…'
      try {
        await call('notifications.feedback', { operationId, message: input.value.trim(),
          ...(picker.images.length ? { images: [...picker.images] } : {}), ...(log ? { log } : {}) })
        if (problemForm !== form) return
        leave()
        if (panel) showFeedbackToast('反馈已发送')
      } catch (error) {
        if (problemForm !== form) return
        const code = (error as { code?: string }).code
        status.textContent = code === 'RATE_LIMITED' ? '发送过于频繁，请稍后重试。' : '反馈发送失败，请稍后重试。'
        form.inert = false
        send.disabled = false
        input.focus()
      }
    }
    actions.className = 'srb-problem-actions'
    actions.append(picker.add, back, send)
    form.append(label, picker.files, picker.previews, logAttachment, attach, status, actions)
    panel.replaceChildren(form)
    anchor(panel)
    input.focus()
  }
  function renderPanel() {
    if (!panel) return
    if (problemForm) {
      if (!panel.contains(problemForm)) panel.replaceChildren(problemForm)
      anchor(panel)
      return
    }
    // Transfer ticks must not replace controls between pointerdown and click.
    const notifications = centerItems()
    const signature = JSON.stringify([filter, state?.account.status, state?.account.user?.userId,
      notifications, updateReadVersion,
      latestUpdate?.availableVersion, latestUpdate?.phase, latestUpdate?.errorStage, latestUpdate?.failureReason, liveUpdatePhase,
      [...marking], feedback, loadFailed, reconnecting, [...invitationStates]])
    if (signature === panelSignature) {
      const message = panel.querySelector('[data-update-notification] .srb-notification-subtitle')
      if (message) message.textContent = latestUpdate && liveUpdatePhase === latestUpdate.phase ? updateMessage(latestUpdate, 'zh') : ''
      return
    }
    panelSignature = signature
    const scrollTop = renderedFilter === filter ? panel.querySelector('.srb-notification-list')?.scrollTop ?? 0 : 0
    renderedFilter = filter
    const active = panel.contains(doc.activeElement) ? doc.activeElement as HTMLElement : undefined
    const activeFilter = active?.dataset.notificationFilter
    const activeLabel = active?.getAttribute('aria-label')
    const activeId = active?.closest<HTMLElement>('[data-notification-id]')?.dataset.notificationId
    panel.replaceChildren()
    const header = doc.createElement('header')
    const heading = doc.createElement('h2')
    heading.textContent = '消息中心'
    header.append(heading)
    const unread = notifications.filter(n => !n.readAt).length + Number(updateUnread())
    const read = boardButton(doc, [...marking].some(operation => operation.all) ? '标记中…' : '全部已读', markAllRead, '全部已读')
    read.className = 'srb-notifications-text-action'
    read.disabled = unread === 0 || marking.size > 0
    const report = boardButton(doc, '问题反馈', openProblemForm)
    report.className = 'srb-notifications-text-action'
    report.dataset.problemFeedbackEntry = ''
    report.disabled = !account
    if (!account) report.title = '请先登录账号再发送反馈'
    header.append(report, read)
    const close = boardButton(doc, '', closePanel, '关闭消息中心')
    close.className = 'srb-notifications-close'
    close.append(icon(closeIcon, 12))
    header.append(close)
    const tabs = doc.createElement('nav')
    tabs.role = 'tablist'
    tabs.setAttribute('aria-label', '消息筛选')
    for (const [key, label] of [['all', '全部'], ['unread', `未读 ${unread}`]] as const) {
      const tab = boardButton(doc, label, () => {
        filter = key
        renderPanel()
        panel?.querySelector<HTMLButtonElement>(`[data-notification-filter="${key}"]`)?.focus()
      })
      tab.role = 'tab'
      tab.dataset.notificationFilter = key
      tab.id = `srb-notifications-tab-${key}`
      tab.setAttribute('aria-controls', 'srb-notifications-list')
      tab.setAttribute('aria-selected', String(filter === key))
      tab.tabIndex = filter === key ? 0 : -1
      tabs.append(tab)
    }
    panel.append(header, tabs)
    const list = doc.createElement('div')
    list.className = 'srb-notification-list'
    list.id = 'srb-notifications-list'
    list.role = 'tabpanel'
    list.setAttribute('aria-labelledby', `srb-notifications-tab-${filter}`)
    if (latestUpdate && (filter === 'all' || updateUnread())) list.append(updateRecord())
    const items = notifications.filter(n => filter === 'all' || !n.readAt)
    for (const n of items) list.append(record(n))
    const cached = notifications.length > 0 || !!latestUpdate
    const loading = reconnecting || (!state && !loadFailed) || state?.account.status === 'loading'
    const unavailable = loadFailed || state?.account.status === 'unavailable'
    if (!list.childElementCount) {
      if (!cached && loading) {
        list.setAttribute('aria-busy', 'true')
        for (let index = 0; index < 3; index++) {
          const skeleton = doc.createElement('div')
          skeleton.className = 'srb-notification-skeleton'
          skeleton.setAttribute('aria-hidden', 'true')
          skeleton.append(doc.createElement('span'), doc.createElement('span'), doc.createElement('span'))
          list.append(skeleton)
        }
      } else {
        const empty = doc.createElement('div')
        empty.className = 'srb-notification-empty'
        const title = doc.createElement('strong')
        const initialError = !cached && unavailable
        title.textContent = initialError ? '消息加载失败' : filter === 'unread' ? '暂无未读消息' : '暂无消息'
        const description = doc.createElement('p')
        description.textContent = initialError ? '请检查连接后重试' : filter === 'unread' ? '新的未读消息会出现在这里' : '协作邀请和版本更新会显示在这里'
        empty.append(icon(emptyIcon, 22), title, description)
        if (initialError) {
          const retry = boardButton(doc, '重试', retryConnection)
          retry.className = 'srb-primary'
          empty.append(retry)
        } else if (filter === 'unread') {
          empty.append(boardButton(doc, '查看全部', () => panel?.querySelector<HTMLButtonElement>('[data-notification-filter=all]')?.click()))
        }
        list.append(empty)
      }
    }
    panel.append(list)
    if (cached && (loading || unavailable)) {
      const status = doc.createElement('div')
      status.className = 'srb-notifications-service'
      status.role = 'status'
      status.textContent = loading ? '正在重连协作服务…' : '协作服务暂不可用。'
      if (!loading) status.append(boardButton(doc, '重试连接', retryConnection))
      panel.append(status)
    }
    if (feedback) {
      const status = doc.createElement('div')
      status.className = 'srb-notifications-feedback'
      status.role = 'alert'
      status.textContent = feedback.text
      if (feedback.retry) status.append(boardButton(doc, '重试', feedback.retry))
      panel.append(status)
    }
    list.scrollTop = scrollTop
    anchor(panel)
    if (active) {
      const replacement = [...panel.querySelectorAll<HTMLButtonElement>('button')].find(button => activeFilter
        ? button.dataset.notificationFilter === activeFilter
        : button.getAttribute('aria-label') === activeLabel && button.closest<HTMLElement>('[data-notification-id]')?.dataset.notificationId === activeId)
      ;(replacement ?? panel.querySelector<HTMLButtonElement>('[aria-selected=true]'))?.focus()
    }
  }
  function showNext() {
    if (disposed || doc.visibilityState === 'hidden' || bubble || !bell || !state?.account.user) return
    if (burst >= 3 && queue.length) {
      aggregate.push(...queue)
      queue = []
    }
    // A startup summary can be waiting for the sidebar while newer invitations
    // arrive. Show the summary first so closing a newer bubble cannot erase it.
    const n = aggregate.length ? undefined : queue.shift()
    if (!n && !aggregate.length) {
      burst = 0
      return
    }
    activeNotification = n
    bubble = doc.createElement('aside')
    bubble.className = 'srb-bubble ework-sidebar-notice'
    bubble.setAttribute('aria-live', 'polite')
    bubble.setAttribute('aria-label', n ? '新的协作邀请' : '协作邀请提醒')
    const head = doc.createElement('header')
    const title = doc.createElement('strong')
    title.textContent = n ? '收到协作邀请' : `还有 ${aggregate.length} 条协作邀请`
    const close = boardButton(doc, '', () => closeBubble(), '关闭提醒')
    close.className = 'ework-notice-close'
    close.append(noticeIcon(doc, 'close'))
    head.append(noticeIcon(doc, 'users'), title, close)
    bubble.append(head)
    if (n) {
      burst++
      bubble.append(record(n, true))
    } else {
      const description = doc.createElement('p')
      description.textContent = '前往消息中心统一处理。'
      description.className = 'ework-notice-description'
      bubble.append(description)
      const actions = doc.createElement('div')
      actions.className = 'ework-notice-actions'
      bubble.append(actions)
      actions.append(
        boardButton(doc, '查看消息', () => {
          closeBubble(false)
          openPanel()
        })
      )
      actions.lastElementChild?.classList.add('ework-notice-primary')
    }
    doc.body.append(bubble)
    anchor(bubble)
    remaining = 10000
    hover = false
    focused = false
    bubble.addEventListener('pointerenter', () => {
      hover = true
      pause()
    })
    bubble.addEventListener('pointerleave', () => {
      hover = false
      resume()
    })
    bubble.addEventListener('focusin', () => {
      focused = true
      pause()
    })
    bubble.addEventListener('focusout', () => {
      queueMicrotask(() => {
        focused = !!bubble?.contains(doc.activeElement)
        resume()
      })
    })
    bubble.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        closeBubble()
      }
    })
    resume()
  }
  function setBubbleHeading(n: Notification) {
    const title = bubble?.querySelector('header strong')
    if (title) title.textContent = pending(n) ? '收到协作邀请' : n.invitation?.status === 'accepted' ? '已加入协作看板' : '协作邀请已处理'
    const icon = bubble?.querySelector('header .ework-notice-icon')
    if (icon && !pending(n)) icon.replaceWith(noticeIcon(doc, 'check'))
  }
  function reconcileActiveBubble() {
    if (!bubble || !activeNotification) return
    const next = state?.notifications.notifications.find(
      (n) => n.notificationId === activeNotification!.notificationId
    )
    if (next && JSON.stringify(next) === JSON.stringify(activeNotification))
      return
    const previous = bubble.querySelector('.srb-notification')
    if (!previous) return
    const focus = doc.activeElement as HTMLElement | null
    const hadFocus = !!focus && previous.contains(focus)
    const label = focus?.getAttribute('aria-label') ?? focus?.textContent
    pause()
    if (next) {
      activeNotification = next
      const row = record(next, true)
      setBubbleHeading(next)
      previous.replaceWith(row)
      if (hadFocus) {
        const target =
          [...row.querySelectorAll('button')].find(
            (b) => (b.getAttribute('aria-label') ?? b.textContent) === label
          ) ?? bubble.querySelector<HTMLButtonElement>('header button')
        target?.focus()
      }
    } else {
      previous.textContent = '此邀请已不可用，请在消息中心查看最新状态。'
      if (hadFocus)
        bubble.querySelector<HTMLButtonElement>('header button')?.focus()
      activeNotification = undefined
    }
    focused = bubble.contains(doc.activeElement)
    resume()
  }
  function openPanel() {
    if (panel) { closePanel(); return }
    leaving?.remove()
    leaving = undefined
    filter = 'all'
    panel = doc.createElement('section')
    panel.className = 'srb-notifications'
    panel.role = 'dialog'
    panel.setAttribute('aria-label', '消息中心')
    doc.body.append(panel)
    bell?.setAttribute('aria-expanded', 'true')
    renderPanel()
    if (motion()) panel.animate?.([{opacity: 0}, {opacity: 1}], {duration: 165, easing: 'ease-out'})
    if (problemForm) problemForm.querySelector('textarea')?.focus()
    else panel.querySelector<HTMLButtonElement>('[aria-selected=true]')?.focus()
  }
  async function showNativeTarget(target?: NotificationCenterTarget) {
    if (target && account !== target.accountId) {
      try { await refresh() } catch { return }
      if (account !== target.accountId) return
    }
    if (disposed) return
    if (!panel) openPanel()
    if (!target || problemForm) return
    filter = 'all'
    renderPanel()
    const row = [...(panel?.querySelectorAll<HTMLElement>('[data-notification-id]') ?? [])]
      .find(item => item.dataset.notificationId === target.notificationId)
    if (!row) return
    row.tabIndex = -1
    row.focus({ preventScroll: true })
    row.scrollIntoView({ block: 'nearest' })
  }
  const receiveNativeTarget = (event: Event) => void showNativeTarget((event as CustomEvent<NotificationCenterTarget>).detail)
  doc.addEventListener(OPEN_NOTIFICATION_CENTER, receiveNativeTarget)
  const receiveLogImport = (event: Event) => {
    const id = (event as CustomEvent).detail?.sessionId
    if (!isFeedbackSessionId(id) || disposed) return
    if (!account) {
      showFeedbackToast('请先登录账号再发送反馈')
      return
    }
    if (!panel) openPanel()
    openProblemForm()
    void importProblemLog?.(id)
  }
  doc.addEventListener(feedbackLogImportEvent, receiveLogImport)
  function reconcile() {
    if (disposed) return
    const host = doc.querySelector('[data-research-board-bell-host]')
    if (!host) return
    if (!bell?.isConnected || bell.parentElement !== host) {
      bell?.remove()
      bell = boardButton(doc, '', toggleFromBell, '消息中心')
      bell.className = 'srb-bell'
      bell.setAttribute('aria-haspopup', 'dialog')
      bell.setAttribute('aria-expanded', String(!!panel))
      bell.innerHTML = '<span class="srb-bell-icon" aria-hidden="true"></span>'
      host.append(bell)
    }
    if (panel) anchor(panel)
    const unread = (state?.account.user ? state.notifications.unreadCount : 0) + unreadTalks(talks()) + Number(updateUnread())
    bell.dataset.unread = String(unread > 0)
    bell.setAttribute('aria-description', unread ? `${unread} 条未读消息` : '')
    showNext()
    if (bubble) { anchor(bubble); resume() }
  }
  function receive(next: ResearchBoardsState) {
    if (disposed || next.eventSeq < lastSeq) return
    lastSeq = next.eventSeq
    const id = next.account.user?.userId ?? ''
    const changedAccount = id !== account
    if (changedAccount) {
      closeBubble(false)
      feedbackAttachmentDialog?.close()
      feedbackAttachmentDialog = undefined
      clearProblemLogImport()
      problemForm = undefined
      if (panel && account) closePanel()
      leaving?.remove()
      leaving = undefined
      queue = []
      aggregate = []
      burst = 0
      account = id
      marking.clear()
      invitationStates.clear()
      shown = new Map()
      try {
        shown = new Map(
          JSON.parse(
            win.localStorage.getItem(
              `sherlock.boards.displayed.${account}`
            ) ?? '[]'
          )
        )
      } catch {}
    }
    state = next
    loadFailed = false
    const outstanding = new Map(next.notifications.notifications.filter(pending).map(n => [n.notificationId, n]))
    const currentItems = (items: Notification[]) => items.flatMap(n => outstanding.get(n.notificationId) ?? [])
    queue = currentItems(queue)
    aggregate = currentItems(aggregate)
    if (bubble && !activeNotification) {
      if (!aggregate.length) closeBubble(false)
      else {
        const title = bubble.querySelector('strong')
        const text = `还有 ${aggregate.length} 条协作邀请`
        if (title && title.textContent !== text) title.textContent = text
      }
    }
    const queued = new Set([...queue, ...aggregate].map(n => n.notificationId))
    const fresh = [...outstanding.values()].filter(n =>
      !queued.has(n.notificationId) && (shown.get(n.notificationId) ?? -1) < n.eventVersion
    )
    // Keep a single invitation actionable. A backlog discovered on sign-in
    // should use one reminder and is persisted only after it becomes visible.
    const summarize = changedAccount && fresh.length > 1
    for (const n of fresh) {
      if (
        activeNotification?.invitation?.invitationId &&
        activeNotification.invitation.invitationId ===
          n.invitation?.invitationId
      ) {
        continue
      }
      if (summarize) aggregate.push(n)
      else queue.push(n)
    }
    persist()
    reconcileActiveBubble()
    reconcile()
    renderPanel()
  }
  async function refresh() {
    receive(await bridge.getSnapshot())
  }
  const receiveUpdate = () => {
    try {
      const update = JSON.parse(doc.documentElement.dataset.eworkUpdateStatus ?? 'null') as UpdateStatus | null
      liveUpdatePhase = update?.phase
      // A historical version supplies the record identity, not the failed operation.
      const next = normalizeUpdateNotification(update) ?? (['error', 'up-to-date'].includes(update?.phase ?? '') && latestUpdate ? normalizeUpdateNotification({ ...update, availableVersion: latestUpdate.availableVersion, errorStage: update?.phase === 'error' ? updateErrorStage(update) : undefined }) : undefined)
      if (next) {
        if (update?.availableVersion && (!latestUpdateSeenAt || latestUpdate?.availableVersion !== next.availableVersion)) latestUpdateSeenAt = Date.now()
        latestUpdate = next
        saveUpdateNotification(win.localStorage, next)
      }
      else if (latestUpdate?.availableVersion && update?.currentVersion && updateNotificationVersionInstalled(update.currentVersion, latestUpdate.availableVersion)) {
        latestUpdate = { currentVersion: update.currentVersion, availableVersion: latestUpdate.availableVersion, phase: 'up-to-date', manual: false }
        liveUpdatePhase = 'up-to-date'
        saveUpdateNotification(win.localStorage, latestUpdate)
      }
      if (['downloading', 'preparing', 'downloaded', 'installing'].includes(update?.phase ?? '')) pause()
      else resume()
      reconcile()
      renderPanel()
    } catch {}
  }
  doc.addEventListener('ework-update-status', receiveUpdate)
  receiveUpdate()
  const off = bridge.subscribe((event) => {
    if (event.type === 'state') receive(event.state)
  })
  const offAnnouncements = announcements?.subscribe(() => {
    if (disposed) return
    reconcile()
    renderPanel()
  })
  const observer = new win.MutationObserver(reconcile)
  observer.observe(doc.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: [
    'data-dsh-sidebar-wide', 'data-sidebar-collapsed', 'data-notice-unpositioned', 'data-odyssey-locale', 'data-workspace-surface-hidden', 'aria-hidden', 'inert', 'hidden'
  ] })
  const visibility = () => { if (doc.visibilityState === 'hidden') pause(); else { reconcile(); resume() } }
  doc.addEventListener('visibilitychange', visibility)
  void refresh().catch(() => { loadFailed = true; renderPanel() })
  reconcile()
  const outside = (e: Event) => {
    if (
      panel &&
      !panel.contains(e.target as Node) &&
      !bell?.contains(e.target as Node)
    ) {
      closePanel()
    }
  }
  const keyboard = (event: KeyboardEvent) => {
    if (!panel) return
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      closePanel()
      return
    }
    if (!panel.contains(event.target as Node) || problemForm) return
    const target = event.target as HTMLElement
    if (target.role === 'tab' && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
      event.preventDefault()
      const tabs = [...panel.querySelectorAll<HTMLButtonElement>('[role=tab]')]
      const index = tabs.indexOf(target as HTMLButtonElement)
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1
        : (index + (event.key === 'ArrowLeft' ? -1 : 1) + tabs.length) % tabs.length
      tabs[next]?.click()
    } else if (['ArrowDown', 'ArrowUp'].includes(event.key)) {
      event.preventDefault()
      const rows = [...panel.querySelectorAll<HTMLElement>('.srb-notification')]
        .flatMap(row => {
          const action = row.querySelector<HTMLButtonElement>('button:not(:disabled)')
          return action ? [{ row, action }] : []
        })
      if (!rows.length) return
      const index = rows.findIndex(({ row }) => row.contains(target))
      const next = event.key === 'ArrowUp' ? (index < 0 ? rows.length - 1 : (index + rows.length - 1) % rows.length) : (index + 1) % rows.length
      rows[next]?.action.focus()
    }
  }
  doc.addEventListener('keydown', keyboard)
  doc.addEventListener('pointerdown', outside, true)
  const resize = () => {
    if (panel) anchor(panel)
    if (bubble) anchor(bubble)
  }
  win.addEventListener('resize', resize)
  return () => {
    disposed = true
    clearProblemLogImport()
    off()
    offAnnouncements?.()
    observer.disconnect()
    doc.removeEventListener('visibilitychange', visibility)
    feedbackAttachmentDialog?.close()
    closeBubble(false)
    clearFeedbackToast()
    swing?.cancel()
    leaving?.remove()
    panel?.remove()
    bell?.remove()
    doc.removeEventListener('keydown', keyboard)
    doc.removeEventListener('pointerdown', outside, true)
    doc.removeEventListener('ework-update-status', receiveUpdate)
    doc.removeEventListener(OPEN_NOTIFICATION_CENTER, receiveNativeTarget)
    doc.removeEventListener(feedbackLogImportEvent, receiveLogImport)
    win.removeEventListener('resize', resize)
  }
}
