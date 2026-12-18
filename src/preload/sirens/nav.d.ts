import type { ChestRequest } from '../cyclops/chest'

type Claim = () => ReturnType<ChestRequest>
export function mountVoyage(root: HTMLElement, options: {
  score: () => Worker
  request: (input: Record<string, unknown>) => ReturnType<ChestRequest>
  plates: string
  makeChest(options: { sound(n: number): void; reduce: MediaQueryList }): {
    reset(): void
    begin(claim: Claim): void
    advance(dt: number): void
    setDark(dark: boolean): void
  }
}): { visible(value: boolean): void; setLight(value: boolean): void; dispose(): void }
