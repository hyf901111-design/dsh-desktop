import type { Group } from 'three'
import type { Surfaces } from '../src/surfaces'
import type { Venue } from '../src/venue-switch'

export function facade(
  venue: Exclude<Venue, 'theater'>,
  surfaces: Surfaces,
  night: boolean,
  occupied?: boolean,
): {
  model: Group
  roof: Group
  panels: { group: Group; angle: number; trim: boolean }[]
}
