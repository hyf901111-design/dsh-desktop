import { randomUUID } from 'node:crypto'
import { lstat, readdir, realpath } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as pause } from 'node:timers/promises'
import { MESSAGING_ATTACHMENT_COUNT, MESSAGING_ATTACHMENT_LIMIT } from '../../shared/messaging'
import { readAttachment } from './attachments'
import type { StoredAttachment } from './store'
import type { Rpc } from '../scheduled/task-runner'

type WorkEvent = {
  type: string
  data?: {
    name?: string
    source?: { rpcId?: string }
    message?: { source?: { rpcId?: string }; content?: Array<{ type: string; text?: string }> }
    reason?: { kind?: string }
  }
}

const progressLabels: Record<string, string> = {
  web_search: '正在查找公开资料',
  web_fetch: '正在核对公开来源',
  browser_use: '正在操作浏览器',
  computer_use: '正在操作本机',
  client_action: '正在操作 EWork',
  image_generate: '正在生成图片',
  video_generate: '正在生成视频'
}

export async function runAssistantWork(rpc: Rpc, workspaceId: string, text: string,
  current: () => void, signal: AbortSignal, progress?: (label: string) => void, outputFolder?: string, requestedSessionId?: string) {
  const rpcId = randomUUID()
  const call: Rpc = (method, args, id) => {
    current()
    return rpc(method, args, id, AbortSignal.any([signal, AbortSignal.timeout(15_000)]))
  }
  const { sessionId } = await call<{ sessionId: string }>('session.create', { workspaceId, ...(requestedSessionId && { sessionId: requestedSessionId }) })
  if (typeof sessionId !== 'string' || !sessionId || (requestedSessionId && sessionId !== requestedSessionId)) throw Error('工作会话没有创建成功。')
  const title = '来自聊天的工作 · ' + text.replace(/\s+/gu, ' ').slice(0, 45)
  let dispatched = false
  const submittedAt = Date.now()
  let finished = false
  try {
    await call('session.rename', { sessionId, title })
    const models = await call<{ current?: unknown }>('session.models', { sessionId })
    if (!models.current) return { text: '已创建工作「' + title + '」。请在工作中选择模型后执行。', completed: false }
    progress?.('正在启动工作')
    dispatched = true
    try {
      const instruction = outputFolder ? text + '\n\n交付文件请保存到当前工作区的「' + outputFolder +
        '/」目录，最多 4 个文件，每个不超过 20 MB。只在交付目录保存本轮新生成的最终文件，现有原始资料和中间文件保留原处。' : text
      await call('session.prompt', { sessionId, mode: 'queue', clientMode: 'conversation', content: [{ type: 'text', text: instruction }] }, rpcId)
    } catch (error) {
      // A timed-out request may have been accepted. Poll it by ID and never submit it again.
      if (!(error instanceof TypeError || error instanceof Error && error.name === 'TimeoutError')) throw error
      current()
    }
    let lastReport: string | undefined
    for (;;) {
      const events: WorkEvent[] = []
      let beforeSeq: number | undefined
      for (;;) {
        const history = await call<{ events?: Array<{ event: WorkEvent & { seq?: number } }>; hasMore?: boolean }>('session.history', {
          sessionId, maxMessages: 100, ...(beforeSeq === undefined ? {} : { beforeSeq })
        })
        const page = history.events?.map(({ event }) => event) ?? []
        events.unshift(...page)
        const first = page[0]?.seq
        if (events.some(event => requestMatches(event, rpcId)) || !history.hasMore || typeof first !== 'number' ||
            beforeSeq !== undefined && first >= beforeSeq) break
        beforeSeq = first
      }
      current()
      const first = events.findIndex(event => requestMatches(event, rpcId))
      if (first < 0 && Date.now() - submittedAt > 30_000) throw Error('工作尚未接受本次请求。')
      if (first >= 0) {
        const turn = events.slice(first + 1)
        const end = turn.findIndex(event => event.type === 'turn/end')
        if (end >= 0) {
          finished = true
          const completed = turn[end]?.data?.reason?.kind === 'completed'
          const body = turn.slice(0, end).filter(event => event.type === 'assistant/message').at(-1)?.data?.message?.content
            ?.filter(item => item.type === 'text').map(item => item.text).filter(Boolean).join('\n')
          return { completed, text: (completed ? '工作已完成' : '工作在完成前停止') + '。执行记录及交付物见「' +
            title + '」。' + (body ? '\n\n' + body : '') }
        }
        const tool = turn.filter(event => event.type === 'tool/call').at(-1)?.data?.name
        const label = (tool && Object.hasOwn(progressLabels, tool) ? progressLabels[tool] : undefined) ?? '正在工作模式执行'
        if (label !== lastReport) {
          lastReport = label
          progress?.(label)
        }
      }
      await pause(800, undefined, { signal })
    }
  } finally {
    if (dispatched && !finished) await rpc('session.cancel', { sessionId }, undefined, AbortSignal.timeout(3000)).catch(() => {})
  }
}

function requestMatches(event: WorkEvent, rpcId: string) {
  return event.type === 'user/message' && (event.data?.message?.source ?? event.data?.source)?.rpcId === rpcId
}

export async function readAssistantDeliverables(root: string, check: () => void) {
  const files: StoredAttachment[] = []
  let omitted = false
  const canonical = await realpath(root).catch(() => undefined)
  if (!canonical || canonical !== root) return { files, omitted }
  const entries = await readdir(root, { withFileTypes: true })
  for (const entry of entries) {
    if (!entry.isFile() || entry.name.startsWith('.')) continue
    check()
    const path = join(root, entry.name)
    try {
      const stat = await lstat(path)
      if (!stat.isFile() || !stat.size || stat.size > MESSAGING_ATTACHMENT_LIMIT || files.length === MESSAGING_ATTACHMENT_COUNT) {
        omitted = true
        continue
      }
      const file = await readAttachment(path, entry.name, true)
      if (await realpath(path) !== path) { omitted = true; continue }
      files.push(file)
    } catch { omitted = true }
  }
  check()
  return { files, omitted }
}
