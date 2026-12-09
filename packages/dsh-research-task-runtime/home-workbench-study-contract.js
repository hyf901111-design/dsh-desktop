import data from './assets/home-workbench/research-data.json' with {type:'json'}
import expansion from './assets/home-workbench/research-expansion.json' with {type:'json'}
import copy from './assets/home-workbench/professional-copy.json' with {type:'json'}
export const HOME_WORKBENCH_STUDY_DATA=data
export const HOME_WORKBENCH_STUDY_EXPANSION=expansion
export const HOME_WORKBENCH_STUDY_COPY=copy

// These pure functions are also serialized into the trusted native canvas.
export function parseHomeWorkbenchStudySpec(value){
 const codes=['600519','000858','000568'],roles=['disclosure','performance','peers','valuation','matrix','dividend','cashflow','directory','reader','analysis','news']
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!['version','type','studyRole','title','security','reportKind','scenarios','performancePeriods','linkedSourceId'].includes(k)))return null
 if(value.version!==1||value.type!=='research-study'||!roles.includes(value.studyRole)||value.security!==null&&!codes.includes(value.security)||typeof value.title!=='string'||!value.title.trim()||value.title.length>160||/[\x00-\x1f]/.test(value.title)||!['annual','quarter','dividend'].includes(value.reportKind))return null
 if(value.linkedSourceId!==undefined&&(typeof value.linkedSourceId!=='string'||!/^[-\w:.]{1,200}$/.test(value.linkedSourceId)||['peers','news'].includes(value.studyRole)))return null
 const scenarios=value.scenarios,periods=value.performancePeriods
 if(!scenarios||typeof scenarios!=='object'||Array.isArray(scenarios)||Object.keys(scenarios).some(k=>!codes.includes(k))||!periods||typeof periods!=='object'||Array.isArray(periods)||Object.keys(periods).some(k=>!codes.includes(k)))return null
 for(const code of codes){const s=scenarios[code];if(!s||Object.keys(s).length!==2||!['snapshot',20,25].includes(s.pe)||![-5,0,5].includes(s.epsChange)||!['quarter','annual'].includes(periods[code]))return null}
 return {...value,scenarios:Object.fromEntries(codes.map(code=>[code,{...scenarios[code]}])),performancePeriods:{...periods}}
}
export function homeWorkbenchStudyTitle(role,security,reportKind='annual'){
 const name=({'600519':'贵州茅台','000858':'五粮液','000568':'泸州老窖'})[security]||'待选标的',report=({annual:'2025年报',quarter:'2026一季报',dividend:'2025分红预案'})[reportKind]
 return ({disclosure:name+' · 最新披露',performance:'业绩趋势 · '+name,peers:'同业比较 · 固定三家公司',valuation:'估值输入 · '+name,matrix:'PE × 盈利敏感性 · 测算',dividend:'分红方案 · '+name,cashflow:'盈利与现金回收 · '+name,directory:'公告资料 · '+name,reader:report+' · '+name,analysis:'财报解读 · '+report,news:'行业资讯 · 固定三家样本'})[role]||''
}
export function homeWorkbenchStudySpec(role,security='600519',options={}){
 const code=typeof security==='string'?security.replace(/^(SH|SZ):/,''):security
 return parseHomeWorkbenchStudySpec({version:1,type:'research-study',studyRole:role,security:code,reportKind:'annual',scenarios:{'600519':{pe:20,epsChange:0},'000858':{pe:20,epsChange:0},'000568':{pe:20,epsChange:0}},performancePeriods:{'600519':'quarter','000858':'quarter','000568':'quarter'},...options,title:options.title||homeWorkbenchStudyTitle(role,code,options.reportKind)})
}
export function homeWorkbenchStudyCanLink(source,target){
 if(target?.type!=='research-study'||['peers','news'].includes(target.studyRole))return false
 if(['reader','analysis'].includes(target.studyRole))return source?.type==='research-study'&&source.studyRole==='directory'
 if(target.studyRole==='matrix')return source?.type==='research-study'&&source.studyRole==='valuation'
 return source?.type==='financial-widget'&&source.widget==='watchlist'
}
export function homeWorkbenchStudyHasOutput(spec){return spec?.type==='research-study'&&['directory','valuation'].includes(spec.studyRole)}
export function synchronizeHomeWorkbenchStudies(artifacts,changedNodeId){
 if(!Array.isArray(artifacts))return artifacts
 const byId=new Map(artifacts.map(n=>[n.id,n])),studies=artifacts.filter(n=>parseHomeWorkbenchStudySpec(n.containerSpec))
 if(!studies.length)return artifacts
 const nativeParents=new Set(studies.flatMap(n=>{const p=byId.get(n.containerSpec.linkedSourceId);return p?.containerSpec?.type==='financial-widget'&&p.containerSpec.widget==='watchlist'?[p.id]:[]}))
 const changed=byId.get(changedNodeId),source=nativeParents.has(changedNodeId)?changed:null
 if(source){
  const s=source.containerSpec,symbols=Array.isArray(s.symbols)?s.symbols:[],selected=symbols.find(sy=>sy.market+':'+sy.code===s.selectedSymbol)??symbols[0],key=selected?selected.market+':'+selected.code:null
  for(const id of nativeParents){const n=byId.get(id),valid=key&&Array.isArray(n.containerSpec.symbols)&&n.containerSpec.symbols.some(sy=>sy.market+':'+sy.code===key);if(id!==source.id&&valid)byId.set(id,{...n,containerSpec:{...n.containerSpec,selectedSymbol:key}})}
 }
 const resolved=new Map(),visiting=new Set()
 const resolve=id=>{
  if(resolved.has(id))return resolved.get(id)
  const n=byId.get(id),s=parseHomeWorkbenchStudySpec(n?.containerSpec)
  if(!s||['peers','news'].includes(s.studyRole))return n
  if(visiting.has(id))return {...n,containerSpec:{...s,security:null}}
  visiting.add(id)
  let next=s
  if(s.linkedSourceId){
   const p=resolve(s.linkedSourceId),ps=p?.containerSpec
   if(!homeWorkbenchStudyCanLink(ps,s))next={...s,security:null}
   else if(ps.type==='financial-widget'){
    const symbols=Array.isArray(ps.symbols)?ps.symbols:[],selected=symbols.find(sy=>sy.market+':'+sy.code===ps.selectedSymbol)??symbols[0],valid=HOME_WORKBENCH_STUDY_DATA.companies.find(c=>c.id===selected?.code&&c.exchange===selected?.market)
    next={...s,security:valid?selected.code:null}
   }else next={...s,security:ps.security,...(['reader','analysis'].includes(s.studyRole)?{reportKind:ps.reportKind}:{}),...(s.studyRole==='matrix'?{scenarios:structuredClone(ps.scenarios)}:{})}
  }
  const title=homeWorkbenchStudyTitle(next.studyRole,next.security,next.reportKind);next={...next,title}
  visiting.delete(id)
  const result=JSON.stringify(next)===JSON.stringify(n.containerSpec)&&n.title===title?n:{...n,title,excerpt:title,containerSpec:next};resolved.set(id,result);return result
 }
 return artifacts.map(n=>studies.some(s=>s.id===n.id)?resolve(n.id):byId.get(n.id))
}
export function homeWorkbenchStudyModel(spec){
 const s=parseHomeWorkbenchStudySpec(spec),company=HOME_WORKBENCH_STUDY_DATA.companies.find(c=>c.id===s?.security),snapshot=HOME_WORKBENCH_STUDY_DATA.snapshot
 if(!s||!company)return {available:false,snapshot,company:null}
 const c=company,e=HOME_WORKBENCH_STUDY_EXPANSION[c.id],kind=s.reportKind,isQ=kind==='quarter',scenario=s.scenarios[c.id],pe=scenario.pe==='snapshot'?c.close/c.eps:scenario.pe,eps=c.eps*(1+scenario.epsChange/100),price=eps*pe,combined=c.interim+c.final
 const page=isQ?c.quarterPage:kind==='dividend'?2:c.annualPage,url=(isQ?c.quarter:c.annual)+'#page='+page
 const document={kind,title:isQ?'2026年第一季度报告':kind==='dividend'?'2025年度利润分配预案':'2025年年度报告',period:isQ?'2026Q1':'2025年度',date:isQ?c.quarterDate:c.reportDate,audit:isQ?'未经审计':kind==='dividend'?'预案 · 尚未实施':'已审计',page,url}
 const analysis=kind==='dividend'?[
  {dimension:'分红状态',fact:'中期每股'+c.interim.toFixed(3)+'元已实施；年度每股'+c.final.toFixed(3)+'元仍为预案。',researchMeaning:'中期已付不代表快照日买入后可取得；以实施公告和登记日为准。',source:{url:c.annual,pages:[2]}},
  {dimension:'分配强度',fact:'年度分配/股 '+combined.toFixed(3)+'元；年报基本EPS '+c.eps+'元。',researchMeaning:'每股分配/EPS = '+(combined/c.eps*100).toFixed(2)+'%；每股测算与官方总额口径存在差异。',source:{url:c.annual,pages:HOME_WORKBENCH_STUDY_COPY.dividends[c.id].sources[0].pages}},
  {dimension:'分配拆分',fact:'年度分配/快照价 '+(combined/c.close*100).toFixed(2)+'%；年度预案/快照价 '+(c.final/c.close*100).toFixed(2)+'%。',researchMeaning:'税前历史参考；不是当前可取得股息或承诺回报。',source:{url:c.annual,pages:[2]}}
 ]:HOME_WORKBENCH_STUDY_COPY.financialInterpretation[c.id][kind]
 const ratio=(v,p)=>p===0?null:(v/p-1)*100
 const reportRows=isQ?[
  ['营业收入 / 亿',c.quartersRevenue[4]/1e8,c.quartersRevenue[0]/1e8,c.revYoy,'percent'],['归母净利润 / 亿',c.quartersProfit[4]/1e8,c.quartersProfit[0]/1e8,c.profitYoy,'percent'],['扣非归母净利润 / 亿',e.deductQuarter[0]/1e8,e.deductQuarter[1]/1e8,ratio(e.deductQuarter[0],e.deductQuarter[1]),'percent'],['经营净现金流 / 亿',c.qCash/1e8,e.priorQCash/1e8,ratio(c.qCash,e.priorQCash),'percent'],['基本EPS / 元',e.quarterEps[0],e.quarterEps[1],ratio(e.quarterEps[0],e.quarterEps[1]),'percent'],['加权ROE',e.quarterRoe[0],e.quarterRoe[1],e.quarterRoe[0]-e.quarterRoe[1],'pct']
 ]:[['营业收入 / 亿',c.revenue[2]/1e8,c.revenue[1]/1e8,ratio(c.revenue[2],c.revenue[1]),'percent'],['归母净利润 / 亿',c.profit[2]/1e8,c.profit[1]/1e8,ratio(c.profit[2],c.profit[1]),'percent'],['扣非归母净利润 / 亿',e.deductAnnual[0]/1e8,e.deductAnnual[1]/1e8,ratio(e.deductAnnual[0],e.deductAnnual[1]),'percent'],['经营净现金流 / 亿',c.cash[2]/1e8,c.cash[1]/1e8,ratio(c.cash[2],c.cash[1]),'percent'],['基本EPS / 元',c.eps,e.annualEpsPrev,ratio(c.eps,e.annualEpsPrev),'percent'],['加权ROE',c.roe,e.annualRoePrev,c.roe-e.annualRoePrev,'pct']]
 return {available:true,snapshot,spec:s,company:c,expansion:e,document,analysis,reportRows,analysisNote:kind==='dividend'?'年度预案未实施；全部金额为税前，每股测算不替代官方总额口径。':HOME_WORKBENCH_STUDY_COPY.financialInterpretation[c.id].periodNotes[kind],valuation:{pe,eps,epsChange:scenario.epsChange,price,upside:(price/c.close-1)*100,columns:[pe-4,pe-2,pe,pe+2,pe+4],changes:[-10,-5,0,5,10]},dividend:{combined,annualYield:combined/c.close*100,pendingYield:c.final/c.close*100,payout:combined/c.eps*100},performance:{period:s.performancePeriods[c.id],labels:s.performancePeriods[c.id]==='quarter'?['25Q1','25Q2','25Q3','25Q4','26Q1']:['2023','2024','2025'],revenue:s.performancePeriods[c.id]==='quarter'?c.quartersRevenue:c.revenue,profit:s.performancePeriods[c.id]==='quarter'?c.quartersProfit:c.profit},peers:HOME_WORKBENCH_STUDY_DATA.companies,news:homeWorkbenchStudyNews()}
}
export function homeWorkbenchStudyNews(){
 const d=HOME_WORKBENCH_STUDY_DATA,c=d.companies
 return [...d.news,{date:'04-30 18:26',company:'五粮液',tag:'回购',title:'拟80亿—100亿元回购，用于注销',source:'人民财讯',url:'https://www.stcn.com/article/detail/3892550.html'},{date:'04-28 23:17',company:'五粮液',tag:'信披',title:'年报与一季报延至4月30日盘后披露',source:'证券时报',url:'https://www.stcn.com/article/detail/3854036.html'},{date:'04-29',company:'泸州老窖',tag:'季报',title:'2026Q1归母37.08亿元，同比−19.25%',source:'公司公告',url:c[2].quarter},{date:'04-25',company:'贵州茅台',tag:'季报',title:'2026Q1营收+6.54%，归母+1.47%',source:'公司公告',url:c[0].quarter}].sort((a,b)=>b.date.localeCompare(a.date))
}

// Resolve the same frozen model as the visible study card. The declarative spec
// contains selections, not report facts; serializing it alone loses the evidence.
export function homeWorkbenchStudyText(value) {
  const spec = parseHomeWorkbenchStudySpec(value)
  if (!spec) return ''
  const model = homeWorkbenchStudyModel(spec)
  if (!model.available) return ''
  const { company, expansion, valuation, dividend, document: report } = model
  const number = (value, digits = 2) => Number.isFinite(value) ? value.toFixed(digits) : '未提供'
  const amount = (value) => number(value / 1e8)
  const percent = (value) => number(value) + '%'
  const change = (current, prior) => prior === 0 ? '不可比（上期为0）' : percent((current / prior - 1) * 100)
  const table = (headers, rows) => [headers, ...rows].map(row => row.join(' | ')).join('\n')
  const scope = ['peers', 'news'].includes(spec.studyRole) ? '白酒龙头固定三家公司' : `${company.name}（${company.id}）`
  const lines = [`${scope} · 历史快照 ${model.snapshot}，非实时数据。`]
  const distribution = () => {
    lines.push(table(['分配事项', '每股/元', '状态', '实施/披露'], [
      ['2025中期', number(company.interim, 3), '已实施', company.interimDate],
      ['2025年度', number(company.final, 3), '年度预案尚未实施', company.reportDate],
      ['年度合计（含预案）', number(dividend.combined, 3), '含尚未实施部分', model.snapshot]
    ]), `年度分配/快照价 ${percent(dividend.annualYield)}；年度预案/快照价 ${percent(dividend.pendingYield)}；每股分配/EPS ${percent(dividend.payout)}。`, '全部金额为税前历史参考；已付中期分红不代表快照日买入后可取得，每股测算不替代公司公告总额口径。')
  }
  switch (spec.studyRole) {
    case 'disclosure':
      lines.push(table(['披露项目', '本期值', '同比'], [
        ['2025营业收入/亿元', amount(company.revenue[2]), change(company.revenue[2], company.revenue[1])],
        ['2025归母净利润/亿元', amount(company.profit[2]), change(company.profit[2], company.profit[1])],
        ['2025基本EPS/元', number(company.eps, company.id === '000858' ? 4 : 2), change(company.eps, expansion.annualEpsPrev)],
        ['2026Q1营业收入/亿元', amount(company.quartersRevenue[4]), percent(company.revYoy)],
        ['2026Q1归母净利润/亿元', amount(company.quartersProfit[4]), percent(company.profitYoy)],
        ['2026Q1经营现金流/亿元', amount(company.qCash), change(company.qCash, expansion.priorQCash)]
      ]), '季度报告未经审计；EPS为年报基本每股收益。', company.note)
      break
    case 'performance': {
      const period = model.performance
      lines.push(period.period === 'quarter' ? '单季口径；2026Q1未经审计，单季数按披露数计算。' : '年度口径；2023—2025可比数据。', table(['亿元', ...period.labels], [
        ['营业收入', ...period.revenue.map(amount)], ['归母净利润', ...period.profit.map(amount)]
      ]), `2026Q1营收同比 ${percent(company.revYoy)}；归母同比 ${percent(company.profitYoy)}。`)
      if (company.id === '000858') lines.push('2025单季及2026Q1同比使用会计差错更正后数据。')
      break
    }
    case 'peers':
      lines.push('固定三家公司，2025年度。', table(['公司', '营业收入/亿元', '归母净利润/亿元', '营收同比', '归母同比', '加权ROE', '经营现金/亿元', '现金/归母', 'PE（2025）'], model.peers.map((peer) => [peer.name, amount(peer.revenue[2]), amount(peer.profit[2]), change(peer.revenue[2], peer.revenue[1]), change(peer.profit[2], peer.profit[1]), percent(peer.roe), amount(peer.cash[2]), number(peer.cash[2] / peer.profit[2]) + '×', number(peer.close / peer.eps) + '×'])), 'PE=快照收盘价/年报基本EPS；五粮液季度口径已调整，现金流含合并范围影响。')
      for (const peer of model.peers) lines.push(`${peer.name}年报：${peer.annual}`)
      break
    case 'valuation':
    case 'matrix':
      lines.push(`年报基本EPS ${number(company.eps, 4)}元；快照收盘价 ${number(company.close)}元。`, `所选PE ${number(valuation.pe)}×；EPS变化 ${percent(valuation.epsChange)}；测算EPS ${number(valuation.eps, 4)}元。`, `情景价格 ${number(valuation.price)}元；相对快照价 ${percent(valuation.upside)}。`, '测算=年报EPS×（1＋盈利变化）×PE；所选参数为情景假设，不是盈利预测或承诺回报。')
      if (spec.studyRole === 'matrix') lines.push(table(['EPS变化', ...valuation.columns.map((pe) => number(pe) + '×')], valuation.changes.map((delta) => [percent(delta), ...valuation.columns.map((pe) => number(company.eps * (1 + delta / 100) * pe))])))
      break
    case 'dividend':
      distribution()
      break
    case 'cashflow':
      lines.push(table(['亿元', '2023', '2024', '2025'], [['归母净利润', ...company.profit.map(amount)], ['经营净现金流', ...company.cash.map(amount)]]), company.note)
      break
    case 'directory':
      lines.push(`当前选择：${report.title}；${report.audit}。`, table(['报告', '披露日期', '状态', '原文'], [
        ['2025年年度报告', company.reportDate, '已审计', company.annual],
        ['2026年第一季度报告', company.quarterDate, '未经审计', company.quarter],
        ['2025年度利润分配预案', company.reportDate, '预案 · 年报所载', company.annual + '#page=2']
      ]), table(['研究主题', '原文依据', '页码', '原文'], expansion.anchors.map((anchor) => [anchor[0], anchor[1], 'P.' + anchor[3], (anchor[4] === 'quarter' ? company.quarter : company.annual) + '#page=' + anchor[3]])))
      break
    case 'reader': {
      const quarterly = spec.reportKind === 'quarter'
      lines.push(`${company.name} · ${report.title}`, `${report.date}披露 · ${report.audit} · ${report.period}口径；原文 ${report.url}`)
      if (spec.reportKind === 'dividend') { distribution(); break }
      lines.push(table(['指标与单位', quarterly ? '2026Q1' : '2025', quarterly ? (company.id === '000858' ? '2025Q1（更正后）' : '2025Q1') : '2024', '同比/变动'], model.reportRows.map((row) => [row[0], number(row[1], row[0].includes('EPS') && company.id === '000858' ? 4 : 2) + (row[0].includes('ROE') ? '%' : ''), number(row[2], row[0].includes('EPS') && company.id === '000858' ? 4 : 2) + (row[0].includes('ROE') ? '%' : ''), row[4] === 'pct' ? number(row[3]) + ' pct' : percent(row[3])])) )
      if (!quarterly) for (const [heading, rows] of [['2025产品收入', expansion.products], ['2025销售模式', expansion.channels]]) {
        const total = rows.reduce((sum, row) => sum + row[1], 0)
        lines.push(heading, table(['分项', '收入/亿元', '占列示酒类收入', '同比'], rows.map(row => [row[0], amount(row[1]), total ? percent(row[1] / total * 100) : '未提供', percent(row[2])])) )
      }
      lines.push(quarterly ? expansion.qDetail : expansion.annualDetail, quarterly ? model.analysisNote : '分项占比按列示酒类收入测算；原文分项与主营收入口径以官方报告为准。')
      break
    }
    case 'analysis':
      lines.push(`当前依据：${company.name} · ${report.title}；${report.audit}。`, table(['分析维度', '报告披露事实', '分析结果与口径', '来源'], model.analysis.map((row) => [row.dimension, row.fact, row.researchMeaning, row.source.url + '#page=' + row.source.pages[0]])), model.analysisNote)
      break
    case 'news':
      lines.push('固定三家样本 · 2026-04-17—04-30 · 含盘后披露。', table(['披露时间', '公司', '类型', '事件与披露事实', '来源', '原文'], model.news.map((row) => [row.date, row.company, row.tag, row.title, row.source, row.url])), '报道保留原始来源；财务事实与实施状态以公司公告核对。')
      break
  }
  lines.push(`数据来源：公司公告；年报 ${company.annual}；一季报 ${company.quarter}。行情参照：腾讯证券 ${model.snapshot}不复权收盘快照。`)
  return lines.filter(Boolean).join('\n')
}
