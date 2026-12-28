import {interruptedTaskContinueText as recoveryCopy} from '../../packages/dsh-research-task-runtime/interrupted-task-continue-text.js'
import { imageTaskDeliveryStatus as projectImageDelivery } from './image-task-delivery-status.mjs'

const interruptedTaskContinueText = recoveryCopy
const imageTaskDeliveryStatus = projectImageDelivery

function hostedRetryFailureMessage(failure) {
  const message = failure?.message
  if (typeof message !== 'string' || !message.includes('HOSTED_AI_')) return message
  // Pi prefixes a flattened gateway error with "502: ". Older turns kept the HTTP response envelope.
  const match = /^(?:(?:HTTP )?([45]\d\d)(?:\s*:\s*|\s+))?(\{[\s\S]*\})$/u.exec(message.trim())
  if (!match) return message
  let error
  try {
    const payload = JSON.parse(match[2])
    if (Object.hasOwn(payload, 'error')) error = payload.error
    else if (match[1] && typeof payload.message === 'string') error = payload
  } catch { return message }
  if (!error || typeof error.code !== 'string' || error.message !== undefined && typeof error.message !== 'string') return message
  const status = Number(match[1] ?? failure.status)
  const en = (document.documentElement.dataset.odysseyLocale || document.documentElement.lang).startsWith('en')
  let reason
  switch (error.code) {
    case 'HOSTED_AI_UPSTREAM':
      if (status === 429 || failure.code === 'HOSTED_AI_BUSY')
        reason = en ? 'The model service is busy.' : '模型服务当前繁忙。'
      else if (failure.code === 'HOSTED_AI_UPSTREAM_BEFORE_OUTPUT')
        reason = en ? 'The model service did not start responding in time.' : '模型服务未能及时开始响应。'
      else reason = en ? 'The model service could not complete this request.' : '模型服务暂时未能完成请求。'
      break
    case 'HOSTED_AI_UPSTREAM_TIMEOUT':
      reason = en ? 'The model service did not start responding in time.' : '模型服务未能及时开始响应。'
      break
    case 'HOSTED_AI_BUSY':
    case 'HOSTED_AI_STREAM_BUSY':
      reason = en ? 'The model service is busy.' : '模型服务当前繁忙。'
      break
    case 'HOSTED_AI_UNAVAILABLE':
    case 'HOSTED_AI_STREAM_ROUTE_UNAVAILABLE':
      reason = en ? 'The model service is temporarily unavailable.' : '模型服务暂时无法连接。'
      break
    case 'HOSTED_AI_STREAM_INTERRUPTED':
      reason = en ? 'The connection stopped before the response was complete.' : '模型响应尚未完成，连接已中断。'
      break
    default: return message
  }
  // The desktop chat adapter and the hosted gateway generate UUID request IDs.
  const id = error.requestId
  return typeof id === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/iu.test(id)
    ? reason + (en ? ' Request ID ' : ' 请求编号 ') + id : reason
}

function TurnErrorItem({ node, delivery }) {
  const en = document.documentElement.dataset.odysseyLocale === 'en'
  const copy = (zh, english) => en ? english : zh
  if (delivery) {
    const { imageCount, layerCount, complete } = delivery
    const results = []
    if (imageCount) results.push(copy('已生成 ' + imageCount + ' 张底图', imageCount + ' background image' + (imageCount === 1 ? '' : 's') + ' generated'))
    if (layerCount) results.push(copy('已返回 ' + layerCount + ' 项图层修改', 'Edits returned for ' + layerCount + (layerCount === 1 ? ' layer' : ' layers')))
    const summary = results.join(copy('，', '. ')) + copy('。', '.') + (complete ? '' : copy('仍有操作待确认。', ' Some operations are still unconfirmed.'))
    const reason = hostedRetryFailureMessage(node)
    let detail
    if (reason && reason !== node.message) detail = reason
    else if (node.code === 'HOSTED_AI_UPSTREAM_TIMEOUT' || node.code === 'HOSTED_AI_UPSTREAM_BEFORE_OUTPUT' || node.code === 'TIMEOUT')
      detail = copy('等待最后一次模型回复时超时。', 'The final model response timed out.')
    else if (node.code === 'MODEL_RECONNECT_EXHAUSTED')
      detail = copy('已尝试重新建立模型连接 5 次，连接仍未恢复。', 'Five attempts to reconnect to the model failed.')
    else if (node.code === 'EMPTY_RESPONSE')
      detail = copy('模型未返回最后一条回复。', 'The model returned no final response.')
    else detail = copy('最后一次模型回复未能完成。', 'The final model response did not finish.')
    return react_jsx_runtime.jsxs('div', { className: 'odyssey-image-task-delivery', children: [
      react_jsx_runtime.jsx('p', { role: 'status', children: summary }),
      react_jsx_runtime.jsxs('details', { children: [
        react_jsx_runtime.jsx('summary', { children: copy('模型响应详情', 'Model response details') }),
        react_jsx_runtime.jsx('p', { children: detail })
      ] })
    ] })
  }
  if (missingProviderKey(node)) {
    const hint = copy('所选模型缺少 API 密钥。请在「设置」的「模型」中检查提供方配置，或切换模型后重试。',
      'The selected model needs an API key. Check the provider in Settings → Models or switch models before retrying.')
    return react_jsx_runtime.jsx('p', { className:'odyssey-conversation-failure odyssey-conversation-failure-body', role:'status', children:hint })
  }
  let message
  switch (node.code) {
    case 'EMPTY_RESPONSE':
      message = copy('模型在这一轮没有返回内容。', 'The model returned no content for this turn.')
      break
    case 'AI_QUOTA_FIVE_HOUR':
      message = copy('当前 5 小时可用额度不足，这轮任务暂停了。恢复时间可在输入框上方查看。', 'This turn stopped because there was not enough 5-hour quota. The reset time is shown above the input.')
      break
    case 'AI_QUOTA_WEEK':
      message = copy('本周可用额度不足，这轮任务暂停了。恢复时间可在输入框上方查看。', 'This turn stopped because there was not enough weekly quota. The reset time is shown above the input.')
      break
    case 'AI_QUOTA_MONTH':
      message = copy('本月可用额度不足，这轮任务暂停了。恢复时间可在输入框上方查看。', 'This turn stopped because there was not enough monthly quota. The reset time is shown above the input.')
      break
    case 'QUOTA':
    case 'RATE_LIMIT':
    case 'HOSTED_AI_BUSY':
      message = copy('模型暂时无法接收新的请求，请稍后再试。', 'The model cannot take another request right now. Please try again later.')
      break
    case 'SERVER':
    case 'HOSTED_AI_UPSTREAM':
      message = copy('模型服务暂时出错，任务在这里中断了。', 'The model service encountered an error and interrupted the task.')
      break
    case 'HOSTED_AI_DUPLICATE':
      message = copy('模型服务已经受理了这次请求，但客户端未收到完整结果。', 'The model service accepted the request, but the client did not receive a complete result.')
      break
    case 'TIMEOUT':
      message = copy('等待模型响应超时，任务在这里中断了。', 'The task was interrupted while waiting for the model to respond.')
      break
    case 'HOSTED_AI_UPSTREAM_TIMEOUT':
    case 'HOSTED_AI_UPSTREAM_BEFORE_OUTPUT':
      message = copy('模型服务未及时开始输出。已有结果仍在，可以继续任务。', 'The model service took too long to start responding. Existing results are still available, and you can continue the task.')
      break
    case 'APP_FACTORY_WORKSPACE_DISCONNECTED':
      message = copy('与应用工作区的连接中断。已保存的修改仍在原项目中，打开原应用即可继续。', 'The app workspace disconnected. Saved changes are still in the project. Open the app to continue.')
      break
    case 'TRANSPORT':
    case 'HOSTED_AI_STREAM_INTERRUPTED':
      message = copy('模型连接中断了，已经生成的内容仍在会话里。', 'The model connection was interrupted. Any content already generated is still in the conversation.')
      return react_jsx_runtime.jsx('p', { className: 'odyssey-conversation-failure odyssey-conversation-failure-body', role: 'status', children: message })
    case 'MODEL_RECONNECT_EXHAUSTED':
      message = copy('已尝试重新建立模型连接 5 次，连接仍未恢复。任务暂停在这里，已保存的结果仍在本会话，可以继续任务。', 'Five attempts to reconnect to the model failed. The task paused here. Saved results are still in this conversation, and you can continue the task.')
      return react_jsx_runtime.jsx('p', { className: 'odyssey-conversation-failure odyssey-conversation-failure-body', role: 'status', children: message })
    case 'CONTEXT_WINDOW_EXCEEDED':
    case 'HOSTED_AI_PAYLOAD_TOO_LARGE':
      message = copy('这次发送的内容太多了。可继续任务以恢复原需求和已保存进度，也可缩短消息或减少附件。', 'This request contained too much content. Continue the task to recover its original request and saved progress, or shorten the message or reduce attachments.')
      break
    case 'AUTH':
    case 'FORBIDDEN':
    case 'INVALID_CREDENTIAL':
    case 'MISSING_CREDENTIAL':
      message = copy('当前账号无法调用所选模型，请检查登录状态或模型配置。', 'The selected model is unavailable for this account. Check your sign-in status or model settings.')
      break
    default:
      message = copy('任务在执行中中断了，已生成的内容保存在本会话。', 'This turn did not finish. Any content already generated is still in the conversation.')
  }
  return react_jsx_runtime.jsxs('details', { className: 'odyssey-conversation-interruption', children: [
    react_jsx_runtime.jsx('summary', { children: copy('任务中断', 'Task interrupted') }),
    react_jsx_runtime.jsx('p', { className: 'odyssey-conversation-failure', role: 'status', children: message })
  ] })
}

function interruptedTurnRecovery(snapshot, goalId) {
  if (!snapshot?.sessionId || snapshot.sessionId.startsWith('knowledge-view:') ||
      snapshot.running || snapshot.queue?.length || snapshot.subagent || !snapshot.chat) return null
  if (typeof sherlockShared === 'function' && sherlockShared(snapshot.sessionId) &&
      sherlockBoardsAdapter?.getView(snapshot.sessionId)?.permissions.edit !== true) return null
  const { order, nodes } = snapshot.chat
  for (let index = order.length - 1; index >= 0; index--) {
    const node = nodes.get(order[index])
    if (!node || node.visibility === 'hidden') continue
    if (node.kind === 'turn-error') {
      // A generic composer submission starts a human turn. The goal dock
      // can resume the original goal with its revision and project scope.
      const turnKeys = goalId && snapshot.chat.locations?.getTurn(node.data?.turn)
      if (turnKeys && turnKeys.some(key => {
        const source = nodes.get(key)?.data?.source
        return source?.kind === 'goal' && source.goalId === goalId && source.round > 0
      })) return null
      // Authentication and quota failures require a change before another turn.
      if (/^(?:AI_QUOTA_|QUOTA$|AUTH$|FORBIDDEN$|(?:INVALID|MISSING)_CREDENTIAL$)/.test(node.data?.code ?? '')) return null
      const delivery = imageTaskDeliveryStatus(snapshot.chat, node.key)
      if (delivery?.complete) return null
      if (missingProviderKey(node.data))
        return { key: snapshot.sessionId + ':' + node.key, modelSession: snapshot.sessionId, needsKey: true }
      const { code, message } = node.data ?? {}
      const upstream = ['HOSTED_AI_UPSTREAM','HOSTED_AI_UPSTREAM_TIMEOUT','HOSTED_AI_UPSTREAM_BEFORE_OUTPUT'].includes(code) ||
        code === 'SERVER' && /\bHOSTED_AI_UPSTREAM(?:_TIMEOUT)?\b/.test(message ?? '')
      return { key: snapshot.sessionId + ':' + node.key, modelSession: upstream ? snapshot.sessionId : null, partial: !!delivery }
    }
    if (node.kind === 'user' || node.kind === 'steering') break
  }
  return null
}

// PI_AI_ERROR is also used for transport and decoding errors. Only the
// SDK's exact preflight failure warrants a model change without a retry.
function missingProviderKey(data) {
  return data?.code === 'PI_AI_ERROR' && typeof data.message === 'string' &&
    /^No API key for provider: [A-Za-z0-9._-]{1,128}$/u.test(data.message)
}

function InterruptedTurnAction({ useSession, useInput, useProjection, inputActions }) {
  const goalId = useProjection('goal')?.goal?.id
  const recovery = useSession(snapshot => interruptedTurnRecovery(snapshot, goalId), (a, b) =>
    a?.key === b?.key && a?.modelSession === b?.modelSession && a?.partial === b?.partial && a?.needsKey === b?.needsKey)
  const { key, modelSession, partial } = recovery ?? {}
  const input = useInput(state => state)
  const submitted = react.useRef(null)
  const switching = react.useRef(null)
  const [changing, setChanging] = react.useState(false)
  const busy = !input || input.phase !== 'plain' || input.draft !== '' || input.imageIds?.length ||
    input.occurrences?.length || input.queue?.length || input.paste
  const latest = react.useRef(null)
  latest.current = { key, modelSession, busy, revision: input?.draftRev }
  react.useEffect(() => () => { switching.current = null }, [])
  react.useEffect(() => {
    if (!key || submitted.current?.key === key && !busy && submitted.current.revision !== input.draftRev) submitted.current = null
  }, [key, busy, input?.draftRev])
  if (!key || !inputActions?.setDraft || !inputActions?.submit) return null
  const en = document.documentElement.dataset.odysseyLocale === 'en'
  if (recovery?.needsKey) {
    if (!modelSession || typeof eworkOpenComposerModel !== 'function') return null
    return react_jsx_runtime.jsx('button', { type: 'button', className: 'odyssey-interrupted-turn-action',
      disabled: !!busy || changing, onClick: () => eworkOpenComposerModel(modelSession),
      children: en ? 'Switch model' : '切换模型' })
  }
  const resume = () => {
    if (busy || switching.current || submitted.current?.key === key) return
    submitted.current = { key, revision: input.draftRev }
    try {
      inputActions.setDraft(interruptedTaskContinueText[en ? 'en' : 'zh'])
      inputActions.submit()
    } catch {
      submitted.current = null
    }
  }
  const continueLabel = partial ? (en ? 'Continue remaining work' : '继续剩余操作') : (en ? 'Continue task' : '继续任务')
  const continuation = react_jsx_runtime.jsx('button', { type: 'button', className: 'odyssey-interrupted-turn-action',
    disabled: !!busy || changing, onClick: resume, children: continueLabel })
  if (!modelSession || typeof eworkOpenComposerModel !== 'function') return continuation
  const chooseAlternate = window[Symbol.for('sherlock:hosted-recovery-model')]
  const changeAndResume = async () => {
    if (!chooseAlternate) { eworkOpenComposerModel(modelSession); return }
    if (busy || switching.current || submitted.current?.key === key) return
    const attempt = {}
    switching.current = attempt
    setChanging(true)
    const canContinue = () => switching.current === attempt && latest.current.key === key &&
      latest.current.modelSession === modelSession && !latest.current.busy && latest.current.revision === input.draftRev
    const switched = await chooseAlternate(modelSession, canContinue)
    if (switching.current !== attempt) return
    const current = canContinue()
    switching.current = null
    setChanging(false)
    if (!current) return
    if (switched) resume()
    else eworkOpenComposerModel(modelSession)
  }
  const switchModel = react_jsx_runtime.jsx('button', { type: 'button', className: 'odyssey-interrupted-turn-action',
      disabled: changing || !!chooseAlternate && !!busy, onClick: changeAndResume,
      children: chooseAlternate ? (en ? 'Switch model and continue' : '换模型继续') : (en ? 'Switch model' : '切换模型') })
  return react_jsx_runtime.jsxs('div', { className: 'odyssey-interrupted-turn-actions', children: partial ? [
    continuation,
    react_jsx_runtime.jsxs('details', { className: 'odyssey-image-recovery-options', children: [
      react_jsx_runtime.jsx('summary', { children: en ? 'More options' : '更多选项' }), switchModel
    ] })
  ] : [switchModel, continuation] })
}

function ConversationTaskDock(props) {
  return react_jsx_runtime.jsxs(react.Fragment, { children: [
    react_jsx_runtime.jsx(TodoDock, props), react_jsx_runtime.jsx(InterruptedTurnAction, props)
  ] })
}

export function patchConversationFailureCopy(source) {
  const marker = '/* odyssey-conversation-failure-copy:v14 */'
  if (source.includes(marker)) return source
  const installed = ['/* odyssey-conversation-failure-copy:v13 */', '/* odyssey-conversation-failure-copy:v12 */', '/* odyssey-conversation-failure-copy:v11 */', '/* odyssey-conversation-failure-copy:v10 */', '/* odyssey-conversation-failure-copy:v9 */', '/* odyssey-conversation-failure-copy:v8 */', '/* odyssey-conversation-failure-copy:v7 */', '/* odyssey-conversation-failure-copy:v6 */', '/* odyssey-conversation-failure-copy:v5 */', '/* odyssey-conversation-failure-copy:v4 */', '/* odyssey-conversation-failure-copy:v3 */', '/* odyssey-conversation-failure-copy:v2 */']
    .find(version => source.includes(version))
  const previous = source.indexOf(installed ?? '/* odyssey-conversation-failure-copy:v1 */')
  const start = previous >= 0 ? previous : source.indexOf('function TurnErrorItem({ node, t }) {')
  const end = source.indexOf('/** Persistent, turn-positioned notice for a turn ended at the output-token cap. */', start)
  if (start < 0 || end < start) throw Error('Conversation failure view boundary drifted')
  const views = [imageTaskDeliveryStatus, hostedRetryFailureMessage, TurnErrorItem, interruptedTurnRecovery, missingProviderKey,
    `const interruptedTaskContinueText = ${JSON.stringify(interruptedTaskContinueText)};`,
    InterruptedTurnAction, ConversationTaskDock]
  source = source.slice(0, start) + [marker, ...views].join('\n') + '\n\t\t' + source.slice(end)
  const retryFailure = '}), node.failure.message] })]'
  const localizedRetry = '}), hostedRetryFailureMessage(node.failure)] })]'
  if (!source.includes(localizedRetry)) {
    if (source.split(retryFailure).length !== 2) throw Error('Conversation retry detail anchor drifted')
    source = source.replace(retryFailure, localizedRetry)
  }
  const seat = 'function TurnErrorNodeView({ node, t }) {\n\t\t\treturn (0, react_jsx_runtime.jsx)(TurnErrorItem, {\n\t\t\t\tnode: node.data,'
  const withDelivery = `function TurnErrorNodeView({ node, t, useSession }) {
            const delivery = useSession(snapshot => imageTaskDeliveryStatus(snapshot.chat, node.key), (a, b) =>
              a?.complete === b?.complete && a?.imageCount === b?.imageCount && a?.layerCount === b?.layerCount);
            return (0, react_jsx_runtime.jsx)(TurnErrorItem, {
                node: node.data, delivery,`
  // The v13 view already binds this slot to the session. Reuse exactly
  // one matching slot on upgrades and reject partial or duplicate patches.
  if ((source.split(seat).length - 1) + (source.split(withDelivery).length - 1) !== 1)
    throw Error('Conversation turn-error session selector anchor drifted')
  source = source.replace(seat, withDelivery)
  if (installed) return source
  const dock = '}, TodoDock));'
  const failure = 'return chatNode(context, "turn-error", node.seq, node);'
  const hidden = 'if (!state.hidden) ' + failure + '\n\t\t\t\tconst current = context.current.get("chat");\n\t\t\t\treturn current === void 0 || current === null ? null : chatNode(context, "turn-error", node.seq, node, { visibility: "hidden" });'
  if (source.split(dock).length !== 2 || source.split(hidden).length !== 2) throw Error('Conversation terminal recovery anchor drifted')
  // Only a recorded turn/end error reaches this projection. A previous llm/retry is not a resolution.
  return source.replace(dock, '}, ConversationTaskDock));').replace(hidden, failure)
}

export function patchBlockedGoalResume(source) {
  const before = 'goal.phase === "paused" && (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.Tooltip'
  const after = before.replace('goal.phase === "paused"', '(goal.phase === "paused" || goal.phase === "blocked" && goal.blockedReason?.code !== "round-limit")')
  if (source.includes(after)) return source
  if (source.split(before).length !== 2) throw Error('Goal resume control anchor drifted')
  return source.replace(before, after)
}
