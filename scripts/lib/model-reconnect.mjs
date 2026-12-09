export const legacyModelConnectionCodes = ['TRANSPORT', 'HOSTED_AI_STREAM_INTERRUPTED']
export const modelConnectionCodes = [...legacyModelConnectionCodes, 'STREAM_CLOSED', 'TIMEOUT',
  'HOSTED_AI_UPSTREAM_TIMEOUT', 'HOSTED_AI_UPSTREAM_BEFORE_OUTPUT']
export const modelReconnectLimit = 5
export const modelReconnectExhausted = 'MODEL_RECONNECT_EXHAUSTED'

const marker = '/* sherlock:model-reconnect:rc7:v2 */'
const legacyMarker = '/* sherlock:model-reconnect:rc7:v1 */'
const policyAnchor = 'const SOURCE = "@deepseek-ai/dsh-system-prompt";'
const recoveryAnchor = 'const action = await this.dispatch.waterfall("agent/request-error", {\n\t\t\t\t\tturn,\n\t\t\t\t\tstep,\n\t\t\t\t\tprovider: request.provider,\n\t\t\t\t\tfailure: finish.failure,\n\t\t\t\t\tretryPolicy: preparedCall?.retryPolicy,'
const failureAnchor = 'if (action?.kind !== "retry") throw new LlmError(finish.failure.message, finish.failure.code, finish.failure);'
const changes = [
  [policyAnchor, `${policyAnchor}
${marker}
const modelReconnectPolicy = Object.freeze({
	mode: "normal", maxRetries: ${modelReconnectLimit}, retryableCodes: Object.freeze(${JSON.stringify(modelConnectionCodes)}),
	initialDelayMs: 500, maxDelayMs: 5000, jitterRatio: 0.1
});`],
  [recoveryAnchor, `const reconnect = finish.kind === "error" && modelReconnectPolicy.retryableCodes.includes(finish.failure.code);
				const failure = reconnect && finish.failure.providerRetryAfterMs > modelReconnectPolicy.maxDelayMs
					? { ...finish.failure, providerRetryAfterMs: modelReconnectPolicy.maxDelayMs }
					: finish.failure;
				const action = await this.dispatch.waterfall("agent/request-error", {
					turn,
					step,
					provider: request.provider,
					failure,
					retryPolicy: reconnect ? modelReconnectPolicy : preparedCall?.retryPolicy,`],
  [failureAnchor, `if (action?.kind !== "retry") {
					const exhausted = reconnect && this.session.events.some(event => event.type === "llm/retry" &&
						event.data.turn === turn && event.data.step === step && event.data.provider === request.provider &&
						event.data.retry === modelReconnectPolicy.maxRetries && modelReconnectPolicy.retryableCodes.includes(event.data.failure?.code));
					const terminal = exhausted ? { ...failure, code: "${modelReconnectExhausted}" } : failure;
					throw new LlmError(terminal.message, terminal.code, terminal);
				}`]
]

// Keep recovery in the native request step and use its durable retry events and cancellable waits.
export function patchModelReconnect(source) {
  if (source.includes(legacyMarker)) {
    for (const [before, current] of changes) {
      const legacy = current.replace(marker, legacyMarker)
        .replace(JSON.stringify(modelConnectionCodes), JSON.stringify(legacyModelConnectionCodes))
      if (source.split(legacy).length !== 2) throw Error('Legacy model reconnect runtime anchor drifted')
      source = source.replace(legacy, () => before)
    }
  }
  const installed = source.includes(marker)
  for (const [before, after] of changes) {
    if (source.split(installed ? after : before).length !== 2) throw Error('Model reconnect runtime anchor drifted')
    if (!installed) source = source.replace(before, after)
  }
  return source
}
