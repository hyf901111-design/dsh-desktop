export const HOME_WORKBENCH_PROVIDER='sherlock-home-workbench'
export const HOME_WORKBENCH_REQUEST_MISMATCH='演示仅接受当前固定研究需求，已停止自动执行。'
export const HOME_WORKBENCH_PATH='/sherlock/home-guide/workbench'
export const HOME_WORKBENCH_EVENT='home-guide/workbench'
export const HOME_WORKBENCH_PURPOSE='frozen-research-workbench-replay'
export const HOME_WORKBENCH_PROMPT='帮我搭一个白酒龙头研究工作台。比较茅台、五粮液和泸州老窖的股价、业绩、估值与分红，关联年报和最新公告。能切换公司、查看K线细节，并调整估值参数。'
export const HOME_WORKBENCH_AS_OF='2026-04-30'
export const HOME_WORKBENCH_TABS=Object.freeze([{id:'overview',name:'行情与业绩'},{id:'valuation',name:'估值与回报'},{id:'documents',name:'公告与关注'}])
export const HOME_WORKBENCH_PANELS=Object.freeze([
 {tab:'overview',role:'watchlist',title:'自选股',prompt:'为行情与业绩页创建自选列表，放入贵州茅台、五粮液和泸州老窖。选择公司后同步本页的个股行情、最新披露和业绩趋势，并保持三个页签的公司选择一致。',begin:8,complete:9},
 {tab:'overview',role:'quote',title:'个股行情',prompt:'跟随自选股显示当前公司的历史行情。使用截至2026年4月30日的不复权日线，展示收盘价、涨跌、成交量和K线指标，支持查看各交易日的明细。',parent:'watchlist',begin:9,complete:11},
 {tab:'overview',role:'disclosure',title:'最新披露',prompt:'跟随自选股列出当前公司2025年报和2026年一季报的营业收入、归母净利润及同比，同时列出年报基本每股收益和一季度经营现金流，标明披露口径。',parent:'watchlist',begin:9,complete:12},
 {tab:'overview',role:'performance',title:'业绩趋势',prompt:'绘制所选公司营业收入和归母净利润趋势，按亿元列出各期数值。支持切换2025年一季度至2026年一季度的单季数据与2023至2025年年度数据。',parent:'watchlist',begin:9,complete:13},
 {tab:'overview',role:'peers',title:'同业比较 · 固定三家公司',prompt:'并列比较贵州茅台、五粮液和泸州老窖的2025年营收、归母净利润、同比增速、加权ROE、经营现金流及按年报EPS计算的市盈率，固定展示三家公司。',begin:8,complete:14},
 {tab:'valuation',role:'watchlist',title:'自选股',prompt:'在估值与回报页复用三家白酒公司的自选列表。切换公司时联动估值输入、分红方案与盈利和现金流，并保留每家公司的估值参数。',begin:15,complete:15,reused:true},
 {tab:'valuation',role:'valuation',title:'估值输入',prompt:'对所选公司列出2025年报基本EPS和2026年4月30日收盘价。允许调整PE和盈利变化假设，按所选参数计算情景价格及其相对收盘价的变动。',parent:'watchlist',begin:15,complete:16},
 {tab:'valuation',role:'matrix',title:'PE × 盈利敏感性',prompt:'根据估值输入，把PE档位和相对年报EPS的盈利变化组合成敏感性矩阵。列出不同情景的每股测算价格，标出上游选中的组合，随参数变更重算。',parent:'valuation',begin:16,complete:17},
 {tab:'valuation',role:'dividend',title:'分红方案',prompt:'拆分所选公司2025年中期已实施分红和年度分配预案，列出税前每股金额、披露或实施日期。按4月30日收盘价计算参考收益率，并标明预案状态。',parent:'watchlist',begin:15,complete:18},
 {tab:'valuation',role:'cashflow',title:'盈利与现金回收',prompt:'比较所选公司2023至2025年归母净利润与经营活动现金流量净额，使用亿元并列图表及明细表，说明经营现金与归母利润的统计口径。',parent:'watchlist',begin:15,complete:19},
 {tab:'documents',role:'watchlist',title:'自选股',prompt:'在公告与关注页复用贵州茅台、五粮液和泸州老窖的自选列表。切换公司时更新公告资料，让报告阅读和财报解读跟随所选报告。',begin:20,complete:20,reused:true},
 {tab:'documents',role:'directory',title:'公告资料',prompt:'列出当前公司的2025年报、2026年一季报和年报中的利润分配预案，标明披露日期和审计、实施状态。提供官方PDF页码，选中文件时同步阅读与解读组件。',parent:'watchlist',begin:20,complete:21},
 {tab:'documents',role:'reader',title:'报告阅读',prompt:'跟随资料目录阅读当前所选报告。年报和季报展示本期、上期及同比财务指标，年报补充产品与销售渠道结构，分红预案展示每股金额和状态，并链接原文页。',parent:'directory',begin:21,complete:22},
 {tab:'documents',role:'analysis',title:'财报解读',prompt:'依据资料目录当前选择的公司和报告，分别列出分析维度、已披露事实与研究含义。注明口径和官方报告页码，切换报告时更新解读。',parent:'directory',begin:21,complete:23},
 {tab:'documents',role:'news',title:'行业资讯 · 固定三家样本',prompt:'汇集2026年4月17日至4月30日三家白酒公司的公开信息，包含盘后披露。按时间列出公司、事件类型、事实摘要、来源及原文链接，固定展示三家样本。',begin:20,complete:24}
])
const stages=[
 ['准备输入',800,'在右侧输入研究需求。'],['输入研究需求',450,'比较白酒龙头的经营与回报。'],['核对完整需求',1100,'需求已输入，准备发送。'],['提交研究需求',600,'已收到研究需求。'],
 ['明确研究范围',900,'正在规划研究工作台。'],['组织页签与数据口径',2800,'对齐2025年报、2026一季报和4月30日收盘快照。'],['规划完成',2000,'三个页签，标的切换与参数联动。'],['展开生成卡片',0,'按照研究计划放置组件。'],
 ['生成行情与业绩',900,'自选与同业比较正在并行准备。'],['自选已就绪',1300,'载入行情与公司披露。'],['配置行情指标',2000,'日K与成交数据已就绪。'],['行情完成',1800,'整理年报与一季报。'],['披露完成',2000,'配置业绩图表与年度比较。'],['业绩完成',2000,'对齐三家公司比较口径。'],['行情页完成',1800,'继续搭建估值与回报。'],
 ['生成估值与回报',1600,'整理EPS与参考收盘价。'],['估值输入完成',2200,'计算PE与盈利变化情景。'],['敏感性矩阵完成',2200,'整理分红及实施状态。'],['分红完成',2200,'整理盈利与经营现金流。'],['估值页完成',1800,'继续搭建公告与关注。'],
 ['生成公告与关注',1600,'整理正式披露目录。'],['公告目录完成',2500,'载入当前报告并分析经营事实。'],['报告阅读完成',2500,'解读当前报告。'],['财报解读完成',2000,'整理行业公开信息。'],['工作台已搭好',1400,'可切换公司、调整估值参数，或切换报告查看原文。']
]
export const HOME_WORKBENCH_STEPS=Object.freeze(stages.map(([title,hold,result],i)=>Object.freeze({id:'wb-'+String(i).padStart(2,'0'),title,hold,result})))
export function homeWorkbenchNodeId(sessionId,tab,role){return 'hwb:'+sessionId+':'+tab+':'+role}
export function homeWorkbenchPlanReceipt(sessionId,runId,turn){
 if(![sessionId,runId].every(value=>typeof value==='string'&&/^[\w:-]{1,128}$/.test(value))||!Number.isSafeInteger(turn)||turn<1)throw Error('工作台计划回执标识无效。')
 return {version:1,kind:'plan',purpose:HOME_WORKBENCH_PURPOSE,runId,turn,plans:HOME_WORKBENCH_TABS.map(tab=>({id:'hwb:'+sessionId+':'+tab.id,count:HOME_WORKBENCH_PANELS.filter(panel=>panel.tab===tab.id).length}))}
}
export function homeWorkbenchStage(command){return HOME_WORKBENCH_STEPS.findIndex(step=>step.id===command)}
export function homeWorkbenchPanelState(panel,stage){return stage>=panel.complete?'completed':stage>=panel.begin?'running':'queued'}
