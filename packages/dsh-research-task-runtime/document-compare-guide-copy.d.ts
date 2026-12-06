export const compareDemoName: string
export const compareDraftDescription: string
export const compareDemoDescription: string
export const compareDraftTitle: string
export const compareAnalysisTab: string
export const compareReviewControls: { search: string; filter: string }
export const compareDemoReplayModel: { provider: string; id: string; names: { zh: string; en: string } }
export const compareDemoTurns: readonly {
  id: 'prototype' | 'build' | 'revision'
  initialReplyDelay: number
  thinking: string
  prompt: string
  intro: string
  progress: string
  reply: string
}[]
