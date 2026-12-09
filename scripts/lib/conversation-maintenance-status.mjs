import {legacyModelConnectionCodes, modelConnectionCodes, modelReconnectLimit} from './model-reconnect.mjs'

const marker = '/* ework:conversation-maintenance-status:v2 */'
const legacyMarker = '/* ework:conversation-maintenance-status:v1 */'

function conversationReconnectStatus({running, runningTurn, timeline, order, nodeStore}) {
  if (!running || !Number.isSafeInteger(runningTurn)) return null
  const turn = timeline?.turns?.get(runningTurn), step = turn?.steps?.at(-1)
  if (turn?.end || turn?.status === 'closed' || step?.end || step?.status === 'closed') return null
  let latest
  for (const key of order) {
    const node = nodeStore.get(key), retry = node?.data?.current
    if (node?.kind !== 'model-retry' || retry?.turn !== runningTurn || step && retry.step !== step.step) continue
    if (!latest || retry.time >= latest.time) latest = retry
  }
  if (!latest || latest.retryState === 'cancelled' || latest.maxRetries !== conversationReconnectLimit ||
      !conversationConnectionCodes.includes(latest.failure?.code)) return null
  const assistant = step?.data?.get('assistant-step')
  if (assistant?.lastActivityAt >= latest.time && conversationModelActivity(assistant, false)) return null
  return latest
}

const liveAnchor = 'function ConversationLiveActivity(props) {'
const flowAnchor = 'if (node.kind !== "assistant-step") return true;'
const compactionAnchor = `function CompactionNodeView({ node, t }) {
			return (0, react_jsx_runtime.jsx)(CompactionItem, {
				node: node.data,
				t
			});
		}`

const changes = [
  [liveAnchor, `${marker}
const conversationConnectionCodes = ${JSON.stringify(modelConnectionCodes)};
const conversationReconnectLimit = ${modelReconnectLimit};
${conversationReconnectStatus.toString()}
${liveAnchor}
 const reconnect = conversationReconnectStatus(props);
 if (reconnect) {
  const en = document.documentElement.dataset.odysseyLocale === 'en' || document.documentElement.lang?.startsWith('en');
  return react.createElement('div', {'data-conversation-live-activity':'retry','data-conversation-maintenance':'reconnect',role:'status','aria-atomic':true},
   react.createElement(_deepseek_ai_dsh_client_ui_primitives.IconRefreshOutline14, {'aria-hidden':true}),
   (en ? 'Reconnecting ' : '正在重新建立连接 ') + reconnect.retry + '/' + reconnect.maxRetries);
 }
 if (props.flow?.some(entry=>{
  const node = entry.kind === 'node' && props.nodeStore.get(entry.key);
  return node?.kind === 'compaction' && node.visibility !== 'hidden' && node.data?.running === true;
 })) return null;`],
  [flowAnchor, `if (node.kind === "compaction" || node.kind === "manual-compaction") return false;
			${flowAnchor}`],
  [compactionAnchor, `function CompactionNodeView({ node, t }) {
			if (node.visibility === 'hidden') return null;
			const en = document.documentElement.dataset.odysseyLocale === 'en' || document.documentElement.lang?.startsWith('en');
			return react.createElement('div', {'data-conversation-compaction':node.data.running ? 'running' : 'completed', role:'status'},
				react.createElement(CompactionItem, {node:node.data, title:en ? 'Context automatically compacted' : '上下文已自动压缩', t}));
		}`]
]

function transform(source, inverse, legacy = false) {
  for (const [before, updated] of changes) {
    const after = legacy ? updated.replace(marker, legacyMarker)
      .replace(JSON.stringify(modelConnectionCodes), JSON.stringify(legacyModelConnectionCodes)) : updated
    const [from, to] = inverse ? [after, before] : [before, after]
    if (source.split(from).length !== 2) throw Error('Conversation maintenance status anchor drifted')
    source = source.replace(from, () => to)
  }
  return source
}

export const stripConversationMaintenanceStatus = source => source.includes(marker) ? transform(source, true) :
  source.includes(legacyMarker) ? transform(source, true, true) : source
export const patchConversationMaintenanceStatus = source => transform(stripConversationMaintenanceStatus(source), false)
