import type { EWork } from './ework.mjs'

export class DeliveryWindow {}
export class Office {
  constructor(link: EWork, directory: object, budget?: DeliveryWindow)
  expired?: boolean
  snapshot(): Record<string, unknown>
  command(data: object): Promise<Record<string, unknown>>
  close(): Promise<void>
}
