import type { Group, Scene } from 'three'
import type { Venue } from '../src/venue-switch'
import type { Surfaces } from '../src/surfaces'

export function neighbourhood(surfaces: Surfaces, night: boolean): {
  scene: Scene
  buildings: Record<Venue, Group>
  dispose(): void
  night: boolean
}
