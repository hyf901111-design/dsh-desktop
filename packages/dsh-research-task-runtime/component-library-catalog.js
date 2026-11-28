import {financialWidgetDefaults} from './financial-widget-contract.js'

export const componentLibraryCategories=Object.freeze([
 {id:'market',name:'市场行情',icon:'quote',widgets:['watchlist','quote','indices','futures']},
 {id:'information',name:'资讯与研报',icon:'news',widgets:['news','announcements','research-reports']},
 {id:'financials',name:'公司财务',icon:'disclosure',widgets:['disclosure','performance','cashflow','dividends','financial-filings']},
 {id:'tools',name:'画布工具',icon:'calendar',widgets:['calendar']}
])

// One catalog for research, notes and the workbench planner.
export function componentLibraryBuiltins(){
 return componentLibraryCategories.flatMap(({id:category,widgets})=>widgets.map(widget=>({
  id:'builtin-'+widget,widget,category,name:widget==='calendar'?'日历':financialWidgetDefaults(widget).title
 })))
}
