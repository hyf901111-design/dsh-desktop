import { Window, type HTMLButtonElement, type HTMLFormElement } from 'happy-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { mountResearchBoardNotifications, type TalkNotifications } from '../src/preload/research-board-notifications-ui'
import { WorkspaceSurfaceHost } from '../src/preload/workspace-surface-host'
import { feedbackLogFilename, feedbackLogImportEvent } from '../src/preload/session-feedback-log'
import { OPEN_NOTIFICATION_CENTER, type ResearchBoardsBridge, type ResearchBoardsState, type Notification } from '../src/shared/research-boards'

const cleanups: Array<() => void> = []
afterEach(() => { cleanups.splice(0).forEach(fn => fn()) })
const tick = () => new Promise(resolve => setTimeout(resolve, 0))
function fixture(notes: Notification[] = [], load = async (state: ResearchBoardsState) => state,
  loadFeedbackLog?: (sessionId: string, signal: AbortSignal) => Promise<string>, announcements?: TalkNotifications) {
  const w = new Window({ url: 'https://ework.local' })
  w.document.body.innerHTML = '<aside data-dsh-sidebar-root><footer data-dsh-sidebar-footer><div data-research-board-bell-host></div></footer></aside><button id="outside">outside</button>'
  const state: ResearchBoardsState = { version: 1, eventSeq: 1, account: { status: 'ready', generation: 1, user: { userId: 'u', username: '甲', publicId: '0000000001' } }, favorites: [], boards: [], current: null, recoveries: [], notifications: { cursor: 1, unreadCount: notes.filter(n => !n.readAt).length, pendingCount: notes.filter(n => n.invitation?.status === 'pending').length, notifications: notes } }
  const invoke = vi.fn(async (action: string, input: any) => {
    if (action === 'notifications.read') {
      notes.forEach(n => { if (input.notificationIds.includes(n.notificationId)) n.readAt = 2 })
      state.notifications.unreadCount = notes.filter(n => !n.readAt).length
    }
    return { ok: true as const, value: state.notifications }
  })
  let emit: Parameters<ResearchBoardsBridge['subscribe']>[0] = () => {}
  const bridge: ResearchBoardsBridge = { isSharedSession: () => false, getSnapshot: () => load(state), subscribe: listener => { emit=listener; return () => {} }, invoke }
  const document = w.document as unknown as Document
  const host = new WorkspaceSurfaceHost(document)
  const dispose = mountResearchBoardNotifications(document, bridge, () => host.revealConversation(), loadFeedbackLog, announcements)
  cleanups.push(() => { dispose(); host.dispose(); w.happyDOM.abort() })
  const button = (label: string) => w.document.querySelector<HTMLButtonElement>(`.srb-notifications button[aria-label="${label}"]`)!
  const bell = () => w.document.querySelector<HTMLButtonElement>('.srb-bell')!
  const update = (notes: Notification[]) => {
    const eventSeq = ++state.eventSeq
    emit({ type: 'state', eventSeq, accountGeneration: state.account.generation,
      state: { ...state, notifications: { ...state.notifications, notifications: notes } } })
  }
  return { w, state, invoke, button, bell, host, update }
}

it('shows theater receipts only to their account and separates both sources when marking all read', async () => {
  let accountId = 'other'
  const talk = { id: 81, title: '<交流主题>', speaker: '主讲人', organization: '组织', kind: 'reserve' as const,
    updatedAt: 1790000000, startsAt: 1800000000, endsAt: 1800003600, revision: 3, unread: true }
  const open = vi.fn()
  let notify = () => {}
  const read = vi.fn(async () => { talk.unread = false; notify() })
  const f = fixture([{ type: 'quotaReset', boardId: '', boardTitle: '普通通知', notificationId: 'a',
    eventVersion: 2, createdAt: 1, readAt: null }], undefined, undefined, {
    open, read, getSnapshot: () => ({ accountId, talks: [talk] }),
    subscribe(fn) { notify = fn; return () => {} }
  })
  await tick()
  f.bell().click()
  const row = () => f.w.document.querySelector('[data-theater-talk]')
  expect(row()).toBeNull()
  accountId = 'u'; notify()
  expect(f.bell().getAttribute('aria-description')).toBe('2 条未读消息')
  expect(row()?.textContent).toContain('<交流主题> · 主讲人')
  expect(row()?.textContent).toContain('北京时间')
  f.button('全部已读').click()
  await tick()
  expect(read).toHaveBeenCalledWith('u', [{ id: 81, revision: 3 }])
  expect(f.invoke).toHaveBeenCalledWith('notifications.read', { notificationIds: ['a'] })
  expect(f.bell().dataset.unread).toBe('false')
  f.button('在公告中查看<交流主题>').click()
  expect(open).toHaveBeenCalledWith('u', 81)
  accountId = 'other'; notify(); f.bell().click()
  expect(row()).toBeNull()
})

it('opens the matching announcement from a native banner and preserves its full message as text', async () => {
  const announcement = { notificationId: 'system:message', eventVersion: 1, type: 'quotaReset', category: 'adminBroadcast',
    boardId: '', boardTitle: '试用期通知', createdAt: 100, readAt: null, message: '第一行\n第二行 <原文>' }
  const f = fixture([announcement])
  await tick()
  const open = (accountId: string) => f.w.document.dispatchEvent(new f.w.CustomEvent(OPEN_NOTIFICATION_CENTER, {
    detail: { accountId, notificationId: announcement.notificationId }
  }))
  open('different-account')
  await tick()
  expect(f.w.document.querySelector('[data-admin-broadcast]')).toBeNull()
  open('u')
  const row = f.w.document.querySelector('[data-admin-broadcast]')!
  expect(row.querySelector('.srb-notification-title')?.textContent).toBe(announcement.boardTitle)
  expect(row.querySelector('.srb-notification-subtitle')?.textContent).toBe(announcement.message)
  expect(f.w.document.activeElement).toBe(row)
})

it('imports the selected session log into an existing feedback draft and sends only on submit', async () => {
  const log = 'EWork Odyssey session diagnostics\nturn/end reason=error\n'
  const load = vi.fn(async () => log)
  const f = fixture([], undefined, load)
  await tick()
  f.bell().click()
  f.button('问题反馈').click()
  const form = f.w.document.querySelector<HTMLFormElement>('.srb-problem-form')!
  const input = form.querySelector('textarea')!
  input.value = '报错后无法继续'
  const importLog = (sessionId: string) => f.w.document.dispatchEvent(new f.w.CustomEvent(feedbackLogImportEvent, {
    detail: { sessionId }
  }))
  importLog('board-session')
  await tick()
  expect(load).toHaveBeenCalledWith('board-session', expect.anything())
  expect(form.querySelector('summary')?.textContent).toBe(feedbackLogFilename)
  expect(form.querySelector('pre')?.textContent).toBe(log)
  expect(input.value).toBe('报错后无法继续')
  expect(f.invoke).not.toHaveBeenCalled()
  f.button('移除日志').click()
  expect(form.querySelector('pre')).toBeNull()
  importLog('board-session')
  await tick()
  form.querySelector<HTMLButtonElement>('button[type=submit]')!.click()
  await tick()
  expect(f.invoke).toHaveBeenCalledOnce()
  expect(f.invoke).toHaveBeenCalledWith('notifications.feedback', expect.objectContaining({
    message: '报错后无法继续', log
  }))
})

it('keeps only the last requested log when the previous import finishes late', async () => {
  let settle!: (text: string) => void
  const load = vi.fn<(sessionId: string, signal: AbortSignal) => Promise<string>>()
    .mockImplementationOnce(() => new Promise(resolve => { settle = resolve }))
    .mockResolvedValueOnce('second log')
  const f = fixture([], undefined, load)
  await tick()
  for (const sessionId of ['first', 'second']) {
    f.w.document.dispatchEvent(new f.w.CustomEvent(feedbackLogImportEvent, { detail: { sessionId } }))
  }
  expect(load.mock.calls[0]![1].aborted).toBe(true)
  settle('first log')
  await tick()
  expect(f.w.document.querySelector('.srb-problem-form pre')?.textContent).toBe('second log')
  expect(f.invoke).not.toHaveBeenCalled()
})

it('keeps message-center feedback in its own form and confirmation', async () => {
  const log = 'EWork Odyssey session diagnostics\n'
  const f = fixture([], undefined, async () => log)
  const conversation = f.w.document.createElement('div')
  conversation.setAttribute('data-center-composer-host', '')
  conversation.innerHTML = '<div data-session-feedback-flow="feedback-chat"></div><textarea data-odyssey-file-reference-session="feedback-chat"></textarea>'
  f.w.document.body.append(conversation)
  await tick()
  f.bell().click()
  f.button('问题反馈').click()
  const attach = f.button('导入当前会话日志')
  expect(attach.hidden).toBe(false)
  attach.click()
  await tick()
  const replies: unknown[] = []
  f.w.document.addEventListener('sherlock:session-feedback-replied', event =>
    replies.push((event as import('happy-dom').CustomEvent).detail))
  expect(f.w.document.querySelector('.srb-problem-form [role=status]')?.textContent).toBe('会话日志已添加')
  expect(conversation.querySelector('[data-session-feedback-receipt]')).toBeNull()
  expect(replies).toEqual([])
  const form = f.w.document.querySelector<HTMLFormElement>('.srb-problem-form')!
  const next = conversation.querySelector('textarea')!
  next.dataset.odysseyFileReferenceSession = 'other-chat'
  form.querySelector<HTMLButtonElement>('button[type=submit]')!.click()
  await tick()
  expect(replies).toEqual([])
  expect(f.w.document.querySelector('.srb-notifications-toast')?.textContent).toContain('反馈已发送')
  expect(conversation.querySelector('[data-session-feedback-receipt]')).toBeNull()
})

it('loads a received diagnostic log only when the recipient opens it', async () => {
  const entry = { ...note('feedback', 1, 'accepted'), type: 'feedback', message: '反馈内容', logHash: '1'.repeat(64) }
  const f = fixture([entry])
  const log = 'EWork Odyssey session diagnostics\n<diagnostic text>\n'
  f.invoke.mockResolvedValueOnce({ ok: true, value: { log } as any })
  await tick()
  f.bell().click()
  expect(f.invoke).not.toHaveBeenCalled()
  const viewLog = f.button('查看会话日志')
  expect(viewLog.matches('.srb-notification-lines > .srb-feedback-log-action')).toBe(true)
  viewLog.click()
  await tick()
  expect(f.invoke).toHaveBeenCalledWith('notifications.feedbackLog', { notificationId: entry.notificationId })
  const preview = f.w.document.querySelector('.srb-feedback-log-content')!
  expect(preview.textContent).toBe(log)
  expect(preview.childElementCount).toBe(0)
})
function note(id: string, readAt: number | null, status: 'pending' | 'accepted'): Notification {
  return { notificationId: id, eventVersion: 1, type: status === 'pending' ? 'invitation' : 'invitationResult', boardId: 'board', boardTitle: id, createdAt: 1, readAt, invitation: { invitationId: id, version: 1, status } }
}
it.each(['image-factory', 'browser', 'knowledge'] as const)('reveals a notification destination over %s after it opens', async surface => {
  const f = fixture([note('协作看板', 2, 'accepted')])
  const app = f.w.document.createElement('div')
  f.host.register(surface, app as unknown as HTMLElement)
  f.host.open(surface)
  let requestId = ''
  f.w.addEventListener('sherlock:boards:request', event => {
    const detail = (event as import('happy-dom').CustomEvent).detail
    expect(detail).toMatchObject({ action: 'open', boardId: 'board' })
    requestId = detail.requestId
  })
  await tick(); f.bell().click()
  f.w.document.querySelector<import('happy-dom').HTMLElement>('.srb-notifications .srb-notification-subtitle')?.click()
  expect(requestId).not.toBe('')
  expect(app.hidden).toBe(false)
  f.w.dispatchEvent(new f.w.CustomEvent('sherlock:boards:reply', { detail: { requestId, ok: true } }))
  await tick()
  expect(app.hidden).toBe(true)
  expect(f.host.current()).toBeUndefined()
  expect(f.w.document.querySelector('.srb-notifications')).toBeNull()
})
it('filters by read state independently of invitation status without marking on panel open', async () => {
  const f = fixture([note('read-pending', 1, 'pending'), note('unread-accepted', null, 'accepted')])
  await tick(); f.bell().click(); await tick()
  expect(f.invoke).not.toHaveBeenCalledWith('notifications.read', expect.anything())
  f.button('未读 1').click()
  expect([...f.w.document.querySelectorAll('.srb-notifications [data-notification-id]')].map(n => n.getAttribute('data-notification-id'))).toEqual(['unread-accepted'])
  f.button('全部已读').click(); await tick()
  expect(f.state.notifications.notifications[0]!.invitation?.status).toBe('pending')
  expect(f.state.notifications.notifications[1]!.invitation?.status).toBe('accepted')
  expect(f.w.document.querySelectorAll('.srb-notifications [data-notification-id]')).toHaveLength(0)
  expect(f.button('未读 0')).not.toBeNull()
  expect(f.bell().getAttribute('data-unread')).toBe('false')
  f.button('全部').click()
  expect(f.w.document.querySelectorAll('.srb-notifications [data-notification-id]')).toHaveLength(2)
})
it('marks each clicked message read even while another read is in progress', async () => {
  const first = note('first', null, 'pending')
  const second = { ...note('second', null, 'accepted'), type: 'feedback', invitation: undefined }
  const untouched = note('untouched', null, 'accepted')
  const f = fixture([first, second, untouched])
  const read = f.invoke.getMockImplementation()!
  let finishFirst!: () => void
  f.invoke.mockImplementationOnce((action, input) => new Promise(resolve => {
    finishFirst = () => { void read(action, input).then(resolve) }
  }))
  await tick(); f.bell().click(); f.button('未读 3').click()
  const clickMessage = (id: string) =>
    f.w.document.querySelector<import('happy-dom').HTMLElement>(`.srb-notifications [data-notification-id="${id}"] .srb-notification-subtitle`)!.click()
  clickMessage('first')
  clickMessage('second')
  expect(f.invoke).toHaveBeenCalledWith('notifications.read', { notificationIds: ['first'] })
  finishFirst()
  await tick()
  expect(first.invitation?.status).toBe('pending')
  expect([...f.w.document.querySelectorAll('.srb-notifications [data-notification-id]')].map(row => row.getAttribute('data-notification-id'))).toEqual(['untouched'])
  expect(f.button('未读 1').getAttribute('aria-selected')).toBe('true')
})

it('marks an accepted invitation read when opening its board', async () => {
  const f = fixture([note('opened', null, 'accepted'), note('untouched', null, 'accepted')])
  const opened = vi.fn((event: import('happy-dom').Event) => {
    const { requestId } = (event as import('happy-dom').CustomEvent).detail
    f.w.dispatchEvent(new f.w.CustomEvent('sherlock:boards:reply', { detail: { requestId, ok: true } }))
  })
  f.w.addEventListener('sherlock:boards:request', opened)
  await tick(); f.bell().click()
  f.w.document.querySelector<HTMLButtonElement>('[data-notification-id="opened"] button')!.click()
  await tick()
  expect(opened).toHaveBeenCalledOnce()
  expect(f.w.document.querySelector('.srb-notifications')).toBeNull()
  expect(f.bell().getAttribute('aria-description')).toBe('1 条未读消息')
})

it.each(['row', 'details'])('marks an update read when opening it via %s', async target => {
  const f = fixture([note('untouched', null, 'accepted')]); await tick()
  f.w.document.documentElement.dataset.eworkUpdateStatus = JSON.stringify({ phase: 'up-to-date', currentVersion: '1.8.4', availableVersion: '1.8.4', manual: false })
  f.w.document.dispatchEvent(new f.w.Event('ework-update-status'))
  f.bell().click()
  const details = vi.fn()
  f.w.document.addEventListener('ework-open-about', details)
  const selected = target === 'row'
    ? f.w.document.querySelector<import('happy-dom').HTMLElement>('[data-update-notification] .srb-notification-title')!
    : f.button('详情')
  selected.click()
  await tick()
  expect(details).toHaveBeenCalledOnce()
  expect(f.w.localStorage.getItem('ework.update.read')).toBe('1.8.4')
  expect(f.bell().getAttribute('aria-description')).toBe('1 条未读消息')
})
it('includes a new update in unread until explicitly read and preserves its details action', async () => {
  const f = fixture(); await tick()
  f.w.document.documentElement.dataset.eworkUpdateStatus = JSON.stringify({ phase: 'available', currentVersion: '0.9.5', availableVersion: '0.9.6', manual: false })
  f.w.document.dispatchEvent(new f.w.CustomEvent('ework-update-status'))
  f.bell().click(); f.button('未读 1').click()
  expect(f.w.document.querySelectorAll('.srb-notifications [data-update-notification]')).toHaveLength(1)
  f.button('全部已读').click(); await tick()
  expect(f.w.localStorage.getItem('ework.update.read')).toBe('0.9.6')
  expect(f.w.document.querySelector('[data-update-notification]')).toBeNull()
  f.button('全部').click()
  const details = vi.fn(); f.w.document.addEventListener('ework-open-about', details)
  f.button('详情').click()
  expect(details).toHaveBeenCalledOnce()
  expect(f.w.document.querySelector('.srb-notifications')).toBeNull()
})
it('supports keyboard navigation, Escape, and outside dismissal with focus returning to the bell', async () => {
  const f = fixture(); await tick(); f.bell().click()
  expect(f.w.document.activeElement).toBe(f.button('全部'))
  f.button('全部').dispatchEvent(new f.w.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
  expect(f.w.document.activeElement).toBe(f.button('未读 0'))
  expect(f.button('未读 0').getAttribute('aria-selected')).toBe('true')
  f.w.document.dispatchEvent(new f.w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  expect(f.w.document.querySelector('.srb-notifications')).toBeNull()
  expect(f.w.document.activeElement).toBe(f.bell())
  f.bell().click()
  const outside = f.w.document.querySelector('#outside')!
  outside.addEventListener('pointerdown', event => event.stopPropagation())
  outside.dispatchEvent(new f.w.PointerEvent('pointerdown', { bubbles: true }))
  expect(f.w.document.querySelector('.srb-notifications')).toBeNull()
  expect(f.w.document.activeElement).toBe(f.bell())
  expect(f.bell().getAttribute('aria-expanded')).toBe('false')
})

it.each([
  { mode: 'expanded', left: 0, sidebarWidth: 280, footerTop: 844 },
  { mode: 'collapsed', left: 0, sidebarWidth: 64, footerTop: 810 },
  { mode: 'settings', left: 12, sidebarWidth: 240, footerTop: 844 }
])('anchors the $mode message center to the footer baseline instead of the account hit area', async ({ mode, left, sidebarWidth, footerTop }) => {
  const f = fixture()
  Object.defineProperty(f.w, 'innerWidth', { configurable: true, value: 1380 })
  Object.defineProperty(f.w, 'innerHeight', { configurable: true, value: 900 })
  const sidebar = f.w.document.querySelector('[data-dsh-sidebar-root]')!
  if (mode === 'collapsed') sidebar.setAttribute('data-sidebar-collapsed', 'true')
  const bounds = new f.w.DOMRect(left, 0, sidebarWidth, 900)
  vi.spyOn(sidebar, 'getBoundingClientRect').mockReturnValue(bounds)
  if (mode === 'settings') {
    const nav = f.w.document.createElement('nav')
    nav.className = 'VOzbGW_nav'
    sidebar.append(nav)
    vi.spyOn(nav, 'getBoundingClientRect').mockReturnValue(bounds)
  }
  const footer = f.w.document.querySelector('[data-dsh-sidebar-footer]')!
  vi.spyOn(footer, 'getBoundingClientRect').mockReturnValue(new f.w.DOMRect(left, footerTop, sidebarWidth, 900 - footerTop))
  await tick(); f.bell().click()
  const panel = f.w.document.querySelector('.srb-notifications')! as import('happy-dom').HTMLElement
  expect(panel.style.left).toBe(`${left + 18}px`)
  expect(panel.style.bottom).toBe('82px')
  expect(panel.style.maxHeight).toBe('calc(100vh - 94px)')

  // A smaller viewport must still reserve 12px at both horizontal edges and above the panel.
  Object.defineProperty(f.w, 'innerWidth', { configurable: true, value: 320 })
  Object.defineProperty(f.w, 'innerHeight', { configurable: true, value: 120 })
  f.w.dispatchEvent(new f.w.Event('resize'))
  expect(panel.style.left).toBe('12px')
  expect(panel.style.bottom).toBe('12px')
  expect(panel.style.maxHeight).toBe('calc(100vh - 24px)')
})

function visibleAccount(f: ReturnType<typeof fixture>) {
  const sidebar = f.w.document.querySelector('[data-dsh-sidebar-root]')!
  const footer = f.w.document.querySelector('[data-dsh-sidebar-footer]')!
  vi.spyOn(sidebar, 'getBoundingClientRect').mockReturnValue(new f.w.DOMRect(0, 0, 280, 900))
  vi.spyOn(footer, 'getBoundingClientRect').mockReturnValue(new f.w.DOMRect(0, 844, 280, 44))
}
it('presents an initial single invitation with actions instead of a summary', async () => {
  const f = fixture([note('new-invite', null, 'pending')]); visibleAccount(f)
  await tick()
  const bubble = f.w.document.querySelector('.srb-bubble')!
  expect(bubble.textContent).toContain('收到协作邀请')
  expect(bubble.textContent).toContain('接受')
  expect(bubble.textContent).toContain('拒绝')
  expect(f.w.localStorage.getItem('sherlock.boards.displayed.u')).toContain('new-invite')
})
it('reconciles an unseen invitation summary and keeps the next live invite actionable', async () => {
  const first = note('first', null, 'pending'), second = note('second', null, 'pending')
  const f = fixture([first, second])
  await tick()
  const bubble = () => f.w.document.querySelector('.srb-bubble')
  const seen = () => f.w.localStorage.getItem('sherlock.boards.displayed.u')
  expect(bubble()?.textContent).toContain('还有 2 条协作邀请')
  expect(seen()).not.toContain('first')
  const live = note('live', null, 'pending')
  f.update([second, live])
  expect(bubble()?.textContent).toContain('还有 1 条协作邀请')
  visibleAccount(f)
  f.w.document.body.append(f.w.document.createElement('span'))
  await tick()
  expect(seen()).toContain('second')
  expect(seen()).not.toContain('first')
  f.update([live])
  expect(bubble()?.textContent).toContain('live')
  expect(bubble()?.textContent).toContain('接受')
  expect(seen()).toContain('live')
})
it('keeps an unseen invitation pending until the account anchor is ready', async () => {
  const f = fixture([note('late-anchor', null, 'pending')]); await tick()
  expect(f.w.document.querySelector('.srb-bubble')?.hasAttribute('data-notice-unpositioned')).toBe(true)
  expect(f.w.localStorage.getItem('sherlock.boards.displayed.u')).not.toContain('late-anchor')
  visibleAccount(f)
  f.w.document.body.append(f.w.document.createElement('span')); await tick()
  expect(f.w.document.querySelector('.srb-bubble')?.hasAttribute('data-notice-unpositioned')).toBe(false)
  expect(f.w.localStorage.getItem('sherlock.boards.displayed.u')).toContain('late-anchor')
})
it('waits for a visible window before showing the initial invitation', async () => {
  const f = fixture([note('background', null, 'pending')]); visibleAccount(f)
  Object.defineProperty(f.w.document, 'visibilityState', { configurable: true, value: 'hidden' })
  await tick()
  expect(f.w.document.querySelector('.srb-bubble')).toBeNull()
  expect(f.w.localStorage.getItem('sherlock.boards.displayed.u')).not.toContain('background')
  Object.defineProperty(f.w.document, 'visibilityState', { configurable: true, value: 'visible' })
  f.w.document.dispatchEvent(new f.w.Event('visibilitychange')); await tick()
  expect(f.w.document.querySelector('.srb-bubble')?.textContent).toContain('接受')
})

it('keeps tabs and details clickable through download progress ticks', async () => {
  const f=fixture(); await tick()
  const progress=(percent:number)=>{f.w.document.documentElement.dataset.eworkUpdateStatus=JSON.stringify({phase:'downloading',currentVersion:'0.9.9',availableVersion:'0.9.10',manual:true,percent});f.w.document.dispatchEvent(new f.w.Event('ework-update-status'))}
  progress(10);f.bell().click()
  const unread=f.button('未读 1'), details=f.button('详情')
  unread.dispatchEvent(new f.w.PointerEvent('pointerdown',{bubbles:true}));progress(11)
  expect(f.button('未读 1')).toBe(unread)
  expect(f.button('详情')).toBe(details)
  unread.click();expect(f.button('未读 1').getAttribute('aria-selected')).toBe('true')
  const open=vi.fn();f.w.document.addEventListener('ework-open-about',open)
  const action=f.button('详情');progress(12);action.click();expect(open).toHaveBeenCalledOnce()
})
it('hides signed-out collaboration prompts and supports reading one update', async () => {
  const f=fixture();f.state.account={status:'signed-out',generation:1} as any;await tick()
  f.w.document.documentElement.dataset.eworkUpdateStatus=JSON.stringify({phase:'available',currentVersion:'0.9.9',availableVersion:'0.9.10',manual:false})
  f.w.document.dispatchEvent(new f.w.Event('ework-update-status'));f.bell().click()
  expect(f.w.document.querySelector('.srb-notifications')!.textContent).not.toContain('登录后查看协作邀请')
  f.button('未读 1').click();f.button('标记已读').click();await tick()
  expect(f.button('未读 0')).not.toBeNull();expect(f.w.document.querySelector('[data-update-notification]')).toBeNull()
  expect(f.invoke).not.toHaveBeenCalled()
})
it('marks only the selected collaboration message read', async () => {
 const f=fixture([note('first',null,'accepted'),note('second',null,'accepted')]);await tick();f.bell().click()
 const card=f.w.document.querySelector('[data-notification-id="first"]')!
 const read=card.querySelector<HTMLButtonElement>('.srb-notification-meta > .srb-notification-mark-read')!
 expect(read.textContent).toBe('标为已读')
 expect(card.querySelector('.srb-notification-footer .srb-notification-mark-read')).toBeNull()
 read.click();await tick()
 expect(f.invoke).toHaveBeenCalledWith('notifications.read',{notificationIds:['first']})
 expect(f.state.notifications.notifications[1]!.readAt).toBeNull()
})


it('keeps the unread filter through a failed batch and clears it only after retry succeeds', async () => {
  const f = fixture([note('first', null, 'accepted'), note('second', null, 'accepted')])
  let reject!: (error: Error) => void
  f.invoke.mockImplementationOnce(() => new Promise((_resolve, fail) => { reject = fail }))
  await tick(); f.bell().click(); f.button('未读 2').click(); f.button('全部已读').click()
  expect(f.button('全部已读').textContent).toBe('标记中…')
  expect(f.button('全部已读').disabled).toBe(true)
  reject(Error('service unavailable'))
  await tick()
  expect(f.w.document.querySelectorAll('[data-notification-id]')).toHaveLength(2)
  expect(f.w.document.querySelector('[role="alert"]')?.textContent).toContain('标记已读失败')
  f.button('重试').click(); await tick()
  expect(f.w.document.querySelector('.srb-notifications-toast')?.textContent).toBe('已全部标为已读')
  expect(f.button('未读 0').getAttribute('aria-selected')).toBe('true')
  f.button('查看全部').click()
  expect(f.w.document.querySelectorAll('[data-notification-id]')).toHaveLength(2)
})

it('shows a skeleton before the first snapshot, then retries without losing the selected filter', async () => {
  let reject!: (error: Error) => void
  let attempts = 0
  const f = fixture([], async state => {
    if (attempts++ === 0) return new Promise((_resolve, fail) => { reject = fail })
    return state
  })
  f.bell().click()
  expect(f.w.document.querySelectorAll('.srb-notification-skeleton')).toHaveLength(3)
  reject(Error('offline')); await tick()
  expect(f.w.document.querySelector('.srb-notification-empty')?.textContent).toContain('消息加载失败')
  f.button('重试').click(); await tick()
  expect(f.invoke).toHaveBeenCalledWith('boards.refresh', {})
  expect(f.w.document.querySelector('.srb-notification-empty')?.textContent).toContain('暂无消息')
})

it('shows invite progress, keeps a failed decision retryable, and collapses the action row on success', async () => {
  const n = note('new', 1, 'pending')
  const f = fixture([n])
  let reject!: (error: Error) => void
  f.invoke.mockImplementationOnce(() => new Promise((_resolve, fail) => { reject = fail }))
  await tick(); f.bell().click(); f.button('接受').click()
  expect(f.button('加入中…').disabled).toBe(true)
  reject(Error('retryable')); await tick()
  expect(f.w.document.querySelector('.srb-notification-error')?.textContent).toBe('加入失败，请重试。')
  f.invoke.mockImplementationOnce(async () => ({ ok: true, value: { invitation: { status: 'accepted' } } as any }))
  f.button('重试加入').click(); await tick()
  expect(f.w.document.querySelector('.srb-notification-invitation-actions')).toBeNull()
  expect(f.w.document.querySelector('.srb-notification-meta')?.textContent).toBe('已加入')
  expect(f.button('打开看板')).not.toBeNull()
})


it('keeps the bell free of visible counts and moves the keyboard between message rows', async () => {
  const f = fixture([note('first', null, 'accepted'), note('second', null, 'accepted')])
  await tick()
  expect(f.bell().textContent).toBe('')
  expect(f.bell().dataset.unread).toBe('true')
  expect(f.bell().getAttribute('aria-description')).toBe('2 条未读消息')
  f.bell().click()
  const pressDown = () => f.w.document.activeElement?.dispatchEvent(new f.w.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
  pressDown()
  expect(f.w.document.activeElement?.closest('article')?.getAttribute('data-notification-id')).toBe('first')
  pressDown()
  expect(f.w.document.activeElement?.closest('article')?.getAttribute('data-notification-id')).toBe('second')
})


it('disables opening an invite that expires while it is being accepted', async () => {
  const f = fixture([note('expiring', null, 'pending')])
  f.invoke.mockResolvedValueOnce({
    ok: false,
    error: { message: '邀请已过期', details: { invitation: { status: 'expired' } } }
  } as any)
  await tick(); f.bell().click(); f.button('接受').click(); await tick()
  expect(f.button('打开看板').disabled).toBe(true)
  expect(f.w.document.querySelector('.srb-notification-meta')?.textContent).toContain('已过期')
  expect(f.w.document.querySelector('.srb-notification-error')).toBeNull()
  expect(f.button('未读 0')).not.toBeNull()
})

it('keeps a failed feedback draft, retries the same submission, and displays receipt after success', async () => {
  const f = fixture()
  await tick()
  f.bell().click()
  f.button('问题反馈').click()
  const input = f.w.document.querySelector('textarea')!
  const form = input.closest('form')!
  expect(form.querySelector('button[type=submit]')?.hasAttribute('disabled')).toBe(true)
  input.value = '打开笔记时图片消失'
  input.dispatchEvent(new f.w.Event('input'))
  f.invoke.mockRejectedValueOnce(Error('offline'))
  form.dispatchEvent(new f.w.Event('submit', { cancelable: true }))
  await tick()
  expect(input.value).toBe('打开笔记时图片消失')
  expect(form.textContent).toContain('发送失败')
  form.dispatchEvent(new f.w.Event('submit', { cancelable: true }))
  await tick()
  expect(f.invoke.mock.calls[0]).toEqual(['notifications.feedback', { operationId: expect.any(String), message: input.value }])
  expect(f.invoke.mock.calls[1]).toEqual(f.invoke.mock.calls[0])
  expect(f.w.document.querySelector('.srb-notifications-toast')?.textContent).toBe('反馈已发送')
})

it('shows the original feedback as plain multiline text and supports marking it read', async () => {
  const message = '图片没有显示\n<em>详情</em>'
  const f = fixture([{ ...note('feedback', null, 'accepted'), type: 'feedback', invitation: undefined, message,
    actor: { userId: 'sender', username: '提交人' }, boardId: '', boardTitle: '问题反馈' }])
  await tick()
  f.bell().click()
  const row = f.w.document.querySelector('[data-problem-feedback]')!
  expect(row.textContent).toContain('提交人 的问题反馈')
  expect(row.textContent).toContain(message)
  expect(row.querySelector('em')).toBeNull()
  row.querySelector('button')!.click()
  await tick()
  expect(f.state.notifications.unreadCount).toBe(0)
})
