// Frozen replay placeholders have an exact plan/node identity and no task
// receipt. A real child task attached to a component owns its own lifecycle.
export function isHomeWorkbenchPlaceholder(node) {
  return typeof node?.workbenchId === 'string' &&
    /^hwb:[\w-]+:(?:overview|valuation|documents)$/.test(node.workbenchId) &&
    typeof node.id === 'string' && node.id.startsWith(node.workbenchId + ':') &&
    !node.generationTaskId
}

export function isResearchGenerationPending(node) {
  return ['queued', 'running', 'retrying'].includes(node?.generationStatus)
}

export function isResearchGenerationActive(node, replayPlaying = false) {
  return isResearchGenerationPending(node) &&
    (!isHomeWorkbenchPlaceholder(node) || replayPlaying)
}

export function settleHomeWorkbenchPlaceholders(artifacts, at) {
  if (!artifacts.some(node => isHomeWorkbenchPlaceholder(node) && isResearchGenerationPending(node))) return artifacts
  return artifacts.map(node => isHomeWorkbenchPlaceholder(node) && isResearchGenerationPending(node)
    ? { ...node, generationStatus: 'cancelled', generationCompletedAt: at }
    : node)
}
