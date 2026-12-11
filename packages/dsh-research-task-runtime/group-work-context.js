import { claimedWorkspaceMessage } from './client-mode-profile.js'

const requestIdPattern = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/u
const deliveryFolderPattern = /^交付-[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/u
const deliveryFolders = new WeakMap()

export function claimedGroupWork(session) {
  const message = claimedWorkspaceMessage(session, 'conversation')?.message
  if (message?.source?.clientMode === 'group-work' && requestIdPattern.test(message.source.rpcId ?? ''))
    return { requestId: message.source.rpcId, messageId: message.id, message }
}

export function bindGroupDeliveryFolder(session, requestId, folder) {
  if (claimedGroupWork(session)?.requestId !== requestId || !deliveryFolderPattern.test(folder ?? ''))
    throw Error('群聊工作的交付目录无效。')
  deliveryFolders.set(session, { requestId, folder })
}

export function groupDeliveryFolder(session) {
  if (!session) return
  const delivery = deliveryFolders.get(session)
  if (delivery && claimedGroupWork(session)?.requestId === delivery.requestId) return delivery.folder
}
