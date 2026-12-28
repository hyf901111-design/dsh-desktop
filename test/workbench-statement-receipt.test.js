import {readFileSync} from 'node:fs'
import {expect,it} from 'vitest'
import {captureWorkbenchObservedSources} from '../packages/dsh-research-task-runtime/workbench-observed-sources.js'
import {verifiedBindingChoice,annualStatementOffer,bindingPlanningContext,expandWorkbenchBindings} from '../packages/dsh-research-task-runtime/workbench-bindings.js'
import {validateWorkbench} from '../packages/dsh-research-task-runtime/workbench-plan.js'
import {panelComposition} from '../packages/dsh-research-task-runtime/workbench-composition.js'
import {compositionData} from '../packages/dsh-research-task-runtime/composition-data.js'
import {cartesianChartSvg} from '../packages/dsh-research-task-runtime/cartesian-chart-artifact.js'

// Opt in with a local JSON export containing the original user event,
// public quotes and consolidated income tool calls and results (events),
// plus a level-comparison request for those same entities and years
// (request). No provider data or account session is checked into git.
const receipt=process.env.EWORK_VERIFY_INCOME_RECEIPT
it.runIf(receipt)('indexes every annual comparison cell back to the received amount and filing date',()=>{
 const {events,request}=JSON.parse(readFileSync(receipt,'utf8'))
 const schemas=events.filter(e=>e.type==='tool/call').map(e=>e.data)
 const tool=schemas.find(s=>s.name.startsWith('ework__')&&JSON.parse(s.arguments).api_name==='income'&&JSON.parse(s.arguments).params?.ts_code).name
 const messageId=events.find(e=>e.type==='user/message').data.id
 const records=captureWorkbenchObservedSources({session:{events},messageId,schemas})
 const offer=items=>annualStatementOffer(request,items,tool).views
 const views=offer(records)
 expect(views.map(v=>v.id)).toEqual(['income-ledger'])
 const [panel]=views
 const {suggestion}=annualStatementOffer(request,records,tool)
 const {system}=bindingPlanningContext({},[],views,'',suggestion)
 const suggested=JSON.parse(system.match(/改写：(\{.*\})/u)[1])
 expect(suggested.panels).toEqual([{binding:'income-ledger',type:'market',title:suggestion.card,layout:'wide'}])
 const prepared=expandWorkbenchBindings(suggested,request,records,tool)
 const plan=validateWorkbench({...prepared,requestId:messageId,originalRequest:request})
 expect(plan.panels[0].artifact.rows).toEqual(panel.artifact.rows)
 const reads=events.filter(e=>e.type==='tool/call')
 const direct=raw=>verifiedBindingChoice(raw,reads,views,suggestion)
 const tools=['research_workbench_create','research_workbench_source_catalog'].map(name=>({name}))
 const verifiedContext=raw=>{
  const matching=annualStatementOffer(raw,records,tool)
  if(!matching?.views.length)return
  return bindingPlanningContext({},tools,matching.views,'',matching.suggestion,
   verifiedBindingChoice(raw,reads,matching.views,matching.suggestion))
 }
 const [first,second]=[...new Set(panel.artifact.rows.map(row=>row[0]))]
 const years=panel.artifact.rows.map(r=>r[1])
 const compare='对比'+first+'、'+second+'从'+years[0]+'年至'+years.at(-1)+'年的年报，逐年核对营收和归母净利润，净利率相差多少个百分点？做一个研究看板。'
 const count=Number(years.at(-1))-Number(years[0])+1
 const duration='只保留这'+count+'年'
 const requestWithTabs='我在复盘'+first+'和'+second+'，做个研究工作台，用'+years[0]+'年到'+years.at(-1)+
  '年的公开年报比较两家的营业收入和归母净利润。各年归母净利率相差多少个百分点？只做一张卡片，组件内三个页签依次看年度对比、逐年差距和原数。'+duration+'，不要自动更新。'
 expect(annualStatementOffer(requestWithTabs,[],tool)?.hint).toContain('income')
 expect(verifiedContext(requestWithTabs).tools.map(t=>t.name)).toEqual(['research_workbench_create'])
 expect(verifiedContext(requestWithTabs.replace(duration,'只保留这'+(count+1)+'年'))?.tools.length).not.toBe(1)
 expect(annualStatementOffer(requestWithTabs+'不要用这个数据源。',records,tool)).toBeUndefined()
 const exact=verifiedContext(compare)
 expect(exact.tools.map(t=>t.name)).toEqual(['research_workbench_create'])
 expect(exact.tools[0].parameters.properties.panels.items.properties.binding.enum).toEqual(['income-ledger'])
 expect(exact.system).not.toContain('research_workbench_source_catalog')
 for(const suffix of ['请按产品分组。','并对比东风汽车。','复盘差异的原因。','并加入一个成本拆分表格。','再列两张卡片。','用蓝色主题。']){
  const other=verifiedContext(compare+suffix)
  expect(other?.tools.length===1,suffix).toBe(false)
 }
 expect(direct(request+'。还要每股收益。')).toBe(false)
 expect(direct(request+'。画两张图表。')).toBe(false)
 expect(verifiedBindingChoice(request,[...reads,{type:'tool/call',data:{name:'research_workbench_source_catalog'}}],views,suggestion)).toBe(false)
 // A rate comparison can name the requested measure without changing the
 // panel or the underlying records. Check both net income definitions.
 for(const [measure,index] of [['净利率',3],['归母净利率',4]]){
  const choice=panelComposition(panel,'比较两家'+measure,views)
  expect(choice).toEqual({rows:['ledger'],first:'composed',metric:index})
  expect(panel.artifact.columns[choice.metric+2]).toBe(measure+'（%）')
 }
 expect(panelComposition(panel,request,views)).toMatchObject({rows:['ledger'],first:'composed'})
 const data=panel.artifact
 const original=JSON.stringify(data)
 const metrics=compositionData(data)
 expect(metrics).toHaveLength(5)
 for(const m of metrics){
  expect(m.ticks.length*m.series.length).toBe(data.rows.length)
  for(const s of m.series)for(const [i,year] of m.ticks.entries()){
   const row=data.rows[m.ledger.members.get(s.name).get(year)]
   expect(row[0]).toBe(s.name)
   expect(row[m.ledger.when]).toBe(year)
   const report=records.find(r=>r.args.params?.ts_code===row[m.ledger.code]).response.records
    .find(r=>r.end_date===year+'1231'&&String(r.report_type)==='1')
   expect(row[data.columns.indexOf('披露日')].replaceAll('-','')).toBe(report.f_ann_date||report.ann_date)
   const margin=value=>Math.round(value/report.revenue*100*1e4)/1e4
   const amounts=[report.revenue,report.n_income_attr_p,report.n_income,margin(report.n_income),margin(report.n_income_attr_p)]
   expect(s.values[i]).toBe(amounts[m.column-2])
  }
 }
 expect(JSON.stringify(data)).toBe(original)
 for(const r of records){
  const partial=records.filter(item=>item!==r)
  expect(offer(partial)).toEqual([])
  expect(annualStatementOffer(request,partial,tool).suggestion).toBeUndefined()
 }
})

it.runIf(receipt)('reads numeric fiscal years and column units without flattening a mixed annual comparison into repeated tables',()=>{
 const {events,request}=JSON.parse(readFileSync(receipt,'utf8'))
 const schemas=events.filter(e=>e.type==='tool/call').map(e=>e.data)
 const messageId=events.find(e=>e.type==='user/message').data.id
 const records=captureWorkbenchObservedSources({session:{events},messageId,schemas})
 const reader=records.find(r=>r.args.api_name==='income').tool
 const {rows}=annualStatementOffer(request,records,reader).views[0].artifact
 const names=[...new Set(rows.map(r=>r[0]))]
 const periods=[...new Set(rows.map(r=>r[1]))]
 const recordsByYear=periods.map(year=>rows.filter(r=>r[1]===year))
 const header={key:'year',label:'年度'}
 const compare=(title,index,unit)=>({
  type:'chart',title,content:{
   rows:recordsByYear.map(group=>({year:Number(group[0][1]),...Object.fromEntries(group.map(r=>[r[0],r[index]]))})),
   columns:[header,...names.map(key=>({key,label:key,unit}))],
   visualization:{kind:'groupedBar',label:'year',values:names,unit}
  }
 })
 const trend=compare('逐年营业收入',2,'元')
 const levels=compare('合并净利率对照',5,'%')
 const wide=compare('归母与合并净利率原数',6,'%')
 wide.type='table'
 wide.content.columns.push({key:'consolidated',label:names[0]+'合并净利率',unit:'%'})
 wide.content.rows.forEach((row,i)=>{row.consolidated=recordsByYear[i][0][5]})
 const gap={type:'chart',title:'净利率差距',content:{
  columns:[header,{key:'gap',label:'净利率差（'+names[0]+'减'+names[1]+'，百分点）'}],
  rows:recordsByYear.map(group=>({year:Number(group[0][1]),gap:group[0][5]-group[1][5]})),
  visualization:{kind:'bar',label:'year',values:['gap'],unit:'pp'}
 }}
 const panels=[trend,levels,wide,gap],before=JSON.stringify(panels)
 const plan=raw=>validateWorkbench({requestId:messageId,title:'年度对照',originalRequest:raw,panels}).panels.map(p=>p.artifact)
 const cards=plan(request)
 expect(cards.map(x=>x.variant??x.type)).toEqual(['line','groupedBar','table','bar'])
 expect(cards[0].labels).toEqual(periods)
 expect(cards[0].detailRows).toEqual(recordsByYear.map(group=>[group[0][1],...group.map(r=>r[2])]))
 expect(cards[2].columns.at(-1)).toContain('合并净利率（%）')
 expect(cards[2].rows.map(r=>r.at(-1))).toEqual(recordsByYear.map(group=>group[0][5]))
 expect(cards[3].series[0].values).toEqual(gap.content.rows.map(r=>r.gap))
 const series=cards[3].series.map(s=>({...s,values:s.values.map(v=>Number(v.toFixed(2)))}))
 for(const height of [160,240]){
  const {elements}=cartesianChartSvg({...cards[3],series},620,[true],height)
  const labels=elements.filter(e=>e.attributes.class==='observation-label')
  const bars=elements.find(e=>e.tag==='g'&&e.attributes['data-series']===0).children.filter(e=>e.tag==='rect')
  expect(labels).toHaveLength(periods.length)
  for(const [i,mark] of labels.entries()){
   const {y,height:h}=bars[i].attributes
   const baseline=mark.attributes.y
   expect([y,y+h].every(edge=>baseline<=edge-5||baseline>=edge+13)).toBe(true)
  }
 }
 expect(plan(request+' 使用分组柱图。')[0].variant).toBe('groupedBar')
 expect(JSON.stringify(panels)).toEqual(before)
})
