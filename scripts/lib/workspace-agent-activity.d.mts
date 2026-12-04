export function createWorkspaceAgentGlow(publish: (phase: 'active' | 'settling' | null) => void): {
  update(active: boolean): void
  settle(): void
  reset(): void
}

export function isNoteWorkspaceOperation(capability: unknown): boolean
