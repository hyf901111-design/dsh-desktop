
import {expect,it} from 'vitest'
import {blankSheet,parseRange} from '../src/shared/spreadsheet/workbook'
import {automaticChartBox,chartDataBlock,spreadsheetChartSvg} from '../src/preload/spreadsheet/chart'

it('keeps adjacent calculated cells clear without adding them to the series or expanding for style-only cells',()=>{
 const sheet=blankSheet('inventory','记录')
 sheet.cellData={
   0:{0:{v:'仓库'},1:{v:'入库'},2:{v:'出库'},3:{v:'结存'},5:{v:'另一张表'}},
   1:{0:{v:'甲'},1:{v:69},2:{v:69},3:{f:'=B2-C2'},4:{s:'subtitle'}},
   2:{0:{v:'乙'},1:{v:41},2:{v:11},3:{f:'=B3-C3'}},
   3:{3:{v:0}},4:{0:{v:''}},5:{0:{v:'其他数据'}}
 }
 const range=parseRange('A1:C3')
 expect(chartDataBlock(sheet,range)).toEqual(parseRange('A1:D4'))
 expect(range).toEqual(parseRange('A1:C3'))
 expect(chartDataBlock(sheet,parseRange('B1:C2'))).toEqual(parseRange('B1:D4'))
})

it('places a chart beside its whole table or below it on a narrower screen and avoids a sibling',()=>{
 const table={x:0,y:0,right:500,bottom:180}
 const wide={width:1060,height:490}
 const first=automaticChartBox(table,wide,[])
 expect(first.x).toBeGreaterThan(table.right)
 const narrow=automaticChartBox(table,{width:620,height:520},[])
 expect(narrow.y).toBeGreaterThan(table.bottom)
 expect(narrow.x+narrow.width).toBeLessThanOrEqual(620)
 const second=automaticChartBox(table,wide,[first])
 expect(second.x+second.width).toBeLessThan(first.x)
 expect(second.y).toBeGreaterThan(table.bottom)
 expect(automaticChartBox(table,{width:820,height:450},[])).toMatchObject({x:512,width:308})
})

it.each(['line','bar','area'] as const)('labels every short %s category when it fits and preserves dense-axis sampling',kind=>{
 const chart={chartId:'c',sheetId:'s',range:'A1:G2',title:'车辆',kind,headers:true}
 const draw=(labels:string[],width:number)=>spreadsheetChartSvg(chart,{variant:kind,source:'表',categoryName:'地点',
   labels,xValues:labels.map(Number),displayedValues:labels.map((_,i)=>[String(i)]),
   series:[{name:'数量',hasName:true,values:labels.map((_,i)=>i)}]},width)
 const stops=['西口','东岸','中山路','南街','北门','桥头']
 for(const width of [540,720]){
  const html=draw(stops,width)
  expect([...html.matchAll(/<title>([^<]+)<\/title>/gu)].map(m=>m[1])).toEqual(stops)
  expect(html.match(/class="hit"/gu)).toHaveLength(stops.length)
 }
 const dense=draw(stops.map(s=>s+'到达站'),300)
 expect(dense.match(/<title>/gu)).toHaveLength(5)
 expect(dense.match(/class="hit"/gu)).toHaveLength(stops.length)
 expect(draw([...stops,'<东>'],540)).toContain('<title>&lt;东&gt;</title>')
})
