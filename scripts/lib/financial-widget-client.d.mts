export function financialBarQuote(bars: readonly {close: number}[], index: number): {
  price: number | undefined
  priceChange: number | undefined
  changePercent: number | undefined
}
export function patchFinancialWidgetClient(source: string): string
