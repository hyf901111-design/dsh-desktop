import { expect, it } from 'vitest'
import { createPublicDataClient } from '../packages/dsh-research-task-runtime/public-data-client.js'
import { materializeComponentMapping } from '../packages/dsh-research-task-runtime/component-data-refresh.js'
import { preparePublicDataPanel, validatePublicDataPanel } from '../packages/dsh-research-task-runtime/workbench-public-data.js'

const live = it.runIf(process.env.EWORK_VERIFY_OFFICIAL_SOURCES === '1')
const client = createPublicDataClient()

async function fromSource(type, title, publicData) {
  const normalized = validatePublicDataPanel(publicData, type, { strictParameters: true })
  const card = await preparePublicDataPanel({ type, title, publicData: normalized }, client)
  const pairs = await Promise.all(card.recipe.requests.map(async request => [request.key, await client.query(request.args)]))
  const sources = Object.fromEntries(pairs)
  expect(materializeComponentMapping(card.recipe.mapping, sources)).toEqual(card.data)
  expect(card.output).toBeTruthy()
  return { ...card, sources }
}

live('uses the same ECB closes for a rolling reference chart, levels, ranges and daily risk', async () => {
  const [summary, chart] = await Promise.all([
    fromSource('kpi', '人民币参考汇率与区间波动', { profile: 'ecb-cny-summary', window: '1m' }),
    fromSource('chart', '欧元与美元兑人民币 · 较期初变化', { profile: 'ecb-cny-comparison' })
  ])
  expect(summary.recipe.intervalMinutes).toBe(1440)
  expect(chart.recipe.intervalMinutes).toBe(1440)
  expect(summary.data.asOf).toBe(chart.data.asOf)
  expect(chart.data.labels.at(-1)).toBe(chart.data.asOf)
  const { usd, cny } = chart.sources
  const period = cny.records.filter(r => chart.data.labels.includes(r.time))
  expect(period.length).toBeGreaterThan(15)
  expect(period.length).toBeLessThan(25)
  expect(period.map(r => r.time)).toEqual(chart.data.labels)
  const cross = period.map(r => r.value / usd.records.find(s => s.time === r.time).value)
  for (const [i, prices] of [period.map(r => r.value), cross].entries()) {
    const normalized = prices.map(p => Number((100 * (p - prices[0]) / prices[0]).toFixed(4)))
    expect(chart.data.series[i].values).toEqual(normalized)
    const [level, range, volatility] = summary.data.items.slice(i * 3)
    expect(level.value).toBeCloseTo(prices.at(-1), 4)
    expect(range.value).toBeCloseTo(100 * (Math.max(...prices) - Math.min(...prices)) / Math.min(...prices), 3)
    const returns = prices.slice(1).map((price, j) => Math.log(price) - Math.log(prices[j]))
    const sum = returns.reduce((s, x) => s + x, 0)
    const variance = (returns.reduce((s, x) => s + x * x, 0) - sum * sum / returns.length) / (returns.length - 1)
    expect(volatility.value).toBeCloseTo(Math.sqrt(variance) * 100, 3)
  }
  chart.data.detailRows.forEach(([day, , , eurcny, usdcny, eurusd], i) => {
    expect(day).toBe(period[i].time)
    expect(eurcny).toBe(period[i].value)
    expect(usdcny).toBeCloseTo(cross[i], 6)
    expect(eurusd).toBe(usd.records.find(r => r.time === day).value)
  })
}, 60_000)

live('projects one World Bank response into trends, pairwise spreads and a frozen audit table', async () => {
  const parameters = { country: 'CHN;USA;JPN', indicator: 'NY.GDP.MKTP.KD.ZG', start: 2016, end: 2024 }
  const request = { source: 'world-bank', parameters_json: JSON.stringify(parameters) }
  const [trend, gap, table] = await Promise.all(['trend', 'gap', 'table'].map(view =>
    preparePublicDataPanel({
      type: view === 'table' ? 'table' : 'chart',
      title: '实际 GDP 年增速 · ' + view,
      publicData: { profile: 'world-bank-' + view, requests: [request] }
    }, client)))
  const source = await client.query({ operation: 'query', ...request })
  expect(source.records).toHaveLength(27)
  for (const card of [trend, gap, table]) {
    expect(card.fixedHistory).toBe(true)
    expect(card.recipe).toBeUndefined()
    expect(card.data.sources[0].url).toBe(source.sourceUrl)
    expect(card.data.asOf).toContain('历史快照')
    expect(card.partial).toBeUndefined()
  }
  expect(trend.data.unit).toBe('%')
  expect(gap.data.unit).toBe('百分点')
  expect(trend.data.detailRows).toEqual(table.data.rows)
  for (const [i, year] of trend.data.labels.entries()) {
    const values = parameters.country.split(';').map(id => source.records.find(r => r.countryCode === id && r.time === year).value)
    expect(table.data.rows[i]).toEqual([year, ...values])
    expect(trend.data.series.map(s => s.values[i])).toEqual(values)
    const [a, b, c] = values
    expect(gap.data.series.map(s => s.values[i])).toEqual([a - b, a - c, b - c])
  }
}, 60_000)

live('ranks comparable Kraken USD turnover from the same batch as the quote table, including on refresh', async () => {
  const pairs = ['ETHUSD', 'XRPUSD', 'XDGUSD', 'XBTUSD', 'SOLUSD', 'DOTUSD', 'LTCUSD', 'ADAUSD']
  const requests = [{ source: 'kraken-ticker', parameters_json: JSON.stringify({ pairs }) }]
  const [table, chart] = await Promise.all([
    fromSource('market', '美元现货行情', { profile: 'crypto-quotes', requests }),
    fromSource('chart', '近 24 小时成交额估算', { profile: 'crypto-activity', requests })
  ])
  const batch = table.sources.q
  expect(batch.records.map(row => row.pair)).toEqual(pairs)
  expect(batch.records.map(row => row.asset)).toEqual(table.data.rows.map(row => row[0]))
  expect(batch.receivedAt).toBe(chart.sources.q.receivedAt)
  expect(batch.dataTime).toBeNull()
  expect(chart.recipe.intervalMinutes).toBe(1)
  expect(chart.data.detailRows).toHaveLength(pairs.length)
  const values = chart.data.series[0].values
  expect(values).toEqual(values.toSorted((a, b) => b - a))
  for (const [i, name] of chart.data.labels.entries()) {
    const record = batch.records.find(row => row.asset === name)
    expect(record.vwap24h).toBeGreaterThan(0)
    expect(values[i]).toBe(record.volume24h * record.vwap24h / 10000)
    expect(chart.data.detailRows[i].slice(0, 4)).toEqual([name, record.turnover24h, record.volume24h, record.vwap24h])
  }
}, 60_000)
