type IndexSymbol = { market: string; code: string; name?: string }
type IndexQuote = {
  price?: number
  asOf?: string
  changePercent?: number
  series?: readonly number[]
  seriesDates?: readonly string[]
  timeZone?: string
  retainedQuote?: boolean
  retainedSeries?: boolean
}
type IndexRow<S extends IndexSymbol> = {
  key: string
  symbol: S
  index: number
  q?: IndexQuote
  points: Map<string, number>
  zone: string
  values: number[]
  level?: number
  rate?: number
}
export function financialIndexStudy<S extends IndexSymbol>(
  symbols: readonly S[], quotes: ReadonlyMap<string, IndexQuote>, period?: number,
  picked?: { first: string; last: string; intervals: number; period: number; at: string } | null
): {
  order: IndexRow<S>[]
  days: string[]
  cursor: string
  until: string
  index: number
  history: boolean
  comparable: boolean
  date?: string
  sameDay: boolean
  hasAll: boolean
  best?: IndexRow<S>
  near?: IndexRow<S>
  tied: IndexRow<S>[]
  windows: number[]
  span: number
  spread: number | null
  min: number
  max: number
}
export function FinancialIndexComparison(props: {
  spec: {symbols: IndexSymbol[]}
  quotes: ReadonlyMap<string, IndexQuote>
  info: unknown
  tiles: unknown
  format: (value: number) => string
  percent: (value: number) => string
  pulse: unknown
}): unknown
