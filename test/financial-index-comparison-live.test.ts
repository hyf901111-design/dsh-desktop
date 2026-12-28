import { expect, it } from 'vitest'
import { createPublicFinancialWidgetData } from '../src/main/financial/public-widget-data'
import { financialIndexCatalog } from '../packages/dsh-research-task-runtime/financial-index-catalog.js'
import { financialIndexStudy } from '../scripts/lib/financial-index-comparison.mjs'

// Exercise the real quote and history paths. No network substitutes.
const live=it.runIf(process.env.EWORK_VERIFY_OFFICIAL_SOURCES==='1')
const choices=(codes:string[])=>financialIndexCatalog().map(s=>s.symbol).filter(s=>codes.includes(s.code))

for(const source of ['default','backup']){
 live('compares published index prices by date with '+source,async()=>{
  const symbols=choices(['000001','399001','399006'])
  const client=createPublicFinancialWidgetData({identity:()=>null})
  const response=await client.query({action:'quotes',source,asset:'index',symbols})
  const quotes=new Map<string, (typeof response.quotes)[number]>(response.quotes.map((r:any)=>[r.market+':'+r.code,r]))
  expect(quotes.size).toBe(symbols.length)
  const field=financialIndexStudy(symbols,quotes)
  expect(field.comparable).toBe(true)
  expect(field.best?.rate).toBe(Math.max(...response.quotes.map((q:any)=>q.changePercent)))
  expect(field.spread).toBeCloseTo(field.best!.rate!-field.order[1]!.rate!,8)
  const period=financialIndexStudy(symbols,quotes,20)
  expect(period.days.length).toBe(21)
  expect(period.comparable).toBe(true)
  // Compare every observed date, including the tied baseline. Selecting
  // a point reuses the same quotes and must not rank by today's changes.
  for(const [i,at] of period.days.entries()){
   const selected={first:period.days[0]!,last:period.days.at(-1)!,intervals:period.days.length-1,period:20,at}
   const picked=financialIndexStudy(symbols,quotes,20,selected)
   expect(picked.cursor).toBe(at)
   expect(picked.until).toBe(at)
   expect(picked.index).toBe(i)
   const rates=period.order.map(r=>r.values[i]!).sort((a,b)=>b-a)
   expect(picked.order.map(r=>r.rate)).toEqual(rates)
   for(const row of picked.order)expect(row.level).toBe(row.points.get(at))
   expect(picked.spread).toBeCloseTo(rates[0]!-rates[1]!,8)
   expect(picked.tied.length).toBe(rates.filter(r=>r.toFixed(2)===rates[0]!.toFixed(2)).length)
   // A change of comparison window must invalidate the previous cursor.
   expect(financialIndexStudy(symbols,quotes,5,selected).cursor).toBe('')
  }
  for(const row of period.order){
   const {bars}=await client.query({action:'history',source,symbols:[row.symbol],period:'1d',adjustment:'none'})
   const close=(date:string)=>bars.find((b:{date:string})=>b.date===date)?.close
   const first=period.days[0]!
   const start=close(first)
   expect(start).toBeGreaterThan(0)
   for(const [i,date] of period.days.entries()){
    const level=close(date)
    expect(level).toBeGreaterThan(0)
    // An open session can move between the quote and history requests.
    if(date!==row.q?.asOf)expect(row.values[i]).toBeCloseTo((level/start-1)*100,8)
    expect(row.values[i]).toBeCloseTo((row.points.get(date)!/row.points.get(first)!-1)*100,8)
   }
  }
 },45000)
}

live('does not rank differently timed local sessions and aligns international histories by trading day',async()=>{
 const client=createPublicFinancialWidgetData({identity:()=>null})
 const symbols=choices(['000001','^GSPC'])
 const response=await client.query({action:'quotes',source:'backup',asset:'index',symbols})
 const quotes=new Map<string, (typeof response.quotes)[number]>(response.quotes.map((r:any)=>[r.market+':'+r.code,r]))
 expect(quotes.size).toBe(2)
 const latest=financialIndexStudy(symbols,quotes)
 expect(latest.sameDay).toBe(false)
 expect(latest.comparable).toBe(false)
 expect(latest.spread).toBeNull()
 const historical=financialIndexStudy(symbols,quotes,5)
 expect(historical.comparable).toBe(true)
 expect(historical.days.length).toBe(6)
 for(const date of historical.days)for(const r of historical.order)expect(r.points.has(date)).toBe(true)
},45000)
