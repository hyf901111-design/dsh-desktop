import { expect, it } from 'vitest'
import { createPublicDataClient } from '../packages/dsh-research-task-runtime/public-data-client.js'
import { materializeComponentMapping } from '../packages/dsh-research-task-runtime/component-data-refresh.js'
import { preserveWorkbenchRefreshPreference } from '../packages/dsh-research-task-runtime/component-refresh-policy.js'
import { preparePublicDataPanel, validatePublicDataPanel } from '../packages/dsh-research-task-runtime/workbench-public-data.js'
import { expandWorkbenchBindings, pairedEquityViews, equityBindingScope } from '../packages/dsh-research-task-runtime/workbench-bindings.js'
import { validateWorkbench, workbenchScopeDeficits } from '../packages/dsh-research-task-runtime/workbench-plan.js'
import { cartesianChartSvg } from '../packages/dsh-research-task-runtime/cartesian-chart-artifact.js'

const live = it.runIf(process.env.EWORK_VERIFY_OFFICIAL_SOURCES === '1')
const client = createPublicDataClient()

live('links a complete verified batch of named securities without persisting quote snapshots', async () => {
  const prompt='自选股看板看招商银行、五粮液和平安银行的最新价格、涨跌幅和成交额，点列表时右边联动最近 45 个交易日的日K和成交量。'
  const args={operation:'query',source:'tencent-quotes',parameters_json:JSON.stringify({symbols:['sh600036','sz000858','sz000001']})}
  const response=await client.query(args)
  const observed=[{tool:'public_data_query',args,response}]
  expect(response.records).toHaveLength(3)
  expect(equityBindingScope(prompt)).toMatchObject({bars:45})
  expect(pairedEquityViews(prompt)).toEqual([])
  for(const other of ['不联网。'+prompt,prompt.replace('交易日','天'),prompt.replace('五粮液','中国平安'),
    prompt.replace('招商银行','招商银行、美的集团'),prompt.replace('联动','不要联动'),prompt+'每五分钟刷新。'])
    expect(pairedEquityViews(other,observed)).toEqual([])
  const views=pairedEquityViews(prompt,observed)
  expect(views.map(v=>v.id)).toEqual(['equity-list','equity-daily'])
  const input={title:'自选股行情',originalRequest:prompt,requestId:'verified-equities',
    panels:views.map(({id,type},i)=>({binding:id,title:['自选股','日 K 与成交量'][i],type}))}
  expect(()=>expandWorkbenchBindings(input,prompt)).toThrow()
  const plan=validateWorkbench(expandWorkbenchBindings(input,prompt,observed))
  expect(plan.links).toEqual([{sourcePanel:0,targetPanel:1}])
  expect(plan.panels[0].artifact.symbols.map(s=>s.code)).toEqual(['600036','000858','000001'])
  expect(plan.panels[1].artifact).toMatchObject({period:'1d',visibleBars:45,refreshMinutes:1,refreshEnabled:true})
  expect(workbenchScopeDeficits(plan)).toEqual([])
  for(const panel of plan.panels)expect(panel.artifact.symbols.every(s=>!('price' in s))).toBe(true)
},30000)

async function fromSource(type, title, publicData) {
  const normalized = validatePublicDataPanel(publicData, type, { strictParameters: true })
  const card = await preparePublicDataPanel({ type, title, publicData: normalized }, client)
  const pairs = await Promise.all(card.recipe.requests.map(async request => [request.key, await client.query(request.args)]))
  const sources = Object.fromEntries(pairs)
  expect(materializeComponentMapping(card.recipe.mapping, sources)).toEqual(card.data)
  expect(card.output).toBeTruthy()
  return { ...card, sources }
}

const query=(source,args)=>({source,parameters_json:JSON.stringify(args)})

live('replays GitHub identifiers and download windows, never mixing dates or source identities',async()=>{
  const repos=['k2-fsa/sherpa-onnx','ggml-org/whisper.cpp']
  const board=await fromSource('market','比较公开项目',{profile:'github-repositories',
    requests:repos.map(repo=>query('github-repo',{repo}))})
  expect(board.recipe.intervalMinutes).toBe(1440)
  for(const [i,row] of board.data.rows.entries()){
    const item=board.sources['q'+i].records[0]
    expect(row.slice(0,3)).toEqual([item.name,item.stars,item.forks])
    expect(row[9]).toBe(String(item.repositoryId))
    expect(board.data.rowLinks[i]).toBe(item.url)
  }
  const swapped=({q0,q1})=>({q1:q0,q0:q1})
  expect(()=>materializeComponentMapping(board.recipe.mapping,swapped(board.sources))).toThrow()
  const requests=['d3','@observablehq/plot','vega-lite'].map(pkg=>query('npm-downloads',{package:pkg,period:'last-week'}))
  const result=await fromSource('market','近七日下载量',{profile:'npm-downloads',requests})
  const {start,end}=result.sources.q0.records[0]
  expect(Date.parse(end)-Date.parse(start)).toBe(6*86400000)
  for(const [i,row] of result.data.rows.entries()){
    const record=result.sources['q'+i].records[0]
    expect(row).toEqual([record.package,record.downloads,start,end])
  }
  const prior=await client.query({operation:'query',...query('npm-downloads',{package:'d3',period:'last-month'})})
  expect(()=>materializeComponentMapping(result.recipe.mapping,{...result.sources,q0:prior})).toThrow()
},85000)

live('verifies USGS event links, magnitude boundaries and empty intervals against the actual result',async()=>{
  for(const minMagnitude of [4.5,9]){
    const result=await fromSource('market','近一天事件',{profile:'usgs-earthquakes',
      requests:[query('usgs-earthquakes',{minMagnitude,limit:50})]})
    expect(result.recipe.intervalMinutes).toBe(30)
    const {records,coverage}=result.sources.q0
    expect(result.data.rows.length).toBe(records.length)
    expect(Date.parse(coverage.end)-Date.parse(coverage.start)).toBe(86400000)
    for(const [i,record] of records.entries()){
      expect(result.data.rows[i].slice(1,3)).toEqual([record.magnitude,record.depth??'缺测'])
      expect(result.data.rows[i][7]).toBe(record.time)
      expect(result.data.rowLinks[i]).toBe(record.url)
      expect(record.magnitude).toBeGreaterThanOrEqual(minMagnitude)
    }
    if(!records.length)expect(JSON.parse(result.output).html).toContain('该时间范围内没有符合条件的事件')
  }
},60000)

live('aligns MET releases and actual hourly forecasts across locations and refreshes the full table',async()=>{
  const points=[{lat:23.1291,lon:113.2644},{lat:22.5431,lon:114.0579}]
  const result=await fromSource('market','两地逐小时气温和风速',{profile:'met-hourly',
    requests:points.map(p=>query('met-weather',{...p,limit:24})),locations:['广州','深圳'],timeZone:'Asia/Shanghai'})
  expect(result.recipe.intervalMinutes).toBe(60)
  expect(result.data.rows.length).toBe(24)
  const {q0,q1}=result.sources
  expect(result.data.exploration.published).toEqual([q0.dataTime,q1.dataTime])
  for(const [i,row] of result.data.rows.entries()){
    const [a,b]=[q0.records[i],q1.records[i]]
    expect(a.time).toBe(b.time)
    expect(Date.parse(row[0].replace(' ','T')+':00+08:00')).toBe(Date.parse(a.time))
    expect(row.slice(1)).toEqual([a.air_temperature,a.wind_speed,b.air_temperature,b.wind_speed])
  }
  expect(()=>materializeComponentMapping(result.recipe.mapping,{q1,q0:q1})).toThrow()
},60000)

live('keeps DOI links and printed date precision for one Crossref journal and refreshes only current issues', async () => {
  const issn='0885-2308',limit=10
  const source=parameters=>[{source:'crossref',parameters_json:JSON.stringify({issn,limit,...parameters})}]
  const feed=await fromSource('reports','期刊最新文章',{profile:'journal-latest',requests:source({})})
  expect(feed.recipe.intervalMinutes).toBe(1440)
  expect(feed.data.items).toHaveLength(limit)
  const {q}=feed.sources
  expect(q.sourceId).toBe('crossref')
  expect(q.coverage.issn).toBe(issn)
  expect(q.cacheHit).toBe(true)
  expect(q.records).toHaveLength(Math.min(q.coverage.limit,q.coverage.total))
  for(const [i,item] of feed.data.items.entries()){
    const article=q.records[i]
    expect(item.title).toEqual(article.title)
    expect(item.date).toEqual(article.time)
    expect(item.publisher).toContain('Computer Speech')
    expect(decodeURIComponent(new URL(item.url).pathname.slice(1))).toEqual(article.doi)
    expect(item.summary).toContain(article.doi)
    if(article.authors.length)expect(item.summary).toContain(article.authors[0])
  }
  const archive=await preparePublicDataPanel({type:'reports',title:'2024 年出版档案',
    publicData:{profile:'journal-year',requests:source({year:2024})}},client)
  expect(archive.fixedHistory).toBe(true)
  expect(archive.recipe).toBeUndefined()
  expect(archive.data.items).toHaveLength(limit)
  const archived=await client.query({operation:'query',...source({year:2024})[0]})
  expect(archived.cacheHit).toBe(true)
  expect(()=>materializeComponentMapping(feed.recipe.mapping,{q:archived})).toThrow(/期刊、出版年/)
  for(const article of archive.data.items)expect(article.date).toMatch(/^2024\b/)
},60000)

live('converts non-unit travel budgets using common official reference dates and preserves the linked refresh',async()=>{
  const amounts=[{currency:'JPY',amount:100},{currency:'GBP',amount:100},{currency:'EUR',amount:100}]
  const config={amounts,window:'14d'}
  const [total,line]=await Promise.all([
    fromSource('kpi','每百单位折合人民币',{profile:'ecb-cny-conversion',...config}),
    fromSource('chart','公布日相对变化',{profile:'ecb-cny-comparison',...config}),
  ])
  expect(total.recipe.intervalMinutes).toBe(1440)
  expect(line.recipe.intervalMinutes).toBe(1440)
  expect(Object.keys(total.sources)).toEqual(['jpy','gbp','cny'])
  const {cny,jpy,gbp}=line.sources
  const dates=cny.records.filter(r=>Date.parse(r.time)>=Date.parse(line.data.asOf)-13*86400000)
  expect(line.data.labels).toEqual(dates.map(r=>r.time))
  for(const [i,denominator] of [jpy,gbp,null].entries()){
    const values=dates.map(r=>r.value*100/(denominator?denominator.records.find(s=>s.time===r.time).value:1))
    expect(total.data.items[i].value).toBeCloseTo(values.at(-1),4)
    expect(total.data.items[i].变动金额).toBeCloseTo(values.at(-1)-values[0],4)
    for(const [index,value] of values.entries()){
      expect(line.data.detailRows[index][4+i]).toBeCloseTo(value,8)
      expect(line.data.series[i].values[index]).toBeCloseTo((value/values[0]-1)*100,4)
    }
  }
  // A different, real publication range is not a valid replacement for one leg.
  const earlier=await client.query({operation:'query',source:'ecb-fx',parameters_json:JSON.stringify({currency:'GBP',limit:16})})
  expect(()=>materializeComponentMapping(line.recipe.mapping,{cny,jpy,gbp:earlier})).toThrow()
},30000)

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
  for(const {data} of [trend,gap]){
    const ticks=visible=>cartesianChartSvg(data,305,visible).elements.filter(x=>x.tag==='text').slice(0,5).map(n=>n.children[0])
    expect(ticks()).toEqual(ticks([false,true,true]))
    expect(new Set(ticks()).size).toBe(5)
    expect(ticks().every(v=>/^-?\d+(?:\.\d{1,2})?$/.test(v))).toBe(true)
    const values=data.series.flatMap(s=>s.values)
    expect(Number(ticks()[0])).toBeLessThanOrEqual(Math.min(...values))
    expect(Number(ticks()[4])).toBeGreaterThanOrEqual(Math.max(...values))
  }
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
  const ticks=cartesianChartSvg(chart.data,310).elements.filter(x=>x.tag==='text').slice(0,5)
  expect(ticks.at(-1).attributes.x+ticks.at(-1).children[0].length*3.4).toBeLessThan(310)
  expect(Number(ticks.at(-1).children[0].replaceAll(',',''))).toBeGreaterThanOrEqual(values[0])
  for (const [i, name] of chart.data.labels.entries()) {
    const record = batch.records.find(row => row.asset === name)
    expect(record.vwap24h).toBeGreaterThan(0)
    expect(values[i]).toBe(record.volume24h * record.vwap24h / 10000)
    expect(chart.data.detailRows[i].slice(0, 4)).toEqual([name, record.turnover24h, record.volume24h, record.vwap24h])
  }
}, 60_000)

it.runIf(process.env.EWORK_VERIFY_INDEX_RECEIPT)('reconciles every index month and prior close from a recorded public data receipt',async()=>{
  const {readFileSync}=await import('node:fs')
  const {indexMonthHistory}=await import('../packages/dsh-research-task-runtime/workbench-index-history.js')
  const {monthEndRows}=await import('../packages/dsh-research-task-runtime/month-end-view.js')
  const {cartesianChartPresentation}=await import('../packages/dsh-research-task-runtime/cartesian-chart-artifact.js')
  const receipt=Object.values(JSON.parse(readFileSync(process.env.EWORK_VERIFY_INDEX_RECEIPT,'utf8')))
  const requests=receipt.map(r=>r.args)
  const results=receipt.map(r=>r.result)
  const n=results.length
  for(const range of [undefined,[1,5],[7,9],[11,12]]){
    const data=indexMonthHistory('指数月度复盘','returns',requests,results,range)
    const dates=monthEndRows(data)
    const [a,b]=range??[1,12]
    expect(dates.size).toBe(b-a+1)
    expect(cartesianChartPresentation(data).duplicateDetails).toHaveLength(n)
    for(const [j,tick] of data.labels.entries()){
      const {prior,entries}=dates.get(tick)
      for(const [i,r] of results.entries()){
        expect(prior).toBe(r.records[a+j-1].time)
        expect(entries[i].before).toBe(r.records[a+j-1].close)
        expect(entries[i].close).toBe(r.records[a+j].close)
        expect(entries[i].pct).toBe(data.series[i].values[j])
      }
    }
    // No substitute or inferred baseline when the detail is incomplete.
    expect(monthEndRows({...data,detailRows:data.detailRows.slice(1)})).toBeUndefined()
  }
})

live('slices verified index months without losing the prior close or a move smaller than a hundredth',async()=>{
  const originalRequest='看2025年后三个月沪深300、上证指数的月度涨跌和原始点位'
  const {panels}=validateWorkbench(expandWorkbenchBindings({originalRequest,title:'月度收盘',requestId:'index-history-months',
    panels:[{type:'chart',binding:'index-monthly-returns',title:'逐月涨跌'}]},originalRequest))
  expect(panels[0].publicData.monthRange).toEqual([10,12])
  const result=await preparePublicDataPanel(panels[0],client)
  expect(result.fixedHistory).toBe(true)
  expect(result.recipe).toBeUndefined()
  const {data}=result
  expect(data.labels).toHaveLength(3)
  for(const [i,request] of panels[0].publicData.requests.entries()){
    const {records}=await client.query({operation:'query',...request})
    expect(data.note).toContain(records[9].time)
    expect(data.note).toContain(records[9].close+' 点')
    for(const [j,row] of records.slice(10).entries()){
      const pct=(row.close/records[j+9].close-1)*100
      expect(data.labels[j]).toEqual(row.time)
      expect(data.detailRows[j][1+2*i]).toEqual(row.close)
      expect(data.series[i].values[j]).toBeCloseTo(pct,2)
      expect(Math.sign(data.series[i].values[j])).toBe(Math.sign(pct))
    }
  }
},60_000)

live('uses the previous December as the base for January and keeps historical panels out of rolling updates', async () => {
  const requests = ['sh000300', 'sh000905'].map(symbol => ({
    source: 'tencent-history', parameters_json: JSON.stringify({ symbol, monthlyYear: 2024 })
  }))
  const { panels } = preserveWorkbenchRefreshPreference({ panels: [
    { title: '指数现况', prompt: '查看当前点位', library: { id: 'builtin-indices' } },
    { title: '月度回顾', type: 'chart', publicData: { profile: 'index-monthly-returns', requests } },
    { title: '原始记录', type: 'table', publicData: { profile: 'index-monthly-table', requests } }
  ] }, '盯盘每5分钟刷新，另放 2024 年的月度回顾和原始明细。')
  expect(panels[0].library.options.refreshMinutes).toBe(5)
  const [chart, table] = await Promise.all(panels.slice(1).map(p => preparePublicDataPanel(p, client)))
  expect(chart.fixedHistory && table.fixedHistory).toBe(true)
  expect(chart.data.detailRows).toEqual(table.data.rows)
  expect(chart.data.labels).toHaveLength(12)
  for (const [i, request] of requests.entries()) {
    const { records } = await client.query({ operation: 'query', ...request })
    expect(records[0].time).toMatch(/^2023-12-/)
    for (const [j, row] of records.slice(1).entries()) {
      expect(table.data.rows[j][0]).toBe(row.time)
      expect(table.data.rows[j][1 + 2 * i]).toBe(row.close)
      expect(chart.data.series[i].values[j]).toBeCloseTo(100 * (row.close - records[j].close) / records[j].close, 2)
    }
  }
}, 60_000)
