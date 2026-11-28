import { homeWorkbenchStage } from '../../packages/dsh-research-task-runtime/home-workbench-contract.js'
import type { HomeGuideEntryKind } from './home-guide-entry-native'

/** Workspace processing after a scripted submission, or while its result is applied. */
export function homeGuideWorkspaceActivity(kind: HomeGuideEntryKind, step: string, holding: boolean): boolean {
  switch (kind) {
    case 'workbench': {
      const stage = homeWorkbenchStage(step)
      return stage === 3 ? holding : stage >= 4 && (stage < 24 || stage === 24 && !holding)
    }
    case 'spreadsheet':
      return ['ask', 'ask-trend'].includes(step) ? holding : ['analysis', 'trend'].includes(step) && !holding
    case 'presentation-edit':
      return !holding && step === 'notes'
    case 'image-poster':
      return step === 'poster-ask' ? holding : step === 'poster-edit' && !holding
    case 'note':
      return step === 'note-task-compose' ? holding :
        !holding && ['note-task-review', 'note-chart-review', 'consensus-optimize', 'optimize', 'note-rewrite'].includes(step)
    case 'board':
      return step === 'board-smart-generate' && !holding
    default:
      return false
  }
}
