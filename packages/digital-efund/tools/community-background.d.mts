import type { Group, Scene } from 'three'
import type { Venue } from '../src/venue-switch'
import type { Surfaces } from '../src/surfaces'

export function neighbourhood(
  surfaces: Surfaces,
  night: boolean,
): {
  scene: Scene
  bulletin: Group
  fountain: ReturnType<typeof import('../src/fountain').plazaFountain>
  buildings: Record<Venue, { lot: Group; model: Group; height: number; coverage: { value: number } }>
  dispose(): void
  night: boolean
}
