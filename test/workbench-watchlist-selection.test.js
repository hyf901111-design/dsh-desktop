import { expect, it } from 'vitest'
import { plannedWatchlistLink, watchlistSelectionRequest } from '../packages/dsh-research-task-runtime/workbench-library.js'
import { financialWidgetDefaults, financialWidgetSpec } from '../packages/dsh-research-task-runtime/financial-widget-contract.js'
import { workbenchScopeDeficits, layoutWorkbench } from '../packages/dsh-research-task-runtime/workbench-plan.js'

// Configuration only. No quote data or placeholder history.
const securities=[
 {market:'SH',code:'600519',name:'贵州茅台'},
 {market:'SZ',code:'300750',name:'宁德时代'},
 {market:'SZ',code:'002594',name:'比亚迪'},
 {market:'SZ',code:'000333',name:'美的集团'}
]
const symbol=securities[0]
const request='点列表里的股票，旁边跟着看它最近 30 个交易日的日 K 和成交量。'
const panel=(widget,options,prompt='')=>({type:'financial-widget',title:widget,prompt,
 artifact:financialWidgetSpec({...financialWidgetDefaults(widget),...options})})
const list=()=>panel('watchlist',{symbols:securities})
const chart=(choices=securities)=>panel('quote',{symbols:[symbol],symbolChoices:choices,
 selectedSymbol:'SH:600519',visibleBars:30},'显示最近30个交易日日K与成交量，四只股票可切换')
it('links a single matching list and native quote instead of retaining a competing picker',()=>{
 const panels=[list(),chart()]
 const links=plannedWatchlistLink('做个自选股工作台，'+request,panels)
 expect(links).toEqual([{sourcePanel:0,targetPanel:1}])
 expect(panels[1].artifact.symbolChoices).toBeUndefined()
 expect(panels[1].artifact.visibleBars).toBe(30)
 expect(workbenchScopeDeficits({panels,links})).toEqual([])
 expect(workbenchScopeDeficits({panels})).toEqual([expect.objectContaining({expected:4,actual:1})])
 const frames=layoutWorkbench(panels)
 expect(frames[1].y).toBe(frames[0].y)
 expect(frames[1].x).toBeGreaterThanOrEqual(frames[0].width)
})
it('keeps different universes, separate tabs and ambiguous associations independent',()=>{
 const raw='自选列表点选联动日K线'
 for(const pair of [[list(),chart(securities.slice(0,2))],[list(),chart(),chart()],[list(),list(),chart()]]){
  expect(plannedWatchlistLink(raw,pair)).toBeUndefined()
 }
 expect(plannedWatchlistLink(raw,[list(),chart()],undefined,[{panelIndexes:[0]},{panelIndexes:[1]}])).toBeUndefined()
})
it.each([
 '自选股列表和日 K 线独立显示',
 '自选列表只联动新闻，日线看贵州茅台',
 '不要跟随自选，旁边放一个 K 线图',
 '自选股列出这几只，另放个看走势的面板',
 '自选股点击显示公告和新闻，K线在另一个页面',
 '在自选列表点选切换新闻，最新价格与日线放一张卡'
])('avoids unsolicited links: %s',text=>expect(watchlistSelectionRequest(text)).toBe(false))
