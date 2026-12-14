import { randomUUID } from 'node:crypto'
import { prefersChatText } from '../../../packages/dsh-research-task-runtime/chat-delivery.js'
import { lstat, readdir, realpath } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { setTimeout as pause } from 'node:timers/promises'
import { MESSAGING_ATTACHMENT_COUNT, MESSAGING_ATTACHMENT_LIMIT } from '../../shared/messaging'
import { canPreview, readAttachment } from './attachments'
import { validOfficePackage } from '../state/research-file-preview'
import { classifyResearchCreationRequest } from '../../../packages/dsh-research-task-runtime/component-delivery-intent.js'
import { authoredInstruction } from '../../../packages/dsh-research-task-runtime/client-web-scope.js'
import { requestedVideo } from '../../../packages/dsh-research-task-runtime/seedance-profile.js'
import type { StoredAttachment } from './store'
import type { Rpc } from '../scheduled/task-runner'
import type { AthenaModel } from '../../../packages/dsh-research-task-runtime/athena-model.js'

type WorkEvent = {
  type: string
  data?: {
    name?: string
    source?: { rpcId?: string }
    message?: { source?: { rpcId?: string }; content?: Array<{ type: string; text?: string }> }
    reason?: { kind?: string }
  }
}

const privateWorkTools = new Set(['computer_use', 'browser_use', 'session_search', 'history_search'])

const progressLabels: Record<string, string> = {
  athena_skill: '正在读取所选技能',
  research_report: '正在编制研报',
  read_image: '正在检查图片',
  web_search: '正在查找公开资料',
  web_fetch: '正在核对公开来源',
  browser_use: '正在操作浏览器',
  computer_use: '正在操作本机',
  client_action: '正在操作 EWork',
  image_generate: '正在生成图片',
  video_generate: '正在生成视频'
}

export type AssistantWorkRevision = { id: string; text: string }

export function isAssistantWorkRevision(text: string) {
  return /^(?:请\s*|麻烦\s*|帮我\s*|等一下[，,、\s]*|那个[，,、\s]*|刚才(?:那份|那个|的任务)[，,、\s]*)*(?:先(?:别|不要|只|把|做|用|保留)|修?改(?:成|为|用|一下|下|个|写|.{1,12}(?:格式|内容|标题|语气|颜色|日期|版本))|换(?:成|为|个)|把.{1,30}(?:改|换|去掉|删|补)|补(?:上|充|个|一)|加(?:上|个|一)|删|去掉|只(?:要|留|做)|再(?:补|加)|不用.{1,20}(?:改|做|写)|在.{1,24}(?:里|中|上).{0,10}(?:加|补|删|改))/u.test(text.trim())
}

export async function runAssistantWork(rpc: Rpc, workspaceId: string, text: string,
  current: () => void, signal: AbortSignal, progress?: (label: string) => void,
  options: { outputFolder?: string; sessionId?: string; model?: AthenaModel;
    bindGroupContext?(sessionId: string, requestId: string, folder?: string): () => void
    revision?(): AssistantWorkRevision | undefined
    prepareRevision?(revision: AssistantWorkRevision): Promise<string>
    finalize?(): void
  } = {}) {
  const { sessionId: requestedSessionId, model, bindGroupContext } = options
  const call: Rpc = (method, args, id) => {
    current()
    return rpc(method, args, id, AbortSignal.any([signal, AbortSignal.timeout(15_000)]))
  }
  const { sessionId } = await call<{ sessionId: string }>('session.create', { workspaceId, ...(requestedSessionId && { sessionId: requestedSessionId }) })
  if (typeof sessionId !== 'string' || !sessionId || (requestedSessionId && sessionId !== requestedSessionId)) throw Error('工作会话没有创建成功。')
  const title = '来自聊天的工作 · ' + text.replace(/\s+/gu, ' ').slice(0, 45)
  await call('session.rename', { sessionId, title })
  if (model) await call('session.selectModel', { sessionId, ...model, rememberDefault: false })
  else {
    const models = await call<{ current?: unknown }>('session.models', { sessionId })
    if (!models.current) return { text: '已创建工作「' + title + '」。请在工作中选择模型后执行。', completed: false }
  }
  progress?.('正在启动工作')
  let submitted = false
  for (;;) {
    const revision = options.revision?.()
    const outputFolder = revision && options.prepareRevision ? await options.prepareRevision(revision) : options.outputFolder
    const instruction = revision ? (submitted ? revision.text : text + '\n\n最新要求：' + revision.text) : text
    const sameRevision = () => options.revision?.()?.id === revision?.id
    const rpcId = randomUUID()
    let dispatched = false
    let finished = false
    const releaseGroupContext = revision
      ? bindGroupContext?.(sessionId, rpcId, outputFolder) : bindGroupContext?.(sessionId, rpcId)
    try {
      const delivery = outputFolder && '交付文件请保存到当前工作区的「' + outputFolder +
        '/」目录，最多 4 个文件，每个不超过 20 MB。只在交付目录保存本轮最终文件。'
      const content = [{ type: 'text', text: !bindGroupContext && delivery ? instruction + '\n\n' + delivery : instruction }]
      const submittedAt = Date.now()
      dispatched = true
      submitted = true
      try {
        await call('session.prompt', { sessionId, mode: 'queue', clientMode: bindGroupContext ? 'group-work' : 'conversation', content }, rpcId)
      } catch (error) {
        // A timed-out request may have been accepted. Poll it by ID and never submit it again.
        if (!(error instanceof TypeError || error instanceof Error && error.name === 'TimeoutError')) throw error
        current()
      }
      let lastReport: string | undefined
      while (sameRevision()) {
        const events: WorkEvent[] = []
        let beforeSeq: number | undefined
        for (;;) {
          const history = await call<{ events?: Array<{ event: WorkEvent & { seq?: number } }>; hasMore?: boolean }>('session.history', {
            sessionId, maxMessages: 100, ...(beforeSeq === undefined ? {} : { beforeSeq })
          })
          const page = history.events?.map(({ event }) => event) ?? []
          events.unshift(...page)
          const first = page[0]?.seq
          if (!sameRevision() || events.some(event => requestMatches(event, rpcId)) || !history.hasMore || typeof first !== 'number' ||
              beforeSeq !== undefined && first >= beforeSeq) break
          beforeSeq = first
        }
        current()
        if (!sameRevision()) break
        const first = events.findIndex(event => requestMatches(event, rpcId))
        if (first < 0 && Date.now() - submittedAt > 30_000) throw Error('工作尚未接受本次请求。')
        if (first >= 0) {
          const turn = events.slice(first + 1)
          const end = turn.findIndex(event => event.type === 'turn/end')
          if (end >= 0) {
            finished = true
            options.finalize?.()
            const completed = turn[end]?.data?.reason?.kind === 'completed'
            const body = turn.slice(0, end).filter(event => event.type === 'assistant/message').at(-1)?.data?.message?.content
              ?.filter(item => item.type === 'text').map(item => item.text).filter(Boolean).join('\n')
            const needsPreview = !!bindGroupContext && turn.slice(0, end).some(event =>
              (event.type === 'tool/call' || event.type === 'tool/code-dispatch') && privateWorkTools.has(event.data?.name ?? ''))
            return { completed, body, needsPreview, revision, outputFolder,
              text: (bindGroupContext ? '工作执行记录见' : completed ? '工作已完成。执行记录及交付物见' : '工作在完成前停止。执行记录见') +
                '「' + title + '」。' + (body ? '\n\n' + body : '') }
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
      try {
        if (dispatched && !finished) {
          const cancel = rpc('session.cancel', { sessionId }, undefined, AbortSignal.timeout(3000))
          if (!sameRevision() && !signal.aborted) await cancel
          else await cancel.catch(() => {})
        }
      } finally {
        releaseGroupContext?.()
      }
    }
    progress?.('正在按新要求继续')
  }
}

const officeRequests = [
  ['pptx', /\b(?:pptx?|powerpoint)\b|演示文稿|幻灯片/iu],
  ['docx', /\b(?:docx?|word)\b/iu],
  ['xlsx', /\b(?:xlsx?|excel)\b/iu],
  ['pdf', /\bpdf\b/iu]
] as const

export function settleGroupWork(task: string,
  run: { completed: boolean; body?: string; text: string; needsPreview?: boolean },
  files: StoredAttachment[], omitted: boolean, requireFile = false) {
  const text = authoredInstruction(task)
  if (run.completed && prefersChatText(task)) {
    const answer = run.body?.trim()
    return {
      groupWorkResult: { completed: !!answer, needsPreview: run.needsPreview, privateText: run.text },
      files: [], text: answer || '这次没有得到可直接回复的结论。'
    }
  }
  const output = text.replace(/^.*?(?:制作|生成|创建|新建|做成|做[一二两三四五六七八九十百零\d]*\s*[个份套页张]|导出|保存为|交付|\b(?:create|write|generate|make|export|produce)\b)/iu, '')
  const expectsVideo = requestedVideo(text)
  const expectsFile = requireFile || expectsVideo || classifyResearchCreationRequest(text, 'file')
  const office = classifyResearchCreationRequest(text, 'document') ? officeRequests.filter(([, pattern]) => pattern.test(output)) : []
  const extensionOf = (file: StoredAttachment) => extname(file.attachment.name).slice(1).toLowerCase()
  const deliverables = office.length ? files.filter(file => {
    const extension = extensionOf(file)
    const type = officeRequests.find(([format]) => format === extension)
    if (!type) return true // The delivery directory can contain final artifacts in several formats.
    if (!office.includes(type)) return false
    return type[0] === 'pdf'
      ? Buffer.from(file.bytes.subarray(0, 5)).toString() === '%PDF-'
      : validOfficePackage(file.bytes, type[0])
  }) : files
  const missing = office.filter(([extension]) => !deliverables.some(file => extensionOf(file) === extension))
    .map(([extension]) => extension.toUpperCase())
  if (expectsVideo && !deliverables.some(file => ['video/mp4', 'video/webm'].includes(file.attachment.mime) && canPreview(file))) missing.push('视频')
  const completed = run.completed && !missing.length && (!expectsFile || deliverables.length > 0)
  const groupWorkResult = { completed, needsPreview: run.needsPreview, privateText: run.text }
  if (!run.completed) return { groupWorkResult, text: '工作未完成，执行记录可在「来自聊天的工作」查看。', files: [] }
  if (missing.length) return { groupWorkResult, text: '工作未完成，未生成可交付的 ' +
    missing.join('、') + ' 文件。', files: [] }
  if (!completed) return { groupWorkResult, text: '工作未完成，未生成可交付的文件。', files: [] }
  const summary = omitted ? '部分结果未能作为群附件交付，可在工作记录中查看。' : ''
  return { groupWorkResult, files: deliverables, text: deliverables.length ? '已生成以下文件。' + summary
    : (run.body?.trim() || '本轮没有可交付结果。') + (summary ? '\n' + summary : '') }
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
