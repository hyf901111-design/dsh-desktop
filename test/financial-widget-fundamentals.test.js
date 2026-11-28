import { afterEach, expect, it, vi } from 'vitest'
import { componentLibraryBuiltins } from '../packages/dsh-research-task-runtime/component-library-catalog.js'
import { financialWidgetDefaults, financialWidgetSpec } from '../packages/dsh-research-task-runtime/financial-widget-contract.js'
import { financialClientFixture, setFinancialLinkRects } from './helpers/financial-widget-client-fixture.js'

const widgets = ['disclosure', 'performance', 'cashflow', 'dividends']
const first = { market: 'SH', code: '600519', name: '贵州茅台' }
const second = { market: 'SZ', code: '000858', name: '五粮液' }
const unsupported = { market: 'HK', code: '00700', name: '腾讯控股' }
let fixture

afterEach(async () => {
  await fixture?.dispose()
  fixture = undefined
})

it('includes the four native cards in the catalog and accepts only one mainland share', () => {
  for (const widget of widgets) {
    expect(componentLibraryBuiltins().some(item => item.id === `builtin-${widget}`)).toBe(true)
    const spec = financialWidgetDefaults(widget)
    expect(financialWidgetSpec({ ...spec, symbols: [first], linkedSourceId: 'watch' })).toMatchObject({ widget, dataSource: 'eastmoney' })
    expect(financialWidgetSpec({ ...spec, symbols: [first, second] })).toBeNull()
    expect(financialWidgetSpec({ ...spec, symbols: [unsupported] })).toBeNull()
    expect(financialWidgetSpec({ ...spec, symbols: [{ ...first, code: '510300' }] })).toBeNull()
  }
})

it('uses native search and watchlist links to load, replace, and clear subject-specific financial data', async () => {
  const latest = '2026-06-30', annual = '2025-12-31'
  const report = (periodEnd, revenue) => ({ periodEnd, disclosedAt: '2026-08-20', revenue, netProfit: 2e8, eps: 1.23, roe: 11.2, operatingCashFlow: 3e8 })
  const request = vi.fn(async query => {
    if (query.action === 'search') return { symbols: [first, unsupported, second] }
    if (query.action !== 'fundamentals') return { quotes: [] }
    return {
      source: '东方财富', sourceUrl: 'https://data.eastmoney.com/', receivedAt: '2026-11-27T08:00:00.000Z',
      fundamentals: {
        reports: query.view === 'dividends' || query.view === 'cashflow' && query.symbols[0].code === second.code ? [] : [report(latest, query.symbols[0].code === first.code ? 12e8 : 98e8), report('2026-03-31', 8e8), report(annual, 22e8), report('2024-12-31', 18e8)],
        dividends: query.view === 'dividends' ? [
          { periodEnd: latest, announcedAt: '2026-08-20', lastAnnouncedAt: '2026-09-05', recordDate: null, exDate: null, amountPerShare: null, status: '预案', plan: '10派2元' },
          { periodEnd: annual, announcedAt: '2026-04-25', recordDate: '2026-06-05', exDate: '2026-06-06', amountPerShare: 0.4, status: '实施', plan: '10派4元' }
        ] : []
      }
    }
  })
  const f = fixture = await financialClientFixture({ financialWidget: { request } }, { refreshState: true })
  await f.event('click', f.document.querySelector('[data-financial-library]'))
 await f.event('click',f.document.querySelector('[data-financial-category=financials]'))
  await f.event('click', f.document.querySelector('[data-financial-place=performance]'))
  let watch, cashflow, disclosure, dividends
  await f.act(async () => {
    watch = f.workspace.createFinancialWidget('watchlist')
    cashflow = f.workspace.createFinancialWidget('cashflow')
    disclosure = f.workspace.createFinancialWidget('disclosure')
    dividends = f.workspace.createFinancialWidget('dividends')
    f.workspace.setArtifacts(f.workspace.getSnapshot().artifacts.map(node => node.id === watch.id ? { ...node, containerSpec: { ...node.containerSpec, symbols: [first, second, unsupported] } } : node))
  })
  const performance = f.workspace.getSnapshot().artifacts.find(node => node.containerSpec.widget === 'performance')
  const card = node => f.host.querySelector(`[data-research-node-id="${node.id}"]`)
  const spec = node => f.workspace.getSnapshot().artifacts.find(item => item.id === node.id)?.containerSpec
  const port = (node, side) => card(node).querySelector(`[data-financial-port="${side}"]`)
  const requests = () => request.mock.calls.map(([query]) => query).filter(query => query.action === 'fundamentals')
  expect(requests()).toEqual([])
  const search = card(performance).querySelector('input[role=combobox]')
  await f.input(search, '白酒')
  await f.act(async () => vi.waitFor(() => expect(request).toHaveBeenCalledWith({ action: 'search', query: '白酒' })))
  await vi.waitFor(() => expect(f.document.querySelectorAll('.ew-financial-suggestions [role=option]')).toHaveLength(2))
  expect(f.document.querySelector('.ew-financial-suggestions').textContent).not.toContain(unsupported.name)
  await f.event('click', f.document.querySelector('.ew-financial-suggestions [role=option]'))
  expect(spec(performance).symbols).toEqual([first])
  await vi.waitFor(() => expect(card(performance).textContent).toContain(latest))
  expect(card(performance).textContent).toContain('累计')
  const sourceLabel = () => card(performance).querySelector('.ew-financial-provenance').title
  expect(sourceLabel()).toContain('报告期 ' + latest)
  const chartPeriods = () => [...card(performance).querySelectorAll('[data-financial-design=earnings] .ew-fe-periods time')].map(time => time.dateTime).sort()
  expect(chartPeriods()).toContain(latest)
  expect(requests()).toContainEqual({ action: 'fundamentals', symbols: [first], view: 'performance', source: 'eastmoney', refresh: false })
  const count = requests().length
  await f.event('click', [...card(performance).querySelectorAll('button')].find(button => button.textContent === '年报'))
  expect(card(performance).querySelector('tbody').textContent).toContain(annual)
  expect(card(performance).querySelector('tbody').textContent).not.toContain(latest)
  expect(sourceLabel()).toContain('报告期 ' + annual)
  expect(sourceLabel()).not.toContain(latest)
  expect(chartPeriods()).toEqual(['2024-12-31', annual])
  expect(card(performance).querySelector('.ew-fundamental-details').open).toBe(false)
  expect(requests()).toHaveLength(count)

  const drag = async (from, to = null) => {
    f.document.elementFromPoint = () => to || f.canvas
    await f.event('pointerdown', from, { button: 0, pointerId: 10, clientX: 200, clientY: 200 })
    await f.event('pointermove', f.document.body, { pointerId: 10, clientX: 500, clientY: 500 })
    await f.event('pointerup', f.document.body, { pointerId: 10, clientX: 500, clientY: 500 })
  }
  await setFinancialLinkRects(f, [watch.id, disclosure.id])
  for (const panel of [performance, disclosure, cashflow, dividends]) await drag(port(watch, 'output'), port(panel, 'input'))
  expect(f.host.querySelector(`[data-financial-link="${disclosure.id}"][data-connection-source="${watch.id}"] path`)?.getAttribute('d')).toMatch(/^M /)
  await vi.waitFor(() => expect(card(dividends).textContent).toContain('10派4元'))
  expect(card(dividends).textContent).toContain('10派2元')
  expect(card(dividends).querySelector('.ew-financial-provenance').title).toContain('最新公告日 2026-09-05')
  expect(card(disclosure).textContent).toContain('东方财富')
  await f.event('click', f.host.querySelector('[data-stock-code="000858"]'))
  await vi.waitFor(() => expect(card(disclosure).textContent).toContain('98.00'))
  expect(spec(cashflow)).toMatchObject({ linkedSourceId: watch.id, symbols: [second] })
  await vi.waitFor(() => expect(card(cashflow).textContent).toContain('暂无财务报告数据'))
  expect(card(cashflow).textContent).toContain('东方财富')
  expect(card(cashflow).textContent).not.toContain('重试')
  await f.event('click', f.host.querySelector('[data-stock-code="00700"]'))
  expect(spec(watch).selectedSymbol).toBe('HK:00700')
  expect(spec(disclosure)).toMatchObject({ linkedSourceId: watch.id, symbols: [] })
  await vi.waitFor(() => expect(card(disclosure).textContent).not.toContain('98.00'))
  expect(card(disclosure).textContent).toContain('等待上游选择有效的A股标的')
  expect(requests().some(query => query.symbols[0]?.market === 'HK')).toBe(false)
  await f.event('click', f.host.querySelector('[data-stock-code="600519"]'))
  await vi.waitFor(() => expect(card(disclosure).textContent).toContain('12.00'))
  await drag(port(disclosure, 'input'))
  expect(spec(disclosure).linkedSourceId).toBeUndefined()
  expect(spec(disclosure).symbols).toEqual([])
  expect(card(disclosure).textContent).not.toContain('12.00')
  await f.act(async () => {
    f.document.documentElement.dataset.odysseyLocale = 'en'
    await Promise.resolve()
  })
  expect(card(performance).querySelector('[data-financial-fundamental-chart]').getAttribute('aria-label')).toBe('Financial trends by reporting period')
  const reopened = new f.bundle.ResearchWorkspaceRegistry(f.win.localStorage).for('financial-test')
  expect(reopened.getSnapshot().artifacts.find(node => node.id === performance.id).containerSpec).toMatchObject({ fundamentalPeriod: 'annual', linkedSourceId: watch.id, symbols: [first] })
}, 25000)

it('mounts research reports and filings from the library, links the subject, and opens full documents', async () => {
 const openExternal = vi.fn()
 const request = vi.fn(async query => {
  if (query.action === 'search') return { symbols: [first] }
  if (query.action !== 'fundamentals') return { quotes: [] }
  const company = query.symbols[0].name
  const filings = query.view === 'financial-filings'
  return { source: '东方财富', documents: [{
   id: filings ? 'filing' : 'research', date: '2026-08-25', publisher: '示例证券',
   category: filings ? '半年报' : '', title: company + (filings ? '2026年半年度报告' : '经营回顾'),
   url: 'https://data.eastmoney.com/' + (filings ? 'notices/' : 'report/')
  }] }
 })
 const f = fixture = await financialClientFixture({ financialWidget: { request, openExternal } }, { refreshState: true })
 const add = async (category, widget) => {
  await f.event('click', f.document.querySelector('[data-financial-library]'))
  await f.event('click', f.document.querySelector(`[data-financial-category="${category}"]`))
  await f.event('click', f.document.querySelector(`[data-financial-place="${widget}"]`))
  return f.workspace.getSnapshot().artifacts.find(n => n.containerSpec.widget === widget)
 }
 const research = await add('information','research-reports')
 const filings = await add('financials','financial-filings')
 const card = n => f.host.querySelector(`[data-research-node-id="${n.id}"]`)
 await f.input(card(research).querySelector('input[role=combobox]'), first.name)
 await vi.waitFor(() => expect(f.document.querySelectorAll('.ew-financial-suggestions [role=option]')).toHaveLength(1))
 await f.event('click',f.document.querySelector('.ew-financial-suggestions [role=option]'))
 await vi.waitFor(() => expect(card(research).querySelector('.ew-document-research a')?.textContent).toBe(first.name + '经营回顾'))
 await f.event('click',card(research).querySelector('.ew-document-research a'))
 expect(openExternal).toHaveBeenCalledWith('https://data.eastmoney.com/report/')

 let watch
 await f.act(() => {
  watch = f.workspace.createFinancialWidget('watchlist')
  f.workspace.setArtifacts(f.workspace.getSnapshot().artifacts.map(n => n.id === watch.id
   ? { ...n, containerSpec: { ...n.containerSpec, symbols: [first,second] } } : n))
 })
 await setFinancialLinkRects(f,[watch.id,filings.id])
 const port = (n,side) => card(n).querySelector(`[data-financial-port="${side}"]`)
 f.document.elementFromPoint = () => port(filings,'input')
 await f.event('pointerdown',port(watch,'output'),{button:0,pointerId:10,clientX:200,clientY:200})
 await f.event('pointermove',f.document.body,{pointerId:10,clientX:500,clientY:500})
 await f.event('pointerup',f.document.body,{pointerId:10,clientX:500,clientY:500})
 await vi.waitFor(() => expect(card(filings).querySelector('.ew-document-year a')?.textContent).toBe(first.name + '2026年半年度报告'))
 await f.event('click',f.host.querySelector(`[data-stock-code="${second.code}"]`))
 await vi.waitFor(() => expect(card(filings).querySelector('.ew-document-year a')?.textContent).toBe(second.name + '2026年半年度报告'))
 expect(card(filings).querySelector('.ew-financial-provenance').title).toContain('发布日期 2026-08-25')
 expect(card(filings).querySelector('.ew-document-year h4').textContent).toBe('2026')
 await f.event('click',card(filings).querySelector('.ew-document-year a'))
 expect(openExternal).toHaveBeenLastCalledWith('https://data.eastmoney.com/notices/')
})
