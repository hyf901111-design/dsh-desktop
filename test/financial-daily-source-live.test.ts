import {expect,it} from 'vitest'
import {createPublicFinancialFetch,createPublicFinancialWidgetData} from '../src/main/financial/public-widget-data'

// Use the response that the actual client consumed, including its trading
// date. A second request made while the exchange is open can legitimately
// see a different close. No secret, account or local quote service is used.
it.runIf(process.env.EWORK_VERIFY_DAILY_HISTORY==='1')('checks mainland daily bars against the actual selected feed including every unit and date',async()=>{
 const get=createPublicFinancialFetch()
 const visits:URL[]=[]
 let body=''
 const client=createPublicFinancialWidgetData({identity:()=>null,fetch:async (u,init)=>{
   visits.push(new URL(u))
   const result=await get(u,init)
   if(result.ok)body=await result.clone().text()
   return result
 }})
 const symbol={market:'SH',code:'600900',name:'长江电力'}
 const request={action:'history',source:'default',symbols:[symbol],period:'1d',adjustment:'none'}
 const result=await client.query(request)
 expect(result.error).toBeUndefined()
 expect(result.bars.length).toBeGreaterThan(1)
 expect(visits[0]!.searchParams.get('param')).toBe('sh600900,day,,,320,')
 const native=visits.length===1
 expect(visits.map(v=>v.host)).toEqual(native?['web.ifzq.gtimg.cn']:['web.ifzq.gtimg.cn','quotes.sina.cn'])
 expect(result).toMatchObject({basis:'不复权',source:native?'腾讯财经':'新浪财经',volumeUnit:native?'手':'股',symbol})
 if(!native){
   const params=visits[1]!.searchParams
   expect([params.get('symbol'),params.get('scale'),params.get('datalen')]).toEqual(['sh600900','240','320'])
 }
 const raw=native?JSON.parse(body).data.sh600900.day:JSON.parse(body.slice(body.indexOf('([')+1,body.lastIndexOf(')')))
 expect(result.bars).toHaveLength(raw.length)
 for(const [i,row] of raw.entries()){
   const [date,open,close,high,low,volume]=native?row:[row.day,row.open,row.close,row.high,row.low,row.volume]
   expect(result.bars[i]).toEqual({date,open:+open,close:+close,high:+high,low:+low,volume:+volume})
 }
 const count=visits.length
 expect(await client.query(request)).toEqual(result)
 expect(visits.length).toBe(count)
 await client.query({...request,adjustment:'forward'})
 expect(visits.slice(count).map(v=>v.host)).toEqual(['web.ifzq.gtimg.cn'])
},55000)

it.runIf(process.env.EWORK_VERIFY_DAILY_HISTORY==='1')('labels the actual chart source and trading date separately from the latest price',async()=>{
 // @ts-expect-error The shared renderer fixture is JavaScript without type declarations.
 const {financialClientFixture}=await import('./helpers/financial-widget-client-fixture.js')
 const client=createPublicFinancialWidgetData({identity:()=>null})
 const symbol={market:'SH',code:'600900',name:'长江电力'}
 const received=new Map<string,Promise<any>>()
 const request=(q:{action:string})=>{
   const task=client.query(q)
   received.set(q.action,task)
   return task
 }
 const f=await financialClientFixture({financialWidget:{request}},{refreshState:true})
 try{
   await f.act(async()=>{
     const n=f.workspace.createFinancialWidget('quote')
     f.workspace.setArtifacts([{...n,containerSpec:{...n.containerSpec,symbols:[symbol],period:'1d',adjustment:'none'}}])
   })
   await f.act(async()=>{await Promise.all(received.values())})
   const [history,prices]=await Promise.all([received.get('history'),received.get('quotes')])
   expect(prices.quotes[0].code).toBe(symbol.code)
   const chart=history.bars.at(-1)
   expect(chart).toBeDefined()
   const card=f.host.querySelector('[data-financial-widget=quote]')
   const button=card.querySelector('.ew-financial-provenance')
   expect(card.querySelector('.ew-quote-ohlc time')?.getAttribute('datetime')).toBe(chart.date)
   expect(button.title).toContain(prices.source)
   expect(button.title).toContain(history.source+' · '+chart.date)
   expect(card.querySelector('.ew-quote-volume')?.textContent).toContain(history.volumeUnit)
   if(history.source!==prices.source)expect(button.textContent).toContain(history.source)
 }finally{await f.dispose()}
},60000)
