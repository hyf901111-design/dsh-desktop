import type { Identity } from './identity'

export type Resident = Identity & { lot: number; blueprint?: number }
export type Neighborhood = { id: string; name: string }
export type TownHomes = { organizations: Neighborhood[]; organization?: Neighborhood; homes: Resident[] }
