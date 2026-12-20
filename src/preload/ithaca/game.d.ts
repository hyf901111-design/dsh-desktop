export function mountIthaca(
  shadow: ShadowRoot,
  storage?: { read(): string | null; write(data: string): boolean }
): { visible(active: boolean): void; dispose(): void }
