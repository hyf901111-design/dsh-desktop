import { chestNotificationMessage } from '../shared/cyclops-reward'
import type { Notification } from '../shared/research-boards'

export function notificationBannerText(notice: Notification, english: boolean) {
  const text = notice.type === 'quotaReset' && notice.category === 'cyclopsChest' ? chestNotificationMessage(notice) : notice.message
  const message = typeof text === 'string' ? text.replace(/\s+/gu, ' ').trim().slice(0, 200) : ''
  const sender = (notice.actor as { username?: string } | undefined)?.username
  let title = notice.boardTitle || (english ? 'New notification' : '新通知')
  if (notice.type === 'feedback') title = sender ? (english ? `Feedback from ${sender}` : `${sender} 的问题反馈`) : (english ? 'Feedback' : '问题反馈')
  if (message) return { title, body: message }
  const description: Record<string, [string, string]> = {
    invitation: ['你收到一条协作邀请', 'You received a collaboration invitation'],
    invitationResult: ['协作邀请已有结果', 'A collaboration invitation was answered'],
    invitationCancelled: ['协作邀请已撤销', 'A collaboration invitation was cancelled'],
    memberRemoved: ['你已被移出协作', 'You were removed from a shared board'],
    roleChanged: ['协作权限已变更', 'Your sharing permissions changed'],
    sharingCancelled: ['共享已取消', 'Sharing was turned off'],
    sharingReopened: ['协作看板重新开放', 'A shared board was reopened'],
    boardArchived: ['协作看板已归档', 'A shared board was archived'],
    boardRestored: ['协作看板已恢复', 'A shared board was restored']
  }
  return { title, body: (description[notice.type] ?? ['打开消息中心查看详情', 'Open Notifications to view details'])[english ? 1 : 0] }
}
