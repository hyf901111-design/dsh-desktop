import { isResearchGenerationActive } from '../shared/research-generation-activity.mjs'

/** Include descendants even after the main agent has handed off and become idle. */
export function researchBoardRunning(sessions: Record<string, any>, sessionId: string, artifacts: readonly any[] = [], replayPlaying?: boolean): boolean {
  const ids = new Set([sessionId])
  let changed = true
  while (changed) {
    changed = false
    for (const [id, node] of Object.entries(sessions)) {
      if (!ids.has(id) && ids.has(node.parentId)) { ids.add(id); changed = true }
    }
  }
  return [...ids].some(id => (sessions[id]?.running === true && (id !== sessionId || replayPlaying !== false)) ||
    sessions[id]?.runningSubagentCount > 0) || artifacts.some(node => isResearchGenerationActive(node, replayPlaying))
}
