export function mountVoyage(root: HTMLElement, options: {
  score: () => Worker
  request: (input: Record<string, unknown>) => Promise<unknown>
  gainLabel: (n: number) => string
  light?: boolean
}): { visible(value: boolean): void; dispose(): void }
