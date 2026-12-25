import { focusControl } from './desktop'
import { installThread } from './client-thread-view'
import { MeetingPane, type PaneRequest } from './meeting-pane'

const abort = new AbortController()
const waiting = new Map<number, { resolve: () => void; reject: (reason: Error) => void }>()
let events: AbortController | undefined
let channel: MessagePort | undefined,
  next = 0
const request = (data: PaneRequest) =>
  new Promise<void>((resolve, reject) => {
    if (!channel) return reject(Error('办公室正在连接。'))
    const serial = ++next
    const timer = setTimeout(() => {
      waiting.delete(serial)
      reject(Error('尚未收到回执，请核对会议记录后重试。'))
    }, 65000)
    waiting.set(serial, {
      resolve: () => {
        clearTimeout(timer)
        resolve()
      },
      reject: (e) => {
        clearTimeout(timer)
        reject(e)
      },
    })
    channel.postMessage({ serial, data })
  })
const view = new MeetingPane(
  abort.signal,
  request,
  true,
  (value) => channel?.postMessage({ kind: 'teamDraft', value }),
  (note) => channel?.postMessage({ kind: 'meetingDraft', note }),
)
function disconnect() {
  events?.abort()
  channel?.close()
  channel = undefined
  for (const job of waiting.values()) job.reject(Error('当前办公室已切换。'))
  waiting.clear()
  view.disconnect()
}
window.officeConversation?.onOffice((port) => {
  disconnect()
  channel = port
  events = new AbortController()
  const thread = installThread(port, events.signal)
  port.onmessage = ({ data }) => {
    if (data.kind === 'thread') thread.update(data.value)
    else if (data.kind === 'teamDraft') view.fillDraft(data.value)
    else if (data.kind === 'draft') thread.setDraft(data.revision, data.value)
    else if (data.kind === 'result') {
      const action = waiting.get(data.serial)
      waiting.delete(data.serial)
      if (data.error) action?.reject(Error(data.error))
      else action?.resolve()
    } else if (data.kind === 'state') {
      document.getElementById('meeting')!.hidden = thread.active
      view.show(data.value, data.reset)
    } else if (data.kind === 'status') view.indicate(data.label, data.speaker)
    else if (data.kind === 'focus')
      focusControl(document.getElementById(thread.active ? 'direct-text' : 'opinion'))
  }
  port.postMessage({ ready: true })
})
window.addEventListener(
  'pagehide',
  () => {
    abort.abort()
    disconnect()
  },
  { once: true },
)
