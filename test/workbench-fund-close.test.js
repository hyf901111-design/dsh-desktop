import {readFileSync} from 'node:fs'
import {expect,it} from 'vitest'
import {evaluateMapping} from '../packages/dsh-research-task-runtime/component-data-refresh.js'
import {fundCloseScope,observedFundClose,materializeFundClose} from '../packages/dsh-research-task-runtime/workbench-fund-close.js'

// Opt in with unmodified tool events of a real, completed data read.
// No prices, labels or synthetic calendars are checked into the repo.
const closingReceipt=process.env.EWORK_VERIFY_FUND_CLOSE
async function closingEvidence(){
 const {request,rows:events}=JSON.parse(readFileSync(closingReceipt,'utf8'))
 const {captureWorkbenchObservedSources}=await import('../packages/dsh-research-task-runtime/workbench-observed-sources.js')
 const reads=events.filter(e=>e.type==='tool/call')
 const messageId=events.find(e=>e.type==='user/message').data.id
 const observed=captureWorkbenchObservedSources({session:{events},messageId,schemas:reads.map(e=>e.data)})
 const bar=observed.find(o=>o.args.api_name==='fund_daily')
 const now=new Date(bar.response.receivedAt)
 const reader=bar.tool
 return {observed,request,now,reader,events,reads,messageId}
}

it.runIf(closingReceipt)('requires exact ETF identities, a complete session and observed fund reads',async()=>{
 const {observed,request,now,reader}=await closingEvidence()
 const result=observedFundClose(request,observed,reader,now)
 const {view,recipe}=result
 const quotes=observed.find(o=>o.args.source==='tencent-quotes').response.records
 const bars=observed.filter(o=>o.args.api_name==='fund_daily')
 const calendar=observed.find(o=>o.args.api_name==='trade_cal')
 expect(view.artifact.rows).toHaveLength(bars.length)
 expect(recipe.intervalMinutes).toBe(1440)
 expect(recipe.requests).toHaveLength(bars.length+1)
 const responses={}
 for(const r of recipe.requests){
  const args=evaluateMapping(r.args,{},now)
  const hit=observed.find(o=>o.args.params?.ts_code===args.params.ts_code&&o.args.api_name===args.api_name)
  expect('ework__'+r.toolId).toBe(hit.tool)
  expect(args).toEqual(hit.args)
  responses[r.key]=hit.response
 }
 expect(materializeFundClose(recipe.mapping,responses,now)).toEqual(view.artifact)
 const day=view.artifact.asOf.replaceAll('-','')
 expect(calendar.response.records.find(r=>r.cal_date===day).is_open).toBe(1)
 let last=Infinity
 for(const [name,amount,pct,close,code,date,source]of view.artifact.rows){
  const found=bars.find(o=>o.args.params.ts_code===code)
  const row=found.response.records.find(r=>r.trade_date===day)
  expect(name).toBe(quotes.find(r=>r.code===code.slice(0,6)).name)
  expect(date).toBe(view.artifact.asOf)
  expect(close).toBe(row.close)
  expect(pct).toBe(row.pct_chg)
  expect(source).toBe(row.amount+' 千元')
  expect(amount).toBeCloseTo(row.amount/100000,9)
  expect(amount).toBeLessThanOrEqual(last)
  last=amount
 }
 for(const item of observed)
  expect(observedFundClose(request,observed.filter(o=>o!==item),reader,now)).toBeUndefined()
 expect(observedFundClose(request,observed,undefined,now)).toBeUndefined()
 expect(observedFundClose(request,[...observed,calendar],reader,now)).toBeUndefined()
 for(const tail of ['只用 Tushare','实时更新','还要净值走势','只看剔除一只后的快照','加一页公告','把日线明细都列出来'])
  expect(fundCloseScope(request+tail),tail).toBeUndefined()
 for(const key of Object.keys(responses)){
  const partial={...responses}
  delete partial[key]
  expect(()=>materializeFundClose(recipe.mapping,partial,now)).toThrow()
 }
})
