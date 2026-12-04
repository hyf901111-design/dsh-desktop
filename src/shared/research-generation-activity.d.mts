interface GenerationArtifact {
  id?: string
  workbenchId?: string
  generationTaskId?: string
  generationStatus?: string
}
export function isHomeWorkbenchPlaceholder(node: GenerationArtifact | null | undefined): boolean
export function isResearchGenerationPending(node: GenerationArtifact | null | undefined): boolean
export function isResearchGenerationActive(node: GenerationArtifact | null | undefined, replayPlaying?: boolean): boolean
export function settleHomeWorkbenchPlaceholders<T extends GenerationArtifact>(artifacts: readonly T[], at: number): readonly T[]
