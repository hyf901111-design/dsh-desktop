import {expect,it} from 'vitest'
import {homeGuideNativeBoardWidgetSeed} from '../scripts/lib/home-guide-native.mjs'
import {financialWidgetDefaults,financialWidgetSpec,synchronizeFinancialLinks} from '../packages/dsh-research-task-runtime/financial-widget-contract.js'
import {financialWidgetSourceId} from '../packages/dsh-research-task-runtime/financial-widget-sources.js'
import {homeGuideNativeBoardSymbols,starterWatchlistDocument} from '../packages/dsh-research-task-runtime/watchlist-board.js'

it('starts the demo with a populated Sina quote before linking and keeps the source across selections',()=>{
 const symbols=homeGuideNativeBoardSymbols()
 const watch=homeGuideNativeBoardWidgetSeed(financialWidgetDefaults('watchlist'),symbols)
 const quote=homeGuideNativeBoardWidgetSeed(financialWidgetDefaults('quote'),symbols)
 expect(watch).toMatchObject({symbols:symbols.slice(0,3),selectedSymbol:'SH:600900'})
 expect(financialWidgetSpec(quote)).toMatchObject({symbols:[symbols[1]],dataSource:'backup',period:'1d',adjustment:'none'})
 expect(financialWidgetSourceId(quote)).toBe('backup')
 for(const symbol of symbols){
  const nodes=synchronizeFinancialLinks([
   {id:'watch',containerSpec:{...watch,symbols,selectedSymbol:symbol.market+':'+symbol.code}},
   {id:'quote',containerSpec:{...quote,linkedWatchlistId:'watch'}},
  ])
  expect(nodes[1].containerSpec).toMatchObject({symbols:[symbol],dataSource:'backup',period:'1d',adjustment:'none'})
 }
})

it('leaves the ordinary starter board and library quote defaults unchanged',()=>{
 const starter=starterWatchlistDocument('starter').artifacts.find(n=>n.containerSpec.widget==='quote')
 expect(starter.containerSpec).toMatchObject({dataSource:'default',selectedSymbol:'SH:600900'})
 expect(financialWidgetDefaults('quote')).toMatchObject({dataSource:'backup',symbols:[]})
})
