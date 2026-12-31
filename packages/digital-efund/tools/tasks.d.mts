import type { VenueId } from './seating.mjs'
import type { EWork } from './ework.mjs'

type SavedPart = { agent:{id:string; name:string}; answeredAt?:number }
export type SavedOfficeJob = {
  job:{
    id:string; officeSession:string; venue:VenueId; theaterOrg?:string; version?:string; offered?:boolean; text:string; target:string; source?:string; intent?:string
    created:number; assignedAt?:number; reportedAt?:number; interventions?:{at:number}[]
    parts:SavedPart[]; discussion?:SavedPart[]
  }
  cursor?:number
  submitted?:'message'|'amendment'
}

export class DeliveryWindow {}
export class Office {
  constructor(link: EWork, directory: object, budget?: DeliveryWindow)
  expired?: boolean
  readonly directory: {
    accountId: string
    orgId: string
    theaterOrg?: string
    organizationIds: string[]
    agents: unknown[]
    area?: {id:string; venue?: import('./seating.mjs').VenueId}
    presence?: { venue: VenueId; revision: number; allowed: VenueId[]; theaterOrg?:string; theaters?: {org:string; area:string; name:string}[]
      flex?: {available:string[]; current?:string} }
  }
  readonly venue: VenueId
  readonly room: import('./seating.mjs').OfficeRoom
  readonly version: string
  checkpoint?: (entry:SavedOfficeJob, active:boolean) => void
  restore(id:string, history:SavedOfficeJob[]): void
  setLocalAppearance(id: string, value: unknown): void
  refresh(venue?: import('./seating.mjs').VenueId, force?: boolean): Promise<void>
  snapshot(): Record<string, unknown>
  command(data: object): Promise<Record<string, unknown>>
  close(): Promise<void>
}
