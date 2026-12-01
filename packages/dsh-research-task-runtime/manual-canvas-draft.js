import {classifyResearchCreationRequest} from './component-delivery-intent.js'

// Match the UI receipt to the actual question and explicit option. A generic
// “yes”, an assistant's summary, or an answer from a previous turn grants no write.
export function manualCanvasDraftSelected(session,messageId) {
  if (!messageId || session?.header?.origin === 'subagent' || session?.header?.delegationDepth > 0) return false
  const events = session.events ?? []
  const start = events.findLastIndex(event => event.type === 'turn/start')
  const boundary = events.findLastIndex(event => event.type === 'user/message' && event.data?.source?.kind === 'user')
  if (start < 0 || boundary <= start || events[boundary].data.id !== messageId) return false
  const turn = events[start].data.turn
  const calls = new Map()
  let selected = false
  for (const {type,data} of events.slice(boundary+1)) {
    if (type === 'turn/end') return false
    if (data?.turn !== turn) continue
    if (type === 'tool/call' && data.name === 'ask_user_question' && typeof data.callId === 'string') {
      try {
        const input = typeof data.arguments === 'string' ? JSON.parse(data.arguments) : data.arguments
        const questions = input?.questions?.filter(question => typeof question?.id === 'string' &&
          Array.isArray(question.options) && question.options.some(option =>
            classifyResearchCreationRequest(option?.label,'manual-container')))
        if (questions?.length) calls.set(data.callId,questions)
      } catch { /* An invalid question cannot authorize a write. */ }
    }
    if (type !== 'tool/result' || data.message?.source?.kind !== 'tool') continue
    const callId = data.message.source.callId
    const questions = calls.get(callId)
    if (!questions) continue
    calls.delete(callId)
    selected = false
    if (data.error) continue
    const result = data.message.content?.find(block => block.type === 'tool-result' && block.toolCallId === callId && block.isError === false)
    const content = result?.content
    if (content?.length !== 1 || content[0].type !== 'text') continue
    try {
      const {answers} = JSON.parse(content[0].text)
      selected = Array.isArray(answers) && answers.some(answer => {
        if (!Array.isArray(answer?.selected) || answer.selected.length !== 1 || answer.custom) return false
        const [label] = answer.selected
        return classifyResearchCreationRequest(label,'manual-container') && questions.some(question =>
          question.id === answer.id && question.options.some(option => option.label === label))
      })
    } catch { /* A malformed receipt cannot authorize a write. */ }
  }
  return selected
}
