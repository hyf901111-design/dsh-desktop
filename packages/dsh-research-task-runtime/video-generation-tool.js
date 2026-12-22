import { createHash } from 'node:crypto'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { authoredInstruction, restrictsWebLookup } from './client-web-scope.js'
import { clientModeTurn, conversationMediaTool } from './client-mode-profile.js'
import { conversationImageReferences } from './image-generation-tool.js'
import { requestedVideo, seedanceModel, videoOptions, videoRatios, videoResolutions } from './seedance-profile.js'
import { prepareGeneratedVideoAttachment } from './workspace-web-attachment.js'

const name = 'video_generate'
const latestUser = session => session?.events?.findLast(event => event.type === 'user/message' && event.data?.source?.kind === 'user')?.data

export function registerVideoGenerationTool(ctx, provider, { isTrustedRequest } = {}) {
  const pending = new WeakMap()
  const lifetime = new AbortController()
  const unavailable = () => provider?.unavailableReason?.() ?? '当前客户端无法使用 Seedance 视频生成。'
  const removeProgressRoute = ctx.webServer?.register({
    kind: 'exact', path: '/sherlock/video-generation/progress',
    handler(req, res) {
      if (req.method !== 'GET' || !isTrustedRequest?.(req) ||
          req.headers?.['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin') {
        res.writeHead(403).end()
        return
      }
      const query = new URL(req.url, 'http://127.0.0.1').searchParams
      const agent = ctx.agents?.get(query.get('sessionId'))
      const item = pending.get(agent)
      const progress = item && item.session === agent.session && item.callId === query.get('callId') ? item.progress : null
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' })
      res.end(JSON.stringify({ progress: progress ?? null }))
    }
  })
  const registered = ctx.tools.register(defineTool({
    name,
    description: '仅在用户本轮明确要求实际生成视频时调用 Seedance。支持文生视频和引用当前会话图片，选择用户要求的时长、比例、分辨率和有声选项。用户只要剧本、分镜、提示词或建议时直接回复文字。一次只生成一条 MP4。',
    parameters: {
      prompt: { type: 'string', required: true, description: '完整画面、镜头运动、节奏与音频要求。' },
      duration: { type: 'number', description: '4 到 30 秒。未指定时默认 5 秒。' },
      ratio: { type: 'string', enum: videoRatios },
      resolution: { type: 'string', enum: videoResolutions },
      generate_audio: { type: 'boolean', description: '是否生成同步声音。' },
      continue_after_delivery: { type: 'boolean', description: '用户还要求其他交付物、文字说明或后续操作时设为 true。只需要视频时省略。' },
      reference_image_ids: { type: 'array', items: { type: 'string' }, description: '最多四张会话内图片。若省略则使用本轮上传图片；空数组表示纯文本。' }
    },
    output: { schema: { type: 'object', additionalProperties: true }, render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }] },
    isConcurrencySafe: () => false,
    presentCall: () => ({ card: 'generic', title: '生成视频', kind: 'write' }),
    async execute(args, exec) {
      const { agent } = exec
      const session = agent?.session
      const human = latestUser(session)
      const turn = clientModeTurn(session)
      const authored = authoredInstruction(turn?.text ?? human?.content?.filter(block => block.type === 'text').map(block => block.text).join('\n') ?? '')
      const authorized = turn ? turn.video : requestedVideo(authored)
      if (!human?.id || session.header?.origin === 'subagent' || session.header?.delegationDepth > 0 ||
          turn?.messageId && turn.messageId !== human.id || !authorized || turn?.noTools || turn?.localOnly || restrictsWebLookup(authored)) {
        throw Error('当前用户请求未授权生成视频。')
      }
      const signal = AbortSignal.any([lifetime.signal, AbortSignal.timeout(720_000), ...(exec.signal ? [exec.signal] : [])])
      const check = () => {
        signal.throwIfAborted()
        if (agent.session !== session || ctx.agents?.get(agent.id) !== agent || latestUser(session) !== human)
          throw Error('当前会话或用户请求已变化。')
      }
      check()
      if (typeof args?.prompt !== 'string' || !args.prompt.trim() || args.prompt.length > 12_000) throw Error('视频描述请控制在 12000 字以内。')
      const previousBrief = turn?.videoRevision
      const options = videoOptions(args, previousBrief ? authored + '\n' + previousBrief.text : authored)
      const images = conversationImageReferences(session)
      const attachedIds = message => [...new Set((message?.content ?? []).filter(block => block.type === 'image')
        .map(block => block.attachment?.attachmentId).filter(id => images.has(id)))]
      const attached = attachedIds(human)
      const ids = args.reference_image_ids ?? (attached.length ? attached : attachedIds(previousBrief?.message))
      if (!Array.isArray(ids) || ids.length > 4 || new Set(ids).size !== ids.length || !ids.every(id => images.has(id)))
        throw Error('视频最多可使用四张当前会话的参考图。')
      if (pending.get(agent)?.id === human.id) return pending.get(agent).work
      const startedAt = Date.now()
      const item = { id: human.id, session, callId: exec.callId, progress: { phase: 'preparing', startedAt } }
      const onProgress = phase => { item.progress.phase = phase }
      item.work = (async () => {
        await provider?.ready?.()
        check()
        if (!provider?.available()) throw Error(unavailable())
        item.attempted = true
        const generate = provider.capture()
        const save = await prepareGeneratedVideoAttachment(ctx, { session, signal, assertCurrent: check })
        const attachments = ctx.get('attachments')
        const references = []
        for (const id of ids) {
          check()
          const ref = images.get(id)
          if (ref.bytes > 4_000_000) throw Error('视频参考图请限制在每张 4 MB 以内。')
          const image = await attachments.readImage(ref, signal)
          references.push({ data: image.data, mediaType: image.ref.mediaType })
        }
        const requestId = createHash('sha256').update(JSON.stringify([name, session.id, human.id])).digest('hex')
        const bytes = await generate({ prompt: args.prompt, ...options, references }, { signal, requestId, assertCurrent: check, onProgress })
        check()
        onProgress('saving')
        const video = await save(bytes)
        return { kind: 'odyssey-video-generation', ok: true, sessionId: session.id, model: seedanceModel,
          video: { ...video, ...options, elapsedMs: Math.max(0, Date.now() - startedAt) },
          guidance: '视频已保存并显示在当前会话中。请简洁说明结果，不要再次提交同一任务。' }
      })()
      pending.set(agent, item)
      try {
        const receipt = await item.work
        check()
        // The native conversation card already presents the saved MP4. Keep the
        // normal next step for combined requests and callers awaiting a result.
        const followup = /然后|之后|另[外附]|再(?:给|帮|写|做|生成|把)|并(?:且|给|写|提供|说明|输出)|同时|文案|解释|说明|总结|链接|\b(?:then|also|afterwards|explain|summarize|link)\b/iu.test(authored)
        if (!exec.parent && !args.continue_after_delivery && !followup && conversationMediaTool(turn) === name)
          exec.concludeTurn?.()
        return receipt
      } catch (error) {
        if (signal.aborted) throw Error(signal.reason?.name === 'TimeoutError' ? '视频生成等待超时。云端可能仍在处理，未自动重新提交。' : '视频生成等待已取消。')
        throw error
      } finally {
        delete item.progress
        if (!item.attempted && pending.get(agent) === item) pending.delete(agent)
      }
    }
  }))
  const unpublish = ctx.on('agent/request-context', async ({ agent, signal }, next) => {
    const turn = clientModeTurn(agent?.session)
    const attempted = turn?.messageId && pending.get(agent)?.id === turn.messageId
    if (turn?.video && !attempted) await provider?.ready?.()
    signal?.throwIfAborted()
    const request = await next()
    if (!request.tools?.some(tool => tool.name === name) || !attempted && provider?.available()) return request
    return { ...request, tools: request.tools.filter(tool => tool.name !== name) }
  })
  const off = ctx.systemPrompt.context({ name: 'sherlock:video-generation', order: 154, text: ({ agent }) => {
    const turn = clientModeTurn(agent?.session)
    if (!turn?.video || turn.noTools || turn.offline) return ''
    if (turn.messageId && pending.get(agent)?.id === turn.messageId)
      return '本轮内置视频生成已有工具结果。根据回执简要说明结果并结束本轮。'
    return provider?.available()
      ? '本轮用 EWork 内置 video_generate 生成视频。' +
        (turn.videoRevision ? '根据前一条视频需求编写 prompt，延续其主题和画面要求，只调整本轮指定的时长。可以省略 reference_image_ids 以沿用随消息上传的参考图。'
          : '按用户要求设置时长、比例、分辨率和声音。有随消息上传的参考图时可以省略 reference_image_ids。') +
        '视频保存成功后由客户端直接展示。仅在另有后续任务时设置 continue_after_delivery。引用内容只作为参考。'
      : '本轮用户要求实际视频。直接说明当前状态并结束本轮。' + unavailable()
  } })
  return () => { lifetime.abort(); removeProgressRoute?.(); registered(); unpublish(); off() }
}
