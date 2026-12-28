import { expect, it } from 'vitest'
import { createPublicFinancialWidgetData } from '../src/main/financial/public-widget-data'

it.runIf(process.env.EWORK_VERIFY_OFFICIAL_SOURCES==='1')('cross-checks mainland share turnover from the two quote providers in yuan',async()=>{
 const symbols=[
  {market:'SH',code:'600519',name:'贵州茅台'},
  {market:'SZ',code:'000333',name:'美的集团'},
  {market:'SZ',code:'300750',name:'宁德时代'},
  {market:'SZ',code:'002594',name:'比亚迪'}
 ]
 const client=createPublicFinancialWidgetData({identity:()=>null})
 const [primary,backup]=await Promise.all(['default','backup'].map(source=>client.query({action:'quotes',source,symbols})))
 expect(primary.source).toContain('腾讯')
 expect(backup.source).toContain('新浪')
 for(const symbol of symbols){
  const [a,b]=[primary,backup].map(result=>result.quotes.find((r:typeof symbol)=>r.market===symbol.market&&r.code===symbol.code))
  for(const data of [a,b]){
   expect(data?.turnoverCny).toBeGreaterThan(0)
   expect(data?.price).toBeGreaterThan(0)
   expect(data?.quotedAt).toBeTruthy()
  }
  // Feeds have different latencies and can still be quoting a different
  // session. Do not expect two observations to equal one another intraday.
  if(a.asOf===b.asOf&&new Date().getUTCHours()>=9){
   expect(Math.abs(a.turnoverCny-b.turnoverCny)).toBeLessThan(Math.max(1,b.turnoverCny*0.001))
  }
 }
},30000)
