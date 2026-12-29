import * as clockInfo from '../../packages/dsh-research-task-runtime/workbench-daily-check.js'
const {readDailyCheck,componentCheckSchedule}=clockInfo
export {componentCheckSchedule}
import * as sourceInfo from './component-source-info.mjs'
const {componentSourceDefinitions:sourceDefinitions,componentSourceCss:sourceCss,componentRecordedProvenance,componentSavedSourceModel,componentLinkedDatasetProvenance,mountedComponentSources}=sourceInfo
import * as workbenchRefresh from '../../packages/dsh-research-task-runtime/workbench-refresh.js'
import * as composition from '../../packages/dsh-research-task-runtime/workbench-composition.js'
const {cleanComposition}=composition
const {createWorkbenchRefreshSurface,isWorkbenchViewState,workbenchContentRevision,workbenchTemplateIdentity,workbenchRefreshCss}=workbenchRefresh
export function componentDataSourceNames(binding){
 const names=Array.isArray(binding?.sourceNames)?binding.sourceNames:Array.isArray(binding?.requests)?binding.requests.map(request=>request.sourceName):[]
 const sources=[...new Set(names.filter(name=>typeof name==='string'&&name.trim()).map(name=>name.trim()))]
 const selected=binding?.sources?.find(source=>source.id===binding.sourceId)?.name
 return sources.length?sources:typeof selected==='string'&&selected.trim()?[selected.trim()]:[]
}
// Provenance belongs to the saved component, independently of its refresh job.
// Only read inert metadata; never execute generated HTML or infer a provider.
// Issuance and the grid's valid hours are distinct. Read only the
// supported hourly projection, never a date in the title or free text.
export function componentForecastWindow(data){
 const axis=data?.exploration,rows=data?.rows
 if(axis?.clock!==0||!['北京时间','UTC'].includes(axis.zone)||!Array.isArray(axis.published)||
    !axis.published.length||!Array.isArray(axis.labels)||axis.labels.length!==axis.published.length||
    !Array.isArray(rows)||rows.length<2||rows.length>100||
    data.columns?.[0]!=='预报有效时间（'+axis.zone+'）')return
 const start=rows[0]?.[0],end=rows.at(-1)?.[0]
 const stamp=t=>typeof t==='string'&&/^\d{4}-\d\d-\d\d \d\d:00$/u.test(t)?Date.parse(t.replace(' ','T')+':00Z'):NaN
 const first=stamp(start)
 if(!Number.isFinite(first)||!rows.every((row,i)=>stamp(row?.[0])===first+i*3600000))return
 return {start,end,zone:axis.zone}
}
export function componentSavedProvenance(node){
 const data=componentSavedSourceModel(node?.containerSpec||{},512000)
 const dataset=componentLinkedDatasetProvenance(data)
 const label=value=>typeof value==='string'?value.trim():value&&typeof value==='object'?label(value.label||value.name||value.title||value.provider):''
 const names=[...(Array.isArray(data.sources)?data.sources:[]),data.source].map(label).filter(Boolean)
 if(!names.length&&dataset.source)names.push(label(dataset.source))
 const recorded=typeof data.note==='string'?data.note.match(/(?:^|\n)\s*(?:数据)?来源(?:[：:]\s*|[ \t]+)([^，。；\n·]+)/)?.[1]?.trim():''
 if(!names.length&&recorded)names.push(recorded)
 if(!names.length&&['news','reports'].includes(data.type)&&Array.isArray(data.items)){
  for(const item of data.items){
   const name=label(item.source)
   if(name)names.push(name)
   else{try{const url=new URL(item.url);if(['http:','https:'].includes(url.protocol))names.push(url.hostname)}catch{}}
  }
 }
 // Recovery HTML may have no template model. Its host-recorded sources still
 // identify the actual provenance; a missing refresh job is not missing data.
 if(!names.length)for(const row of [...(Array.isArray(node?.generationSources)?node.generationSources:[]),...componentRecordedProvenance(node)]){
  let name=label(row)
  if(!name){try{const url=new URL(row?.url);if(['http:','https:'].includes(url.protocol)&&!url.username&&!url.password)name=url.hostname}catch{}}
  if(name)names.push(name)
 }
 const forecast=componentForecastWindow(data)
 return {names:[...new Set(names)],...(forecast&&{forecast}),asOf:typeof data.asOf==='string'?data.asOf:typeof dataset.asOf==='string'?dataset.asOf:'',range:typeof data.range==='string'?data.range:''}
}
export function componentSourceLabel(name){
 const label=name.split(/\s+\/\s+/)[0].replace(/\s+MCP$/i,'').trim()
 // Only abbreviate an explicitly named provider; keep full provenance in the
 // tooltip and saved model, rather than exposing endpoint names in the footer.
 return /^tushare(?:\b|_)/i.test(label)?'Tushare':label
}
export function componentSnapshotDate(saved){
 // A provider revision date can be years later than the observation window.
 // Use the covered years for an annual archive, never the publication date.
 const years=/^((?:19|20)\d{2})\s*[–—至~]\s*((?:19|20)\d{2})\s*·\s*历史快照/u.exec(saved.asOf)
 if(years&&years[1]<=years[2])return '数据 '+years[1]+'–'+years[2]
 const dates=text=>[...text.matchAll(/\b(20\d{2})-?(\d{2})-?(\d{2})\b/g)].filter(m=>{
  const iso=m[1]+'-'+m[2]+'-'+m[3],date=new Date(iso+'T00:00:00Z')
  return Number.isFinite(date.getTime())&&date.toISOString().startsWith(iso)&&!/(?:获取|刷新|检索|来源更新|保存|生成)[^·；。\n]*$/.test(text.slice(0,m.index))
 }).map(m=>m[1]+'-'+m[2]+'-'+m[3])
 const range=dates(saved.range),asOf=dates(saved.asOf)
 // Some saved templates store the entire period in asOf rather than range.
 // Only carry the second date when an explicit range separator connects it;
 // a later received/generated date must not become the period end.
 const explicitPeriod=saved.asOf.match(/\b20\d{2}-?\d{2}-?\d{2}\s*(?:至|到|[~～–—-])\s*20\d{2}-?\d{2}-?\d{2}\b/)
 const period=explicitPeriod?dates(explicitPeriod[0]):[]
 const values=range.length?range:period.length===2&&period[0]===asOf[0]?period:asOf.slice(0,1)
 return values.length?'数据 '+(values.length>1&&values[0]!==values[1]?values[0]+' 至 '+values[1]:values[0]):''
}
// One canvas subscription; publishing status never updates the canvas model or
// replaces an iframe. Only the affected footer subscribes to its own snapshot.
export function componentCheckLabel(check){
 const zone=check.zone==='UTC'?'UTC':check.zone==='Asia/Shanghai'?'北京时间':'本机时间'
 return '每天'+' '+check.time+' · '+zone
}

export function createComponentDataStatusStore(){
 const sessions=new Map(),listeners=new Map(),nativeRows=new Map(),summaries=new Map(),sessionListeners=new Map()
 const empty=Object.freeze({ready:false,observed:false,complete:true,rows:Object.freeze([])})
 // A bounded memory-only projection for conversation feedback. Footers retain
 // their original read/clear behavior; no source payload enters this summary.
 const project=row=>Object.freeze({nodeId:row.nodeId,status:['idle','refreshing','success','unchanged','error'].includes(row.status)?row.status:'unknown',lastRefreshFailed:row.lastRefreshFailed===true,...(row.refreshIssue==='older-forecast'?{refreshIssue:row.refreshIssue}:{}),lastSuccess:typeof row.lastSuccess==='number'&&Number.isFinite(row.lastSuccess)?row.lastSuccess:typeof row.lastSuccess==='string'&&Number.isFinite(Date.parse(row.lastSuccess))?new Date(row.lastSuccess).toISOString():null,...(typeof row.enabled==='boolean'?{enabled:row.enabled}:{}),...(typeof row.viewPaused==='boolean'?{viewPaused:row.viewPaused}:{}),...(Number.isFinite(row.intervalMinutes)&&row.intervalMinutes>=0?{intervalMinutes:row.intervalMinutes}:{}),...componentCheckSchedule(row),...(row.marketClose===true?{marketClose:true}:{}),...(row.native===true?{native:true}:{}),...(row.lastObserved===true?{lastObserved:true}:{})})
 const publishSummary=(sessionId,{ready,observed,complete,checkedThrough,rows})=>{
  const previous=summaries.get(sessionId)??empty,next={ready,observed,...(Number.isSafeInteger(checkedThrough)&&checkedThrough>=0?{checkedThrough}:{}),complete:complete!==false&&rows.length<=512,rows:Object.freeze(rows.slice(0,512).map(project).sort((a,b)=>a.nodeId.localeCompare(b.nodeId)))}
  if(JSON.stringify(previous)===JSON.stringify(next))return
  summaries.delete(sessionId);summaries.set(sessionId,Object.freeze(next))
  while(summaries.size>64){const oldest=summaries.keys().next().value;summaries.delete(oldest);sessionListeners.get(oldest)?.forEach(fn=>fn())}
  sessionListeners.get(sessionId)?.forEach(fn=>fn())
 }
 const summarize=(sessionId,retiredNative)=>{
  const session=sessions.get(sessionId),previous=summaries.get(sessionId)??empty,rows=new Map((session?[...session.rows.values()]:previous.rows).map(row=>[row.nodeId,row]))
  for(const row of previous.rows)if(row.native&&!session?.rows.has(row.nodeId))rows.set(row.nodeId,row)
  if(retiredNative&&!session?.rows.has(retiredNative.nodeId))rows.set(retiredNative.nodeId,{...retiredNative,lastObserved:true})
  for(const [k,row]of nativeRows)if(k===key(sessionId,row.nodeId))rows.set(row.nodeId,row)
  publishSummary(sessionId,{ready:session?.ready===true,observed:session?.ready===true||previous.observed,complete:session?true:previous.complete,checkedThrough:(session??previous).checkedThrough,rows:[...rows.values()]})
 }
 const bindingKey=(sessionId,surface='research')=>surface==='research'?sessionId:JSON.stringify([sessionId,surface])
 const validSurface=surface=>['research','notes','conversation'].includes(surface)
 const key=(sessionId,nodeId,surface='research')=>JSON.stringify([sessionId,nodeId,surface])
 const notify=(sessionId,nodeId,surface='research')=>listeners.get(key(sessionId,nodeId,surface))?.forEach(fn=>fn())
 const lastFailed=(row,old)=>{
  if(['success','unchanged'].includes(row.status))return false
  if(row.status==='error'||row.failures>0)return true
  // A new binding on the same node resets the failure counter, but is
  // still waiting for its first refresh. Keep old clients and in-flight
  // retries conservative when there is no such receipt.
  if(row.failures===0&&!row.error&&['idle','paused'].includes(row.status))return false
  return Boolean(old?.lastRefreshFailed)
 }
 return {
  snapshotSession:sessionId=>summaries.get(sessionId)??empty,
  subscribeSession(sessionId,fn){if(!sessionListeners.has(sessionId))sessionListeners.set(sessionId,new Set());sessionListeners.get(sessionId).add(fn);return()=>{const set=sessionListeners.get(sessionId);set?.delete(fn);if(!set?.size)sessionListeners.delete(sessionId)}},
  read:(sessionId,nodeId,surface='research')=>validSurface(surface)?nativeRows.get(key(sessionId,nodeId,surface))||sessions.get(bindingKey(sessionId,surface))?.rows.get(nodeId)||null:null,
  // Builtin widgets own their live source/scheduler. Host binding polls must
  // not erase those outcomes, and unmounting a widget releases its own row.
  publishNative(sessionId,nodeId,row,surface='research'){if(!validSurface(surface))return;const k=key(sessionId,nodeId,surface),old=nativeRows.get(k),next={...row,nodeId,native:true,lastRefreshFailed:lastFailed(row,old)};if(JSON.stringify(old)!==JSON.stringify(next)){nativeRows.set(k,next);notify(sessionId,nodeId,surface);if(surface==='research')summarize(sessionId)}},
  clearNative(sessionId,nodeId,surface='research'){if(!validSurface(surface))return;const k=key(sessionId,nodeId,surface),old=nativeRows.get(k);if(nativeRows.delete(k)){notify(sessionId,nodeId,surface);if(surface==='research')summarize(sessionId,old)}},
  subscribe(sessionId,nodeId,fn,surface='research'){if(!validSurface(surface))return()=>{};const k=key(sessionId,nodeId,surface);if(!listeners.has(k))listeners.set(k,new Set());listeners.get(k).add(fn);return()=>{const set=listeners.get(k);set?.delete(fn);if(!set?.size)listeners.delete(k)}},
  suspend(sessionId,surface='research'){if(!validSurface(surface))return;const session=sessions.get(bindingKey(sessionId,surface));if(session)session.ready=false;if(surface==='research')summarize(sessionId)},
  publish(sessionId,rows,surface='research',checkedThrough){
   if(!validSurface(surface))return
   const id=bindingKey(sessionId,surface),previous=sessions.get(id)||{rows:new Map(),ready:false},next=new Map()
   for(const row of rows){
    const old=previous.rows.get(row.nodeId)
    const advanced=Number.isInteger(row.successSequence)?row.successSequence>(old?.successSequence||0):row.lastSuccess>old?.lastSuccess
    const priorForecast=row.status==='error'&&(row.refreshIssue==='older-forecast'||row.error==='本次发布或有效时刻较早，已保留较新的预报。')
    const snapshot={successSequence:row.successSequence||0,nodeId:row.nodeId,status:row.status,...(priorForecast?{refreshIssue:'older-forecast'}:{}),lastRefreshFailed:lastFailed(row,old),lastSuccess:row.lastSuccess||null,dataAsOf:row.dataAsOf||'',enabled:row.enabled,viewPaused:row.viewPaused,intervalMinutes:row.intervalMinutes,...componentCheckSchedule(row),...(row.marketClose===true||row.mapping?.observedWorkbench?.kind==='fund-close'?{marketClose:true}:{}),sourceNames:componentDataSourceNames(row),
     refreshSequence:(old?.refreshSequence||0)+(previous.ready&&old&&advanced&&row.status==='success'?1:0),
     completionSequence:(old?.completionSequence||0)+(previous.ready&&old&&advanced&&['success','unchanged'].includes(row.status)?1:0)}
    next.set(row.nodeId,JSON.stringify(old)===JSON.stringify(snapshot)?old:snapshot)
   }
   sessions.set(id,{rows:next,ready:true,checkedThrough:checkedThrough??previous.checkedThrough});if(surface==='research')summarize(sessionId)
   for(const nodeId of new Set([...previous.rows.keys(),...next.keys()]))if(previous.rows.get(nodeId)!==next.get(nodeId))notify(sessionId,nodeId,surface)
  },
  clear(sessionId,surface='research'){if(!validSurface(surface))return;const id=bindingKey(sessionId,surface),previous=sessions.get(id);sessions.delete(id);previous?.rows.forEach((_,nodeId)=>notify(sessionId,nodeId,surface));if(surface==='research')summarize(sessionId)}
 }
}

export function createComponentDataStatusMonitor({sessionId,bridge,store,isVisible,isMounted,deliveredThrough}){
 // A list read can begin while a card is still generating. Its absence
 // is meaningful only for deliveries already visible when that read began.
 // Use the actual last delivery, never a clock tick on every poll.
 const through=()=>deliveredThrough?.()
 let listedThrough=deliveredThrough?0:undefined
 // A missing node can leave an enabled source in backoff even after its
 // canvas is restored. Retry that specific failure once per mounted revision.
 const resumed=new Map()
 const resumeMissing=rows=>{
  if(!isMounted||!Array.isArray(rows))return
  for(const row of rows){
   if(row?.enabled!==true||row.viewPaused||row.marketClose||row.mapping?.observedWorkbench?.kind==='fund-close'||row.status!=='error'||row.error!=='组件不存在，请重新查看。'||
     !(row.intervalMinutes>0)||!Number.isSafeInteger(row.revision)||row.revision<1||
     resumed.get(row.nodeId)===row.revision||!isMounted(row.nodeId))continue
   resumed.set(row.nodeId,row.revision)
   void Promise.resolve(bridge.request(sessionId,{action:'refresh',nodeId:row.nodeId,revision:row.revision})).catch(()=>{})
   break
  }
 }
 let disposed=false,pending=false,epoch=0,wasVisible=false,pushRevision=0
 const unsubscribe=bridge.subscribe?.(event=>{if(!disposed&&event?.sessionId===sessionId&&Array.isArray(event.rows)&&isVisible()){pushRevision++;store.publish(sessionId,event.rows,'research',listedThrough)}})
 const refresh=async()=>{
  if(disposed)return
  const visible=isVisible()
  void Promise.resolve(bridge.setVisible(sessionId,visible)).catch(()=>{})
  if(!visible){if(wasVisible)epoch++;wasVisible=false;store.suspend(sessionId);return}
  wasVisible=true
  if(pending)return
  pending=true;const requestEpoch=epoch,requestRevision=pushRevision,at=through()
  try{
   const rows=await bridge.request(sessionId,{action:'list'})
   if(!disposed&&requestEpoch===epoch&&requestRevision===pushRevision&&isVisible()){
    listedThrough=at
    store.publish(sessionId,rows,'research',listedThrough)
    resumeMissing(rows)
   }
  }catch{
   if(!disposed&&requestEpoch===epoch&&requestRevision===pushRevision)store.suspend(sessionId)
  }finally{
   pending=false
   if(!disposed&&isVisible()&&through()>at)void refresh()
  }
 }
 const timer=setInterval(refresh,5000);void refresh()
 return {refresh,dispose(){disposed=true;epoch++;unsubscribe?.();clearInterval(timer);store.clear(sessionId);void Promise.resolve(bridge.setVisible(sessionId,false)).catch(()=>{})}}
}

export function componentDataStatusView(binding,completion=null,node=null,ready=true){
 const saved=componentSavedProvenance(node),boundNames=componentDataSourceNames(binding),sourceNames=boundNames.length?boundNames:saved.names,source=[...new Set(sourceNames.map(componentSourceLabel))].join(' / ')||'来源未标注'
 const valid=binding?.lastSuccess&&Number.isFinite(new Date(binding.lastSuccess).getTime())
 const snapshot=componentSnapshotDate(saved)
 // Show the card's already delivered observation until a separate successful
 // refresh occurs. A timestamp in saved HTML is not a refresh receipt.
 const initial=binding?.enabled&&binding.intervalMinutes>0&&saved.names.length>0
 const forecast=saved.forecast
 const hours=forecast?'预报时刻（'+forecast.zone+'） '+forecast.start+' 至 '+forecast.end:''
 const short=t=>t.slice(5,10)+' '+t.slice(11,13)+'时'
 const priorForecast=binding?.status==='error'&&binding.refreshIssue==='older-forecast'
 const retained=forecast&&(!valid||binding?.status==='error')
 const time=retained?'预报 '+short(forecast.start)+'–'+short(forecast.end)+(forecast.zone==='UTC'?' UTC':' 北京时间'):valid?'刷新 '+new Date(binding.lastSuccess).toLocaleTimeString('zh-CN',{hour12:false}):binding?
  initial&&snapshot?snapshot:initial&&/^(?:检索于|获取) \d{4}-\d\d-\d\d/u.test(saved.asOf)?'首次取数':'尚未刷新':snapshot
 const minutes=binding?.intervalMinutes
 const {dailyCheck,marketHours}=componentCheckSchedule(binding)
 const close=minutes===1440&&(binding?.marketClose===true||binding?.mapping?.observedWorkbench?.kind==='fund-close')
 const clock=minutes===1440&&dailyCheck?componentCheckLabel(dailyCheck):''
 const windowLabel=minutes>0&&marketHours?'交易时段'+' · '+(minutes===1?'每分钟':'每 '+minutes+' 分钟'):''
 const frequency=clock||windowLabel||(close?'交易日盘后':minutes===1440?'每天':minutes===60?'每小时':minutes===1?'每分钟':minutes>0&&minutes%60===0?'每 '+minutes/60+' 小时':minutes>0?'每 '+minutes+' 分钟':'仅手动')
 const phase=binding?.status==='refreshing'?'refreshing':binding?.status==='error'?'error':completion===binding?.status&&['success','unchanged'].includes(completion)?completion:null
 const detail=!binding?(ready?'静态快照':'刷新状态待确认'):phase==='refreshing'?'正在更新数据…':priorForecast?'预报较早 · 保留原版':phase==='error'?'更新失败 · 保留上次数据':phase==='success'?'已更新':phase==='unchanged'?'已检查 · 数据无变化':binding.viewPaused?'离开看板已暂停':!binding.enabled&&binding.intervalMinutes>0?'已暂停':frequency
 const asOf=binding?.dataAsOf||saved.asOf
 return {time,detail,source,phase,...(priorForecast&&{priorForecast}),...(hours&&{hours,forecast}),...(retained&&{forecastEnd:'至 '+short(forecast.end)}),title:'数据来源：'+(sourceNames.length?sourceNames.join('；'):'来源未标注')+(valid?'\n上次成功取数：'+new Date(binding.lastSuccess).toLocaleString('zh-CN'):binding?'\n尚无成功刷新记录':'\n'+detail)+(clock&&binding.enabled?'\n'+clock:'')+(windowLabel&&binding.enabled?'\n'+windowLabel+' · '+'北京时间':'')+(close&&binding.enabled?'\n交易日盘后检查，17:05（北京时间）':'')+(asOf?'\n数据时点：'+asOf:'')+(hours?'\n'+hours:'')+(saved.range?'\n统计区间：'+saved.range:'')+'\n点击设置数据源与刷新频率'}
}

// Personal technical annotations survive a card unmount. Persist only its
// semantic chart key; ordinary form values and source data stay out of this cache.
export function personalChartViewState(state){
 if(!isWorkbenchViewState(state))return null
 const row=state.values.find(row=>row[0]==='chart-view-key:technical-controls')
 return row?{values:[row],controls:[],scroll:[]}:null
}
// A personal board may keep an explicit layout across unmounts. Persist
// layout instructions only. Read the current subjects, dates, observations,
// controls and default metric from the next document, never from this cache.
function personalLayout(state){
 const key='chart-view-key:composition-v1'
 const rows=state.values.filter(row=>row[0]===key)
 if(rows.length!==1)return
 try{
  const s=JSON.parse(rows[0][1])
  if(s?.v!==1||s.layoutOnly!==true&&(typeof s.o!=='boolean'||!['m','s','t'].every(k=>typeof s[k]==='string')))return
  const prefs={v:1,layoutOnly:true}
  if(s.r!==undefined){
   prefs.r=cleanComposition(s.r)
   if(!prefs.r)return
  }
  if(s.ratio!==undefined){
   if(typeof s.ratio!=='string'||!s.ratio.startsWith('ratio: ')||cleanComposition([s.ratio])?.[0]!==s.ratio||s.ratio.includes('|'))return
   prefs.ratio=s.ratio
  }
  if(s.cover!==undefined){
   if(typeof s.cover!=='string'||!/^>?\d{1,3}%?$/u.test(s.cover)||!cleanComposition(['share: '+s.cover]))return
   prefs.cover=s.cover
  }
  // An ordinary interaction must not start saving every cursor movement.
  // Reset is different from a missing or invalid view message.
  if(!prefs.r&&!prefs.ratio&&!prefs.cover)return null
  return {values:[[key,JSON.stringify(prefs)]],controls:[],scroll:[]}
 }catch{return}
}
export function mergePersonalLayout(ready,saved){
 const key='chart-view-key:composition-v1'
 if(saved.values.length!==1||saved.values[0][0]!==key)return saved
 try{
  const s=JSON.parse(saved.values[0][1])
  if(s?.layoutOnly!==true)return saved
  const clean=personalLayout(saved)
  if(!clean)return ready
  const {r,ratio,cover}=JSON.parse(clean.values[0][1])
  const values=ready.values.map(row=>{
   if(row[0]!==key)return row
   const current=JSON.parse(row[1])
   if(current?.v!==1)return row
   return [key,JSON.stringify({...current,o:false,r,ratio,cover})]
  })
  const next={...ready,values}
  if(isWorkbenchViewState(next))return next
 }catch{}
 return ready
}
function ownsPersonalLayout(html){
 return /^template:(?:market\.table|table|chart\.[a-zA-Z0-9._-]+):/u.test(workbenchTemplateIdentity(html))
}
export function readPersonalChartView(node){
 const html=node?.containerSpec?.html,saved=node?.config?.personalChartView
 if(!saved||typeof html!=='string'||saved.revision!==workbenchContentRevision(html)||!isWorkbenchViewState(saved.state))return null
 if(workbenchTemplateIdentity(html).startsWith('template:market.charting:'))return personalChartViewState(saved.state)
 if(!ownsPersonalLayout(html))return null
 const next=personalLayout(saved.state)
 return next&&JSON.stringify(next)===JSON.stringify(saved.state)?next:null
}
export function createPersonalChartViewSink({read,write,canWrite}){
 return (nodeId,revision,state)=>{
  if(!canWrite()||!isWorkbenchViewState(state))return false
  const node=read().find(n=>n.id===nodeId),html=node?.containerSpec?.html
  if(typeof html!=='string')return false
  const technical=state.values.some(row=>row[0]==='chart-view-key:technical-controls')
  const next=technical?personalChartViewState(state):personalLayout(state)
  if(next===undefined||!next&&!node.config?.personalChartView)return false
  const previous=node.config?.personalChartView
  const saved=next?{revision,state:next}:null
  if(revision!==workbenchContentRevision(html))return false
  if(technical?!workbenchTemplateIdentity(html).startsWith('template:market.charting:'):!ownsPersonalLayout(html))return false
  if(!next){
   if(technical)return false
   const config={...node.config}
   delete config.personalChartView
   return write(nodeId,config)!==false
  }
  if(JSON.stringify(previous)===JSON.stringify(saved))return true
  return write(nodeId,{...node.config,personalChartView:saved})!==false
 }
}

export function createComponentRefreshFeedback(card,{initialState=null,onState=()=>{}}={}){
 const body=card.querySelector('[data-research-preview-body]'),frame=body?.querySelector('iframe'),win=card.ownerDocument.defaultView
 if(!body)return {update(){},dispose(){}}
 let view=isWorkbenchViewState(initialState)?initialState:null,baseline=null,sequence=0,initialized=false,animate=false,disposed=false,timer=0,loadingTimer=0,revision=null,readyRevision=null,identity=null,awaitRevision=null,refreshOrigin=null,previousStatus=null
 const surface=frame?null:createWorkbenchRefreshSurface(body,state=>{view=state})
 const chartKey=key=>key.startsWith('chart-view:')||key.startsWith('chart-view-key:')
 const retainCharts=(state,saved)=>({...state,values:[...state.values.filter(row=>!chartKey(row[0])),...(saved?.values||state.values).filter(row=>chartKey(row[0]))]})
 if(surface)view=surface.snapshot()
 const send=()=>{
  if(disposed||!view||frame&&animate&&revision===awaitRevision)return
  const state={...view,values:[...(baseline||view.values).filter(row=>!chartKey(row[0])),...view.values.filter(row=>chartKey(row[0]))]}
  if(frame){if(readyRevision===revision)frame.contentWindow?.postMessage({type:'sherlock-workbench-restore',state,animate,revision},'*')}
  else surface.apply(state,animate)
 }
 const receive=event=>{
  const data=event.data
  // Journal rollback owns the next document's controls. The refresh cache must
  // not restore the just-undone or rejected edit over that authoritative replay.
  if(event.source===frame?.contentWindow&&data?.type==='sherlock-interaction-reload'&&Object.keys(data).length===1){
   clearTimeout(timer);timer=0;view=null;baseline=null;readyRevision=null;animate=false;awaitRevision=null;return
  }
  if(event.source!==frame?.contentWindow||!['sherlock-workbench-ready','sherlock-workbench-view'].includes(data?.type)||Object.keys(data).length!==3||data.revision!==revision||!isWorkbenchViewState(data.state))return
  if(data.type==='sherlock-workbench-ready'){
   clearTimeout(timer);timer=0
   readyRevision=data.revision;const saved=view&&mergePersonalLayout(data.state,view);view=data.state
   if(saved)view={...retainCharts(view,saved),controls:saved.controls,scroll:saved.scroll}
   if(!baseline)baseline=data.state.values
   // A fresh document already has these defaults. Sending them back can arrive
   // after journal replay and overwrite its restored selection.
   if(saved||animate)send()
   if(animate&&revision!==awaitRevision&&saved&&personalLayout(saved))onState(view,revision)
  }else{
   view=data.state
   onState(view,revision)
   if(animate&&revision!==awaitRevision){baseline=data.state.values;animate=false;awaitRevision=null}
  }
 }
 win.addEventListener('message',receive)
 return {update(binding,html='',templateIdentity=workbenchTemplateIdentity(html)){
  const next=binding?.refreshSequence||0,nextRevision=workbenchContentRevision(html)
  const previousRevision=revision,refreshing=animate||binding?.status==='refreshing'||binding?.status==='success'&&next>sequence
  if(binding?.status==='refreshing'&&previousStatus!=='refreshing')refreshOrigin=previousRevision||nextRevision
  previousStatus=binding?.status
  if(revision!==null&&(identity!==templateIdentity||revision!==nextRevision&&!refreshing)){
   clearTimeout(timer);timer=0;view=surface?.snapshot()||null;baseline=view?.values||null;readyRevision=null;animate=false;awaitRevision=null;refreshOrigin=null;initialized=false
  }
  identity=templateIdentity;revision=nextRevision
  clearTimeout(loadingTimer)
  card.toggleAttribute('data-component-refreshing',binding?.status==='refreshing')
  if(binding?.status==='refreshing')body.setAttribute('aria-busy','true');else body.removeAttribute('aria-busy')
  if(binding?.status==='refreshing')loadingTimer=setTimeout(()=>{card.setAttribute('data-component-updating','')},300)
  else card.removeAttribute('data-component-updating')
  if(!binding)return
  if(!initialized){initialized=true;sequence=next;baseline=view?.values||null;return}
  if(next>sequence&&binding.status==='success'){
   sequence=next;animate=true;awaitRevision=frame?(refreshOrigin||previousRevision):null;refreshOrigin=null
   clearTimeout(timer);timer=setTimeout(()=>{if(surface){const current=surface.snapshot();view={...retainCharts(current,view),controls:view?.controls||current.controls,scroll:view?.scroll||current.scroll}}send();if(surface){baseline=surface.snapshot().values;animate=false}},100)
  }else if(binding.status==='unchanged'){if(surface)view=surface.snapshot();if(view)baseline=view.values}
 },dispose(){disposed=true;clearTimeout(timer);clearTimeout(loadingTimer);win.removeEventListener('message',receive);surface?.dispose();card.removeAttribute('data-component-refreshing');card.removeAttribute('data-component-updating');body.removeAttribute('aria-busy')}}
}

export function componentRssStatusView(node){
 const html=node?.containerSpec?.html;if(typeof html!=='string')return null
 const source=html.match(/<script id="sherlock-template-data" type="application\/json">([^<]*)<\/script>/)?.[1];if(!source)return null
 let model;try{model=JSON.parse(source)}catch{return null}
 if(model.templateId!=='rss'||!Array.isArray(model.data?.feeds))return null
 const feeds=model.data.feeds,times=feeds.map(f=>f.fetchedAt).filter(t=>typeof t==='string'&&Number.isFinite(new Date(t).getTime())).sort((a,b)=>new Date(b)-new Date(a)),lastSuccess=times[0]||null,failed=feeds.some(f=>f.error)
 return {source:[...new Set(feeds.map(f=>f.title||f.url).filter(Boolean))].join(' / ')||'来源未标注',lastSuccess,refreshable:feeds.some(feed=>typeof feed.url==='string'&&feed.url.trim()),time:lastSuccess?'读取 '+new Date(lastSuccess).toLocaleTimeString('zh-CN',{hour12:false}):'尚未读取',detail:!feeds.length?'尚未添加订阅':failed?'读取失败 · 保留上次条目':lastSuccess?'订阅 · 仅手动':'尚未读取订阅源',phase:failed?'error':null,title:feeds.map(f=>(f.title||f.url)+'：'+(f.error||'抓取 '+(f.fetchedAt||'尚未读取'))).join('\n')}
}

export function ComponentDataStatusBar({sessionId,node,workbench=false}){
 const binding=react.useSyncExternalStore(react.useCallback(fn=>componentDataStatusStore.subscribe(sessionId,node.id,fn),[sessionId,node.id]),react.useCallback(()=>componentDataStatusStore.read(sessionId,node.id),[sessionId,node.id]))
 // No row is conclusive only after the visible board has received its list.
 // Subscribe only to this card's readiness, including when the first
 // post-delivery list and the preceding empty list contain identical rows.
 const completedAt=node.workbenchId?node.generationCompletedAt:undefined
 const ready=react.useSyncExternalStore(react.useCallback(fn=>componentDataStatusStore.subscribeSession(sessionId,fn),[sessionId]),react.useCallback(()=>{
  const state=componentDataStatusStore.snapshotSession(sessionId)
  return state.ready&&(!Number.isSafeInteger(completedAt)||!Number.isSafeInteger(state.checkedThrough)||state.checkedThrough>=completedAt)
 },[sessionId,completedAt]))
 const ref=react.useRef(null),feedback=react.useRef(null)
 const completion=react.useRef({key:null,sequence:0}),[notice,setNotice]=react.useState(null),key=JSON.stringify([sessionId,node.id])
 react.useEffect(()=>{
  const sequence=binding?.completionSequence||0,previous=completion.current
  completion.current={key,sequence}
  // Entering a session starts from its current snapshot. Historical refreshes
  // must not be announced as a new update or flash the existing values.
  if(previous.key!==key||!binding){setNotice(null);return}
  if(!['success','unchanged'].includes(binding.status)){setNotice(null);return}
  if(sequence<=previous.sequence||!['success','unchanged'].includes(binding.status))return
  setNotice({key,status:binding.status})
  const timer=setTimeout(()=>setNotice(null),2400)
  return()=>clearTimeout(timer)
 },[key,binding?.completionSequence,binding?.status])
 const content=node.containerSpec?.html||JSON.stringify(node.containerSpec||{}),identity=node.containerSpec?.type==='html'?workbenchTemplateIdentity(content):node.containerSpec?.type+':'+node.containerSpec?.variant
 react.useLayoutEffect(()=>{const card=ref.current?.closest('[data-research-node-id]');if(workbench&&card){feedback.current=createComponentRefreshFeedback(card,{initialState:readPersonalChartView(node),onState:(state,revision)=>{if(typeof researchPersonalChartViewSinks!=='undefined')researchPersonalChartViewSinks.get(sessionId)?.(node.id,revision,state)}});feedback.current.update(binding,content,identity)}return()=>{feedback.current?.dispose();feedback.current=null}},[sessionId,node.id,workbench,node.containerSpec?.type==='html'])
 react.useLayoutEffect(()=>{feedback.current?.update(binding,content,identity)},[binding,content,identity])
 const rss=componentRssStatusView(node),view=rss||componentDataStatusView(binding,notice?.key===key?notice.status:null,node,ready),shared=sherlockShared(sessionId),plain=Boolean(rss),lastSuccess=rss?rss.lastSuccess:binding?.lastSuccess
 const origin=view.source||'来源未标注',mode=shared?'静态组件':view.detail
 const retained=!shared&&view.priorForecast
 const label=origin+' · '+(retained?'更新失败，':'')+mode
 // Keep the full date and status available for assistive technology and
 // hover even where the narrow row needs shorter labels.
 const sourceNames=origin.split(' / ').map(value=>value.trim().match(/^(?:ScienceDirect\b|GitHub\b|Tushare\b|欧洲央行|美国财政部|世界银行|腾讯财经)/iu)?.[0]||value)
 const vendor=[...new Set(sourceNames)].join(' / ')
 const until=view.time?.match(/ 至 (\d{4}-\d\d-\d\d)$/u)?.[1]
 const day=view.time?.replace(/^数据 /u,'').replace(/^(\d{4}-)(\d\d-\d\d) 至 \1/u,'$1$2–').replace(' 至 ','–')
 const brief=retained?'预报较早':view.phase==='error'?'更新失败':view.phase==='refreshing'?'更新中':view.phase==='unchanged'?'无变化':
  mode==='刷新状态待确认'?'待确认':mode==='离开看板已暂停'?'已暂停':mode
 const span=(name,text)=>react_jsx_runtime.jsx('span',{className:name,children:text})
 const savedInfo=react.useMemo(()=>getComponentSourceInfo(node),[node.containerSpec,node.generationSources])
 const sourceInfo=react.useMemo(()=>({
  ...savedInfo,asOf:savedInfo.asOf||binding?.dataAsOf||'',
  records:savedInfo.records.length?savedInfo.records:(binding?.sourceNames||[]).map(label=>({label,url:'',path:'',filename:'',text:''})),
  ...(view.forecast&&{forecast:view.forecast})
 }),[savedInfo,binding?.sourceNames,binding?.dataAsOf,view.hours])
 const title=node.title||node.containerSpec?.title||'组件'
 react.useLayoutEffect(()=>{
  if(node.containerSpec?.type!=='html'||!sessionId||!node.id)return
  const id='component-source:'+sessionId+':'+node.id
  return mountedComponentSources.publish(id,{key:id,title,info:sourceInfo})
 },[sessionId,node.id,node.containerSpec?.type,title,sourceInfo])
 if(['iframe','youtube'].includes(node.containerSpec?.type))return null;
 const files=sourceInfo.records.filter(row=>row.filename||row.path),sourceLabel=files.length?files.map(row=>row.filename||row.label).join(' / '):label
 return react_jsx_runtime.jsxs('div',{ref,className:'odyssey-data-stamp','data-component-data-status':rss?(rss.phase||'manual'):binding?.status||(ready||shared?'unbound':'pending'),'data-refresh-feedback':shared?undefined:view.phase||undefined,onPointerDown:e=>e.stopPropagation(),onDoubleClick:e=>e.stopPropagation(),children:[
  files.length?react_jsx_runtime.jsx('button',{type:'button',className:'ew-source-file',title:sourceLabel,'aria-label':'查看来源文件：'+sourceLabel,onClick:e=>{e.stopPropagation();openComponentSource(sessionId,node,'files',e.currentTarget,sourceInfo)},children:sourceLabel}):react_jsx_runtime.jsxs('span',{className:'odyssey-data-frequency',role:'status','aria-live':'polite','aria-label':label,title:label,children:[
    react_jsx_runtime.jsx('span',{className:'ew-stamp-origin','data-short':vendor,children:span('ew-stamp-full',origin)}),span('ew-stamp-sep',' · '),
    react_jsx_runtime.jsx('span',{className:'ew-stamp-mode','data-short':brief,children:mode})
  ]}),
  react_jsx_runtime.jsxs('span',{className:'ew-source-actions',children:[
   view.time&&react_jsx_runtime.jsx('time',{'data-short':view.forecastEnd||day,'data-end':until&&(binding||day.length>16)?'截至 '+until:undefined,title:view.forecastEnd?view.hours:[view.time,view.hours].filter(Boolean).join(' · '),'aria-label':view.forecastEnd?view.hours:view.time,dateTime:!view.forecastEnd&&lastSuccess?new Date(lastSuccess).toISOString():undefined,children:view.time}),
   !plain&&!shared&&binding&&react_jsx_runtime.jsxs('button',{type:'button','aria-label':'设置数据源与刷新频率',title:'设置数据源与刷新频率',onClick:e=>{e.stopPropagation();openComponentData(sessionId,node,'settings',e.currentTarget)},children:[span('ew-stamp-long','更新'),'设置']}),
   react_jsx_runtime.jsxs('button',{type:'button','aria-label':'查看来源信息',title:'查看来源信息',onClick:e=>{e.stopPropagation();openComponentSource(sessionId,node,'details',e.currentTarget,sourceInfo)},children:[span('ew-stamp-long','查看'),'来源',span('ew-stamp-long','信息')]})
  ]})
 ]})
}

export const componentDataStatusCss=workbenchRefreshCss+sourceCss+`
[data-research-generated-container]:has(>.odyssey-data-stamp)>[data-research-preview-body]{position:relative;height:calc(100% - 56px);min-height:0}
[data-research-generated-container]>.odyssey-data-stamp{box-sizing:border-box;flex:0 0 24px;height:24px;min-height:24px;display:flex;align-items:center;justify-content:space-between;gap:12px;width:100%;margin:0;padding:0 8px;border:0;border-top:1px solid var(--research-completed-divider,#8883);border-radius:0 0 2px 2px;background:var(--research-completed-surface,var(--odyssey-card));color:var(--research-completed-muted,var(--odyssey-card-muted));font:10px/20px "EWork DIN Pro","Noto Sans SC",system-ui;cursor:pointer;text-align:left}
.odyssey-data-stamp .odyssey-data-frequency{display:flex;align-items:center;gap:5px;overflow:hidden;white-space:nowrap;min-width:0}
.odyssey-data-frequency>span{overflow:hidden;text-overflow:ellipsis}
.odyssey-data-stamp time{flex:none;white-space:nowrap;font-variant-numeric:tabular-nums}
.odyssey-data-stamp:hover:not(:disabled){background:var(--research-completed-inset,#8882);color:var(--research-completed-text,inherit)}
.odyssey-data-stamp:focus-visible{outline:2px solid #258bea;outline-offset:-2px}
.odyssey-data-stamp:disabled{cursor:default}

.odyssey-refresh-indicator{box-sizing:border-box;display:inline-block;position:relative;flex:0 0 10px;width:10px;height:10px;border:1.5px solid currentColor;border-radius:50%}
[data-refresh-feedback=refreshing] .odyssey-refresh-indicator{border-right-color:transparent;animation:ew-grid-spin 850ms linear infinite}
[data-refresh-feedback=success] .odyssey-refresh-indicator::after{content:"";position:absolute;left:1.5px;top:1px;width:4px;height:2.5px;border-left:1px solid currentColor;border-bottom:1px solid currentColor;transform:rotate(-45deg)}
[data-refresh-feedback=unchanged] .odyssey-refresh-indicator::after{content:"";position:absolute;left:2px;top:3px;width:3px;border-top:1px solid currentColor}
[data-refresh-feedback=error] .odyssey-refresh-indicator::after{content:"!";position:absolute;inset:-1px 0 0;text-align:center;font:700 8px/9px system-ui}
.odyssey-data-stamp[data-component-data-status=error] .odyssey-data-frequency{color:var(--research-completed-text,inherit)}
[data-component-refreshing] [data-workbench-refresh]{pointer-events:none}
[data-component-updating]>[data-research-preview-body]::after{content:"";position:absolute;z-index:2;top:0;left:0;width:30%;height:2px;background:#258bea;pointer-events:none;animation:ework-refresh-progress 1300ms ease-in-out infinite}
@keyframes ework-refresh-progress{from{transform:translateX(-100%)}to{transform:translateX(334%)}}
@media(prefers-reduced-motion:reduce){.odyssey-refresh-indicator{animation:none!important}[data-component-updating]>[data-research-preview-body]::after{animation:none;transform:none;width:100%;opacity:.65}}

`

export function componentDataStatusDefinitions(){return sourceDefinitions()+"\n"+[createWorkbenchRefreshSurface,isWorkbenchViewState,workbenchContentRevision,workbenchTemplateIdentity,cleanComposition,personalLayout,mergePersonalLayout,ownsPersonalLayout,personalChartViewState,readPersonalChartView,createPersonalChartViewSink,createComponentRefreshFeedback,componentDataSourceNames,componentForecastWindow,componentSavedProvenance,componentSourceLabel,componentSnapshotDate,readDailyCheck,componentCheckSchedule,componentCheckLabel,createComponentDataStatusStore,createComponentDataStatusMonitor,componentDataStatusView,componentRssStatusView,ComponentDataStatusBar].map(fn=>fn.toString()).join('\n')+'\nconst componentDataStatusStore=createComponentDataStatusStore();\n'}

export function patchComponentDataStatus(source){
 const replace=(a,b)=>{if(source.split(a).length!==2)throw Error('Component status anchor drifted: '+a.slice(0,80));source=source.replace(a,b)}
 if(!source.includes('/* ODYSSEY_COMPONENT_DATA_STAMP */')){
 replace('function ResearchCanvasRichNodeFrame({ node,','function ResearchCanvasRichNodeFrame({ componentDataSessionId, node,')
 replace('"data-research-generated-container": node.kind === "generated-container" ? "" : void 0,','"data-research-generated-container": node.kind === "generated-container" ? "" : void 0,\ncomponentDataSessionId:sessionId,')
 replace('}), !expanded && geometry.resizable ?', `}), /* ODYSSEY_COMPONENT_DATA_STAMP */ node.kind==='generated-container'&&node.containerSpec?(0,react_jsx_runtime.jsx)(ComponentDataStatusBar,{sessionId:componentDataSessionId,node}):null, !expanded && geometry.resizable ?`)
 }
 const marker='/* ODYSSEY_PERSONAL_CHART_VIEW_V1 */'
 // Keep patch markers beside their code. A trailing marker changes the final
 // stylesheet boundary and makes the creation-tools patch append it twice.
 if(source.includes(marker))return source.includes('\n'+marker)?source.replace('\n'+marker,'').replace('const researchPersonalChartViewSinks = new Map();',marker+' const researchPersonalChartViewSinks = new Map();'):source
 replace('const researchSharedStateSinks = new Map();','const researchSharedStateSinks = new Map(); '+marker+' const researchPersonalChartViewSinks = new Map();')
 replace('researchSharedStateSinks.set(sessionId,',`researchPersonalChartViewSinks.set(sessionId,createPersonalChartViewSink({read:()=>snapshot.artifacts,canWrite:()=>!sherlockShared(sessionId)&&collaborationCanWrite(),write:(nodeId,config)=>update({artifacts:snapshot.artifacts.map(n=>n.id===nodeId?{...n,config}:n)},true)}));\n  researchSharedStateSinks.set(sessionId,`)
 replace('...(container && Object.hasOwn({small:1,medium:1,large:1}, value.containerSizePreset)',`...(container && readPersonalChartView(value) ? {config:{...(validResearchInteractionState(value.config?.interactionState)?{interactionState:value.config.interactionState}:{}),...(value.config?.sharedComponentState && JSON.stringify(value.config.sharedComponentState).length<66000?{sharedComponentState:value.config.sharedComponentState}:{}),personalChartView:value.config.personalChartView}} : {}),\n                ...(container && Object.hasOwn({small:1,medium:1,large:1}, value.containerSizePreset)`)
 return source
}
