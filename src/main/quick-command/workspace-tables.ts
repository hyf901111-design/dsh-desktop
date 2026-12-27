import {completedMeasure,resolveSpokenLabel,spokenHeaders,verifyHeader} from './workspace-metrics'
import {latestDistinctCell, latestEditOnly, sheetContentUndo, spokenCellRollback} from './recent-edit'
import {randomUUID} from 'node:crypto'
import {pinyin} from 'pinyin-pro'
import {spokenOrdinal} from '../../shared/command-navigation'
import {parseRange, rangeAddress} from '../../shared/spreadsheet/workbook'
import type {WorkScope} from './workspace'
import type {WorkDocument} from './workspace-document'

type Data=Record<string,any>
type Sample={range:string; cells:unknown[][]}
type Axis={index:number;name:string;range:string}
type Table={
  seriesBy:'columns'|'rows'
  records:number
  category:Axis
  measures:Axis[]
}
const value=(x:unknown)=>x&&typeof x==='object'?(x as Data).value:x
const numeric=(x:unknown)=>typeof value(x)==='number'||!!(x as Data)?.formula
const sum=/^(?:小计|合计|总计|总和|平均值?|累计|总数|total|subtotal|grand total|average)$/iu
const each=/逐(?:行|条|个|列)|每[一个家项行条笔列种人组]|全部记录|各(?:自|个|家|项)|\b(?:each|every|all rows)\b/iu
const limited=/其中|选中|选区|只[取给算看做]|仅|前[一二三四五六七八九十\d]+|倒数|超过|大于|小于|低于|高于|不满|筛选|符合|满足|条件|除外|指定|跳过|排除|第[一二三四五六七八九十\d]+[行列]?(?:至|到)|\b[A-Z]{1,3}\d+\s*[:：]\s*[A-Z]{1,3}\d+\b/iu

// An explicit destination is different from a reference to a selection or
// a source column. Only an unambiguous spoken location can override the
// classifier's guess that the user meant yesterday's highlighted cells.
export function spokenDestination(raw:string) {
  const assignments=Array.from(raw.normalize('NFKC').replace(/\s+/gu,'')
    .matchAll(/(?:写入|放在|填到|填入|加到|写到|存到|放到|在)(空白的?|空着的?)?第([一二两三四五六七八九十\d]+)([行列])(?!至|到|和|与|、|以及|之[后前]|的?[上下左右]面)/gu))
  if(assignments.length!==1)return
  const [,empty,index,unit]=assignments[0]!
  const n=spokenOrdinal(index!)
  if(n)return {unit,index:n-1,blank:!!empty}
}

// Rows and columns are symmetric. Choose an orientation by matching the
// requested measures to actual headers. No application-specific column names.
export function describeTable(sample:Sample,instruction:string,chartAxis?:Table['seriesBy'], measureCue?:(name:string,category:string)=>boolean,
  recordCue?:(name:string)=>boolean):Table|undefined{
  const {cells}=sample
  const origin=parseRange(sample.range)
  if(cells.length<2||!cells[0]||cells[0].length<2)return
  const build=(rows:boolean)=>{
    const lines=rows?cells[0]!.map((_,c)=>cells.map(row=>row[c])):cells
    const header=lines[0]!.map(value)
    if(typeof header[0]!=='string'||!header[0].trim())return
    const body=lines.slice(1)
    while(body.length&&(!String(value(body.at(-1)![0])??'').trim()||sum.test(String(value(body.at(-1)![0])).trim())))body.pop()
    if(body.length<2||body.some(r=>!String(value(r[0])??'').trim()||sum.test(String(value(r[0])).trim())))return
    const axis=(index:number,name:string):Axis=>{
      const r=origin.r0+(rows?index:1),c=origin.c0+(rows?1:index)
      return {index,name:name.trim(),range:rangeAddress({r0:r,c0:c,r1:r+(rows?0:body.length-1),c1:c+(rows?body.length-1:0)})}
    }
    const measures=header.flatMap((name,index)=>index&&typeof name==='string'&&name.trim()&&body.every(r=>numeric(r[index]))?
      [axis(index,name)]:[])
    if(!measures.length||new Set(measures.map(m=>m.name)).size!==measures.length)return
    return {seriesBy:rows?'rows':'columns',category:axis(0,header[0]),measures,records:body.length} as Table
  }
  const a=build(false),b=build(true)
  if(!a||!b)return a??b
  // In a follow-up to a verified plot, record labels can also look like
  // headers in a transposed view. Keep the orientation of the plot.
  if(chartAxis==='columns'||chartAxis==='rows')return chartAxis==='columns'?a:b
  if (recordCue) {
    // A query solely about names has no numeric header to score. Look
    // for positive evidence on one axis, never infer it from a zero hit.
    const matches = (t: Table) => Array.from({ length: t.records }, (_, i) =>
      value(t.seriesBy === 'columns' ? cells[i + 1]![0] : cells[0]![i + 1]),
    ).some((v) => typeof v === 'string' && recordCue(v))
    const candidates = [a, b].filter(matches)
    return candidates.length === 1 ? candidates[0] : undefined
  }
  const score=(t:Table)=>t.measures.reduce((n,m)=>n+(instruction.includes(m.name)?m.name.length:0),0)
  if(score(a)!==score(b))return score(a)>score(b)?a:b
  // A row label can look exactly like a column label. Use the orientation
  // of repeated record formulas before resorting to a unique spoken alias.
  const columns=new Set<number>(),rows=new Set<number>()
  cells.forEach((line,r)=>line.forEach((cell,c)=>{
    const formula=(cell as Data)?.formula
    if(typeof formula!=='string'||!/^=[A-Z0-9()+.$*/\- ]{1,220}$/iu.test(formula))return
    for(const m of formula.matchAll(/[A-Z]{1,3}\$?\d+/giu)){
      let ref
      try{ref=parseRange(m[0])}catch{continue}
      const sameRow=ref.r0===r+origin.r0,sameColumn=ref.c0===c+origin.c0
      if(sameRow&&!sameColumn)columns.add(r)
      if(sameColumn&&!sameRow)rows.add(c)
    }
  }))
  if(columns.size>=2&&!rows.size)return a
  if(rows.size>=2&&!columns.size)return b
  if(measureCue){
    const candidates=[a,b].filter(t=>t.measures.some(m=>measureCue(m.name,t.category.name)))
    if(candidates.length===1)return candidates[0]
    if(candidates.length>1)return
  }
  const aliases=(t:Table)=>spokenHeaders(t,instruction).slice(1).filter(h=>h.spoken).length
  if(aliases(a)!==aliases(b))return aliases(a)>aliases(b)?a:b
}

const chartTypes:Record<string,string>={
  柱状图:'bar',条形图:'horizontal',折线图:'line',面积图:'area',饼图:'pie',环形图:'donut',圆环图:'donut'
}
// Match the requested shape before the chart title. A quoted title can
// itself contain another chart type or field. Never rewrite its contents.
function chartRequest(text:string){
  const label=/(?:标题|图(?:表)?的?名字|图名)(?:就)?(?:叫|是|为|定为|写成?|用)[：:，,\s]*[“「"]?([^，,。；;”」"\n]{1,64})[”」"]?[。]?$/u.exec(text)
  const request=(label?text.slice(0,label.index):text).replace(/(?<=\p{Script=Han})[。\s]+(?=\p{Script=Han})/gu,'')
  const names=Object.keys(chartTypes).filter(k=>request.includes(k))
  const keys=names.filter(k=>!names.some(other=>other!==k&&other.includes(k)&&!request.replaceAll(other,'').includes(k)))
  const kind=keys.length===1&&!/堆叠|组合|正负|不[要用是]|改成|还是|或|换成|横向|竖向/u.test(request)?chartTypes[keys[0]!]:undefined
  return {request,label,kind}
}
// Keep the control verb separate from the quoted chart title. A
// homophone of 画 can open a review, never authorize a write by itself.
export function spokenChart(text:string){
  if(text.length>180||!text.includes('图'))return
  const {label,kind,request}=chartRequest(text)
  if(!kind||!label||/[?？]|怎么|为什么|能否|是否|要不要|可以吗|举例|还是|如果|再把|然后|分别|顺便/u.test(request))return
  const clean=request.replace(/[\s，,。、]/gu,'')
  const cue=/^(?:(?:先|再|请你?|帮我|给我|替我|麻烦你?|接着))*(?:拿|用|以|把|将|根据|按)([\p{Script=Han}a-zA-Z\d]{1,20}?(?:跟|与|和)[\p{Script=Han}a-zA-Z\d]{1,20}?)(画|化|绘制|做|生成|创建|插入)(?:出|成)?(?:一|1)?(?:个|张|幅)?([\p{Script=Han}]{1,4}图)(?:吧|呗|就行)?$/u.exec(clean)
  if(!cue||!Object.hasOwn(chartTypes,cue[3]!)||chartTypes[cue[3]!]!==kind)return
  return {fields:cue[1]!,verb:cue[2]!,kind,title:label[1]!.trim()}
}

// Parse the inverse order too: a single named chart, then a categorical
// comparison. Capture the two labels independently of any workbook.
// They still need to resolve against the inspected sheet at execution.
function chartComparison(text:string){
  if(text.length>180||!text.includes('图')||limited.test(text)||
      /[?？]|要不要|能不能|怎么|如果|能否|还是|分别|再把|然后|顺便|另外|同时|以及|改成|排序|选中|筛选|撤销/u.test(text))return
  const {request,kind,label}=chartRequest(text)
  if(!kind||!label)return
  const parts=/^(?:请你?|麻烦你?|替我|帮我|给我|先|再)*(?:画|绘制|做|生成|创建|插入)(?:出)?[一1]?[个张幅]?(\p{Script=Han}{1,4}图)(?:用来|来)?(?:对比|比较|对照)(?:每个|各个|各|每家)?([\p{Script=Han}A-Za-z]{2,15}?)的([\p{Script=Han}A-Za-z]{2,18})$/u.exec(request.replace(/[\s，,。、]/gu,''))
  if(!parts||chartTypes[parts[1]!]!==kind)return
  return {kind,category:parts[2]!,measure:parts[3]!,title:label[1]!.trim()}
}

export function chartAgreement(text:string,local:string){
  const x=chartComparison(text),y=chartComparison(local)
  if(x||y)return !!x&&!!y&&!!x.title&&x.kind===y.kind&&x.title===y.title&&x.category===y.category&&
    (x.measure===y.measure||x.measure.length===y.measure.length&&pinyin(x.measure,{toneType:'none'})===pinyin(y.measure,{toneType:'none'}))
  const a=spokenChart(text),b=spokenChart(local)
  return !!a&&!!b&&a.kind===b.kind&&a.title===b.title&&a.fields===b.fields&&
    (a.verb!=='化'&&b.verb!=='化'||a.verb==='画'||b.verb==='画')
}

function namedMeasures(table:Table,text:string){
  return table.measures.filter(m=>text.includes(m.name)&&
    !table.measures.some(other=>other!==m&&other.name.includes(m.name)&&!text.replaceAll(other.name,'').includes(m.name)))
}

// Recover a named axis from two non-literal readings only if both form
// exactly the same category/measure relation. The authenticated reading
// must have the original tones. Never rewrite a title or a category value.
function chartAxes(table:Table,raw:string,alternate:string,sample:Sample){
  const category=table.category.name
  const byRow=table.seriesBy==='rows'
  const names=byRow?sample.cells[0]!.slice(1):sample.cells.slice(1).map(row=>row[0])
  const axis=(text:string)=>{
    const compact=text.replace(/[\s，,。、]/gu,'')
    const fields=spokenHeaders(table,compact).filter(h=>h.index&&(h.spoken||compact.includes(h.name)))
    if(fields.length!==1||compact.split(category).length!==2)return
    const {index,name,spoken}=fields[0]!
    const token=spoken??name
    if(!/^\p{Script=Han}{2,15}$/u.test(token)||compact.split(token).length!==2||
       names.some(cell=>String(value(cell)).trim()===token))return
    const tail=compact.split(category)[1]!.replace(/^的/u,'')
    if(!tail.startsWith(token)||!/^(?:人数|金额|数值|数量|次数|总数|件数|数|量)?$/u.test(tail.slice(token.length)))return
    return {index,name,token,tail:tail.slice(token.length)}
  }
  const a=axis(raw),b=axis(alternate)
  if(!a||!b||a.index!==b.index||a.tail!==b.tail||!raw.includes(a.token)||!alternate.includes(b.token)||
     pinyin(a.token,{toneType:'num'})!==pinyin(a.name,{toneType:'num'}))return
  return [raw.replace(a.token,a.name),alternate.replace(b.token,b.name)] as const
}

// After the scoped planner has authorized only addChart, a fully named
// relation is enough to construct the operation. Never guess a range from
// an example, the previous action or the position of the real pointer.
export function tableChart(doc:WorkDocument,scope:WorkScope,text:string) {
  if(scope.intent!=='edit'||scope.actions.length!==1||scope.actions[0]!=='addChart'||scope.selected||
      scope.ranges.length||doc.view.sheets.length!==1||limited.test(text))return
  const [tab]=doc.view.sheets
  const table:Table|undefined=tab.table
  if(!table||tab.truncated||table.records>120)return
  const {request:raw,label,kind}=chartRequest(text)
  if(!kind)return
  let request=raw,alternate='',confirmedAxes=false
  if(scope.chartLocal){
    const witness=chartRequest(scope.chartLocal)
    if(witness.kind&&witness.kind!==kind)throw Error('两次识别的图表类型不一致，请确认图形')
    alternate=witness.request
    const axes=witness.kind===kind&&tab.samples?.[0]&&chartAxes(table,raw,alternate,tab.samples[0])
    if(axes){
      [request,alternate]=axes
      confirmedAxes=true
    }
    for(const {spoken,name} of spokenHeaders(table,raw)){
      if(!axes&&spoken&&witness.request.includes(name)&&raw.split(spoken).length===2)
        request=request.replace(spoken,name)
    }
  }
  if(!request.includes(table.category.name))return
  // If the chart is not explicitly named, require the two axes to be
  // identified together. Do not turn a request for analysis into a chart.
  if(!label&&(!/(?:和|与|、|跟|对比|对照|这[两2][行列]|作为|做[横纵]轴)/u.test(request)||
     /标题|图名|名字|图叫|命名|不要|空白|留空|颜色|[红蓝绿黄黑白]色|划分|计算|求和|分布|单独|分别|差值|差额|相减|差异率|差距图|取前|按大小|占比|求|标注/u.test(request)))return
  if(/排序|倒序|降序|升序|合计|总计|平均|排名|筛|分组|图例|轴|百分比|配色|数据标签|横向|竖向|转置|按行|按列|重叠|对数|累计|显示|同比|环比|汇总|前几|最后|[a-z]+\d+/iu.test(request))return
  const completed=scope.chartLocal&&completedMeasure(table,request,alternate)
  if(completed===null)throw Error('没有确认要画的指标，请说出完整表头')
  const measures=completed?[completed]:namedMeasures(table,request)
  if(measures.length!==1||!request.replaceAll(measures[0]!.name,'').includes(table.category.name))return
  const byRow=table.seriesBy==='rows',m=measures[0]!
  if(scope.directChart){
    const comparison=chartComparison(text)
    if(comparison){
      if(!confirmedAxes||comparison.category!==table.category.name||!scope.chartLocal||
          !chartAgreement(text,scope.chartLocal))return
    }else{
      const pair=spokenChart(text)?.fields
      const a=table.category.name.replace(/\s+/gu,''),b=m.name.replace(/\s+/gu,'')
      if(!pair||!['和','跟','与'].some(c=>pair===a+c+b||pair===b+c+a))return
    }
  }
  const cat=parseRange(table.category.range)
  const data=parseRange(m.range)
  const index=byRow?cat.c0:cat.r0
  const sample=tab.samples[0] as Sample
  const names=byRow?sample.cells[0]!.slice(1):sample.cells.slice(1).map(row=>row[0])
  if(!index||names.some(cell=>value(cell)!=null&&String(value(cell)).trim()&&request.includes(String(value(cell)))))return
  const range=rangeAddress({r0:cat.r0-(byRow?0:1),c0:cat.c0-(byRow?1:0),r1:data.r1,c1:data.c1})
  return {operations:[{op:'addChart',sheetId:tab.sheetId,chartId:randomUUID(),title:label?.[1]?.trim()??m.name,
    kind,range,headers:true,seriesBy:table.seriesBy,category:0,series:[m.index]}]}
}

export async function spokenTableChart(doc:WorkDocument,scope:WorkScope,text:string,
  ask:(p:string)=>Promise<Record<string,unknown>>){
  const plan=tableChart(doc,scope,text)
  const op=plan?.operations[0]
  if(!op||!scope.chartLocal||/[“「"]/u.test(text))return plan
  const other=chartRequest(scope.chartLocal).label?.[1]?.trim()
  if(other&&chartRequest(text).label)op.title=await resolveSpokenLabel(doc,op.title,other,ask)
  return plan
}

// The chart store takes one rectangle plus an explicit projection. A
// planner can instead return disjoint axes. Join only complete, parallel
// axes of this inspected table, with every series authorized by name.
// Cell writes and format operations must never use this representation.
export function projectChartRanges(doc:WorkDocument,scope:WorkScope,text:string,op:Data){
  if(op.op!=='addChart'||op.kind==='scatter'||typeof op.range!=='string'||!/[，,、]/u.test(op.range)||
      scope.selected||scope.ranges.length||limited.test(text))return
  const tab=doc.view.sheets.find((s:Data)=>s.sheetId===op.sheetId)
  const table:Table|undefined=tab?.table
  if(!table||tab.truncated||!text.includes(table.category.name))return
  const measures=namedMeasures(table,text)
  if(!measures.length||(['pie','donut'].includes(op.kind)&&measures.length>1))return
  const parts=op.range.split(/[，,、]/u)
  if(parts.length!==1+measures.length)return
  const boxes=parts.map((part:string)=>parseRange(part.trim()))
  const first=boxes[0]!
  const rows=table.seriesBy==='rows'
  const axes=[table.category,...measures].map(a=>parseRange(a.range))
  const head=axes[0]!
  const lead=(rows?head.c0:head.r0)-(rows?first.c0:first.r0)
  if(lead!==0&&lead!==1)return
  for(const axis of axes){
    if(!boxes.some((b:typeof head)=>b.r0===axis.r0-(rows?0:lead)&&b.c0===axis.c0-(rows?lead:0)&&
        b.r1===axis.r1&&b.c1===axis.c1))return
  }
  const last=axes.at(-1)!
  Object.assign(op,{range:rangeAddress({r0:head.r0-(rows?0:lead),c0:head.c0-(rows?lead:0),r1:last.r1,c1:last.c1}),
    headers:!!lead,seriesBy:table.seriesBy,category:0,series:measures.map(m=>m.index)})
}

// Keep just the kind of the previous verified batch. An undo of one
// property must not silently revert other properties or an earlier task.
const undoKinds:Record<string,string>={加粗:'bold',斜体:'italic',下划线:'underline',底色:'background',背景色:'background',
  字色:'color',文字颜色:'color',字号:'fontSize',对齐:'align',边框:'border',数字格式:'numberFormat',
  格式:'format',样式:'format',表头格式:'header',表头样式:'header',图表:'addChart',公式:'formula'}
// A backward reference to a whole table edit cannot name another
// workbook, a cell, or an arbitrary earlier point in time. Keep it
// distinct from both a generic undo and a chart / formatting request.
const recentWrite = '(?:(?:刚才|刚刚|刚|上一步|上一次)(?:对(?:这张)?表格?的(?:[那这](?:一|1)?[笔次个处])?(?:修改|改动|更改)|(?:那下|那次)?改表格的(?:动作|操作|[这那]一步))|' +
  '在?(?:这张)?表格?[里中](?:刚才|刚刚|刚)改的[这那](?:一|1)[步次笔])'
const reverseWrite = '(?:撤销掉?|撤掉|撤回[来去]?|还原|退回)(?:一下)?'
// A sheet mentioned only in the lead does not identify the edit.
// Resolve the singular reference using a fresh numeric write receipt.
const singleWrite = new RegExp('^(?:' +
  '(?:请你?|帮我|替我|给我|麻烦你?)?[把将](?:这张)?表格?[里中](?:刚才|刚刚|刚)改的[那这](?:一|1)?条[，,]?' +
  reverseWrite + '(?:了|吧|就好)?[。！!]?|' +
  '(?:我(?:正在|正|在)?)?看着(?:这张)?表格?呢[，,？?]?(?:快点?|赶紧|马上)?(?:请你?|帮我|给我|替我)?' +
  reverseWrite + '(?:刚才|刚刚|刚)(?:[那这][一1](?:[下笔处](?:改的|改动|更改|修改)|步)|改的[那这][一1][笔处])(?:吧|就好)?[。！!]?)$','u')
const lastWrite = new RegExp('^(?:麻烦你?|请你?|帮我|给我|替我){0,3}(?:' +
  reverseWrite + recentWrite + '|(?:把|将)?' + recentWrite + '[，,]?(?:帮我|给我|替我)?' + reverseWrite +
  ')(?:[，,]?(?:吧|就好|就行|好吗|好不好))?[。.!！]?$', 'u')
// Existing workbook commands have their own confirmation rules. Do
// not reclassify one reading of a known table edit as a cell request.
export function cellUndoWords(raw:string){
  const explicit=sheetContentUndo(raw)
  if(explicit||raw.length>54||!raw.includes('撤'))return explicit
  if(!lastWrite.test(raw.replace(/ /gu,'')))return spokenCellRollback(raw)
}
export function undoWrite(raw:string){
  if(latestEditOnly(raw,'sheet')||latestDistinctCell(raw)||cellUndoWords(raw))return true
  if(raw.length>54 || !raw.includes('表') || !/撤|还原|退回/u.test(raw) || /[\r\n]/u.test(raw))return false
  const words=raw.replace(/ /gu,'')
  if(/[？?]$/u.test(words)&&!/(?:好吗|好不好)[？?]$/u.test(words))return false
  if(/好吗|好不好/u.test(words)&&!/^(?:请|帮我|麻烦|给我|替我)/u.test(words))return false
  return singleWrite.test(words)||lastWrite.test(words.replace(/[?？]$/u,''))
}
export function sheetUndoKind(text:string){
  if(latestDistinctCell(text))return 'distinctCell'
  if(cellUndoWords(text) || (text.length<=54 && singleWrite.test(text.replace(/ /gu,''))))return 'singleCell'
  if(undoWrite(text))return 'sheetEdit'
  // An object can precede the verb. “Keep the data” constrains chart
  // undo to a batch containing only an insertion, never a cell write.
  const words=text.replace(/\s+/gu,'')
    // A homophone in a final *keep* clause may only restrict a chart
    // undo. Do not repair the object being undone or the verb.
    .replace(/(\p{Script=Han}{2})(?=(?:都|要|还|照样)*(?:留着|保留|保持原样|照旧)[。.!！]*$)/u,
      noun=>['公式','数据','数字'].find(field=>pinyin(noun,{toneType:'num'})===pinyin(field,{toneType:'num'}))??noun)
  // The recognizer sometimes punctuates a spoken “吧” as a question.
  // Only accept this medial break before a complete preservation clause.
  const head=words.replace(/(?:[，,]|(?<=吧)[?？])?(?:表格?里?的?)?(?:(?:前面|之前|先前|原来|原有)的)?(?:数[字据]|原始数据|单元格|公式|其他内容|(?:刚才|刚刚|上一步)?(?:加|算|填|写)(?:出来|上|入)?的(?:[那这]?(?:一|几)?[行列]|[那这]些))(?:都|要|还|照样)*(?:留着|保留|保持原样|照旧)[。.!！]*$/u,'')
  const topic=/^(?:请你?|麻烦你?|帮我|替我|给我|把)*(?:刚才|刚刚|刚(?=添?加|插入|做|画|设置|调整|改)|上一次|上一步|最后一步|最后(?=[那这][张个]图))(?:添加|插入|做|画|设置|调整|加(?!粗)|改)?的?(?:[这那](?:张|个|次|项))?(.{1,5}?)(?:还是|先|给我|帮我)*(?:撤销|还原|退回|撤了)(?:一下)?(?:吧|了)?[。.!！]*$/u.exec(head)
  // Recover the short time qualifier only between an explicit undo
  // and an explicit operation. Do not repair the verb or its object.
  const directive=head.replace(/(撤销|还原|退回)(一下)?(\p{Script=Han})(?=(?:添加|插入|加|做|画|设置|调整|改)的)/u,
    (all,action,once,ch)=>pinyin(ch,{toneType:'num'})==='gang1'?action+(once??'')+'刚':all)
  const verb=/^(?:请你?|麻烦你?|帮我|替我|给我)*(?:撤销|还原|退回)(?:一下)?(?:刚才|刚刚|上一次|上一步|最后一步|刚(?=添?加|插入|做|画|设置|调整|改))?的?(?:设置|修改|调整|插入|添加|写入|加(?=的)|做|画)?的?(?:[这那](?:张|个|次|项))?(.{1,5}?)(?:的?(?:操作|设置|修改|调整))?[。.!！]*$/u.exec(directive)
  const label=(topic??verb)?.[1]
  if(!label)return
  const name=label==='图'?'图表':label
  const kind=Object.hasOwn(undoKinds,name)?undoKinds[name]:undefined
  return kind==='addChart'||head===words?kind:undefined
}
export function sheetUndoKinds(ops:Data[]){
  if(!ops.length)return []
  if(ops.length===1&&ops[0]!.op==='addChart')return ['addChart']
  if(ops.every(op=>op.op==='write'&&Array.isArray(op.cells)&&op.cells.length&&op.cells.flat().every((v:Data)=>v?.formula)))return ['formula']
  if(ops.every(op=>op.op==='write'&&op.sheetId&&op.range&&Array.isArray(op.cells)&&op.cells.length&&
      op.cells.flat().every((value:Data)=>!value?.formula)))return ['sheetEdit']
  if(!ops.every(op=>op.op==='format'))return []
  const kinds=['format']
  if(ops.every(op=>parseRange(op.range).r1===0)||ops.every(op=>parseRange(op.range).c1===0))kinds.push('header')
  const attributes=[...new Set(ops.flatMap(op=>Object.keys(op.format)))]
  if(attributes.length===1&&ops.every(op=>op.format[attributes[0]!]!==false))kinds.push(attributes[0]!)
  return kinds
}

// Normalize chart semantics before the host sees the write. Only change
// axes inside the requested rectangle, never grow it past the bound range.
export function checkTablePlan(doc:WorkDocument,scope:WorkScope,text:string,ops:Data[]){
  if(scope.intent!=='edit')return
  if(ops.length===1&&ops[0]?.op==='addChart'&&scope.actions.join()==='addChart'){
    const {kind}=chartRequest(text)
    const other=scope.chartLocal&&chartRequest(scope.chartLocal).kind
    if(kind&&other&&kind!==other)throw Error('两次识别的图表类型不一致，请确认图形')
    // These two kinds share their data contract. Preserve all other
    // explicitly requested options, axes, series and the selected area.
    if((kind==='bar'||kind==='horizontal')&&['bar','horizontal'].includes(ops[0].kind))ops[0].kind=kind
  }
  if(scope.selected)return
  const target=spokenDestination(text)
  const full=each.test(text)&&!limited.test(text)
  for(const tab of doc.view.sheets as Data[]){
    const changes=ops.filter(o=>o.sheetId===tab.sheetId)
    if(!changes.length)continue
    if(scope.actions.length===1&&scope.actions[0]==='format')verifyHeader(tab.samples[0],changes,text)
    if(target&&scope.actions.includes('write')){
      const column=target.unit==='列'
      const sample=tab.samples[0] as Sample|undefined
      for(const op of changes.filter(o=>o.op==='write')){
        const box=parseRange(op.range)
        if((column?box.c0:box.r0)!==target.index||(column?box.c1:box.r1)!==target.index)
          return '只能写入指定的第'+(target.index+1)+target.unit
        if(target.blank&&target.index<(column?tab.lastUsedColumn:tab.lastUsedRow)){
          if(!sample||tab.truncated)throw Error('无法确认目标区域为空，未写入')
          const occupied=column?sample.cells.map(row=>row[target.index]):sample.cells[target.index]??[]
          if(occupied.some(c=>(c as Data)?.formula||value(c)!=null&&value(c)!==''))throw Error('指定位置已有内容，已保留原表')
        }
      }
    }
    if(tab.truncated&&full)throw Error('没有读完全部记录，请指定完整区域再处理')
    const table:Table|undefined=tab.table
    if(!table||tab.truncated)continue
    const byRow=table.seriesBy==='rows'
    const source=parseRange(table.category.range)
    const start=byRow?source.c0:source.r0
    const end=start+table.records-1
    const axis=byRow?source.r0:source.c0
    const metrics=namedMeasures(table,text)
    if(metrics.length&&!/(?:按行|按列|行系列|列系列|行列互换|转置)/u.test(text)){
      for(const op of changes.filter(o=>o.op==='addChart'&&o.kind!=='scatter')){
        const b=parseRange(op.range)
        const from=byRow?b.c0:b.r0,to=byRow?b.c1:b.r1
        if((byRow?b.r0:b.c0)!==axis||from<start-1||from>end||to>end)continue
        if(metrics.some(m=>axis+m.index>(byRow?b.r1:b.c1)))return '要比较的数值列不在图表内，请保留分类和指定系列'
        if(full&&(from>start||to!==end))return '图表少了部分记录，请核对数据范围'
        if(['pie','donut'].includes(op.kind)&&metrics.length!==1)continue
        Object.assign(op,{seriesBy:table.seriesBy,headers:from===start-1,category:0,series:metrics.map(m=>m.index)})
      }
    }
    if(!scope.formulas||!full)continue
    const covered=new Map<number,Set<number>>()
    for(const op of changes.filter(o=>o.op==='write')){
      const box=parseRange(op.range)
      op.cells.forEach((line:Data[],i:number)=>line.forEach((cell,j)=>{
        if(!cell?.formula)return
        const record=byRow?box.c0+j:box.r0+i
        if(record<start||record>end)return
        const target=byRow?box.r0+i:box.c0+j
        if(!covered.has(target))covered.set(target,new Set())
        covered.get(target)!.add(record)
      }))
    }
    if(!covered.size||[...covered.values()].some(points=>points.size!==table.records))
      return '需要对 '+table.records+' 条记录逐项写公式，完整数据在 '+table.category.range+'。逐条检查行列边界，勿遗漏。'
  }
}
