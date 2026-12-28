export type FinancialQuoteSource = 'default'|'backup'|'kraken'|'bitfinex'|'tushare'|'datapro'
export type FinancialNewsSource = 'sina'|'eastmoney'|'doubao'
export type FinancialDocumentWidget = 'research-reports'|'financial-filings'
export type FinancialFundamentalWidget = FinancialDocumentWidget|'disclosure'|'performance'|'cashflow'|'dividends'
export type FinancialWidgetSpec = {version:1;type:'financial-widget';widget:'watchlist'|'quote'|'indices'|'futures'|'news'|'announcements'|FinancialFundamentalWidget;title:string;symbols:Array<{code:string;market:string;name:string}>;symbolChoices?:Array<{code:string;market:string;name:string}>;period:string;adjustment:string;indicators:string[];market:string;query:string;selectedSymbol?:string;linkedWatchlistId?:string;linkedSourceId?:string;visibleBars?:number;study?:'close-drawdown';dataSource?:FinancialQuoteSource|FinancialNewsSource|'shfe';refreshMinutes?:number;refreshEnabled?:boolean;fundamentalPeriod?:'reported'|'annual'}
export const FINANCIAL_WIDGET_GUIDANCE: string
export const historyCapabilities: Readonly<Record<FinancialQuoteSource,Readonly<{periods:readonly string[];adjustments:readonly string[]}>>>
export const financialCryptoSources: readonly ('kraken'|'bitfinex')[]
export const financialMainlandSources: readonly ('tushare'|'datapro')[]
export const financialNewsSources: readonly FinancialNewsSource[]
export const financialDocumentWidgets: readonly ['research-reports','financial-filings']
export const financialFundamentalWidgets: readonly ['disclosure','performance','cashflow','dividends',...typeof financialDocumentWidgets]
export function financialFundamentalSymbol(symbol:unknown):boolean
export function financialWidgetDefaults(widget:string):FinancialWidgetSpec|null
export function financialWidgetSpec(value:unknown):FinancialWidgetSpec|null
export function financialWidgetDimensions(spec:unknown,initial?:boolean):{width:number;height:number}|undefined

export function financialWidgetPlanSpec(value: unknown,request?:string,panelText?:string): FinancialWidgetSpec|null
