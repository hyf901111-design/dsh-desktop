// @vitest-environment happy-dom
import { expect, it } from 'vitest'
import { mountResearchBoardNotifications } from '../src/preload/research-board-notifications-ui'
import type { Notification, ResearchBoardsBridge, ResearchBoardsState } from '../src/shared/research-boards'

it('shows a quota reset notice in the inbox and lets the recipient mark it as read', async () => {
  document.body.innerHTML = '<span data-research-board-bell-host></span>'
  const notice: Notification = {
    notificationId: 'quota-reset:operation:recipient',
    eventVersion: 1,
    type: 'quotaReset',
    boardId: '',
    boardTitle: '船长，补给到了',
    message: '你的Odyssey额度已重置，请继续你的探索。',
    createdAt: Date.now(),
    readAt: null,
    cursor: 1
  }
  const state: ResearchBoardsState = {
    version: 1,
    eventSeq: 1,
    account: { status: 'ready', generation: 1, user: { userId: 'recipient', username: '测试用户', publicId: '0123456789' } },
    favorites: [], boards: [], current: null, recoveries: [],
    notifications: { notifications: [notice], cursor: 1, unreadCount: 1, pendingCount: 0 }
  }
  const readRequests: unknown[] = []
  const bridge: ResearchBoardsBridge = {
    isSharedSession: () => false,
    getSnapshot: async () => state,
    subscribe: () => () => {},
    async invoke(action, input) {
      if (action === 'notifications.read') {
        readRequests.push(input)
        state.notifications = {
          ...state.notifications, unreadCount: 0, notifications: [{ ...notice, readAt: Date.now() }]
        }
        state.eventSeq++
      }
      return { ok: true, value: {} }
    }
  }
  const dispose = mountResearchBoardNotifications(document, bridge)
  try {
    const bell = document.querySelector<HTMLButtonElement>('.srb-bell')!
    await expect.poll(() => bell.dataset.unread).toBe('true')
    bell.click()
    const row = document.querySelector<HTMLElement>('.srb-notification-list article')!
    expect(row.querySelector('.srb-notification-title')?.textContent).toBe('船长，补给到了')
    expect(row.querySelector('.srb-notification-subtitle')?.textContent).toBe('你的Odyssey额度已重置，请继续你的探索。')
    expect([...row.querySelectorAll('button')].map(button => button.textContent)).toEqual(['标为已读'])
    row.querySelector<HTMLButtonElement>('[aria-label="标记已读"]')!.click()
    await expect.poll(() => bell.dataset.unread).toBe('false')
    expect(readRequests).toEqual([{ notificationIds: [notice.notificationId] }])
  } finally {
    dispose()
    document.body.replaceChildren()
  }
})
