import { expect, it } from 'vitest'
import { notificationBannerText } from '../src/main/notification-center-banners'
import { chestNotificationMessage, quotaGainLabel } from '../src/shared/cyclops-reward'

it.each([[10, '10%'], [8.45, '8.45%'], [0.003, '<0.01%'], [12.456, '12.46%'], [99.999, '>99.99%'], [100, '100%']] as const)(
  'formats the actual share of five-hour quota (%s)', (value, label) => {
    expect(quotaGainLabel(value)).toBe(label)
    expect(chestNotificationMessage({ restored: 100, percent: 100, restoredPercent: value })).toContain('已补充 5 小时额度的 ' + label + '。')
  }
)

it('hides the old credit amount without guessing a percentage if the receipt has no tier', () => {
  const message = chestNotificationMessage({ message: '5 小时额度已补充 100 AFP。' })
  expect(message).not.toMatch(/AFP|100/)
  expect(message).toContain('可随时继续游玩')
  expect(chestNotificationMessage({ restored: 30, percent: 100 })).toContain('5 小时额度已补满。')
  expect(chestNotificationMessage({ restored: 30, percent: 20 })).toContain('5 小时额度已补充（20% 奖励）。')
  expect(chestNotificationMessage({ restored: 0, percent: 20, restoredPercent: 0 })).toContain('已满')
})

it('uses the same percentage in the desktop banner and never edits unrelated notifications', () => {
  const note = { notificationId: 'test', boardId: '', boardTitle: '独眼巨人宝箱', eventVersion: 1, createdAt: 1, readAt: null,
    type: 'quotaReset', category: 'cyclopsChest', percent: 30, restored: 800, restoredPercent: 8, message: '5 小时额度已补充 800 AFP。' }
  expect(notificationBannerText(note, false).body).toBe(chestNotificationMessage(note))
  expect(notificationBannerText(note, false).body).not.toMatch(/AFP|800|30%/)
  expect(notificationBannerText({ ...note, category: 'adminBroadcast' }, false).body).toBe(note.message)
})
