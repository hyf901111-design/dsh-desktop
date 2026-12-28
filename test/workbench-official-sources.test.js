import { expect, it } from 'vitest'
import { createQueryClient, prepareRequest } from '../skills/ework-free-data-sources/scripts/query.mjs'

const parameters = { country: 'CHN;USA;JPN', indicator: 'NY.GDP.MKTP.KD.ZG', start: 2016, end: 2024 }
const bank = changes => prepareRequest('world-bank', { ...parameters, ...changes })
const live = it.runIf(process.env.EWORK_VERIFY_OFFICIAL_SOURCES === '1')

it('keeps release and yield requests on fixed public endpoints',()=>{
  for(const parameters of [{repo:'../x'},{repo:'a/b/releases'},{repo:'x/y',tag:'nightly'},{repo:'x/y',page:2}])
    expect(()=>prepareRequest('github-releases',parameters)).toThrow()
  for(const parameters of [{month:202612},{url:'https://home.treasury.gov'},{limit:2}])
    expect(()=>prepareRequest('treasury-curve',parameters)).toThrow()
  const path=prepareRequest('treasury-curve',{}).endpoint
  expect(path).toMatch(/^https:\/\/home\.treasury\.gov\/resource-center\/data-chart-center\/interest-rates\/pages\/xml\?data=daily_treasury_yield_curve&field_tdr_date_value_month=\d{6}$/u)
})

live('reads two official Treasury par curves without duplicating the display tenor',async()=>{
  const client=createQueryClient(), request={source:'treasury-curve',parameters:{}}
  const {records,dataTime,units}=await client.query(request)
  expect(records).toHaveLength(2)
  expect(records[0].time<records[1].time).toBe(true)
  expect(records[1].time).toBe(dataTime)
  expect(units.yields).toBe('%')
  for(const {yields} of records){
    expect(Object.keys(yields)).toHaveLength(14)
    expect(Object.keys(yields)).toEqual(expect.arrayContaining(['1_5MONTH','2YEAR','10YEAR','30YEAR']))
    expect(Object.values(yields).every(Number.isFinite)).toBe(true)
  }
  expect(await client.query(request)).toMatchObject({records,cacheHit:true})
},45000)

live('reads a versioned GitHub release with a repository ID and published date',async()=>{
  const client=createQueryClient(),repo='k2-fsa/sherpa-onnx',parameters={repo}
  const request={source:'github-releases',parameters}
  const result=await client.query(request)
  const info=await client.query({source:'github-repo',parameters})
  const [{repositoryId,version,releaseId,url,time}]=result.records
  expect(repositoryId).toBe(info.records[0].repositoryId)
  expect(releaseId).toBeGreaterThan(0)
  expect(version).toMatch(/^v?\d+\.\d+\.\d+(?:\.\d+)?$/iu)
  expect(time).toBe(result.dataTime)
  expect(url).toBe('https://github.com/'+repo+'/releases/tag/'+version)
  expect(result.coverage.inspected).toBeLessThanOrEqual(5)
  expect((await client.query(request)).cacheHit).toBe(true)
},45000)


live('uses one MET edition for different horizons and one USGS window within the cache lifetime',async()=>{
  const client=createQueryClient()
  const forecast=limit=>client.query({source:'met-weather',parameters:{lat:31.2304,lon:121.4737,...(limit?{limit}:{})}})
  const first=await forecast(6),longer=await forecast()
  expect(longer.cacheHit).toBe(true)
  expect(longer.records).toHaveLength(24)
  expect(longer.dataTime).toBe(first.dataTime)
  expect(longer.receivedAt).toBe(first.receivedAt)
  const available=first.records.filter(item=>Date.parse(item.time)>=Date.parse(longer.windowAt))
  expect(longer.records.slice(0,available.length)).toEqual(available)
  expect(longer.records.every(r=>Date.parse(r.time)>=Date.parse(longer.windowAt))).toBe(true)
  const lookup=()=>client.query({source:'usgs-earthquakes',parameters:{limit:60,minMagnitude:4}})
  const a=await lookup(),b=await lookup()
  expect(b.cacheHit).toBe(true)
  expect(b.coverage).toEqual(a.coverage)
  expect(b.records).toEqual(a.records)
},60000)

live('resolves a transferred public repository by GitHub ID and reuses the verified receipt',async()=>{
  const client=createQueryClient()
  const lookup=repo=>client.query({source:'github-repo',parameters:{repo}})
  const old=await lookup('FunAudioLLM/SenseVoice')
  const item=old.records[0]
  expect(item.repositoryId).toBe(823429665)
  expect(item.url).toBe('https://github.com/'+item.name)
  expect((await lookup(item.name)).records[0].repositoryId).toBe(item.repositoryId)
  const cached=await lookup('FunAudioLLM/SenseVoice')
  expect(cached.cacheHit).toBe(true)
  expect(cached.records).toEqual(old.records)
},45000)

it('limits the World Bank request to unique three-letter codes on one complete page', () => {
  const url = new URL(bank().endpoint)
  expect(url.origin).toBe('https://api.worldbank.org')
  expect(url.pathname).toBe('/v2/country/CHN;USA;JPN/indicator/NY.GDP.MKTP.KD.ZG')
  expect(url.searchParams.get('source')).toBe('2')
  expect(new URL(bank({indicator:'SE.PRM.ENRR'}).endpoint).searchParams.has('source')).toBe(false)
  for (const country of ['USA;USA', 'USA;all', 'USA;ALL', 'USA/CHN', 'CHN;;JPN', 'USA;CHN?date=2000']) {
    expect(() => bank({ country })).toThrow()
  }
  expect(() => bank({ start: 2000, country: 'CHN;USA;JPN;FRA;GBR' })).toThrow(/100/)
})

// Live checks deliberately use only official responses, with no example rows.
live('checks the World Bank collection for a published transport series and preserves the actual query URL',async()=>{
  const requests=[]
  const client=createQueryClient({fetcher:async(url,init)=>{
    const response=await fetch(url,init)
    requests.push({url,body:response.clone().json()})
    return response
  }})
  const scope={country:'CHN;MYS;VNM',indicator:'IS.SHP.GOOD.TU',start:2014,end:2022}
  const result=await client.query({source:'world-bank',parameters:scope})
  const last=requests.at(-1)
  const [metadata,rows]=await last.body
  expect(String(metadata.sourceid)).toBe('2')
  expect(result.sourceUrl).toBe(last.url)
  expect(result.releasedAt).toBe(metadata.lastupdated)
  expect(result.records).toHaveLength(27)
  for(const r of result.records){
    const published=rows.find(v=>v.countryiso3code===r.countryCode&&v.date===r.time)
    expect(r.value).toBe(published.value)
    expect(published.indicator.id).toBe(scope.indicator)
  }
},30000)

live('matches every World Bank country-year and original value against separate downloads', async () => {
  const client = createQueryClient()
  const query = country => client.query({ source: 'world-bank', parameters: { ...parameters, country } })
  const batch = await query(parameters.country)
  const ids = parameters.country.split(';')
  expect(batch.records).toHaveLength(ids.length * (parameters.end - parameters.start + 1))
  for (const id of ids) {
    const single = await query(id)
    expect(batch.records.filter(row => row.countryCode === id)).toEqual(single.records)
  }
  expect(batch.coverage.missing).toEqual([])
  expect(batch.units.value).toBe('% per year')
}, 100_000)

live('shares the ECB publication across currencies, then verifies the latest day independently', async () => {
  const requests = []
  const client = createQueryClient({ fetcher(url, init) {
    requests.push(url)
    return fetch(url, init)
  } })
  const query = (currency, limit) => client.query({ source: 'ecb-fx', parameters: { currency, limit } })
  const [cny, usd, jpy] = await Promise.all([query('CNY', 30), query('USD', 30), query('JPY', 5)])
  expect(requests).toEqual(['https://www.ecb.europa.eu/stats/eurofxref/eurofxref-hist-90d.xml'])
  expect(usd.records.map(r => r.time)).toEqual(cny.records.map(r => r.time))
  expect(jpy.records).toHaveLength(5)
  expect(new Set(cny.records.map(r => r.time)).size).toBe(30)
  const response = await fetch('https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml',
    { redirect: 'error', signal: AbortSignal.timeout(15_000) })
  expect(response.ok).toBe(true)
  const daily = await response.text()
  for (const [currency, data] of Object.entries({ CNY: cny, USD: usd, JPY: jpy })) {
    expect(data.sourceUrl).toBe(requests[0])
    expect(data.units.value).toBe(currency + ' per EUR')
    const time = daily.match(/time=["'](\d{4}-\d{2}-\d{2})["']/)?.[1]
    const entry = [...daily.matchAll(/currency=["']([A-Z]{3})["']\s+rate=["']([0-9.]+)["']/g)].find(m => m[1] === currency)
    const value = Number(entry?.[2])
    expect(value).toBeGreaterThan(0)
    expect(data.records.at(-1)).toMatchObject({ currency, time, value, base: 'EUR' })
  }
}, 60_000)
