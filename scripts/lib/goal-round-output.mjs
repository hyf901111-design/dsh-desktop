function hasGoalOutput(type, data) {
  if (type === 'assistant/message') return (data.message?.content ?? []).some(block =>
    block.type === 'text' ? Boolean(block.text?.trim()) : block.type !== 'reasoning')
  if (type.startsWith('tool/')) return true
  if (type === 'text-chunks') return data.texts?.some(text => text.trim())
  if (type !== 'assistant/chunk') return false
  const chunk = data.chunk
  return chunk?.type === 'tool-call-delta' ||
    chunk?.type === 'text-delta' && Boolean(chunk.text?.trim()) ||
    chunk?.type === 'block-end' && (chunk.block?.type === 'tool-call' ||
      chunk.block?.type === 'text' && Boolean(chunk.block.text?.trim()))
}

// agent/error is delivered just before the terminal event. The in-flight turn
// and every historical turn must have the driver's exact durable admission.
export function consecutiveEmptyGoalRounds(events, goal, limit, pendingErrorTurn) {
  let count = 0
  let endTurn = pendingErrorTurn, roundSource, hasAssistant = false, emptyError = pendingErrorTurn !== undefined
  for (let index = events.length - 1; index >= 0 && count < limit; index--) {
    const {type, data} = events[index]
    if (type === 'goal/change') break
    if (type === 'turn/end') {
      emptyError = data?.reason?.kind === 'error' && data.reason.error?.code === 'EMPTY_RESPONSE'
      if (endTurn !== undefined || (!emptyError && data?.reason?.kind !== 'completed')) break
      endTurn = data.turn
      continue
    }
    if (endTurn === undefined) {
      if (type === 'turn/start' || type === 'user/message') break
      continue
    }
    if (type === 'user/message') {
      if (data.source?.kind === 'user') break
      if (data.source?.kind === 'goal' && data.source.round > 0) roundSource = data.source
    } else if (type === 'turn/start') {
      if (data.turn !== endTurn || (!hasAssistant && !emptyError) || roundSource?.goalId !== goal.id ||
          roundSource.revision !== goal.revision || roundSource.round !== goal.roundsStarted - count) break
      count++
      endTurn = undefined
      roundSource = undefined
      hasAssistant = false
      emptyError = false
    } else if (data.turn === endTurn) {
      if (hasGoalOutput(type, data)) break
      if (type === 'assistant/message') hasAssistant = true
    }
  }
  return count
}

const marker = '/* sherlock:goal-empty-output:v1 */'
const before = 'const content = renderGoalRoundPrompt(goal, round);'
const previousBlockMessage = '连续 3 个自动轮次没有返回可见回复或调用工具，已停止自动重试。可检查应用与模型后继续此目标。'
const blockMessage = '这项目标未取得新的执行结果，自动重试已停止。可以从已保存的位置继续。'
const progressGuidance = 'When there is a concrete new finding, saved change or verification result, describe it in your own words in the public reply and keep working. Keep internal round, response and activity counts out of the conversation unless the user requests them. Honor requested output formats.'
const after = `const emptyRounds = consecutiveEmptyGoalRounds(agent.session.events, goal, 3);
		if (emptyRounds >= 3) {
			ctx.goals.block(agent, goalRef(goal), {
				code: "no-model-output",
				message: "${blockMessage}"
			});
			return;
		}
		` + before + `
		content[0].text += "\\n${progressGuidance}";
		if (emptyRounds > 0) content[0].text += "\\nThe last automatic round produced no visible reply or tool action. Use an available tool for the next authorized step, or report a concrete result or blocker in the conversation.";
`
const errorBefore = `ctx.on("agent/error", ({ agent }) => {
			disarm(stateFor(agent));
		});`
const errorAfter = `ctx.on("agent/error", ({ agent, turn, error }) => {
			const state = stateFor(agent);
			const attempt = state.attempt;
			const goal = currentGoal(state);
			if (attempt?.phase !== "admitted") return disarm(state);
			if (!goal || goal.phase !== "active" || goal.activation !== "armed" ||
			    attempt.goalId !== goal.id || attempt.revision !== goal.revision ||
			    attempt.round !== goal.roundsStarted || attempt.cancelled || attempt.stale) return;
			if (!state.competingQueued && error?.code === "EMPTY_RESPONSE" && Number.isSafeInteger(turn) &&
			    consecutiveEmptyGoalRounds(agent.session.events, goal, 1, turn) === 1) return;
			// An interrupted turn with recorded output may already have modified
			// the user's work. Preserve it and offer the original goal's resume.
			ctx.goals.pause(agent, goalRef(goal));
		});`
const binding = marker + '\n' + hasGoalOutput.toString() + '\n' + consecutiveEmptyGoalRounds.toString() + '\n'

function once(source, original, replacement) {
  if (source.split(original).length !== 2) throw Error('Goal output guard anchor drifted')
  return source.replace(original, () => replacement)
}

export function stripGoalRoundOutput(source) {
  if (!source.includes(marker)) return source
  const installed = source.includes(previousBlockMessage)
    ? after.replace(blockMessage,previousBlockMessage).replace(`\t\tcontent[0].text += "\\n${progressGuidance}";\n`, '') : after
  return once(once(once(source, binding, ''), installed, before), errorAfter, errorBefore)
}

export function withGoalRoundOutput(source) {
  return once(once(once(source, 'function apply(ctx) {', binding + 'function apply(ctx) {'), before, after), errorBefore, errorAfter)
}
