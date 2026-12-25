type BindingEvent = { type: string; data: { [key: string]: unknown } }
type SourceReading = { tool: string; args: unknown; response: unknown }
type PriceOffer = {
  views: {id: string; type: string}[]
  suggestion?: {board: string; card: string; complete?: boolean; handoff?: string}
  hint?: string
}
export function pricePlanningOffer(raw: string, reads: readonly BindingEvent[], observed?: readonly SourceReading[]): PriceOffer | undefined
export function bindingOfferReads<T extends BindingEvent>(raw: string, reads: T[], events: readonly BindingEvent[], observed: readonly SourceReading[]): T[]
export function expandWorkbenchBindings(args: unknown, raw: string, observed: readonly SourceReading[], tool?: unknown): unknown
