import {readFileSync} from 'node:fs'
import {expect,it} from 'vitest'
import {projectFilingResults} from '../packages/dsh-research-task-runtime/workbench-income.js'
import {observedWorkbenchSourceEntries} from '../packages/dsh-research-task-runtime/workbench-source-views.js'
import {validateWorkbench} from '../packages/dsh-research-task-runtime/workbench-plan.js'
import {captureWorkbenchObservedSources} from '../packages/dsh-research-task-runtime/workbench-observed-sources.js'
import {
 annualStatementOffer,financialPagesOffer,bindingPlanningContext,statementDiscoveryContext,
 statementOfferReads,verifiedBindingChoice,expandWorkbenchBindings,liveFinancialPages,
} from '../packages/dsh-research-task-runtime/workbench-bindings.js'

// Supply an actual authorized request (request, schemas, events), ending
// with one denied read-only planning step after the original filings.
// Neither account data nor fabricated results are part of the test suite.
const input=process.env.EWORK_VERIFY_FILING_HANDOFF
function receipt(file=input){
 const data=JSON.parse(readFileSync(file,'utf8'))
 const {request,schemas,events}=data
 const messageId=events.find(e=>e.type==='user/message').data.id
 const records=captureWorkbenchObservedSources({session:{events},messageId,schemas})
 const reader=schemas.find(t=>records.some(r=>r.tool===t.name&&r.args.api_name==='income'))
 const reads=events.filter(e=>e.type==='tool/call')
 return {...data,request,records,reader,reads}
}
it.runIf(input)('keeps the authorized readers for the first filing lookup with an explicit exit to full planning',()=>{
 const {request,schemas,reader}=receipt()
 const first=raw=>statementDiscoveryContext({tools:schemas},schemas,raw,reader)
 const initial=first(request)
 expect(initial.tools.map(t=>t.name)).toEqual(['public_data_query',reader.name,'research_workbench_source_catalog'])
 expect(initial.tools[1].parameters.properties.api_name.enum).toEqual(['income'])
 expect(reader.parameters.properties.api_name.enum).toBeUndefined()
 expect(statementDiscoveryContext({},schemas.filter(t=>t!==reader),request,reader)).toBeUndefined()
 for(const extra of ['另导出 CSV','指定来源为附件','利润表和现金流量表都要','还需要成本与费用','给我折线图']){
  expect(first(request+extra)).toBeUndefined()
 }
})
it.runIf(input)('restores precisely one verified filing choice when every call in the last step was denied',()=>{
 const {request,schemas,reader,reads,events,records}=receipt()
 const pages=financialPagesOffer(request,records,reader.name)
 const offer=pages??annualStatementOffer(request,records,reader.name)
 const before=reads.filter(e=>e.data.step<reads.at(-1).data.step)
 const recovered=statementOfferReads(reads,events,reader.name)
 expect(recovered).toEqual(before)
 expect(recovered.length).toBeLessThan(reads.length)
 expect(statementOfferReads(reads,events.slice(0,-1),reader.name)).toBe(reads)
 expect(statementOfferReads(reads,events,undefined)).toBe(reads)
 expect(statementOfferReads(before,events,reader.name)).toBe(before)
 expect(statementOfferReads(reads,events.concat(events.at(-1)),reader.name)).toBe(reads)
 const approved=pages?recovered.every(e=>[reader.name,'public_data_query','skill'].includes(e.data.name)):
  verifiedBindingChoice(request,recovered,offer.views,offer.suggestion)
 const next=bindingPlanningContext({tools:schemas},schemas,offer.views,offer.hint,offer.suggestion,approved)
 expect(next.tools.map(t=>t.name)).toEqual(['research_workbench_create'])
 expect(next.tools[0].parameters.properties.panels.items.properties.binding.enum).toEqual(offer.views.map(v=>v.id))
 for(const row of records){
  const partial=records.filter(r=>r!==row)
  const candidate=pages?financialPagesOffer(request,partial,reader.name):annualStatementOffer(request,partial,reader.name)
  expect(candidate?.views?.length??0).toBe(0)
 }
})

it.runIf(input)('uses the actual quote refresh and all verified filings if a two-page plan sent source-only tables',()=>{
 const {request,reader,attempts,records}=receipt()
 const offered=financialPagesOffer(request,records,reader.name)
 const entries=observedWorkbenchSourceEntries(records)
 const bind=(args,raw=request,items=entries)=>liveFinancialPages(
   {...args,originalRequest:raw},raw,records,reader.name,items)
 expect(attempts.length).toBeGreaterThan(0)
 if(!offered?.suggestion?.pagesPlan){
  for(const attempt of attempts)expect(bind(attempt)).toBeUndefined()
  return
 }
 const required=offered.views
 const price=required.findIndex(v=>v.id==='equity-prices')
 expect(price).toBeGreaterThanOrEqual(0)
 for(const attempt of attempts){
  const plan=bind(attempt)
  expect(plan.panels.map(p=>p.binding)).toEqual(required.map(v=>v.id))
  const expanded=expandWorkbenchBindings(plan,request,records,reader.name)
  const result=validateWorkbench({...expanded,requestId:plan.requestId,originalRequest:request})
  expect(result.panels[price].publicData.intervalMinutes).toBe(1)
  expect(result.panels[price].publicData.requests).toEqual(required[price].publicData.requests)
  expect(result.panels[1-price].publicData).toBeUndefined()
  expect(result.panels[1-price].artifact.rows).toEqual(required[1-price].artifact.rows)
  expect(bind(attempt,request+'还要每股收益。')).toBeUndefined()
  for(const item of entries)expect(bind(attempt,request,entries.filter(x=>x!==item))).toBeUndefined()
  const incomplete=structuredClone(attempt)
  incomplete.panels[1-price].artifact.sourceRefs.pop()
  expect(bind(incomplete)).toBeUndefined()
  const another=structuredClone(attempt)
  another.panels[price].artifact.sourceRef=entries.find(e=>e.tool===reader.name).sourceRef
  expect(bind(another)).toBeUndefined()
  expect(bind({...attempt,tabs:attempt.tabs.slice().reverse()})).toBeUndefined()
 }
})

// Use a recorded first handoff (including original call IDs and any
// subsequent rejected creates). No rows or source responses are invented.
const planning=process.env.EWORK_VERIFY_FILING_PROJECTION
it.runIf(planning)('shortens only the matched planning inputs and keeps all original filing evidence',()=>{
 const {request,events,records,reader,schemas,reads}=receipt(planning)
 const create=reads.find(e=>e.data.name==='research_workbench_create')
 const initial=create?events.slice(0,events.indexOf(create)):events
 const calls=initial.filter(e=>e.type==='tool/call')
 const messages=initial.filter(e=>e.type==='user/message'||e.type==='tool/result').map(e=>e.data.message??e.data)
 const id=messages[0].id
 const before=JSON.stringify(events)
 const offer=financialPagesOffer(request,records,reader.name)??annualStatementOffer(request,records,reader.name)
 expect(offer.suggestion.pagesPlan||verifiedBindingChoice(request,calls,offer.views,offer.suggestion)).toBeTruthy()
 const wire=bindingPlanningContext({messages},schemas,offer.views,offer.hint,offer.suggestion,true)
 const project=(req,prior=initial,owner=id)=>projectFilingResults(req,offer,calls,prior,reader.name,owner)
 const short=project(wire)
 expect(short.tools).toBe(wire.tools)
 const size=list=>JSON.stringify(list.map(m=>m.content)).length
 expect(size(short.messages)).toBeLessThan(size(wire.messages)*.4)
 const original=offer.views.find(v=>v.id==='income-ledger').artifact.rows
 const published=[]
 for(const [i,m] of messages.entries()){
  const filing=calls.some(c=>c.data.name===reader.name&&c.data.callId===m.source.callId)
  if(!filing){
   expect(short.messages[i]).toBe(m)
   continue
  }
  const proof=JSON.parse(short.messages[i].content[0].content[0].text).workbench
  expect(proof.binding).toBe('income-ledger')
  expect(proof.verified).toBe(proof.years.length)
  for(const year of proof.years)published.push([proof.company,year,proof.ts_code])
  const missing={...wire,messages:messages.filter(x=>x!==m)}
  expect(project(missing)).toBe(missing)
  const repeated={...wire,messages:[...messages,m]}
  expect(project(repeated)).toBe(repeated)
 }
 expect(published.sort()).toEqual(original.map(r=>[r[0],r[1],r[8]]).sort())
 expect(project(wire,initial.slice(0,-1))).toBe(wire)
 expect(project(wire,initial,messages.at(-1).id)).toBe(wire)
 const broad={...wire,tools:schemas}
 expect(project(broad)).toBe(broad)
 expect(project(short)).toBe(short)
 expect(JSON.stringify(events)).toBe(before)
 const creates=reads.filter(e=>e.data.name==='research_workbench_create')
 if(creates.length>=2){
  const prior=events.slice(0,events.indexOf(creates[1]))
  const first=prior.filter(e=>e.type==='tool/call')
  expect(statementOfferReads(first,prior,reader.name)).toEqual(calls)
  expect(statementOfferReads(first,prior.slice(0,-1),reader.name)).toBe(first)
  expect(statementOfferReads(reads,events,reader.name)).toBe(reads)
 }
})
