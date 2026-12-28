import * as panelDelivery from '../../packages/dsh-research-task-runtime/workbench-panel-delivery.js'
import * as groupedQuantity from '../../packages/dsh-research-task-runtime/workbench-grouped-quantity.js'
import * as historical from '../../packages/dsh-research-task-runtime/workbench-world-bank.js'
const {worldBankGapText,worldBankObservedCoverage}=historical
const {annualReportPeriods,groupedQuantityData}=groupedQuantity
const deliveryCountCache=new WeakMap()
const {workbenchDeliveryIntent, workbenchChartTextFallback, workbenchNamedTargets, workbenchNamedTableCoverage, workbenchReadingScopeCount, workbenchReadingScopeRestored} = panelDelivery

// The canvas already owns the accepted generation state for every card,
// including off-screen cards. Publish only identity, state and counts, never contents,
// prompts, tool arguments, errors or private model reasoning.
export function researchWorkbenchRecoveryMode(node) {
 const spec=node?.containerSpec
 if(!spec)return null
 if(node.deliveryStatus==='partial'&&['source-snapshot','readable-content','incomplete-scope','data-missing'].includes(node.recoveryMode)&&!workbenchReadingScopeRestored(spec,node))return node.recoveryMode
 const prompt=node.containerPrompt??''
 const fallback=workbenchChartTextFallback(spec,prompt)
 if(fallback)return fallback
 if(node.workbenchId&&workbenchNamedTableCoverage(spec,prompt)?.issue)return 'incomplete-scope'
 if(spec.type!=='html'||typeof spec.html!=='string')return null
 if(/<body\b[^>]*\sdata-observed-table-recovery(?:[=\s>])/i.test(spec.html))return 'source-snapshot'
 if(/<body\b[^>]*\sdata-readable-content-recovery(?:[=\s>])/i.test(spec.html))return 'readable-content'
 return null
}
// Count only verified source gaps. Partial text, custom HTML and missing
// functionality must remain retryable. Keep only numeric coverage in events.
export function researchSourceCoverage(spec,receipt){
 const issues=receipt?.unmetRequirements
 if(receipt?.deliveryStatus!=='partial'||receipt.recoveryMode!=='incomplete-scope'||
    !Array.isArray(issues)||issues.length!==1||spec?.type!=='html'||typeof spec.html!=='string')return
 const issue=/^按(上线|出版)日期可核实 ([1-9]\d?) \/ ([1-9]\d?) 篇，尚缺 ([1-9]\d?) 篇。已保留对应题录和原文链接。$/u.exec(issues[0])
 if(!issue)return worldBankObservedCoverage(spec,receipt)
 const online=issue[1]==='上线',observed=Number(issue[2]),total=Number(issue[3])
 if(total>40||total-observed!==Number(issue[4]))return
 try{
  const raw=spec.html.match(/<script id="sherlock-template-data" type="application\/json">([^<]+)<\/script>/u)?.[1]
  if(!raw)return
  const d=JSON.parse(raw)?.data
  if(d?.type!=='reports'||!Array.isArray(d.items)||d.items.length!==observed||
     !Array.isArray(d.sources)||d.sources.length!==1)return
  const source=d.sources[0],rss=/^ScienceDirect RSS · (\d{4}-\d{3}[\dX])$/u.exec(source.label)
  if(rss){
   if(!online||source.url!=='https://rss.sciencedirect.com/publication/science/'+rss[1].replace('-','')||
      d.asOf!=='线上发表 · 本批可核实 '+observed+' 篇，不足 '+total+' 篇')return
  }else{
   const issn=/^Crossref · (\d{4}-\d{3}[\dX])$/u.exec(source.label)?.[1]
   const url=new URL(source.url),q=url.searchParams
   if(!issn||url.origin!=='https://api.crossref.org'||url.pathname!=='/works'||!q.get('filter')?.split(',').includes('issn:'+issn)||
      q.get('rows')!==String(total)||q.get('sort')!==(online?'published-online':'published')||q.get('order')!=='desc')return
  }
  const seen=new Set()
  for(const item of d.items){
   if(!item?.title?.trim()||!/^\d{4}(?:-\d\d(?:-\d\d)?)?$/u.test(item.date))return
   const id=item.summary?.split(rss?' · PII ':' · DOI ').at(1)
   if(!id||seen.has(id.toLowerCase()))return
   if(rss){
    if(!/^S[A-Z0-9]{16}$/u.test(id)||!id.startsWith('S'+rss[1].replace('-',''))||
       item.url!=='https://www.sciencedirect.com/science/article/pii/'+id||
       new Date(item.date).toISOString().slice(0,10)!==item.date)return
   }else{
    const url=new URL(item.url)
    if(url.origin!=='https://doi.org'||decodeURIComponent(url.pathname.slice(1))!==id)return
   }
   seen.add(id.toLowerCase())
  }
  return {kind:'articles',observed,total}
 }catch{return}
}

// Only count values in the actual, accepted template. Never infer a result
// from the plan, the assistant's prose, the number of tools, or the title.
// Keep the source, dates, identifiers and cell contents out of global events.
export function researchDeliveryCounts(spec) {
 if(spec?.type!=='html'||typeof spec.html!=='string')return
 if(deliveryCountCache.has(spec))return deliveryCountCache.get(spec)
 // Renderer specs are replaced (including on refresh), never mutated. Avoid
 // parsing large HTML/JSON for every layout or progress event.
 deliveryCountCache.set(spec,undefined)
 const data=groupedQuantityData(spec)
 if(!Array.isArray(data?.sources)||!data.sources.length)return
 const from=host=>data.sources.some(s=>typeof s?.url==='string'&&s.url.startsWith('https://'+host+'/'))
 const save=result=>{deliveryCountCache.set(spec,Object.freeze(result));return result}
 if(data.type==='chart'&&from('www.ecb.europa.eu')&&Array.isArray(data.labels)&&data.labels.length&&
    data.labels.every(d=>typeof d==='string'&&/^\d{4}-\d\d-\d\d$/u.test(d))&&new Set(data.labels).size===data.labels.length&&
    Array.isArray(data.series)&&data.series.length&&data.series.every(s=>Array.isArray(s?.values)&&s.values.length===data.labels.length)){
  const count=data.series.reduce((sum,s)=>sum+s.values.filter(Number.isFinite).length,0)
  if(count)return save({kind:'rates',count,periods:data.labels.length})
 }
 if(data.type!=='market'||data.variant!=='table')return
 const {columns,rows,exploration:e}=data
 if(!Array.isArray(columns)||!columns.every(c=>typeof c==='string')||!Array.isArray(rows)||!rows.length||
    !rows.every(r=>Array.isArray(r)&&r.length===columns.length))return
 const unique=index=>index>=0&&rows.every(r=>typeof r[index]==='string'&&r[index].trim())&&new Set(rows.map(r=>r[index])).size===rows.length
 const count=rows.length
 if(from('tushare.pro')){
  const periods=annualReportPeriods(data)
  if(periods?.size){
   const years=new Set([...periods.values()].flatMap(years=>[...years])).size
   if(years&&periods.size*years===count&&[...periods.values()].every(set=>set.size===years))
    return save({kind:'annual',count,subjects:periods.size,periods:years})
  }
  const nav=columns.flatMap((c,i)=>/^\d{6}\.OF\b.*（元\/份）$/iu.test(c)?[i]:[])
  if(columns[0]==='净值日期'&&nav.length&&unique(0)&&new Set(nav.map(i=>columns[i].slice(0,6))).size===nav.length){
   const values=nav.map(i=>rows.filter(r=>Number.isFinite(r[i])).length)
   return save({kind:'nav',periods:count,subjects:nav.length,count:values.reduce((a,b)=>a+b,0),empty:values.filter(n=>!n).length})
  }
  if(unique(columns.indexOf('基金代码'))&&columns.includes('交易日')&&columns.includes('场内基金')&&
     rows.every(r=>Number.isFinite(r[columns.indexOf('收盘价（元）')])))return save({kind:'fundClose',count})
 }
 if(from('api.met.no')&&Array.isArray(e?.labels)&&e.labels.length&&Number.isInteger(e.clock)&&unique(e.clock)&&
    Array.isArray(e.fields)&&e.fields.some(f=>Array.isArray(f?.fields)&&f.fields.length===e.labels.length&&
     new Set(f.fields).size===f.fields.length&&f.fields.every(i=>Number.isInteger(i)&&rows.every(r=>Number.isFinite(r[i]))))){
  return save({kind:'weather',subjects:e.labels.length,periods:count})
 }
 if(from('api.github.com')&&unique(columns.indexOf('仓库'))&&
    ['Stars','Forks'].every(c=>rows.every(r=>Number.isSafeInteger(r[columns.indexOf(c)]))))return save({kind:'repositories',count})
 if(from('earthquake.usgs.gov')&&unique(columns.indexOf('事件编号'))&&
    rows.every(r=>Number.isFinite(r[columns.indexOf('震级')])))return save({kind:'earthquakes',count})
 if((from('qt.gtimg.cn')||from('gu.qq.com'))&&unique(columns.indexOf('代码'))){
  const price=columns.findIndex(c=>/^(?:现价|最新价)(?:（元）|（CNY）)?$/u.test(c))
  if(price>=0&&rows.every(r=>Number.isFinite(r[price])||typeof r[price]==='string'&&/^\d+(?:\.\d+)?$/u.test(r[price])))return save({kind:'quotes',count})
 }
 if(from('api.worldbank.org')&&columns[0]==='年份'&&unique(0)){
  const observed=rows.reduce((sum,r)=>sum+r.slice(1).filter(Number.isFinite).length,0)
  if(observed)return save({kind:'observations',count:observed,periods:count})
 }
}

export function isPartialWorkbenchNode(node){return node?.generationStatus==='completed'&&researchWorkbenchRecoveryMode(node)!==null}
export function publishResearchWorkbenchProgress(target,sessionId,artifacts,active=true,retryAvailable=true) {
 if(!target||typeof sessionId!=='string'||!sessionId)return null
 const cacheKey='__sherlockWorkbenchGenerationV1'
 const cache=target[cacheKey] instanceof Map?target[cacheKey]:(target[cacheKey]=new Map())
 const valid=['queued','running','retrying','completed','failed','cancelled','interrupted']
 const current=new Map()
 for(const node of artifacts??[]){
  if(typeof node?.id!=='string'||typeof node.workbenchId!=='string'||!node.workbenchId)continue
  let status=valid.includes(node.generationStatus)?node.generationStatus:'unknown'
  if(status==='completed'&&!(node.containerSpec&&typeof node.containerSpec==='object'&&typeof node.containerSpec.type==='string'))status='unknown'
  const recoveryMode=status==='completed'?researchWorkbenchRecoveryMode(node):null
  if(recoveryMode)status='partial'
  const coverage=recoveryMode==='incomplete-scope'?researchSourceCoverage(node.containerSpec,node):undefined
  const delivery=status==='completed'?researchDeliveryCounts(node.containerSpec):undefined
  const completedAt=node.generationCompletedAt
  current.set(node.id,{id:node.id,planId:node.workbenchId,status,...((status==='completed'||coverage)&&Number.isSafeInteger(completedAt)&&completedAt>0?{completedAt}:{}),...(delivery?{delivery}:{}),...(coverage?{coverage}:{}),...(recoveryMode?{recoveryMode}:{}),...(node.containerSpec?.type==='financial-widget'?{builtin:true}:{}),...(typeof node.generationTaskId==='string'?{taskId:node.generationTaskId}:{})})
 }
 const nodes=[...current.values()].sort((a,b)=>a.id.localeCompare(b.id)),prior=cache.get(sessionId)
 if(prior?.active===active&&prior.retryAvailable===retryAvailable&&JSON.stringify(prior.nodes)===JSON.stringify(nodes))return prior
 const snapshot={version:1,sessionId,nodes,active,retryAvailable,observedAt:Date.now()}
 cache.delete(sessionId);cache.set(sessionId,snapshot)
 while(cache.size>64)cache.delete(cache.keys().next().value)
 const EventType=target.CustomEvent??globalThis.CustomEvent
 if(typeof target.dispatchEvent==='function'&&typeof EventType==='function')target.dispatchEvent(new EventType('sherlock:workbench-generation',{detail:snapshot}))
 return snapshot
}

// Chat and notes restore the same durable workspace even when no canvas is
// mounted. Seed last-observed state without overwriting a live canvas owner.
export function publishInactiveResearchWorkbenchProgress(target,sessionId,artifacts) {
 const current=target?.__sherlockWorkbenchGenerationV1?.get?.(sessionId)
 if(current?.active===true)return current
 return publishResearchWorkbenchProgress(target,sessionId,artifacts,false,false)
}

export function observeResearchWorkbenchProgress(target,sessionId,listener) {
 const accept=value=>value?.version===1&&value.sessionId===sessionId&&Array.isArray(value.nodes)
 const read=target?.__sherlockWorkbenchGenerationV1?.get?.(sessionId)
 listener(accept(read)?read:null)
 const change=event=>{if(accept(event.detail))listener(event.detail)}
 target?.addEventListener('sherlock:workbench-generation',change)
 return ()=>target?.removeEventListener('sherlock:workbench-generation',change)
}


// One line per recognized result, without adding together copies of the same
// data in a chart and a table. Missing values stay distinct from a failed task.
export function workbenchDeliveryLine(d,english) {
 if(!d||!Object.entries(d).every(([k,v])=>k==='kind'||Number.isSafeInteger(v)&&v>=0))return
 const {kind,count:n,subjects:s,periods:p,empty}=d, say=(zh,en)=>english?en:zh
 const noun=(n,one,many=one+'s')=>n+' '+(n===1?one:many)
 switch(kind){
  case 'nav':{
   const total=s*p
   if(!total||!(n<=total&&empty<=s))return
   const note=empty?say(empty+' 只全段缺测',noun(empty,'fund')+' with no values'):''
   return {label:say('基金净值','Fund NAV'),value:say(s+' 只 · '+p+' 个净值日',noun(s,'fund')+' · '+noun(p,'date')),
    note:n<total?[say(n+'/'+total+' 条有值',n+'/'+total+' available'),note].filter(Boolean).join(' · '):''}
  }
  case 'annual':if(n===s*p&&n)return {label:say('年报明细','Annual results'),value:say(s+' 家 × '+p+' 年 · '+n+' 份',noun(s,'company','companies')+' × '+noun(p,'year'))};break
  case 'weather':if(s&&p)return {label:say('天气预报','Forecast'),value:say(s+' 地 · '+p+' 个预报时点',noun(s,'location')+' · '+noun(p,'time step'))};break
  case 'quotes':if(n)return {label:say('股票报价','Quotes'),value:say(n+' 只股票',noun(n,'stock'))};break
  case 'repositories':if(n)return {label:say('仓库对比','GitHub'),value:say(n+' 个仓库 · Stars / Forks',noun(n,'repository','repositories')+' · Stars / Forks')};break
  case 'fundClose':if(n)return {label:say('收盘行情','Closing prices'),value:say(n+' 只场内基金',noun(n,'listed fund'))};break
  case 'earthquakes':if(n)return {label:say('地震记录','Earthquakes'),value:say(n+' 次地震',noun(n,'event'))};break
  case 'rates':if(n&&p)return {label:say('参考汇率','Reference rates'),value:say(p+' 个日期 · '+n+' 条',noun(p,'date')+' · '+noun(n,'rate'))};break
  case 'observations':if(n&&p)return {label:say('年度数据','Annual data'),value:say(p+' 年 · '+n+' 条观测',noun(p,'year')+' · '+noun(n,'value'))};break
 }
}

export function workbenchProgressState(plans,snapshot,english=false,refreshSnapshot=null) {
 const say=(zh,en)=>english?en:zh,ids=new Map((plans??[]).filter(p=>typeof p?.id==='string').map(p=>[p.id,p]))
 const planned=[...ids.values()].reduce((sum,p)=>sum+(Number.isSafeInteger(p.count)&&p.count>0?p.count:0),0)
 const nodes=[...new Map((snapshot?.nodes??[]).filter(n=>ids.has(n.planId)).map(n=>[n.id,n])).values()]
 const partialNodes=nodes.filter(n=>n.status==='partial'),partial=partialNodes.length
 const total=nodes.length,completed=nodes.filter(n=>n.status==='completed').length,pending=nodes.filter(n=>['queued','running','retrying'].includes(n.status)).length
 const retrying=nodes.filter(n=>n.status==='retrying').length
 const failed=nodes.filter(n=>['failed','interrupted'].includes(n.status)).length,cancelled=nodes.filter(n=>n.status==='cancelled').length,unknown=total-completed-partial-pending-failed-cancelled
 const phase=!snapshot?'waiting':!total?'empty':unknown?'unknown':pending&&snapshot.active===false?'inactive':pending?'running':failed||cancelled||partial?'partial':'completed'
 // Keep delivery partial for the original request. Show the number of
 // usable components and the separate coverage of the published data.
 const sourceGaps=partialNodes.filter(n=>n.coverage),gaps=sourceGaps.length
 const available=completed+gaps
 const onlyGaps=gaps>0&&available===total
 const paperGaps=sourceGaps.filter(n=>n.coverage.kind==='articles').length
 const gapText=[false,true].map(articles=>{
  const {observed,total}=sourceGaps.reduce((sum,{coverage:c})=>
   (c.kind==='articles')===articles?{observed:sum.observed+c.observed,total:sum.total+c.total}:sum,{observed:0,total:0})
  if(!total)return ''
  if(articles)return say(`本批可核实 ${observed}/${total} 篇，尚缺 ${total-observed} 篇`,`${observed}/${total} articles verified, ${total-observed} missing`)
  return say(`来源有值 ${observed}/${total} 项，缺 ${total-observed} 项`,`${observed}/${total} observations available, ${total-observed} missing`)
 }).filter(Boolean).join(' · ')
 const title=onlyGaps&&paperGaps===gaps?say(`已生成 ${available} 个组件 · 论文覆盖不全`,`${available} ${available===1?'component':'components'} ready · partial article coverage`):
  onlyGaps?say(`已生成 ${available} 个组件 · 数据有缺项`,`${available} ${available===1?'component':'components'} ready · source data has gaps`):
  phase==='waiting'?say('等待组件状态','Awaiting component status'):
  phase==='empty'?say('当前画布没有这批组件','These components are not on the current canvas'):
  phase==='unknown'?say('组件状态待确认','Component status needs verification'):
  phase==='inactive'?say('组件状态等待更新','Awaiting updated component status'):
  phase==='running'?say(`组件生成中 · 已生成 ${available}/${total}`,`Generating components · ${available}/${total} generated`):
  phase==='partial'&&gaps?say(`组件生成已结束 · ${available}/${total} 可查看`,`Generation ended · ${available}/${total} available`):
  phase==='partial'?say(`组件生成已结束 · ${completed}/${total} 已完整生成`,`Generation ended · ${completed}/${total} fully generated`):
  say(`组件已生成 · ${completed}/${total}`,`Components generated · ${completed}/${total}`)
 const readable=partialNodes.filter(n=>n.recoveryMode==='readable-content').length,scopeIncomplete=partialNodes.filter(n=>n.recoveryMode==='incomplete-scope'&&!n.coverage).length
 const missingData=partialNodes.filter(n=>n.recoveryMode==='data-missing').length
 const sources=partial-readable-scopeIncomplete-missingData-gaps
 const counts=[onlyGaps?'':say(`已生成 ${available}`,`${available} generated`),gapText,sources?say(`来源明细 ${sources}（原功能未完成）`,`${sources} source snapshots (original features incomplete)`):'',readable?say(`保留可读内容 ${readable}`,`${readable} readable fallbacks`):'',scopeIncomplete?say(`覆盖不完整 ${scopeIncomplete}`,`${scopeIncomplete} with incomplete coverage`):'',missingData?say(`数据缺失 ${missingData}`,`${missingData} missing data`):'',pending?say(`进行中 ${pending}`,`${pending} in progress`):'',failed?say(`未完成 ${failed}`,`${failed} failed`):'',cancelled?say(`已停止 ${cancelled}`,`${cancelled} stopped`):'',unknown?say(`待确认 ${unknown}`,`${unknown} unverified`):''].filter(Boolean).join(' · ')
 const scope=planned&&total!==planned?say(`当前画布 ${total} 个组件，原计划 ${planned} 个。`,`Current canvas: ${total} components; original plan: ${planned}.`):''
 const detail=phase==='waiting'?say('正在读取这批组件在画布中的实际生成状态。','Reading the actual generation state of these canvas components.'):phase==='empty'?say('尚未挂载或已从画布移除。','Not mounted or removed from the canvas.'):[counts,scope,snapshot.active===false?say('以上为上次状态，打开研究看板可查看最新进度。','These are the last observed states; open the research canvas for current progress.'):''].filter(Boolean).join(' ')
 const rows=new Map((refreshSnapshot?.rows??[]).map(row=>[row.nodeId,row])),refreshGroups=new Map(), summaries=new Map()
 for(const node of nodes.filter(node=>node.status==='completed'||node.coverage)){
  const row=rows.get(node.id),lastObserved=snapshot.active===false||row?.lastObserved===true||!row?.native&&refreshSnapshot?.ready!==true
  let label,brief,confirmed=Boolean(row)
  if(!row){
   const checked=refreshSnapshot?.checkedThrough
   const covered=!node.completedAt||(Number.isSafeInteger(checked)?checked>=node.completedAt:refreshSnapshot?.ready===true)
   const fixed=covered&&!node.builtin&&refreshSnapshot?.observed&&refreshSnapshot.complete===true
   confirmed=fixed
   label=fixed?say('静态内容','Static content'):say('刷新状态待确认','Refresh status unverified')
   brief=fixed?say('静态快照','Static snapshot'):label
  }
  else {
   const minutes=row.intervalMinutes
   const daily=minutes===1440&&row.dailyCheck
   const frequency=daily?say('每天','daily')+' '+daily.time+' '+(daily.zone==='UTC'?'UTC':daily.zone==='Asia/Shanghai'?say('北京时间','Beijing time'):say('本机时间','local time')):
    row.marketHours&&minutes===1?say('交易时段每分钟','every minute during market hours'):minutes===1440&&row.marketClose?say('交易日盘后','after market close on trading days'):minutes===1440?say('每天','daily'):minutes===60?say('每小时','hourly'):minutes===1?say('每分钟','every minute'):
    minutes>0&&minutes%60===0?say(`每 ${minutes/60} 小时`,`every ${minutes/60} hours`):minutes>0?say(`每 ${minutes} 分钟`,`every ${minutes} minutes`):''
   // Generation and refresh are separate. An empty refresh history is
   // expected before the first run. Keep the previous error on retry.
   const automatic=row.enabled===true&&frequency&&!row.viewPaused
   const outcome=row.lastRefreshFailed&&row.refreshIssue==='older-forecast'?say('来源版本较早，已保留较新预报','Older forecast received, newer version kept'):row.lastRefreshFailed?say('最近刷新失败','Latest refresh failed'):row.lastSuccess?say('最近刷新成功','Latest refresh succeeded'):
    row.status==='refreshing'?say('首次刷新中','First refresh in progress'):automatic?say('等待首次刷新','Awaiting first refresh'):''
   label=row.intervalMinutes===0?say('仅手动刷新','Manual refresh only'):row.viewPaused||row.enabled===false&&row.intervalMinutes>0?say('刷新已暂停','Refresh paused'):row.enabled===true&&frequency?say(`已配置${frequency}刷新`,`Refresh configured ${frequency}`):say('刷新配置待确认','Refresh configuration unverified')
   const briefOutcome=row.lastRefreshFailed&&row.refreshIssue==='older-forecast'?say('来源较早，保留原预报','Older source, forecast kept'):
    row.lastRefreshFailed?say('上次更新失败','Last update failed'):row.lastSuccess?say('更新成功','Updated'):outcome
   brief=[automatic?say(frequency+'刷新',frequency):label,briefOutcome].filter(Boolean).join(' · ')
   if(outcome)label+=say('，',', ')+outcome
  }
  if(lastObserved&&confirmed)label=say('上次观察：','Last observed: ')+label
  refreshGroups.set(label,(refreshGroups.get(label)??0)+1)
  const summary=summaries.get(label)
  if(!summary)summaries.set(label,{brief,node})
  else if(summary.brief!==brief)summary.brief=null
 }
 const historical=say('上次观察：','Last observed: '),allHistorical=refreshGroups.size>0&&[...refreshGroups.keys()].every(label=>label.startsWith(historical))
 const refreshHistory=allHistorical?historical:''
 const refreshLines=[...refreshGroups].map(([label,count])=>`${allHistorical?label.slice(historical.length):label} ${count}`)
 const refreshDetail=refreshHistory+refreshLines.join(' · ')
 const deliveryLines=[], seen=new Map()
 if(phase==='completed'&&snapshot.active!==false&&ids.size===1&&(!planned||total===planned)){
  for(const {delivery} of nodes)if(delivery)seen.set(delivery.kind,seen.has(delivery.kind)?null:delivery)
  for(const d of seen.values()){
   const line=workbenchDeliveryLine(d,english)
   if(line)deliveryLines.push(line)
  }
 }
 const compactRefresh=[...refreshGroups].map(([label,count])=>{
  const {node,brief}=summaries.get(label), measured=count===1&&seen.get(node.delivery?.kind)
  const detail=brief&&(!label.startsWith(historical)||allHistorical)?brief:allHistorical?label.slice(historical.length):label
  const group=measured&&workbenchDeliveryLine(measured,english)?.label
  const prefix=group||say(count+' 个组件',count+(count===1?' component':' components'))
  return nodes.length===1?detail:prefix+' · '+detail
 })
 return {phase,title,detail,total,planned,completed,available,gaps,deliveryLines,compactRefresh,partial,pending,retrying,failed,cancelled,unknown,refreshDetail,refreshHistory,refreshLines}
}

export function researchWorkbenchReceiptPlans(order,nodeStore,readMetadata) {
 const plans=new Map()
 for(const key of order??[]){
  const node=nodeStore?.get?.(key)
  if(node?.kind!=='tool-call')continue
  for(const plan of readMetadata([node]).plans??[])plans.set(plan.id,plan)
 }
 return [...plans.values()]
}

// The first durable receipt owns a plan. Only follow its native turn up to the
// next user input, including steering that continues within the same turn.
export function researchWorkbenchReceiptAnchors(flow,nodeStore,readMetadata,readTurn=()=>null) {
 const anchors=new Map(),owners=new Map(),turnTails=new Map(),scopes=new Map()
 let scope=0
 for(const entry of flow??[]){
  const node=entry.kind==='node'?nodeStore?.get?.(entry.key):null
  if(entry.kind==='pending-steering'||['user','steering'].includes(node?.kind))scope++
  scopes.set(entry.key,scope)
  if(entry.kind!=='execution'&&!['assistant-step','turn-tail','turn-error','turn-max-tokens'].includes(node?.kind))continue
  // An empty running execution is a transient activity indicator, not content
  // that can relocate feedback from the preceding answer when steering arrives.
  if(entry.kind==='execution'&&!entry.nodeKeys?.length)continue
  const turn=entry.kind==='execution'?entry.turn:readTurn(node)
  if(typeof turn==='number'&&Number.isFinite(turn)){
   const tails=turnTails.get(scope)??new Map()
   tails.set(turn,entry.key);turnTails.set(scope,tails)
  }
 }
 for(const entry of flow??[]){
  const keys=entry.kind==='execution'?entry.nodeKeys:entry.kind==='node'?[entry.key]:[]
  for(const key of keys??[]){
   const node=nodeStore?.get?.(key)
   if(node?.kind!=='tool-call')continue
   for(const plan of readMetadata([node]).plans??[]){
    const owner=owners.get(plan.id)
    if(owner){anchors.get(owner.key)[owner.index]=plan;continue}
    const turn=entry.kind==='execution'&&typeof entry.turn==='number'?entry.turn:readTurn(node)
    const anchor=turnTails.get(scopes.get(entry.key))?.get(turn)??entry.key,plans=anchors.get(anchor)??[]
    owners.set(plan.id,{key:anchor,index:plans.length})
    plans.push(plan);anchors.set(anchor,plans)
   }
  }
 }
 return anchors
}

export async function requestResearchWorkbenchRetry(target,sessionId,plans,snapshot) {
 if(snapshot?.sessionId!==sessionId||snapshot.active===false||snapshot.retryAvailable===false)return false
 const planIds=[...new Set((plans??[]).map(p=>p.id).filter(id=>typeof id==='string'))]
 const nodes=(snapshot.nodes??[]).filter(n=>planIds.includes(n.planId)&&!n.coverage&&['failed','interrupted','cancelled','partial'].includes(n.status)).map(n=>({id:n.id,taskId:n.taskId}))
 if(!nodes.length)return false
 const EventType=target.CustomEvent??globalThis.CustomEvent
 if(typeof EventType!=='function')return false
 const detail={sessionId,planIds,nodes,handled:false}
 target.dispatchEvent(new EventType('sherlock:workbench-retry',{detail}))
 if(!detail.handled)return false
 try{return await detail.result===true}catch{return false}
}

export function installResearchWorkbenchRetry({eventTarget,sessionId,getArtifacts,canRetry,retry}) {
 let active=true
 const inFlight=new Set()
 const onRetry=event=>{
  const detail=event.detail
  if(!active||detail?.sessionId!==sessionId||detail.handled||!canRetry())return
  if(!Array.isArray(detail.planIds)||!Array.isArray(detail.nodes))return
  const matches=(node,wanted)=>node?.id===wanted.id&&node.generationTaskId===wanted.taskId&&detail.planIds.includes(node.workbenchId)&&(['failed','interrupted','cancelled'].includes(node.generationStatus)||isPartialWorkbenchNode(node)&&!researchSourceCoverage(node.containerSpec,node))
  const jobs=[]
  for(const wanted of detail.nodes){
   if(typeof wanted?.id!=='string'||inFlight.has(wanted.id)||!getArtifacts().some(node=>matches(node,wanted)))continue
   inFlight.add(wanted.id)
   jobs.push(Promise.resolve().then(async()=>{
    if(!active||!canRetry())return false
    const node=getArtifacts().find(node=>matches(node,wanted))
    if(!node)return false
    await retry(node)
    return true
   }).finally(()=>inFlight.delete(wanted.id)))
  }
  if(!jobs.length)return
  detail.handled=true
  detail.result=Promise.allSettled(jobs).then(results=>results.some(result=>result.status==='fulfilled'&&result.value===true))
 }
 eventTarget.addEventListener('sherlock:workbench-retry',onRetry)
 return ()=>{active=false;eventTarget.removeEventListener('sherlock:workbench-retry',onRetry)}
}

function ResearchWorkbenchProgress({sessionId,plans,footer=false}) {
 const [snapshot,setSnapshot]=react.useState(()=>window.__sherlockWorkbenchGenerationV1?.get?.(sessionId)??null)
 const [,renderLocale]=react.useState(0)
 react.useEffect(()=>{const observer=new MutationObserver(()=>renderLocale(n=>n+1));observer.observe(document.documentElement,{attributes:true,attributeFilter:['data-odyssey-locale']});return()=>observer.disconnect()},[])
 const [retrying,setRetrying]=react.useState(false),[retryError,setRetryError]=react.useState(false)
 react.useEffect(()=>observeResearchWorkbenchProgress(window,sessionId,setSnapshot),[sessionId])
 const subscribeRefresh=react.useCallback(listener=>componentDataStatusStore.subscribeSession(sessionId,listener),[sessionId])
 const readRefresh=react.useCallback(()=>componentDataStatusStore.snapshotSession(sessionId),[sessionId])
 const refreshSnapshot=react.useSyncExternalStore(subscribeRefresh,readRefresh,readRefresh)
 const current=snapshot?.sessionId===sessionId?snapshot:null
 const visiblePlans=footer&&current?plans.filter(p=>current.nodes.some(n=>n.planId===p.id)):plans
 if(footer&&current&&!visiblePlans.length)return null
 const english=document.documentElement.dataset.odysseyLocale==='en',say=(zh,en)=>english?en:zh
 const state=workbenchProgressState(visiblePlans,current,english,refreshSnapshot)
 if(footer&&current?.active===false&&state.phase==='empty')return null
 const generating=current?.active!==false&&state.pending>0||retrying
 const complete=state.phase==='completed'&&state.total>0&&(!state.planned||state.total===state.planned)
 const measured=footer&&complete&&state.deliveryLines.length>0
 const progressTotal=Math.max(state.total,state.planned)
 const progressKnown=state.total>0
 const motion=generating&&(retrying||state.retrying?'retrying':'running')
 const statusTitle=motion==='retrying'?say(`正在重试组件 · 已生成 ${state.available}/${progressTotal}`,`Retrying components · ${state.available}/${progressTotal} generated`):state.title
 const hasRetry=state.failed+state.cancelled+state.partial>state.gaps
 const retryDisabled=retrying||current?.active===false||current?.retryAvailable===false
 const retryFailed=async()=>{
  if(retryDisabled)return
  setRetrying(true);setRetryError(false)
  try{if(!await requestResearchWorkbenchRetry(window,sessionId,visiblePlans,current))setRetryError(true)}finally{setRetrying(false)}
 }
 return react_jsx_runtime.jsxs('div',{'data-research-workbench-progress':state.phase,...(footer?{'data-research-workbench-footer':true}:{}),style:{display:'grid',gridTemplateColumns:'minmax(0,1fr) auto',columnGap:12,margin:footer?'8px 0 12px':'4px 0 8px 20px',padding:'8px 10px',...(footer?{border:'1px solid var(--dsw-alias-border-l2)',borderRadius:8,background:'var(--dsw-alias-bg-l2)'}:{borderLeft:'2px solid var(--dsw-alias-border-l2)'}),fontSize:12,lineHeight:1.65,color:'var(--dsw-alias-label-secondary)',overflowWrap:'anywhere'},children:[
  react_jsx_runtime.jsx('div',{role:'status','aria-live':'polite',style:{gridColumn:measured?'1 / -1':1,fontWeight:500,color:'var(--dsw-alias-label-primary)'},children:statusTitle}),
  react_jsx_runtime.jsxs('div',{...(measured?{'data-workbench-result':''}:{style:{gridColumn:1,minWidth:0}}),children:[
   footer&&complete?null:react_jsx_runtime.jsx('div',{children:state.detail}),
   measured?react_jsx_runtime.jsx('dl',{children:state.deliveryLines.flatMap(({label,value,note})=>[
    react_jsx_runtime.jsx('dt',{children:label},label),
    react_jsx_runtime.jsxs('dd',{children:[value,note?react_jsx_runtime.jsx('span',{'data-workbench-missing':'',children:note}):null]},label+'-value')
   ])}):null,
   react_jsx_runtime.jsx('div',{'data-refresh-groups':true,style:{display:measured?'grid':'flex',flexWrap:'wrap',columnGap:14,rowGap:measured?4:2},children:(measured?state.compactRefresh:state.refreshLines).map((line,index)=>react_jsx_runtime.jsxs('span',{'data-refresh-group':true,style:{display:'block',maxWidth:'100%'},children:[index===0&&state.refreshHistory?react_jsx_runtime.jsx('span',{'data-refresh-history':true,children:state.refreshHistory}):null,line]},index))})
  ]}),
  measured?null:react_jsx_runtime.jsxs('div',{style:{gridColumn:2,gridRow:'1 / span 2',alignSelf:'center',display:'flex',alignItems:'center',gap:10,flexShrink:0,whiteSpace:'nowrap'},children:[
   generating?react_jsx_runtime.jsxs('svg',{width:18,height:18,viewBox:'0 0 20 20',role:'img','aria-label':say('正在生成组件','Generating components'),style:{display:'block',width:18,height:18,flexShrink:0},children:[
    react_jsx_runtime.jsx('circle',{cx:10,cy:10,r:7,fill:'none',stroke:'currentColor',strokeWidth:2,opacity:.2}),
    react_jsx_runtime.jsx('circle',{'data-workbench-progress-spinner':'',cx:10,cy:10,r:7,fill:'none',stroke:'currentColor',strokeWidth:2,strokeLinecap:'round',strokeDasharray:'30 14'})
   ]}):complete?react_jsx_runtime.jsx('span',{children:say('已完成','Completed')}):null,
   hasRetry?react_jsx_runtime.jsx('button',{type:'button',disabled:retryDisabled,'aria-label':say('重试未完成的组件','Retry unsuccessful components'),title:current?.active===false?say('打开研究看板后重试','Open the research canvas to retry'):undefined,onClick:retryFailed,style:{border:'1px solid var(--dsw-alias-border-l2)',borderRadius:6,padding:'3px 10px',minHeight:28,background:'var(--dsw-alias-bg-l2)',color:'var(--dsw-alias-label-primary)',font:'inherit',cursor:retryDisabled?'default':'pointer',opacity:retryDisabled ? .5 : 1},children:say('重试','Retry')}):null
  ]}),
  retryError?react_jsx_runtime.jsx('div',{role:'alert',style:{gridColumn:'1 / -1'},children:say('未能启动重试，请在研究看板中再试。','Could not start retry. Try again in the research canvas.')}):null,
  footer&&react_jsx_runtime.jsx('div',{
   'data-workbench-progress-track':'','data-workbench-progress-motion':motion||undefined,'data-workbench-progress-zero':state.available===0?'':undefined,
   role:'progressbar','aria-label':say('组件生成进度','Component generation progress'),'aria-valuemin':0,'aria-valuemax':progressTotal||1,
   'aria-valuenow':progressKnown?state.available:undefined,
   style:{'--workbench-progress-width':(progressTotal?state.available/progressTotal*100:0)+'%'},
   children:react_jsx_runtime.jsx('div',{'data-workbench-progress-fill':''})
  })
 ]})
}

export function researchWorkbenchRecoveryDefinitions(){return 'const deliveryCountCache=new WeakMap();\n'+[researchDeliveryCounts,groupedQuantity.chartQuantityIssue,groupedQuantity.groupedCountValue,groupedQuantity.groupedQuantityData,groupedQuantity.annualReportPeriods,groupedQuantity.annualReportScopeIssue,groupedQuantity.workbenchGroupedQuantityIssue,groupedQuantity.groupedScopeRestored,workbenchDeliveryIntent,workbenchChartTextFallback,workbenchNamedTargets,workbenchNamedTableCoverage,workbenchReadingScopeCount,workbenchReadingScopeRestored,worldBankGapText,worldBankObservedCoverage,researchSourceCoverage,researchWorkbenchRecoveryMode].map(fn=>fn.toString()).join('\n')}
export function researchWorkbenchFeedbackDefinitions(){return researchWorkbenchRecoveryDefinitions()+'\n'+[isPartialWorkbenchNode,publishResearchWorkbenchProgress,publishInactiveResearchWorkbenchProgress,observeResearchWorkbenchProgress,workbenchDeliveryLine,workbenchProgressState,researchWorkbenchReceiptPlans,researchWorkbenchReceiptAnchors,requestResearchWorkbenchRetry,installResearchWorkbenchRetry,ResearchWorkbenchProgress].map(fn=>fn.toString()).join('\n')}
export function patchResearchWorkbenchFeedback(source) {
 const marker='/* ework:workbench-feedback:v23 */',ending='/* ework:workbench-feedback:end */'
 source=source.replace('\nconst workbenchMeta=planningResponseMetadata(activityNodes);','')
 if(source.includes(marker))return source
 const exact=(before,after)=>{if(source.split(before).length!==2)throw Error('Workbench feedback anchor missing or ambiguous: '+before.slice(0,80));source=source.replace(before,after)}
 const helpers=marker+'\n'+researchWorkbenchFeedbackDefinitions()+'\n'+ending+'\n'
 const previous=source.search(/\/\* ework:workbench-feedback:v(?:2[0-2]|1[0-9]|[1-9]) \*\//)
 if(previous>=0){
  // Several later patches append their own helpers before ExecutionStatusGroup.
  // Replace this patch's functions only; never consume those adjacent owners.
  const ownedEnd=source.indexOf(ending,previous)
  const tail=source.indexOf('const ExecutionStatusGroup =',previous)
  const foreign=source.slice(previous+1).search(/^\/\* ework:(?!workbench-feedback:)[^\n]*\*\/$/mu)
  const foreignEnd=foreign<0?-1:previous+1+foreign
  const end=ownedEnd>=0?ownedEnd+ending.length+(source[ownedEnd+ending.length]==='\n'?1:0):foreignEnd>=0&&foreignEnd<tail?foreignEnd:tail
  if(end<0)throw Error('Workbench feedback upgrade anchor missing')
  const owned=source.slice(previous,end)
  if(!owned.includes('function ResearchWorkbenchProgress('))throw Error('Workbench feedback owned helper boundary drifted')
  source=source.slice(0,previous)+helpers+source.slice(end)
 }else{
 const anchor='const ExecutionStatusGroup = (0, react.memo)(function ExecutionStatusGroup({ entry, activityNodes, startTime, endTime, seatProps, t, planningRequest }) {'
 exact(anchor,helpers+anchor.replace('t, planningRequest','t, planningRequest, sessionId'))
 const props='activityNodes,\n\t\t\t\t\t\t\t\t\tplanningRequest,'
 exact(props,'activityNodes, sessionId,\n\t\t\t\t\t\t\t\t\tplanningRequest,')
 }
 // Upgrade older patches that also rendered the same status inside execution.
 source=source.replace('workbenchMeta.plans.length&&sessionId ? react_jsx_runtime.jsx(ResearchWorkbenchProgress,{sessionId, plans:workbenchMeta.plans}) : null, ','')
 const retryPredicate="node.id === nodeId && ['failed', 'cancelled', 'interrupted'].includes(node.generationStatus)"
 const retryPartial="node.id === nodeId && (['failed', 'cancelled', 'interrupted'].includes(node.generationStatus) || isPartialWorkbenchNode(node))"
 if(!source.includes(retryPartial))exact(retryPredicate,retryPartial)
 if(!source.includes('/* ework:workbench-retry:v1 */')){
  const anchor='const startContainerGeneration = async (node, prompt) => {'
  const at=source.indexOf(anchor,source.indexOf('const retrySelectionGeneration = async (node) => {'))
  if(at<0)throw Error('Workbench retry generation binding missing')
  const hook=`/* ework:workbench-retry:v1 */\nreact.useEffect(()=>installResearchWorkbenchRetry({eventTarget:window,sessionId,getArtifacts:()=>workspace.getSnapshot().artifacts,canRetry:()=>typeof selectionGeneration?.generate==='function'&&selectionGeneration.disabled!==true&&(!sherlockShared(sessionId)||sherlockBoardsAdapter?.getView(sessionId)?.permissions.edit===true),retry:retrySelectionGeneration}),[sessionId,workspace,selectionGeneration,retrySelectionGeneration]);\n`
  source=source.slice(0,at)+hook+source.slice(at)
 }
 const start=source.indexOf('function ChatView('),end=source.indexOf('//#region lib/types/client/contract/slots.js',start)
 if(start<0||end<0)throw Error('Workbench feedback ChatView scope missing')
 let chat=source.slice(start,end)
 chat=chat.replace('\nconst workbenchReceiptPlans=researchWorkbenchReceiptPlans(order,nodeStore,planningResponseMetadata);','')
  .replace(', workbenchReceiptPlans.length ? react_jsx_runtime.jsx(ResearchWorkbenchProgress,{sessionId,plans:workbenchReceiptPlans,footer:true}) : null','')
 if(!chat.includes('/* ework:workbench-flow:v1 */')){
  const seat='const seatProps = (0, react.useMemo)'
  if(chat.split(seat).length!==2)throw Error('Workbench feedback ChatView seat missing or ambiguous')
  chat=chat.replace(seat,'/* ework:workbench-flow:v1 */\nconst workbenchReceiptAnchors=researchWorkbenchReceiptAnchors(renderFlow,nodeStore,planningResponseMetadata,conversationNodeTurn);\n'+seat)
  const flow='renderFlow.map((entry) => {'
  if(chat.split(flow).length!==2)throw Error('Workbench feedback ChatView flow missing or ambiguous')
  chat=chat.replace(flow,'renderFlow.flatMap((entry) => {const renderWorkbenchEntry=()=>{')
  const tail=/(\}\))(\s*\]\s*\}\), \(0, react_jsx_runtime\.jsx\)\(OdysseyReadingStatus,)/g
  if([...chat.matchAll(tail)].length!==1)throw Error('Workbench feedback ChatView flow ending missing or ambiguous')
  chat=chat.replace(tail,'};const renderedWorkbenchEntry=renderWorkbenchEntry(),receiptPlans=workbenchReceiptAnchors.get(entry.key);return receiptPlans?.length ? [renderedWorkbenchEntry,react_jsx_runtime.jsx(ResearchWorkbenchProgress,{sessionId,plans:receiptPlans,footer:true},sessionId+\":workbench:\"+entry.key)] : [renderedWorkbenchEntry];})$2')
 }
 source=source.slice(0,start)+chat+source.slice(end)
 const persisted='const researchWorkspaceSnapshot2 = (0, react.useSyncExternalStore)(researchWorkspace.subscribe, researchWorkspace.getSnapshot, researchWorkspace.getSnapshot);'
 if(!source.includes('publishInactiveResearchWorkbenchProgress(window,sessionId,researchWorkspaceSnapshot2.artifacts)'))exact(persisted,persisted+'\nreact.useEffect(()=>{publishInactiveResearchWorkbenchProgress(window,sessionId,researchWorkspaceSnapshot2.artifacts)},[sessionId,researchWorkspaceSnapshot2]);')
 return source
}
