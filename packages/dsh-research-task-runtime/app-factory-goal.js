// Resolve only a native, confirmed binding. The renderer opens a fresh control
// channel and returns its id through a private main-frame IPC port.
export async function requestFactoryGoal(sessionId,signal) {
  const origin=process.env.SHERLOCK_RESEARCH_CONTEXT_URL, token=process.env.SHERLOCK_RESEARCH_CONTEXT_TOKEN
  if(!origin)return {projectId:null}
  if(!token)throw Error('应用目标服务不可用。')
  const url=new URL(origin)
  if(url.protocol!=='http:' || url.hostname!=='127.0.0.1' || url.username || url.password || url.pathname!=='/' || url.search || url.hash)throw Error('应用目标服务不可用。')
  const timeout=AbortSignal.timeout(11000)
  const response=await fetch(url.origin+'/app-factory-goal',{method:'POST',redirect:'error',
    headers:{authorization:'Bearer '+token,'content-type':'application/json'},
    signal:signal?AbortSignal.any([signal,timeout]):timeout,body:JSON.stringify({sessionId})})
  if(!response.ok) throw Error('应用目标服务不可用。')
  return response.json()
}

export const appTurnMessage=message=>message?.role==='user' && ['user','goal'].includes(message.source?.kind)

const historicalSourceBudget = 96 * 1024

function fitHistoricalSource(messages, current) {
  const boundary = messages.indexOf(current)
  if (boundary < 0) return messages
  const sourceCalls = new Set()
  for (const message of messages.slice(0, boundary)) {
    if (message.role !== 'assistant') continue
    for (const block of message.content) {
      if (block.type !== 'tool-call' || block.name !== 'app_factory') continue
      try {
        if (JSON.parse(block.arguments)?.op === 'read_source') sourceCalls.add(block.id)
      } catch {}
    }
  }
  let remaining = historicalSourceBudget
  let fitted = messages
  for (let index = boundary - 1; index >= 0; index--) {
    const message = messages[index]
    if (message.role !== 'user' || message.source?.kind !== 'tool') continue
    let changed = false
    const content = message.content.map(block => {
      if (block.type !== 'tool-result' || block.isError || !sourceCalls.has(block.toolCallId) ||
          block.content.length !== 1 || block.content[0].type !== 'text') return block
      const {text} = block.content[0]
      const bytes = Buffer.byteLength(text)
      if (bytes <= remaining) { remaining -= bytes; return block }
      let receipt
      try { receipt = JSON.parse(text) } catch { return block }
      if (!Number.isSafeInteger(receipt?.total)) return block
      const location = typeof receipt.source === 'string' && Number.isSafeInteger(receipt.offset)
        ? {offset:receipt.offset}
        : typeof receipt.query === 'string' && Array.isArray(receipt.matches)
          ? {query:receipt.query,matchOffsets:receipt.matches.map(match=>match?.matchOffset).filter(Number.isSafeInteger)}
          : null
      if (!location) return block
      changed = true
      return {...block, content:[{type:'text',text:JSON.stringify({
        ...location, total:receipt.total,
        note:'较早的源码快照已保留在会话的执行详情。请用 read_source 获取当前已保存版本。'
      })}]}
    })
    if (changed) {
      if (fitted === messages) fitted = messages.slice()
      fitted[index] = {...message,content}
    }
  }
  return fitted
}

// A manual reply after a long-running goal needs the outcome of that work.
// Replaying every autonomous tool exchange also replays obsolete draft snapshots.
export function factoryConversationHistory(messages, current) {
  const boundary = messages.lastIndexOf(current)
  if (current.source.kind === 'goal') return messages.slice(boundary)
  if (boundary < 0) return messages
  if (!messages.slice(0, boundary).some(m => appTurnMessage(m) && m.source.kind === 'goal')) return fitHistoricalSource(messages, current)
  const history = []
  let inGoal = false, lastPublic
  for (const message of messages.slice(0, boundary)) {
    if (appTurnMessage(message)) {
      if (message.source.kind === 'goal') { inGoal = true; continue }
      if (lastPublic) history.push(lastPublic)
      inGoal = false
      lastPublic = undefined
    }
    if (!inGoal) { history.push(message); continue }
    if (message.role !== 'assistant') continue
    const text = message.content.filter(b => b.type === 'text').map(b => b.text).join('\n').trim()
    if (text) lastPublic = {role:'assistant', id:message.id,
      source:{provider:message.source?.provider, model:message.source?.model}, content:[{type:'text',text}]}
  }
  if (lastPublic) history.push(lastPublic)
  return fitHistoricalSource(history.concat(messages.slice(boundary)), current)
}

function sameGoalObjective(previous, current, events) {
  if (previous.goalId !== current.goalId || previous.round !== current.round - 1) return false
  let revision = current.revision
  if (previous.revision === revision) return true
  // Native pause/resume buttons advance the revision without editing the goal.
  for (let i = events.length - 1; i >= 0 && revision > previous.revision; i--) {
    const {type, data} = events[i]
    if (type !== 'goal/change') continue
    if (data.goal?.id !== current.goalId || data.goal.revision !== revision ||
        !['pause','resume'].includes(data.operation)) return false
    if (--revision === previous.revision) return true
  }
  return false
}
// Work from the model's retained conversation so a cleared or compacted
// history cannot reintroduce hidden messages into a project.
export function previousFactoryGoalReply(messages, message, events = []) {
  const source = message.source
  let reply
  for (let i = messages.lastIndexOf(message) - 1; i >= 0; i--) {
    const prior = messages[i]
    if (appTurnMessage(prior)) {
      const previous = prior.source
      return previous.kind === 'goal' && sameGoalObjective(previous,source,events) ? reply : undefined
    }
    if (reply || prior.role !== 'assistant') continue
    const text = prior.content.filter(block => block.type === 'text').map(block => block.text).join('\n').trim()
    if (text) reply = text.length <= 1800 ? text : text.slice(0, 1300) + ' … ' + text.slice(-480)
  }
}
export function latestAppTurn(session) {
  return session.events?.findLast(event=>event.type==='user/message' && appTurnMessage(event.data))?.data
}
export function activeFactoryGoal(goals,agent,message) {
  if(!message || message.source?.kind!=='goal' || agent.session.header?.parentSession ||
    agent.session.header?.origin==='subagent' || agent.session.header?.delegationDepth>0)return false
  const admitted=latestAppTurn(agent.session)
  if(admitted?.id!==message.id || admitted.source?.kind!=='goal' || admitted.source.goalId!==message.source.goalId ||
      admitted.source.revision!==message.source.revision || admitted.source.round!==message.source.round)return false
  const source=message.source
  let goal
  try {goal=goals?.get(agent)} catch {return false}
  return goal?.phase==='active' && goal.activation==='armed' && goal.id===source.goalId &&
    goal.revision===source.revision && Number.isSafeInteger(source.round) && source.round>0 && goal.roundsStarted===source.round
}
