import type { HomeLevel, TownWallet } from '../../../src/shared/town-points'
import { districtCount, districtOf } from '../tools/home-lots.mjs'
import type { Identity } from './identity'

export type Resident = Identity & { lot: number; blueprint?: number; level?: HomeLevel }
export type Neighborhood = { id: string; name: string }
export type TownHomes = {
  organizations: Neighborhood[]
  organization?: Neighborhood
  homes: Resident[]
  /** Only sites offered to this account by the current organization's directory. */
  vacantLots?: number[]
  wallet?: TownWallet
}

export function townPages(data?: TownHomes) {
  const occupied = districtCount(data?.homes ?? [])
  return data?.vacantLots?.reduce((pages, lot) => Math.max(pages, districtOf(lot) + 1), occupied) ?? occupied
}
