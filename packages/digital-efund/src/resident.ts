import type { HomeLevel, TownWallet } from '../../../src/shared/town-points'
import type { Identity } from './identity'

export type Resident = Identity & { lot: number; blueprint?: number; level?: HomeLevel }
export type Neighborhood = { id: string; name: string }
export type TownHomes = {
  organizations: Neighborhood[]
  organization?: Neighborhood
  homes: Resident[]
  wallet?: TownWallet
}
