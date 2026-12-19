import {advancedChartView} from '../../../packages/dsh-research-task-runtime/advanced-chart-view.js'
import {cartesianChartSvg} from '../../../packages/dsh-research-task-runtime/cartesian-chart-artifact.js'
import {specialChartView,type ChartGeometryNode} from '../../../packages/dsh-research-task-runtime/special-chart-view.js'
import {address,chartSourceRows,parseRange,type Cell,type Range,type Sheet,type WorkbookChartLayout,type WorkbookChart,type WorkbookChartKind} from '../../shared/spreadsheet/workbook'
import type {SheetEngine} from './engine'

export const chartKindLabels:Record<WorkbookChartKind,string>={
 bar:'柱状图',horizontal:'条形图',stackedBar:'堆叠柱状图',line:'折线图',step:'阶梯图',area:'面积图',
 combo:'组合图',pie:'饼图',donut:'环形图',scatter:'散点图'
}

export const escapeSheetText=(value:unknown)=>String(value??'').replace(/[&<>"']/g,character=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]!))

const svgNode=(node:ChartGeometryNode):string=>typeof node==='string'?escapeSheetText(node):
 '<'+node.tag+Object.entries(node.attributes).map(([name,value])=>' '+name+'="'+escapeSheetText(value)+'"').join('')+'>'+node.children.map(svgNode).join('')+'</'+node.tag+'>'
const isEmpty=(value:unknown)=>value===null||value===undefined||value===''
const isNumber=(value:unknown):value is number=>typeof value==='number'&&Number.isFinite(value)

export function inferChartFields(values:unknown[][],byRows:boolean,headers:boolean,size:number){
 const length=byRows?(values[0]?.length??0):values.length
 return Array.from({length:size},(_,field)=>{
  const cells=Array.from({length:Math.max(0,length-Number(headers))},(_,i)=>{
   const point=i+Number(headers)
   return byRows?values[field]?.[point]:values[point]?.[field]
  }).filter(value=>!isEmpty(value))
  return {numeric:cells.length>0&&cells.every(isNumber),
   distinctLabels:new Set(cells.filter(value=>typeof value==='string')).size}
 })
}

export function spreadsheetChartData(engine:SheetEngine|undefined,chart:WorkbookChart){
 const sheet=engine?.model.getSheetBySheetId(chart.sheetId)
 if(!sheet)return
 const bounds=parseRange(chart.range)
 const range=sheet.getRange(chart.range),raw=range.getRawValues(),display=range.getDisplayValues()
 const projected=chartSourceRows(chart,bounds,(row,col)=>{
  const y=row-bounds.r0,x=col-bounds.c0
  return {raw:raw[y]?.[x],label:display[y]?.[x]}
 })
 const headers=chart.headers?projected.rows[0]:undefined
 const values=projected.rows.slice(chart.headers?1:0).flatMap(row=>{
  if(row.every(cell=>isEmpty(cell.raw))||chart.emptyValues==='skip'&&row.some(cell=>isEmpty(cell.raw)))return []
  if(chart.emptyValues!=='zero')return [row]
  return [row.map((cell,index)=>index>0&&isEmpty(cell.raw)?{raw:0,label:'0'}:cell)]
 })
 if(!values.length||values.some(row=>isEmpty(row[0]?.raw)||row.slice(1).some(cell=>!isNumber(cell.raw))))return
 if(chart.kind==='scatter'&&values.some(row=>!isNumber(row[0]?.raw)))return
 if(projected.composition&&(values.some(row=>Number(row[1]?.raw)<0)||!values.some(row=>Number(row[1]?.raw)>0)))return
 const series=projected.series.map((field,i)=>({
  name:String(headers?.[i+1]?.raw||(projected.byRows?String(bounds.r0+field+1)+' 行':address(0,bounds.c0+field).slice(0,-1)+' 列')),
  hasName:!isEmpty(headers?.[i+1]?.raw),
  values:values.map(row=>Number(row[i+1]?.raw))
 }))
 return {variant:chart.kind,source:sheet.getSheetName()+'!'+chart.range,categoryName:String(headers?.[0]?.raw||'X'),
  labels:values.map(row=>row[0]?.label||String(row[0]?.raw)),xValues:values.map(row=>Number(row[0]?.raw)),series,
  displayedValues:values.map(row=>row.slice(1).map(cell=>cell.label||String(cell.raw)))}
}
type ChartData=NonNullable<ReturnType<typeof spreadsheetChartData>>
// Standalone workbooks have no hover readout. For compact categories,
// use the actual hit bands so a visible peak never loses its name.
function categoryTicks(nodes:ChartGeometryNode[],labels:string[]){
 const isTick=(v:ChartGeometryNode)=>typeof v!=='string'&&v.tag==='text'&&
   typeof v.children[0]!=='string'&&v.children[0]?.tag==='title'&&v.attributes['text-anchor']==='middle'
 const first=nodes.find(isTick)
 if(!first||typeof first==='string')return nodes
 const bands=nodes.flatMap(v=>typeof v!=='string'&&v.tag==='rect'&&v.attributes.class==='hit'?[v.attributes]:[])
 if(bands.length!==labels.length||labels.some((s,i)=>!s||Array.from(s).length*12+12>Number(bands[i]?.width)))return nodes
 const ticks:ChartGeometryNode[]=labels.map((text,i)=>{
   const {x,width}=bands[i]!
   return {tag:'text',attributes:{x:Number(x)+Number(width)/2,y:first.attributes.y!,'text-anchor':'middle'},
     children:[{tag:'title',attributes:{},children:[text]},text]}
 })
 return nodes.flatMap(v=>v===first?ticks:isTick(v)?[]:[v])
}

export function spreadsheetChartSvg(chart:WorkbookChart,data:ChartData,width=540){
 let geometry
 if(chart.kind==='pie'||chart.kind==='donut'){
  geometry=specialChartView({variant:chart.kind,items:data.labels.map((label,index)=>({label,value:data.series[0]!.values[index]!}))},width)
  for(const node of geometry.elements){
   if(typeof node==='string')continue
   const index=node.attributes['data-inspect']
   if(index!==undefined)node.attributes.style='--sheet-sector-color:var(--sherlock-chart-'+(Number(index)%6+1)+')'
  }
 }else if(chart.kind==='scatter'){
  geometry=advancedChartView({variant:'scatter',xAxis:{label:data.categoryName,unit:''},yAxis:{label:data.series.length===1?data.series[0]!.name:'Y',unit:''},points:data.series.flatMap(series=>
   data.xValues.map((x,index)=>({x,y:series.values[index]!,label:data.labels[index]!,group:series.name})))},width)
 }else{
  geometry=cartesianChartSvg(data,width)
  if(chart.kind!=='horizontal'&&data.labels.length>5)geometry.elements=categoryTicks(geometry.elements,data.labels)
 }
 const elements=geometry.elements as ChartGeometryNode[]
 const markup=elements.filter(node=>typeof node==='string'||chart.gridlines!==false||node.attributes.class!=='grid').map(svgNode).join('')
 const pointLabels=chart.labels?elements.flatMap(node=>{
  if(typeof node==='string'||node.attributes['data-series']===undefined)return []
  const series=Number(node.attributes['data-series'])
  return node.children.flatMap(child=>{
   if(typeof child==='string'||child.attributes['data-point']===undefined||!['rect','circle'].includes(child.tag))return []
   const a=child.attributes,index=Number(a['data-point']),value=data.displayedValues[index]?.[series]
   if(!value)return []
   const horizontal=chart.kind==='horizontal'
   const x=child.tag==='circle'?Number(a.cx):Number(a.x)+Number(a.width)*(horizontal?1:.5)
   const y=child.tag==='circle'?Number(a.cy):Number(a.y)+Number(a.height)*(horizontal?.5:0)
   return ['<text class="ew-sheet-chart-label" x="'+(x+(horizontal?3:0))+'" y="'+(y+(horizontal?4:-5))+'" text-anchor="'+(horizontal?'start':'middle')+'">'+escapeSheetText(value)+'</text>']
  })
 }).join(''):''
 const hasAxes=chart.kind!=='pie'&&chart.kind!=='donut'
 const xTitle=hasAxes&&chart.axisX?'<text class="ew-sheet-chart-axis-title" x="'+geometry.width/2+'" y="'+(geometry.height+11)+'" text-anchor="middle">'+escapeSheetText(chart.axisX)+'</text>':''
 const yTitle=hasAxes&&chart.axisY?'<text class="ew-sheet-chart-axis-title" transform="translate(-6 '+geometry.height/2+') rotate(-90)" text-anchor="middle">'+escapeSheetText(chart.axisY)+'</text>':''
 const left=yTitle?-19:0
 const height=geometry.height+(xTitle?18:0)
 return '<svg data-ui-preserve role="img" aria-label="'+escapeSheetText(chart.title)+'" viewBox="'+left+' 0 '+(geometry.width-left)+' '+height+'">'+markup+pointLabels+xTitle+yTitle+'</svg>'
}

// A chart can use just two columns of a wider table. Include adjacent
// populated columns/rows for placement only, never in its data series.
export function chartDataBlock(sheet:Sheet|undefined,source:Range):Range{
 if(!sheet)return source
 const {r0,c0}=source
 let {r1,c1}=source
 const used=(cell:Cell)=>!!cell.f||cell.v!=null&&cell.v!==''
 const columns=new Set<number>()
 for(let r=r0;r<=r1;r++){
  const row=sheet.cellData[r]
  if(row)for(const [col,cell] of Object.entries(row))if(+col>c1&&used(cell))columns.add(+col)
 }
 while(columns.has(c1+1))c1++
 while(r1+1<sheet.rowCount){
  const row=sheet.cellData[r1+1]
  if(!row||!Object.entries(row).some(([col,cell])=>+col>=c0&&+col<=c1&&used(cell)))break
  r1++
 }
 return {r0,c0,r1,c1}
}

// Anchor in sheet coordinates, independent of the current scroll offset.
// In a narrow viewport use the space below the table rather than covering
// the results. Do not change a chart with a user-saved layout.
export function automaticChartBox(source:{x:number;y:number;right:number;bottom:number},
  available:{width:number;height:number},siblings:WorkbookChartLayout[]):WorkbookChartLayout{
 const margin=12,right=source.right+margin,below=source.bottom+margin
 const sideWidth=available.width-right,underHeight=available.height-below
 const beside={x:right,y:source.y+margin,width:Math.min(400,Math.max(260,sideWidth)),height:278,space:'sheet' as const}
 const under={x:source.x+margin,y:below,width:Math.min(400,Math.max(260,available.width-source.x-margin)),
  height:Math.min(278,Math.max(180,underHeight)),space:'sheet' as const}
 const options=sideWidth>=260||underHeight<180&&sideWidth>underHeight?[beside,under]:[under,beside]
 for(const box of options){
  for(const other of [...siblings].sort((a,b)=>a.y-b.y)){
   if(box.x<other.x+other.width+margin&&box.x+box.width+margin>other.x&&
      box.y<other.y+other.height+margin&&box.y+box.height+margin>other.y)box.y=other.y+other.height+margin
  }
  if(box.x+box.width<=available.width&&box.y+box.height<=available.height)return box
 }
 return options[0]!
}
