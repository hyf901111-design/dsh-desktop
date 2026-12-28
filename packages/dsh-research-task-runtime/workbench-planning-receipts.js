import { createHash } from 'node:crypto'
import {isDeepStrictEqual} from 'node:util'
import {expandBusinessEvidence} from './component-source-projection.js'

// The native registry advertises these bundled skills under their wire
// names. Reading a guide contributes no observations, even on a retry.
function bundledNames(slug){
 return new Set([slug,'ework-skill-'+createHash('sha256').update('builtin:'+slug).digest('hex').slice(0,16)])
}
const publicGuide=bundledNames('ework-free-data-sources')
const quoteGuides=new Set([...publicGuide,...bundledNames('ework-finance-analysis')])
const guide=(args,names)=>names.has(args?.name)&&isDeepStrictEqual(args,{name:args.name})
const components=bundledNames('ework-workbench-components')
export const quoteGuide=args=>guide(args,quoteGuides)
export const publicDataGuide=args=>guide(args,publicGuide)
export const componentGuide=args=>guide(args,components)

// Repeated reads have separate call IDs even when the source store
// retains only the newest response. Match each original turn/step first.
export function planningReceipt(call,events){
 const {callId,step,turn}=call.data
 if(!callId||!Array.isArray(events)||!events.includes(call))return
 const hits=events.filter(e=>e.type==='tool/result'&&e.data?.message?.source?.callId===callId)
 if(hits.length!==1||hits[0].data.step!==step||hits[0].data.turn!==turn||hits[0].data.error||
    events.indexOf(hits[0])<=events.indexOf(call))return
 const original=hits[0].data.message
 if(original.role!=='user'||original.source?.kind!=='tool'||!original.id||original.content?.length!==1)return
 const result=original.content[0]
 if(result?.type!=='tool-result'||result.toolCallId!==callId||result.isError!==false||result.error||
    result.content?.length!==1||result.content[0]?.type!=='text')return
 try{
  const source=expandBusinessEvidence(JSON.parse(result.content[0].text))
  return {original,source}
 }catch{return}
}

// Projection is confined to the outbound planning request. Preserve
// durable evidence, tool identities and the actual user's original words.
// Any missing, ambiguous or changed receipt restores the entire request.
export function projectPlanningResults(request,calls,events,messageId,project){
 const {tools}=request
 if(tools?.length!==1||tools[0].name!=='research_workbench_create')return request
 return projectReceipts(request,calls,events,messageId,project)
}

// Only a verified identity (and the calendar for fund bars) can
// precede these narrow read steps. Check the advertised API as well
// as every current-turn message before reducing the outbound context.
function scopedRead(api){
 return (request,calls,events,messageId,reader,project)=>{
  const tool=request.tools?.find(t=>t.name===reader)
  if(!tool||!isDeepStrictEqual(tool.parameters?.properties?.api_name?.enum,[api]))return request
  return projectReceipts(request,calls,events,messageId,project)
 }
}
export const projectDailyReadResults=scopedRead('fund_daily')
export const projectIncomeReadResults=scopedRead('income')

function projectReceipts(request,calls,events,messageId,project){
 const {messages}=request
 if(!messageId||!Array.isArray(messages)||!calls.length||!Array.isArray(events))return request
 const start=messages.findLastIndex(m=>m.role==='user'&&m.source?.kind==='user')
 if(start<0||messages[start].id!==messageId)return request
 const next=messages.slice(),seen=new Set()
 for(const call of calls){
  const {callId}=call.data
  if(seen.has(callId))return request
  seen.add(callId)
  const receipt=planningReceipt(call,events)
  if(!receipt)return request
  const {original,source}=receipt
  const indexes=messages.flatMap((m,i)=>m.source?.callId===callId?[i]:[])
  if(indexes.length!==1||indexes[0]<=start)return request
  const i=indexes[0],m=messages[i]
  if(m.role!=='user'||m.source?.kind!=='tool'||!m.id||m.id!==original.id||
     m.content?.length!==1||!isDeepStrictEqual(m.content,original.content))return request
  const result=m.content[0]
  try{
   const args=typeof call.data.arguments==='string'?JSON.parse(call.data.arguments):call.data.arguments
   const summary=project(args,source,call)
   if(!summary)return request
   next[i]={...m,content:[{...result,content:[{type:'text',text:JSON.stringify(summary)}]}]}
  }catch{return request}
 }
 return {...request,messages:next}
}

// Only project an already bound, complete live comparison. Keep the
// quote records in the original tool result for every calculation and
// refresh. Copying prices into the next model call invites transcription.
export function quoteReceiptSummary(args,source,view,paired=false){
 if(args?.operation!=='query'||args.source!=='tencent-quotes'||source?.sourceId!==args.source||
    source.quality!=='source-response'||!source.dataTime||source.missingSymbols?.length||
    !Array.isArray(source.records)||!source.records.length||view?.profile!=='equity-prices'||
    !(view.intervalMinutes>0)||view.requests?.length!==1||view.requests[0]?.source!==args.source)return
 const symbols=source.records.map(r=>r?.symbol)
 if(new Set(symbols).size!==symbols.length||symbols.some(s=>!/^(?:sz|sh)\d{6}$/u.test(s))||
    !isDeepStrictEqual(symbols,JSON.parse(args.parameters_json).symbols)||
    !isDeepStrictEqual(symbols,JSON.parse(view.requests[0].parameters_json).symbols))return
 return {workbench:{binding:'equity-prices',symbols,verified:symbols.length,dataTime:source.dataTime,
  note:paired?'报价与时点已核验。行情和年报均由宿主从原始回执生成，创建时只提交给定的两项绑定和标题。':
   '已完成全部证券的取数和身份核验，原始报价保留在工作台。下一步调用 research_workbench_create 提交对应绑定，不需抄录价格或手算排名。'}}
}

export function projectPriceResults(request,offer,reads,events,messageId){
 const view=offer?.views?.[0]
 if(offer?.suggestion?.complete!==true||offer.views.length!==1||view?.id!=='equity-prices'||
    !Array.isArray(reads)||!reads.length||reads.length>8)return request
 // A successful directory lookup can precede the only price read. Keep
 // every catalogue entry on the wire and reject unrelated operations.
 const calls=[]
 for(const read of reads){
  if(read.type!=='tool/call')return request
  try{
   const input=read.data.arguments,args=typeof input==='string'?JSON.parse(input):input
   if(!calls.length&&read.data.name==='skill'&&quoteGuide(args))continue
   if(read.data.name!=='public_data_query')return request
   if(args.operation==='catalog'&&!calls.length)continue
   if(args.operation!=='query'||args.source!=='tencent-quotes')return request
   calls.push(read)
  }catch{return request}
 }
 if(calls.length!==1)return request
 return projectPlanningResults(request,calls,events,messageId,(args,response)=>
   quoteReceiptSummary(args,response,view.publicData))
}
