import type { Award, FloorPlan } from '../../../src/shared/town-floor'
import type { HomeCloset, HomeLook } from '../../../src/shared/town-decor'
import type { HomeLevel, TownWallet } from '../../../src/shared/town-points'
import { districtCount, districtOf } from '../tools/home-lots.mjs'
import type { Identity } from './identity'

export type Resident = Identity & {
  lot: number
  blueprint?: number
  level?: HomeLevel
  look?: HomeLook
  interior?: FloorPlan
  honorWall?: boolean
  awards?: Award[]
}
export type Neighborhood = { id: string; name: string }
export type TownAvatar = Pick<Identity, 'id' | 'character' | 'appearance'>
export type TownHomes = {
  viewer?: TownAvatar
  organizations: Neighborhood[]
  organization?: Neighborhood
  homes: Resident[]
  /** Only sites offered to this account by the current organization's directory. */
  vacantLots?: number[]
  wallet?: TownWallet
  closet?: HomeCloset
  awards?: Award[]
  stamp?: string
}

// A build offer belongs to the viewer in this organisation, not to the
// resident list on the page currently being drawn. Fail closed on refresh.
export function offeredLots(data?: TownHomes) {
  return data?.homes.some((h) => h.mine) ? [] : (data?.vacantLots ?? [])
}

export function townPages(data?: TownHomes) {
  const occupied = districtCount(data?.homes ?? [])
  return data?.vacantLots?.reduce((pages, lot) => Math.max(pages, districtOf(lot) + 1), occupied) ?? occupied
}
