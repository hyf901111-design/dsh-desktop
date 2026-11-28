export function createWorkspaceAgentGlow(publish: (phase: 'active' | 'settling' | null) => void): {
  update(active: boolean): void
  reset(): void
}
