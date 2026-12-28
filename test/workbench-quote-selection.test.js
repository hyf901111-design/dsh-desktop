import { expect, it } from 'vitest'
import { financialCanLink, financialWidgetPlanSpec, financialWidgetSpec } from '../packages/dsh-research-task-runtime/financial-widget-contract.js'
import { resolveWorkbenchLibraryPanel } from '../packages/dsh-research-task-runtime/workbench-library.js'

// The two configuration shapes came from one failed live five-asset plan.
// No price or candle is supplied by the planner.
const title = '重点币种近8日走势（BTC / ETH / SOL 可切换）'
const symbols = ['BTC/USD', 'ETH/USD', 'SOL/USD'].map((code, i) => ({
  code, market: 'CRYPTO', name: ['比特币', '以太坊', 'Solana'][i]
}))
const input = { version: 1, type: 'financial-widget', widget: 'quote', title, symbols, dataSource: 'kraken' }

it('plans one selectable quote from explicit switching intent, retaining just one active symbol', () => {
  const spec = financialWidgetPlanSpec({ ...input, selectedSymbol: 'CRYPTO:ETH/USD' })
  expect(spec.symbolChoices).toEqual(symbols)
  expect(spec.symbols).toEqual([symbols[1]])
  expect(financialWidgetSpec(JSON.parse(JSON.stringify(spec)))).toEqual(spec)
  expect(financialCanLink({ type: 'financial-widget', widget: 'watchlist' }, spec)).toBe(false)
  const panel = resolveWorkbenchLibraryPanel({ title, prompt: '支持切换 BTC/USD、ETH/USD、SOL/USD',
    library: { id: 'builtin-quote', options: { symbols, dataSource: 'kraken' } } })
  expect(panel.artifact.symbolChoices).toEqual(symbols)
  expect(panel.artifact.symbols).toEqual([symbols[0]])
})

it('keeps comparison, multiple separate cards, and indicator selection distinct', () => {
  for (const text of ['三只标的叠加对比', '分别展示三张卡', '切换周期和指标', '不要切换标的']) {
    expect(financialWidgetPlanSpec({ ...input, title: text })).toBeNull()
  }
  expect(financialWidgetPlanSpec({ ...input, selectedSymbol: 'CRYPTO:XRP/USD' })).toBeNull()
  expect(financialWidgetPlanSpec({ ...input, symbols: [symbols[0], symbols[0]] })).toBeNull()
})

it('checks every inactive option, rejects foreign sources and inconsistent active state', () => {
  const spec = financialWidgetPlanSpec(input)
  expect(spec).toBeTruthy()
  expect(Object.isFrozen(spec.symbolChoices[0])).toBe(true)
  for (const option of [{ ...symbols[1], url: 'https://www.kraken.com/' },
    { code: '000001', market: 'SH', name: '上证指数' }, { ...symbols[1], code: 'ETH/EUR' }]) {
    expect(financialWidgetSpec({ ...spec, symbolChoices: [spec.symbols[0], option] })).toBeNull()
  }
  expect(financialWidgetSpec({ ...spec, symbolChoices: symbols.slice(1) })).toBeNull()
  expect(financialWidgetSpec({ ...spec, linkedWatchlistId: 'self' })).toBeNull()
})
