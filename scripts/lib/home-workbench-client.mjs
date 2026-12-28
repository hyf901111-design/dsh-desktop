import {canvasCommitHeader} from './sidebar-session-recency.mjs'
import {patchHomeWorkbenchProgress,stripHomeWorkbenchProgress} from './home-workbench-progress.mjs'
import {HOME_WORKBENCH_PANELS} from '../../packages/dsh-research-task-runtime/home-workbench-contract.js'
import {HOME_BOARD_SMART_PROMPT} from '../../packages/dsh-research-task-runtime/home-board-smart-contract.js'
import {HOME_WORKBENCH_STUDY_DATA} from '../../packages/dsh-research-task-runtime/home-workbench-study-contract.js'
import {homeWorkbenchStudyDefinitions,homeWorkbenchStudyCss} from './home-workbench-study.mjs'

/** Read-only recorded evidence; never delegate a missing value to live services. */
export function homeWorkbenchSnapshotProvider(){
 const data=HOME_WORKBENCH_STUDY_DATA,symbols=data.companies.map(c=>({market:c.exchange,code:c.id,name:c.name})),at=data.snapshot+'T15:00:00+08:00'
 const find=s=>data.companies.find(c=>c.id===s?.code&&c.exchange===s?.market)
 return {snapshotDate:data.snapshot,symbols,async request(input){
  const selected=(input.symbols||[]).map(find),base={source:'腾讯证券',receivedAt:at,snapshotDate:data.snapshot,volumeUnit:'手',basis:'不复权',stale:false}
  if(input.action==='search')return {symbols:symbols.filter(s=>(s.name+s.code+s.market).toLowerCase().includes(String(input.query||'').trim().toLowerCase()))}
  if(input.action==='quotes')return {...base,quotes:selected.filter(Boolean).map(c=>{const bar=c.prices.at(-1);return {market:c.exchange,code:c.id,name:c.name,price:c.close,priceChange:c.change,changePercent:c.changePct,open:bar.open,high:bar.high,low:bar.low,previousClose:c.close-c.change,volume:bar.volume,time:data.snapshot+' 15:00:00',quoteTime:at,quotedAt:at,timeZone:'Asia/Shanghai',currency:'CNY',source:'腾讯证券'}}),errors:selected.flatMap((c,i)=>c?[]:[{code:input.symbols[i]?.code||'',error:'此历史用例未收录该标的'}])}
  if(input.action==='history'){
   if(!selected[0])throw Error('此历史用例未收录该标的')
   if(input.period==='1m')throw Error('历史用例仅包含日K及以上周期，没有分时快照')
   if(input.adjustment&&input.adjustment!=='none')throw Error('此历史快照仅收录不复权数据')
   return {...base,bars:selected[0].prices.map(b=>({...b})),nativePeriod:false}
  }
  throw Error('此历史用例未提供这类数据')
 }}
}

// The smart observation list has a recorded composer input. Library cards were
// placed by clicking the demo controls; their briefs describe those specifications.
const homeGuideBoardRequirements = [
 {role:'indices',prompt:'在看板首行展示市场指数，列出各指数的最新点位与涨跌，方便与下方的个股行情对照。'},
 {role:'watchlist',prompt:'建立自选列表，包含苹果、长江电力、工业富联、五粮液和徐工机械。选择一只股票时，让行情面板切换到该标的。'},
 {role:'quote',prompt:'连接自选列表，展示当前选中股票的价格、涨跌与K线，让下游的资讯和公告跟随行情标的。'},
 {role:'news',prompt:'连接行情面板，按当前股票筛选相关新闻，列出标题、发布时间及来源，供研究时查看原文。'},
 {role:'announcements',prompt:'连接行情面板，单独列出当前公司的公告及披露时间，方便与该标的的行情和相关新闻对照。'},
 {role:'calendar',prompt:'在个股跟踪组件下方放入研究日历，用于新建事项，安排后续的资料核对和研究跟进。'},
 {role:'smart',prompt:HOME_BOARD_SMART_PROMPT,originalInput:true}
]
const homeGuideWorkbenchRequirements = HOME_WORKBENCH_PANELS.map(({tab,role,title,prompt})=>({tab,role,title,prompt}))

function homeGuideComponentRequirement(node,sessionId){
 if(node?.kind!=='generated-container'||typeof sessionId!=='string'||typeof node.workbenchId!=='string')return null
 const spec=node.containerSpec
 if(node.workbenchId==='home-guide:'+sessionId){
  const entry=Number.isInteger(node.workbenchIndex)&&homeGuideBoardRequirements[node.workbenchIndex]
  // The first-install watchlist shares this layout ID, but uses fixed node IDs.
  if(!entry||!spec||node.id===sessionId+':'+entry.role)return null
  if(entry.role==='smart')return node.generationStatus==='completed'&&spec.type==='table'?entry:null
  return (entry.role==='calendar'?spec.type==='calendar-tool':spec.type==='financial-widget'&&spec.widget===entry.role)?entry:null
 }
 const prefix='hwb:'+sessionId+':'
 if(!node.workbenchId.startsWith(prefix))return null
 const tab=node.workbenchId.slice(prefix.length)
 const entry=homeGuideWorkbenchRequirements.find(p=>p.tab===tab&&node.id===node.workbenchId+':'+p.role)
 if(!entry)return null
 if(spec && !(spec.type==='research-study'&&spec.studyRole===entry.role || spec.type==='financial-widget'&&spec.widget===entry.role))return null
 return entry
}
function restoreHomeGuideComponentRequirement(node,sessionId){
 const entry=homeGuideComponentRequirement(node,sessionId)
 if(!entry)return node
 const saved=node.containerPrompt
 const placeholder=entry.tab ? saved===entry.title+' · 白酒龙头研究'||saved==='白酒龙头 · '+entry.title
  : !entry.originalInput&&saved===(entry.role==='calendar'?'个人日历工具':'固定金融组件')
 const missing=saved==null||typeof saved==='string'&&!saved.trim()
 return missing||placeholder ? {...node,containerPrompt:entry.prompt} : node
}
function homeGuideComponentPromptSource(node,sessionId){
 const entry=homeGuideComponentRequirement(node,sessionId)
 if(!entry||entry.prompt!==node.containerPrompt)return undefined
 return workbenchText(entry.originalInput?'演示中输入的原始需求':'依据演示规格编写')
}

const START='/* odyssey:home-workbench-client:start:v1 */',END='/* odyssey:home-workbench-client:end:v1 */'
const patches=source=>[
 ['study-evidence','return spec.series.map((series)',"if(spec.type==='research-study')return homeWorkbenchStudyText(spec);\nif(spec.type!=='chart')return '';\n"],
 ['parse-session','function parseResearchCanvasArtifactNodes(raw) {','function parseResearchCanvasArtifactNodes(raw, sessionId) {','replace'],
 ['parse-prompts','return boundedResearchCanvasArtifactNodes(JSON.parse(raw));','const nodes=JSON.parse(raw); return boundedResearchCanvasArtifactNodes(sessionId && Array.isArray(nodes) ? nodes.map(node=>restoreHomeGuideComponentRequirement(node,sessionId)) : nodes);','replace'],
 ['load-prompts','return parseResearchCanvasArtifactNodes(storage.getItem(researchCanvasArtifactsStorageKey(sessionId)) ?? "[]");','return parseResearchCanvasArtifactNodes(storage.getItem(researchCanvasArtifactsStorageKey(sessionId)) ?? "[]",sessionId);','replace'],
 ['footer',"if(['iframe','youtube','calendar-tool'].includes(node.containerSpec?.type))return null;","if(node.containerSpec?.type==='research-study')return null;\n"],
 ['parser','if (value.type === "web") {','if(value.type==="research-study")return parseHomeWorkbenchStudySpec(value);\n'],
 ['body','function ResearchContainerBody({ node, sessionId, visible, officePreview, onHtmlSize, preserveHeading = false }) {','\nif(node.containerSpec?.type===\'research-study\')return react.createElement(HomeWorkbenchStudy,{node,sessionId,surface:"research",readOnly:sherlockShared(sessionId)&&sherlockBoardsAdapter?.getView(sessionId)?.permissions.edit!==true});\n','after'],
 ['sink','const htmlFitStates = new Map();',`homeWorkbenchStudySinks.set(sessionId,(nodeId,expected,next)=>{
  if(!collaborationCanWrite())return false;
  const node=snapshot.artifacts.find(n=>n.id===nodeId),spec=parseHomeWorkbenchStudySpec(next);
  if(node?.containerSpec?.type!=='research-study'||JSON.stringify(node.containerSpec)!==JSON.stringify(expected)||!spec||spec.studyRole!==expected.studyRole)return false;
  return commitUpdate({artifacts:synchronizeHomeWorkbenchStudies(snapshot.artifacts.map(n=>n.id===nodeId?{...n,containerSpec:spec}:n),nodeId)},true)!==false;
 });\n`],
 ['sync',canvasCommitHeader(source),'\nif(patch.artifacts)patch={...patch,artifacts:synchronizeHomeWorkbenchStudies(patch.artifacts)};\n','after'],
 ['interactive','const isInteractiveTarget = (target) => typeof target?.closest === "function" && (','target.closest("[data-home-workbench-study]") !== null || ','after'],
 ['dimensions','function researchOptimalDimensions(node = {}, measured = null) {',"\nif(node.containerSpec?.type==='research-study')return {width:node.width||480,height:node.height||380};\n",'after']
]
const marked=(id,text)=>'/* hwb:'+id+':start */'+text+'/* hwb:'+id+':end */'
export function stripHomeWorkbenchClient(source){
 if(source.includes(START)){
  if(source.split(START).length!==2||source.split(END).length!==2)throw Error('Workbench client boundary drifted')
  const a=source.indexOf(START),b=source.indexOf(END,a)+END.length;source=source.slice(0,a)+source.slice(b+(source[b]==='\n'?1:0))
 }
 for(const[id,at,,where]of patches(source))source=source.replace(new RegExp('/\\* hwb:'+id+':start \\*/[\\s\\S]*?/\\* hwb:'+id+':end \\*/','g'),()=>where==='replace'?at:'')
 source=source.replace('new Set(["research-study",','new Set([')
 return stripHomeWorkbenchProgress(source)
}
export function patchHomeWorkbenchClient(source){
 source=patchHomeWorkbenchProgress(stripHomeWorkbenchClient(source))
 const anchor='function createResearchWorkspaceSession(storage, sessionId) {'
 const one=(a,b)=>{const re=new RegExp('^[ \t]*'+a.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'gm'),hits=[...source.matchAll(re)];if(hits.length!==1)throw Error('Workbench client anchor drifted: '+a.slice(0,80)+' ('+hits.length+')');const at=hits[0].index+hits[0][0].length-a.length;source=source.slice(0,at)+b+source.slice(at+a.length)}
 const style=`if(typeof document!=="undefined"){let style=document.getElementById("ework-home-workbench-style");if(!style){style=document.createElement("style");style.id="ework-home-workbench-style";document.head.append(style)}style.textContent=${JSON.stringify(homeWorkbenchStudyCss())};}`
 const definitions=[START,'const homeWorkbenchStudySinks=new Map();',
  'const homeGuideBoardRequirements='+JSON.stringify(homeGuideBoardRequirements)+';',
  'const homeGuideWorkbenchRequirements='+JSON.stringify(homeGuideWorkbenchRequirements)+';',
  homeGuideComponentRequirement.toString(),restoreHomeGuideComponentRequirement.toString(),homeGuideComponentPromptSource.toString(),
  homeWorkbenchStudyDefinitions(),homeWorkbenchSnapshotProvider.toString(),style,END,anchor]
 one(anchor,definitions.join('\n'))
 const types=/const RESEARCH_CONTAINER_TYPES = (?:\/\* @__PURE__ \*\/ )?new Set\(\[[^\]]+\]/
 if(!source.match(types))throw Error('Workbench container schema missing')
 source=source.replace(types,s=>s.replace('new Set([','new Set(["research-study",'))
 for(const[id,at,text,where]of patches(source))one(at,where==='after'?at+marked(id,text):where==='replace'?marked(id,text):marked(id,text)+at)
 return source
}
