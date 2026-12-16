// @vitest-environment happy-dom
import { expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { mountResearchBoardNotifications } from '../src/preload/research-board-notifications-ui'
import type { Notification, ResearchBoardsBridge, ResearchBoardsState } from '../src/shared/research-boards'

it.each([
  ['quota-reset:operation:recipient', '船长，补给到了', '你的Odyssey额度已重置，请继续你的探索。'],
  ['cyclops-chest:run', '独眼巨人宝箱', '5 小时额度已补充 30 AFP。可随时继续游玩。距本次通关满 5 小时后，再次获胜即可开启下一个宝箱。']
])('shows %s in the inbox and lets the recipient mark it as read', async (notificationId, boardTitle, message) => {
  document.body.innerHTML = '<span data-research-board-bell-host></span>'
  const style = document.createElement('style')
  style.textContent = readFileSync('src/preload/notification-center.css', 'utf8')
  document.body.append(style)
  const notice: Notification = {
    notificationId,
    category: notificationId.startsWith('cyclops-chest:') ? 'cyclopsChest' : undefined,
    ...(notificationId.startsWith('cyclops-chest:') ? { percent: 30, restored: 30, restoredPercent: 7.5 } : {}),
    eventVersion: 1,
    type: 'quotaReset',
    boardId: '',
    boardTitle,
    message,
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
    expect(row.querySelector('.srb-notification-title')?.textContent).toBe(boardTitle)
    const subtitle = row.querySelector('.srb-notification-subtitle')!
    if (notice.category === 'cyclopsChest') {
      expect(subtitle.textContent).toContain('已补充 5 小时额度的 7.5%。')
      expect(subtitle.textContent).not.toContain('AFP')
    } else expect(subtitle.textContent).toBe(message)
    expect(getComputedStyle(subtitle).whiteSpace).toBe(notice.category === 'cyclopsChest' ? 'pre-wrap' : 'nowrap')
    expect([...row.querySelectorAll('button')].map(button => button.textContent)).toEqual(['标为已读'])
    row.querySelector<HTMLButtonElement>('[aria-label="标记已读"]')!.click()
    await expect.poll(() => bell.dataset.unread).toBe('false')
    expect(readRequests).toEqual([{ notificationIds: [notice.notificationId] }])
  } finally {
    dispose()
    document.body.replaceChildren()
  }
})
