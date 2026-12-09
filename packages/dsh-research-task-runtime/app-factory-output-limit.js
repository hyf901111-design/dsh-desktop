import {randomUUID} from 'node:crypto'

// The native loop calls this before dispatching any tool call in a truncated
// response. A plugin notice advances the same admitted turn with its original model.
export function factoryOutputLimit(owner, {agent, turn:number, step, request, signal}) {
  const turn = owner?.turn
  if (!turn || turn.context.mode !== 'author' || turn.number !== number || turn.step !== step ||
      turn.sessionId !== agent.session.id || !request.tools?.some(tool => ['app_factory','run_code'].includes(tool.name))) return
  const events = agent.session.events
  const boundary = events.findLastIndex(event => event.type === 'user/message' && ['user','goal'].includes(event.data.source?.kind))
  if (events[boundary]?.data.id !== owner.messageId) return
  const retry = turn.recovery
  if (signal?.aborted || turn.pending.size || turn.unconfirmedWrite ||
      events.slice(boundary + 1).some(event => event.type === 'turn/end' ||
        event.type === 'tool/result' && /DENIED|ABORTED|APPROVAL|CANCEL|PERMISSION/u.test(event.data.error?.code ?? '')) ||
      retry && (retry.attempts >= 2 || retry.html === turn.context.html)) return {}

  let instruction
  if (turn.context.surface==='prototype') instruction = turn.readOnly
    ? '用 read_prototype 继续查阅当前画板并回答。'
    : '先用 read_prototype 核对当前画板。仅在用户要求修改时，用小批 edit_prototype 完成剩余操作并核对保存回执。'
  else if (turn.readOnly) instruction = '继续查阅资料和当前应用，并回答用户的问题。'
  else if (turn.deployment) instruction = '原项目已经部署，沿用构建回执检查剩余事项。'
  else if (turn.requiresDeployment) instruction = '按原请求用 deploy 构建指定仓库。'
  else if (turn.context.html) instruction = '沿用当前草稿和已有操作回执，需要修改时只用小段 patch 补齐剩余功能。'
  else instruction = '若用户要求创建应用，先用一次简洁完整的 save 保存包含核心交互的可运行版本，再按原需求分步补全。'
  turn.recovery = {step, attempts:(retry?.attempts ?? 0) + 1, html:turn.context.html, omitted:retry?.omitted ?? new Set()}
  turn.progress?.start(true)
  return {notice:{
    id:randomUUID(), role:'user',
    source:{kind:'plugin',plugin:'sherlock-app-factory-output-limit',form:'notice',summary:'正在继续当前应用任务'},
    content:[{type:'text',text:'继续同一条用户请求。上一段未完成的调用没有执行。'+instruction+'只执行用户要求的操作。问答直接简短作答，已完成则依据回执简要说明结果。'}]
  }}
}
