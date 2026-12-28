import {normalizeDataPulls,requestedComponentRefreshInterval} from './component-refresh-policy.js'
import {forecastFields,measurementPanel,repoName} from './workbench-measurements.js'
import {panelTimeScope,fixedPeriod} from './workbench-refresh-scope.js'
import {countShareRequest} from './workbench-share-request.js'
import {depthLayers,mapDepthCeiling,eventSourceText,eventWindow,requestsEventMap} from './depth-layers.js'
import {excludesPullRequests,separateRepositoryMetrics} from './workbench-repository-metrics.js'
import {urbanForecast,pairedForecast,forecastWords,windUnits} from './workbench-city-forecast.js'

const query=(source,p)=>({source,parameters_json:JSON.stringify(p)})
const namedSource=/(?:GitHub\b|\bnpm\b|USGS\b|MET\s+Norway\b|挪威气象局)/iu
const sourceNames=[/GitHub\b/iu,/\bnpm\b/iu,/USGS\b/iu,/MET\s+Norway\b|挪威气象局/iu]

// Only recognize reversible, public operations. Distinguish a rolling
// observation window (e.g. 24 hours) from how often to fetch it.
function intervalAmount(a) {
 if(/^\d+$/u.test(a))return a
 const d=c=>'〇一二三四五六七八九'.indexOf(c)
 const m=/^([一二三四五六七八九])?(十)?([一二三四五六七八九])?$/u.exec(a.replace('两','二'))
 if(!m||!m[2]&&m[1]&&m[3])return a
 if(!m[2])return String(d(m[1]||m[3]))
 return String((m[1]?d(m[1]):1)*10+(m[3]?d(m[3]):0))
}

export function measurementInterval(text){
 // There is no "on open" timer. Leave this to the full planner
 // instead of prescribing periodic background refresh.
 const instruction=text.replace(/[“「][^”」]*[”」]/gu,'')
 if(/(?:(?:仅|只)(?:当|在)?(?:我|用户)?(?:每次|再次|重新)?打开|每次打开|打开(?:这个|这张)?(?:看板|工作台|页面|卡片)?(?:时|的时候))[^,，。;；\n]{0,9}(?:刷新|更新|查(?:询|一次)|取数)/u.test(instruction))return null
 const normal=normalizeDataPulls(instruction).replace(/每隔?\s*一刻钟/gu,'每15分钟')
  .replace(/每隔?\s*半(?:个)?小时/gu,'每30分钟')
  .replace(/(^|[，,。；;、\s])(?:隔|间隔)?\s*半个?小时\s*(?=(?:自动)?(?:刷新|更新|检查|抓取)一[遍次回])/gu,'$1每30分钟')
  // “一小时更新一次” is a cadence. “未来一小时” is a horizon.
  .replace(/(^|[，,。；;、\s])(?:隔|间隔)?\s*([一二两三四五六七八九十]+)\s*个?\s*(分钟|小时|天|秒)\s*(?=(?:自动)?(?:刷新|更新|检查|抓取)一[遍次回])/gu,
   (_,sep,n,unit)=>sep+'每'+intervalAmount(n)+unit)
  .replace(/(?:每隔?|间隔)\s*(\d+|[一二两三四五六七八九十]+)\s*个?\s*(分钟|小时|分|日|天|秒)/gu,(_,n,unit)=>
   '每'+intervalAmount(n)+({分:'分钟',日:'天'}[unit]||unit))
  .replace(/(每天|每日|每小时|每\d+(?:分钟|小时|天)|一天)(?:只|仅)(?:查[询看]?|看|获取|取)一次/gu,(_,period)=>(period==='一天'?'每天':period)+'刷新')
  .replace(/每日/gu,'每天').replace(/每个小时/gu,'每小时')
  .replace(/(?<!近|过去|最近|未来|前|后|[.0-9])(\d+)\s*(分钟|小时|秒|天)\s*(?=看一次|查一次|一次|一遍)/gu,'$1$2刷新')
  .replace(/(每\s*\d*\s*(?:分钟|小时|天)|\d+\s*分钟)\s*(?:自动)?(?:定时)?(?:查(?:看|询)?|看看?|去看|抓取|检查|拉取|获取|监控|监测|同步|巡检)(?:一次|一遍|一眼|一下)?/gu,'$1刷新')
  .replace(/(每\s*\d+\s*(?:分钟|小时|天))\s*(?=(?:从|用|去|访问|按))/gu,'$1刷新')
  .replace(/(每\s*\d*\s*(?:分钟|小时|天))\s*一[回次]/gu,'$1刷新')
 const setting=requestedComponentRefreshInterval(normal)
 // A single observation must not collapse a frozen copy and a
 // scheduled feed into one polling card. The full planner can preserve
 // both scopes. Quoted examples have already been removed above.
 if(/(?:固定快照|静态快照|手动刷新|单次查询|只查(?:这)?一次|仅此一次)/u.test(normal)&&
    (setting>0||/每(?:天|小时|分钟|\d+(?:分钟|小时|天))\s*(?:都)?(?:要|需要)?(?:自动|定时)?(?:更新|刷新|检查|抓取)/u.test(normal)))return null
 if(/每(?:天|小时|分钟|\d+\s*(?:小时|天|分钟))\s*(?:和|、|或|以及|或者)\s*每/u.test(normal))return null
 if(/(?:不想|不要|不用|无需|拒绝|不必)\s*每/u.test(normal))return null
 if(/(?:每隔?|间隔)\s*(?:\d+|[一二两三四五六七八九十几]+)?\s*(?:分钟|分|小时|天|秒|星期|周|个月|月)(?:自动|定期)?\s*(?:刷新|更新|检查|抓取)/u.test(normal)&&setting===undefined||
    /每\s*\d+\s*(?:分钟|小时|天|周|秒)/u.test(normal)&&setting===undefined||
    /毫秒|秒级|每秒|\d+\s*秒|每(?:隔|个)?\s*\d+(?:\.\d+)?\s*(?:小时|分钟|天|分)\s*(?:到|至|~|-)|每(?:个)?(?:星期|周|月)|每隔?\s*(?:几|[一二两三四五六七八九十百]+)\s*(?:个?小时|分|秒|日|天)|固定在|每天\s*(?:早上|凌晨|晚上|\d)/u.test(normal))return null
 const scope=panelTimeScope(instruction,'最新数据')
 // "USGS 实时目录" names the feed. An explicit, supported polling
 // interval can coexist with it, never with a demand for real-time delivery.
 const cadence=setting>0?normal.replace(/(USGS\s*(?:的\s*)?)实时(?=\s*(?:地震)?目录)/iu,'$1'):normal
 if(/(?:整点|每天.{0,3}点|工作日|周末|仅周|每周|实时(?!性)|到点|定时推送)/u.test(cadence))return null
 if(scope==='fixed'||/单次查询|手动刷新/u.test(normal))return setting>0?null:0
 if(setting!==undefined)return setting
 if(/(?:不要|不用|禁止|无需).{0,4}(?:更新|刷新)|定点|每\s*隔/u.test(normal))return null
 // A single comparison is useful as of now. Keep an on-demand refresh
 // instead of starting a poll unless the request calls for tracking.
 return scope==='tracking'||/每天|每日|每小时|自动(?:检查|抓取)|反复(?:打开|查看)/u.test(normal)?undefined:0
}

// A short repository name is a search clue, never a stable identifier.
// Offer the built-in comparison only after this turn has one matching
// owner, canonical URL and repository ID for every requested project.
function shortProjects(text){
 if(typeof text!=='string'||!/GitHub\b/iu.test(text)||!/(?:推送|星标|关注度|stars?|forks?|push)/iu.test(text)||
    /除外|排除|不要(?:比较|包括|加|看)|去掉|跳过|忽略|其他仓库|提交数|几次|频率|次数|频次|趋势|历史|增速|增长|涨幅|跌幅|增幅|增量|新增|近[一二两三四五六七八九十0-9]+[日天周月年]|下载量|访问量|watchers?|contributors?|issues?|releases?|\bnpm\b|Gitee|GitLab|PyPI/iu.test(text))return
 const names=[...text.matchAll(/(?<![\w./@-])(?:[a-z\d][\w.-]{0,79}\/)?[a-z][\w.-]{0,99}(?![\w./-])/giu)]
  .filter(([word])=>!/^(?:github|stars?|forks?|push(?:ed)?|spdx|licen[cs]e|readme|url|prs?|open|utc)$/iu.test(word))
 if(names.length<2||names.length>8||names.every(([word])=>word.includes('/'))||
    new Set(names.map(([word])=>word.toLowerCase())).size!==names.length)return
 let at=names[0].index
 for(const [i,m] of names.entries()){
  if(/[.]git$|[.]$/iu.test(m[0])||i&&!/^\s*(?:[、,，+和与及]|[,，]?\s*(?:还有|以及|加上))\s*(?:GitHub\s*上?的?\s*)?$/u.test(text.slice(at,m.index)))return
  at=m.index+m[0].length
 }
 const prefix=text.slice(0,names[0].index),suffix=text.slice(at)
 if(/[\/@]|[、+]\s*$/u.test(prefix)||/^\s*(?:[、+]|还有|以及|加上|等其他)|[\/@]/u.test(suffix))return
 return names
}
export function projectHint(text){
 const names=shortProjects(text)
 if(names)return '先核对 '+names.map(([name])=>name).join('、')+' 的 GitHub 所有者。对每个已确定的完整仓库名分别调用 public_data_query，operation="query"，source="github-repo"，parameters_json 是只含 repo（owner/repo）的 JSON 字符串。缺少所有者时可先查 GitHub 的公开仓库名搜索，按项目说明和用途辨别。若同名有歧义，先查证，不猜归属。核对齐后宿主可在一个面板里比较最后推送时间和星标数，逐个点回来源。最后一次推送不能表示期间提交次数。'
}

// A public name lookup only helps choose a candidate. Never substitute
// search text, star order or the first result for a repository receipt.
export function projectDiscovery(text){
 const names=shortProjects(text)
 if(!names||names.length>5||!/(?:推送|push)/iu.test(text)||
    fixedPeriod.test(text)||/贡献者|热门|上周|上个月|昨日|实时推送|通知|按天|最近\s*\d+\s*(?:天|日|月)|\bcommit/iu.test(text))return
 const full=[],short=[]
 for(const [name] of names)(name.includes('/')?full:short).push(name)
 if(new Set(names.map(([name])=>name.split('/').at(-1).toLowerCase())).size!==names.length)return
 return {full,short,urls:short.map(name=>'https://api.github.com/search/repositories?q='+name+'+in:name&sort=stars&order=desc&per_page=5')}
}

// The short form is safe only for a complete push-time question. Strip
// the actual project list as a unit. Do not infer more requirements from
// repository names, or discard unfamiliar words about other deliverables.
export function coversPushComparison(text){
 const names=shortProjects(text)
 if(!names||!projectDiscovery(text))return false
 const last=names.at(-1)
 const scope=(text.slice(0,names[0].index)+' '+text.slice(last.index+last[0].length))
  .normalize('NFKC').replace(/\s+/gu,'')
 const task=scope.replace(/^(?:我在|我想|我要)(?:挑选?|选|找)[\p{Script=Han}]{0,10}(?:开源)?(?:工具|项目|软件|框架)[,。]/u,'')
 if(!/(?:最后|上次|最近|最新).{0,4}(?:推送|push)/iu.test(task))return false
 const words=[
  /^[,。:、;?!()]+/u,
  /^(?:GitHub|stars?|push(?:ed)?|UTC|北京时间)/iu,
  /^(?:做一?个|做一?张|研究应用|研究工作台|工作台|研究页|看板|开源|工具|软件|项目|仓库|框架|比较|对比|对照|一起|放在|放|比一下|比一比|看一下|看看|想知道|希望|请|帮我|给我|做|建|搭)/u,
  /^(?:最近几天|最新|最后|上次|最近|一次|推送|距离|距|离|相隔|过去|今天|现在|今|几天|多少天|多少|天数|多久|什么时候|哪天|何时|有没有|是否|更新|活跃度|关注度|星标数?|时间|日期)/u,
  /^(?:打开|点进去|点击|点到|点开|点|链接|跳转|回到|回|真实|原始?|地址|跟踪|追踪|后面|回头|以后|每天|每日)/u,
  /^(?:每个|每项|各自|各|分别|以及|还能|可以|能|可|一张|一个|上|里|在|的|再|和|与|看|想|要|我|有|是|都|就)/u
 ]
 let rest=task
 while(rest){
  let token
  for(const word of words)if((token=word.exec(rest)))break
  if(!token)return false
  rest=rest.slice(token[0].length)
 }
 return true
}

function observedProjects(text,observed){
 const names=shortProjects(text)
 if(!names)return
 const records=observed.filter(c=>c.tool==='public_data_query'&&c.args?.source==='github-repo'&&c.args.operation==='query')
 if(records.length!==names.length&&records.length!==names.length+1)return
 const verified=[]
 for(const {args,response:r} of records){
  let p
  try{p=JSON.parse(args.parameters_json)}catch{return}
  const a=r?.records?.[0]
  if(!p||Object.keys(p).length!==1||typeof p.repo!=='string'||r?.sourceId!=='github-repo'||r.quality!=='source-response'||
     r.sourceUrl!=='https://api.github.com/repos/'+p.repo||r.records?.length!==1||
     !repoName(p.repo)||!repoName(a?.name)||a.url!=='https://github.com/'+a.name||
     // GitHub may redirect an old owner to a new one. Only retain a
     // transfer with an unchanged slug and a unique canonical address.
     a.name.split('/')[1].toLowerCase()!==p.repo.split('/')[1].toLowerCase()||
     !Number.isSafeInteger(a.repositoryId)||a.repositoryId<=0)return
  verified.push({args,repo:p.repo,name:a.name,id:a.repositoryId})
 }
 // A second query may confirm the new owner of an explicitly named
 // transfer. Collapse only one such check. Both API paths, the canonical
 // address and the numeric repository ID must agree. Keep the original
 // requested path for future queries and the canonical link for reading.
 let transfer
 if(verified.length===names.length+1){
  const candidates=verified.filter(v=>v.repo===v.name&&!names.some(([s])=>s.toLowerCase()===v.repo.toLowerCase()))
  for(const v of candidates){
   const original=verified.find(w=>w.name===v.name&&w.id===v.id&&w.repo.toLowerCase()!==v.repo.toLowerCase()&&
    names.some(([s])=>s.toLowerCase()===w.repo.toLowerCase()))
   if(!original)continue
   if(transfer)return
   transfer={extra:v.args,original:original.args}
  }
  if(!transfer)return
 }
 const targets=verified.filter(v=>v.args!==transfer?.extra)
 if(new Set(targets.map(v=>v.name.toLowerCase())).size!==names.length||
    new Set(targets.map(v=>v.id)).size!==names.length)return
 const confirmed=targets.map(v=>v.repo)
 const used=new Set()
 let resolved=text
 for(const {0:subject,index} of names.reverse()){
  const matches=confirmed.filter(full=>(subject.includes('/')?full:full.split('/')[1])?.toLowerCase()===subject.toLowerCase())
  if(matches.length!==1||used.has(matches[0]))return
  used.add(matches[0])
  resolved=resolved.slice(0,index)+matches[0]+resolved.slice(index+subject.length)
 }
 return {resolved,transfer}
}

export function observedProjectTransfer(text,observed){
 return observedProjects(text,observed)?.transfer
}

// A repository lookup can precede the API queries when the person only
// supplied project names. Search text or snippets never establish identity.
// Retain a binding only for an owner lookup of these exact projects and
// after all requested names have independently matched GitHub receipts.
// Accept a public name search or a look at the exact repository before
// its structured query. Never fetch or trust web content in this check.
// Every repository still needs a matching, independently verified receipt.
export function projectNameSearch(text,args,requests,observed){
 if(typeof args?.url!=='string'||Object.keys(args).length!==1||args.url.length>500||
    !requests.length||!observedProjects(text,observed)||!requests.every(r=>r.source==='github-repo'))return false
 const repos=requests.map(r=>JSON.parse(r.parameters_json).repo.toLowerCase())
 const url=args.url.toLowerCase()
 if(repos.some(name=>url==='https://api.github.com/repos/'+name||url==='https://github.com/'+name))return true
 if(!args.url.startsWith('https://api.github.com/search/repositories?'))return false
 const u=new URL(args.url),p=u.searchParams
 if(u.hash||[...p.keys()].some(k=>!['q','sort','order','per_page'].includes(k)||p.getAll(k).length!==1)||
    (p.has('sort')&&p.get('sort')!=='stars')||(p.has('order')&&p.get('order')!=='desc')||
    (p.has('per_page')&&!/^(?:[1-9]|[12]\d|30)$/u.test(p.get('per_page'))))return false
 const term=/^([\w.-]{1,100})\s+in:name$/iu.exec(p.get('q')??'')?.[1]
 return !!term&&repos.some(full=>full.split('/')[1]===term.toLowerCase())&&
  shortProjects(text).some(([name])=>name.toLowerCase()===term.toLowerCase())
}

// Only an unqualified name can have a discarded owner candidate. A user
// who supplied owner/name must never be redirected to an unrelated owner.
export function correctedProject(text,observed,previous,current){
 if(!repoName(previous)||!repoName(current)||previous.toLowerCase()===current.toLowerCase()||
    !observedProjects(text,observed))return false
 const name=previous.split('/')[1].toLowerCase()
 return current.split('/')[1].toLowerCase()===name&&
   shortProjects(text).some(([word])=>word.toLowerCase()===name)
}

export function projectLookup(text,search,requests,observed){
 const names=shortProjects(text)
 if(!names||!Array.isArray(observed)||!observedProjects(text,observed)||
    !requests.every(r=>r.source==='github-repo')||typeof search?.query!=='string'||
    search.query.length>500||Object.keys(search).some(k=>k!=='query'))return false
 const terms=search.query.toLowerCase().trim().split(/\s+/u)
 const allowed=new Set(['github','site:github.com','repository','repositories','owner','repo','project','official','仓库','所有者','官方'])
 const slugs=new Set()
 for(const r of requests){
  const full=JSON.parse(r.parameters_json).repo.toLowerCase()
  const [org,slug]=full.split('/')
  allowed.add(full)
  allowed.add(org)
  allowed.add(slug)
  slugs.add(slug)
 }
 const tokens=terms.map(t=>t.replace(/^["“]([\w./-]+)["”]$/u,'$1'))
 allowed.add('github.com')
 allowed.add('stars')
 if(text.includes('开源'))allowed.add('开源')
 if(/语音(?:识别|转写)|自动转写|\bASR\b/iu.test(text))
  for(const word of ['asr','speech','recognition','语音识别','语音转写'])allowed.add(word)
 const matched=new Set(tokens.map(t=>t.split('/').at(-1)).filter(t=>slugs.has(t)))
 const unknown=tokens.filter(t=>!allowed.has(t))
 // An owner lookup can name an alternative organization. An unmatched
 // word may be a candidate owner only in a complete owner query. It must
 // never replace any project, owner, URL or identifier in the receipts.
 const owner=tokens.includes('owner')&&matched.size===slugs.size&&unknown.length===1&&
  /^[a-z0-9]+(?:-[a-z0-9]+)+$/u.test(unknown[0])&&unknown[0].length<=39
 return (!unknown.length||owner)&&matched.size>0&&
  tokens.some(t=>/^(?:github|github\.com|site:github\.com|repository|repositories|owner|repo|仓库|所有者)$/u.test(t))
}

function repositories(text){
 if(excludesPullRequests(text))return
 // Avoid a partial offer if a repeated provider introduces another
 // short name that could not yet be resolved.
 if(/(?:和|及|与|还有|、|加上)\s*GitHub\s*上?的?\s*[a-z][\w.-]*(?![\w./-])/iu.test(text))return
 if(/提交数|贡献者|发布版本|趋势|增速|增量|历史|增长|每[日周]新增|热门|趋势榜|上周|上个月|按天|折线|拉取请求数|最近\s*\d+\s*(?:天|日|月)|\b(?:commit|issues?|releases?|contributors?|history|clones?|trending)\b/iu.test(text))return
 const list=[...text.matchAll(/(?<![\w./@-])([a-z\d_.-]{1,80}\/[a-z\d_.-]{1,100})(?![\w./-])/giu)]
 if(!list.length||list.length>8)return
 const repos=list.map(m=>m[1].replace(/\.$/u,''))
 if(repos.some(v=>/\.git$/iu.test(v)))return
 const rest=list.reduce((s,a)=>s.replace(a[1],''),text)
 // A bare name alongside owner/repo is still a requested object. Resolve
 // it separately instead of silently comparing a subset of the list.
 if(/(?:和|与|还有|加上|以及|以及把|、|[,+])\s*(?:[A-Za-z][\w.-]*)(?=$|[，,。；;、\s\p{Script=Han}])/u.test(
   rest.replace(/\b(?:github|stars?|forks?|push|spdx|licen[cs]e|language|url|updated|at|readme|prs?|open)\b/giu,'')))return
 if(/\/|另一个仓库|其他仓库|等等|仓库搜索/u.test(rest))return
 return {profile:'github-repositories',requests:repos.map(repo=>query('github-repo',{repo})),
  description:repos.join('、')+' · GitHub 仓库实际计数和详情，切换 Stars、Forks，查看最后推送时间、语言、许可证与简介，点开原仓库。'}
}

function downloadWindow(text){
 if(!/下载|downloads/iu.test(text)||/环比|逐日|每天的|每天各|趋势|增速|版本|[上本]周|本月|每[周月]的|[一两二三四五六七八九十\d]年|依赖树|总用户/u.test(text))return
 const windows=[
  ['last-day',/最近(?:一|1)天|最新(?:一|1)天|上一(?:个)?统计日|last-day/iu],
  ['last-week',/(?:最近|过去|近|上一个)(?:的)?\s*(?:一周|1周|[7七]\s*[天日])|last-week/iu],
  ['last-month',/(?:最近|过去|近)\s*(?:一个月|[三3]十\s*[天日]|30\s*[天日])|last-month/iu]
 ].filter(([,pattern])=>pattern.test(text))
 if(windows.length!==1)return
 return windows[0]
}

// Mixed lists do not imply a join. Require a one-to-one mapping in
// the request, including owner names and scopes. The npm time window
// applies to downloads only. Stars are always a point-in-time reading.
function projectComparison(text){
 const window=downloadWindow(text)
 if(!window||!/stars?\b|星标/iu.test(text)||!/排名|排序|反序|反转|次序|名次|顺序|排行|换位|位次|rank/iu.test(text))return
 if(/(?:另外|另[加做]|分别|分开|单独|两[张个]|各自|独立).{0,10}(?:组件|图|卡片?|表|面板|视图)|其他|更多|等等|还[有要]|额外|除外|不[用要看]|提交|贡献|许可证|语言|开放项|最后推送|趋势|增[速量长]|新增|比值|占比|比例|折线|散点|相关系数|每周|逐日|按天/u.test(text))return
 const pairs=[]
 const rest=text.replace(/(?<![\w./@-])([a-z0-9_.-]{1,80}\/[a-z0-9_.-]{1,100}?)\s*(?:对应(?:的)?|映射到|配对|[→↔]|<?[-=]>|[:=])\s*(?:npm(?:\s+|\s*(?:包名?|:)\s*))?((?:@[a-z0-9_.-]{1,100}\/)?[a-z0-9_.-]{1,100})(?![\w./@-])/giu,
  (_,repo,pkg)=>{
   pairs.push([repo,pkg.replace(/\.$/u,'')])
   return ' '
  })
  .replace(window[1],' ')
  .replace(/\b(?:github|npm|stars?|rank(?:ings?)?|downloads?|vs|and|package[s]?)\b/giu,' ')
  .replace(/(?:每隔?|间隔)\s*\d+\s*(?:分钟|小时|天)/gu,' ')
 if(pairs.length<2||pairs.some(([repo])=>/\.git$/iu.test(repo))||/[a-z0-9_/@%]|对应|↔|→/iu.test(rest))return
 const period=window[0]
 return {profile:'repository-packages',requests:pairs.flatMap(([repo,pkg])=>[
   query('github-repo',{repo}),query('npm-downloads',{package:pkg,period})]),
  description:pairs.map(([a,b])=>a+' ↔ '+b).join('、')+' · GitHub Stars 与 npm '+period+' 下载量分别排名，连接同一项，点选反序对、核对各自原数和原站。'}
}

// A published UTC range is different from a point count and from the
// requested checking interval. Do not downsample four weeks to last-week.
function dailyDownloads(text){
 if(!/下载|downloads/iu.test(text)||!/(?:逐日|按天|按日|每天(?:的|各)|每日(?!\s*(?:自动)?(?:更新|刷新|检查|抓取))|趋势|走势|日明细|日度|日线)/u.test(text))return
 if(/环比|同比|增幅|涨幅|增速|增长率|版本|[上本]周|本月|每周|逐周|按周|逐月|按月|依赖|安装|人数|活跃|用户|独立|私有|内部|全站|全市场|行业占比|市场占有|市场份额|所有包|全网|北京|当地|时区|本地时间|当地时间|小时(?:级|分布|数据)|分时|日均|中位|平均|预测|缺失补|周平均|工作日|剔除|去掉|除了|排除|暂不|不要|不含|不看|无需看|别看|其他包|更多|等等|等包|忽略|别用|不用看|周前|天前|日前|按版本/u.test(text))return
 const windows=[...text.matchAll(/(?:最近|过去|近)\s*(?:的)?\s*([一二两三四五六七八九十]+|\d{1,2})\s*(周|星期|天|日|个月)/gu)]
 if(windows.length!==1)return
 const [[span,count,unit]]=windows
 const n=Number(intervalAmount(count))
 if(!Number.isInteger(n)||unit==='个月'&&n!==1)return
 const dailyDays=n*({周:7,星期:7,个月:30}[unit]??1)
 if(dailyDays<7||dailyDays>30)return
 const scope=text.replace(span,' ').replace(/(?:每隔?|间隔)\s*\d+\s*(?:分钟|小时|天)/gu,' ')
 if(/(?:[零一二三四五六七八九十两\d]+)\s*(?:个?月|年|季|周|星期|天|日)|\d+\s*[.%％]|前几|至少|累计占比|集中度|榜单|排名前|最高的?[一二两三四五六七八九十\d]+个/u.test(scope))return
 // Match complete package names first so a hyphenated name, scope or
 // ".js" suffix never turns into an extra query on refresh.
 const names=[]
 const residue=scope.replace(/(?<![\w.@/-])([1-9]\d?)\s*个(?:软件|工具)?包/gu,' ').replace(/(?:@[a-z\d_.-]+\/)?[a-z\d_-][a-z\d_.-]*/giu,m=>{
  const item=m.replace(/\.$/u,'')
  if(!/^(?:npm|and|vs|downloads?|packages?|UTC)$/iu.test(item))names.push(item)
  return ' '
 })
 if(!names.length||names.length>6||names.some(name=>!/[a-z]/u.test(name)||/[A-Z]/u.test(name))||
   /[@/+=#%~*]/u.test(residue)||/[\w.]@[0-9]/u.test(scope))return
 for(const [,size] of scope.matchAll(/(?<![\w.@/-])([一二两三四五六七八九十]|\d+)\s*个(?:软件|工具)?包/gu)){
  if(Number(intervalAmount(size))!==names.length)return
 }
 return {profile:'npm-daily',requests:names.map(pkg=>query('npm-downloads',{package:pkg,period:'last-month',dailyDays})),
  description:names.join('、')+' · npm 最近 '+dailyDays+' 个已公布 UTC 统计日，逐日原值、同区间合计和趋势'+
   (names.length>1?'，占比仅以本组选定包的合计为分母。':'。')}
}

function downloads(text){
 const daily=dailyDownloads(text)
 if(daily)return daily
 if(/逐日|按天|按日|每日(?:的|各)|下载走势|日明细|日度|日线/u.test(text))return
 const window=downloadWindow(text)
 if(!window)return
 const period=window[0]
 // A numeric coverage target is not a package. Keep digits inside
 // package names and every other potential identifier for validation.
 const scoped=countShareRequest(text)?text
  .replace(/(?<![\w.+@/-])(?:100|[1-9]\d?)\s*%/gu,' ')
  .replace(/(?:前\s*|\btop\s+)[1-9]\d?(?=\s|[项个名包位占，,。；;]|$)/giu,' ')
  .replace(/(?<![\w.@/-])[1-9]成(?=[，,。；;\s]|$)/gu,' '):text
 const tokens=scoped.replace(window[1],' ').replace(/\bnpm\b/giu,' ').replace(/\b(?:and|vs\.?|downloads?|packages?)\b/giu,' ')
  .replace(/(?:每隔?|间隔)\s*\d+\s*(?:分钟|小时|天)/gu,' ').replace(/\s+\/\s+/gu,' ')
 const names=[...tokens.matchAll(/(?:@[a-z\d_.-]+\/)?[a-z\d_-][a-z\d_.-]*/giu)]
 const items=names.map(m=>m[0].replace(/\.$/u,''))
 if(!items.length||items.length>8||items.some(name=>!/[a-z]/u.test(name)))return
 const residue=names.reduce((s,m)=>s.replace(m[0],''),tokens)
 if(/[/@]|更多|其他包|等等/u.test(residue))return
 return {profile:'npm-downloads',requests:items.map(pkg=>query('npm-downloads',{package:pkg,period})),
  description:items.join('、')+' · npm '+period+' 已公布下载次数、起止日、按值比较与相差次数；不代表人数。'}
}

function timeZone(text){
 if(/当地时间|本地时间|美东|东部时间|西部时间|美西|GMT\s*[-+]|日本时间|东京时间|夏令时/iu.test(text))return
 const cn=/北京时间|上海时间|中国标准时间|东八区|Asia\/Shanghai|UTC\s*\+0?8\b/iu.test(text)
 if(/UTC\s*[-+]/iu.test(text)&&!/UTC\s*\+0?8\b/iu.test(text))return
 if(cn&&/UTC(?!\s*\+0?8\b)|格林威治|世界时/iu.test(text))return
 return cn?'Asia/Shanghai':'UTC'
}

// A stand-alone question about subduction is context, never evidence
// that a specific epicentre lies near a trench. Preserve all geographic
// restrictions in the surrounding sentences (including local names).
function earthquakeScope(text){
 return text.replace(/(^|[。?!！？，,;；])\s*(?:请|能否|顺便|再|也|帮我|讲讲|说说|解释一下|解释下|说明一下){0,3}(?:在)?(?:海沟(?:附近|一带|周边)?|俯冲带(?:附近)?)(?:的|里|内|中)?\s*(?:深(?:源)?震(?:和|与|跟|、)浅(?:源)?震|浅(?:源)?震(?:和|与|跟|、)深(?:源)?震)(?:之间)?(?:有什么|有何|有啥|有多大|的)?(?:不同|区别|差异|差别)(?:吗|呢)?\s*(?=$|[。?!！？，,;；])/gu,'$1')
}
function earthquakes(raw){
 // Never turn an excluded provider or another catalogue into USGS.
 if(/(?:不(?:想|希望|许|能|允许|需要|要)?|别|避免|严禁|排除|除去?)\s*(?:再|采用|使用|用|从|走|按|把|访问|参考|依据|接入|获取|选择|依赖|读取|\s)*USGS|地震台网|气象厅|欧洲地中海地震中心|EMSC|CENC/iu.test(raw))return
 const scope=earthquakeScope(raw)
 const text=mapDepthCeiling(scope)?.rest??scope
 const window=eventWindow(text)
 if(!/地震|震级/u.test(text)||!window||
   !/(?:全球|全世界|世界范围|世界各地|全地球)/u.test(text)||
   /经纬度范围|到现在|以来|[城省]内|境内|周边|区域|附近|半径|一带|海沟|板块边界|俯冲带|限定经度|限定纬度|以内|以外|限于|限在|仅限|海啸|专门|分地区|全部|所有|全量|[0-9]级以下|昨天|震级(?:上限|不超过)|(?<!不)低于(?=\s*[\d.]+\s*级)/u.test(text))return
 const grouped=depthLayers(text)
 const magnitude=[...text.matchAll(/(?:震级|M)?\s*(?:≥|>=|不低于|至少)\s*(\d+(?:\.\d+)?)\s*级?|(?:(?:震级(?:为|在)?|M)\s*(\d+(?:\.\d+)?)\s*级?|(\d+(?:\.\d+)?)\s*级)\s*(?:及)?以上/giu)]
  .filter(m=>!grouped||!grouped.includes(Number(m[1]))||!/^\s*(?:km|公里|千米)/iu.test(text.slice(m.index+m[0].length)))
 if(magnitude.length!==1)return
 const minMagnitude=Number(magnitude[0][1]??magnitude[0][2]??magnitude[0][3])
 const limits=[...text.matchAll(/(\d+)\s*(?:条|次|个事件|起)/gu)]
 if(limits.length>1||limits.length&&/最大(?:的)?\s*\d+|震级最高(?:的)?\s*\d+/u.test(text))return
 const limit=Number(limits[0]?.[1]??100),zone=timeZone(text)
 if(!zone)return
 return {profile:'usgs-earthquakes',timeZone:zone,requests:[query('usgs-earthquakes',{minMagnitude,limit,...(window.days>1?{days:window.days}:{})})],
  description:'USGS 最近 '+window.label+'全球震级 ≥ '+minMagnitude+'，按时间倒序最多 '+limit+' 条。查看事件、发生时刻、位置、深度、震级分布与事件页，仅统计返回条目。'}
}

// A forecast response may carry several observations at the same hour.
// Include only measurements named in this request, in reading order.
// Keep negative limits such as "风速不超过 5" available to the rule parser.
function forecastSelection(text){
 const excluded=new Set()
 const term=word=>word==='风速'?'wind_speed':/温度|气温/u.test(word)?'air_temperature':'precipitation_1h'
 const wanted=text.replace(/(^|[，。,;；])\s*(?:(?:不要|不想|不必|无需|不用|不需要|别|不)(?:看|显示|展示|列出|保留)?(气温|温度|风速)|(气温|温度|风速)(?:不用|不需要|不要)(?:显示|展示|列出|保留)?)(?=\s*(?:$|[，。,;；！!？?]))/gu,
  (_,sep,before,after)=>{excluded.add(term(before??after));return sep})
 if(/(?:不用|不要|排除|不看|无需|不想|不需要|(?<![区分辨个])别再?).{0,5}(?:气温|温度|风速)/u.test(wanted))return
 const fields=[...new Set((wanted.match(/气温|温度|风速|降水量|降雨量|雨量/gu)??[]).map(term))]
 if(fields.length&&!fields.some(k=>excluded.has(k)))return fields
}

function hourly(raw,city){
 const text=forecastWords(raw)
 const period=[...text.matchAll(/(?:未来|接下来|往后)\s*(\d+)\s*(?:个)?小时/gu)]
 const clocks=city?.clock?text.replace(/(?:当地|本地)时间/gu,''):text
 const zone=timeZone(city?clocks+' 北京时间':text)
 const rain=/(?:降水|降雨|雨量)/u.test(text)
 if(!zone||period.length!==1||!rain&&!/温度|气温|风速/u.test(text)||
    /湿度|概率|几率|可能性|风向|风力|阵风|云量|体感|气压|实况|实测|小时平均|每日最高|逐日|按天|雷达|降雪|降雨天数|降水天数/u.test(text))return
 // The provider reports a quantity for the *following* hour, not a
 // probability, a last-hour observation or a multi-hour accumulation.
 if(rain){
  const scope=text.replace(period[0][0],'').replace(/\s+/gu,'')
  const total=/(?:累计|总|最大|最小|每日|全天|一日|全程)的?(?:雨量|降水量|降雨量)|(?:降水|降雨)总量/u
  const otherWindow=/(?:过去|之前|上|前)[一二两三四五六七八九十\d]*个?小时|(?:[2-9]|\d{2,}|[二两三四五六七八九十]+)个?小时(?:的)?(?:累计)?(?:降雨|降水|雨量)/u
  // Only a two-city window with one shared rainfall ceiling also
  // displays a sum of the full set of consecutive hourly amounts.
  const totals=Array.isArray(city)&&city.length===2&&!/温度|气温|风速|逐日|按天|全天|每日|日累计|过去|此前|分时段|最大|最小|分日|每[两二三四五六七八九十\d]+小时降/u.test(scope)
  if((total.test(scope)&&!totals)||otherWindow.test(scope)||!/(?:降水量|降雨量|雨量)/u.test(scope)||
     /雨强|强度|降雨分布|(?:不用|不要|排除|不看|无需|不想).{0,5}(?:降水|降雨|雨量)/u.test(scope))return
 }
 const fields=forecastSelection(text)
 if(!fields)return
 const metrics=fields.map(k=>forecastFields[k].name).join('、')
 const limit=Number(period[0][1])
 if(city){
  const towns=Array.isArray(city)?city:[city]
  const locations=towns.map(t=>t.name)
  const points=towns.map(t=>t.name+'市区代表点 ('+t.lat+', '+t.lon+')')
  return {profile:'met-hourly',timeZone:zone,locations,
   requests:towns.map(({lat,lon})=>query('met-weather',{lat,lon,limit})),hourlyFields:fields,
   description:points.join('、')+' · MET Norway 未来 '+limit+' 个逐小时预报（'+(city.clock?city.name+'当地时间与':'')+'北京时间），'+
    metrics+'。城市坐标来自 Natural Earth，代表单点预报，不覆盖具体路线或全市。'}
 }
 const pairs=[...text.matchAll(/\(\s*([+-]?\d{1,2}(?:\.\d{1,4})?)\s*[,、]\s*([+-]?\d{1,3}(?:\.\d{1,4})?)\s*\)/gu)]
 if(!pairs.length||pairs.length>6||text.match(/\d\.\d+\s*,\s*[-+]?\d+\.\d+/gu)?.length>pairs.length)return
 const locations=[],requests=[]
 let at=0
 for(const pair of pairs){
  let prefix=text.slice(at,pair.index).trim()
  if(!at&&period[0].index<pair.index){
   // The duration can precede the first coordinate group. Remove the
   // exact already-parsed horizon without removing a city before it.
   prefix=prefix.replace(period[0][0],'').trim()
  }
  at=pair.index+pair[0].length
  prefix=prefix.replace(/(?:MET\s+Norway|挪威气象局)\s*(?:的预报|的天气预报)?\s*(?:看|查|查询|查看)?/iu,',').split(/[,，。；;:：]|对比|比较|观测|观察|查询|想看|看看|跟踪|监测|追踪|预测|显示|展示|预报|地点|城市/u).at(-1).trim()
  // A timezone can govern the entire request. Keep it for the clock
  // without treating it or its introductory verb as part of a city.
  prefix=prefix.replace(/^(?:请)?(?:按|依照|采用|使用|以|用)?\s*(?:北京时间|上海时间|中国标准时间|东八区(?:时间)?|Asia\/Shanghai|UTC(?:\s*\+0?8)?|世界时|格林威治时间)\s*(?:来)?(?:查看|看|查|跟踪|监看|监控|分析|显示|列出)\s*/iu,'')
  // A conjunction may also be a character within a place name. Remove
  // the prefix separating two coordinate groups, not a leading syllable.
  if(locations.length)prefix=prefix.replace(/^(?:以及|还有|[、和与及])/u,'').trim()
  const label=prefix.replace(/^(?:请|给|的|在|用|把|看|到|为|分别|一是|二是)/u,'').trim()
  if(/[、与]|以及|[\p{L}]{2,}[和及][\p{L}]{2,}/u.test(label))return
  if(!label||label.length>24||!/^[\p{L}][\p{L} .'-]*$/u.test(label))return
  locations.push(label)
  requests.push(query('met-weather',{lat:Number(pair[1]),lon:Number(pair[2]),limit}))
 }
 // An extra name or unmatched coordinate after the last location needs
 // more resolution. Never silently plot just the recognized subset.
 if(/^\s*(?:和|与|以及|还有|及|、|及其)\s*[\p{L}]|^\s*[,，]\s*\p{Script=Han}{2,12}\s*(?:未来|接下来)/u.test(text.slice(at))||
    /[（(]\s*[-+]?\d+(?:\.\d+)?\s*[,]?\s*[-+]?\d/u.test(text.slice(at)))return
 return {profile:'met-hourly',timeZone:zone,locations,requests,hourlyFields:fields,
  description:locations.join('、')+' · MET Norway 未来连续 '+limit+' 个逐小时预报，'+(zone==='UTC'?'UTC':'北京时间')+'，含预报发布时间。可按时刻对齐'+metrics+'，非实测。'}
}

// Publication date is a different quantity from the last push. Never
// use repository metadata or a search hit to fill an unspecified name.
function publishedReleases(text,activity=false){
 if(!/GitHub\b/iu.test(text)||!/(?:稳定|正式)(?:版|发布)|stable\s+releases?/iu.test(text)||
    !/最新|最近(?:一次|一个|的)?|最后一次|上次|距今|latest/iu.test(text)||
    /变更日志|发布说明|其他发行|历史|近\s*(?:[2-9]|\d{2,}|[两二三四五六七八九十])\s*(?:次|个|版|期|天|年|月)|提交|预发布|预览版|夜间版|候选版|下载量|依赖树|上一个版本|所有版本|历次|历年|版本历史|发布次数|更新频率|平均|中位|分叉|关注数|贡献者|脚本|运行代码|\b(?:forks?|commits?|pull requests?|issues?|changelogs?|prerelease|nightly|alpha|beta|canary|rc)\b/iu.test(text))return
 const repos=[]
 const rest=text.replace(/(?<![\w./@-])([\w.-]{1,80}\/[\w.-]{1,100})(?![\w./-])/gu,(_,name)=>{
  repos.push(name)
  return ' '
 })
 const metrics=/星标|推送|\b(?:stars?|push(?:ed)?|pushed_at)\b/iu
 if(activity){
  if(!/(?:最后|最近|最新|上次)(?:一次|一回|的)?(?:代码)?\s*(?:推送|push(?:ed)?)|推送时间|最后推送日|\bpushed_at\b/iu.test(rest)||
    /通知|设为推送|订阅推送|不要|不用|别用|无需|排除|忽略|除了|仅看|只看(?!一次)|不看|未(?:确定|指定)|再加|额外|只保留|其他仓库|每次|频次|趋势|次数|新增|增长|增速|几次|变化率|下载|排名|增长率|日均|地区|分支|主干|添加一个/iu.test(rest))return
 }else if(metrics.test(rest))return
 const fields=activity?rest.replace(/\b(?:stars?|push(?:ed)?|pushed_at)\b/giu,''):rest
 if(!repos.length||repos.length>6||repos.some(s=>!repoName(s)||s.endsWith('.'))||
    /[\/@]|以及其他|这些以外|全部仓库|等等|或[者用]|其它|其余|所有项目|不要|排除|不含|不包括|仅限于|非正式|不需要|指定版本|从旧|升序|多页|分别生成|每个.{0,8}单独|只看表格/u.test(rest)||
    /\b[a-z][\w.-]{1,99}\b/iu.test(fields.replace(/\b(?:GitHub|UTC|stable|latest|releases?|published_at|tag|repo|version|days?)\b/giu,'')))return
 const thresholds=[...rest.matchAll(/(?:超过|大于|长于|>)\s*(\d{1,4}|[一二两三四五六七八九十]+)\s*[天日]/gu)]
 const thresholdDays=thresholds.length?Number(intervalAmount(thresholds[0][1])):undefined
 if(thresholds.length>1||/至少|不超过|小于|以内|以上|以下|不足|及以上|不低于|[≥≤<]|超过|[>]|大于|长于|\d+\s*天/u.test(rest.replace(thresholds[0]?.[0]??'','').replace(/每\s*\d+\s*天/gu,'')))return
 const timeZone=/北京时间|上海时间|中国时间/u.test(text)?'Asia/Shanghai':'UTC'
 if(timeZone!=='UTC'&&/UTC/iu.test(text)||/纽约时间|当地时间|伦敦时间|美东/u.test(text))return
 return {profile:'github-releases',timeZone,thresholdDays,requests:repos.map(repo=>query('github-releases',{repo})),
  description:repos.join('、')+' · 各仓库首屏 5 条 GitHub Release 内最新的正式数字版本、发布时间、相隔自然日和原始链接。'+
   (thresholdDays?'标出超过 '+thresholdDays+' 天的项目。':'')}
}

// One pair per explicit owner/repo. Neither a push timestamp nor the
// repository "updated_at" field is a substitute for a versioned release.
function repositoryActivity(text){
 const releases=publishedReleases(text,true)
 if(!releases||releases.thresholdDays)return
 const requests=releases.requests.flatMap(r=>[{...r,source:'github-repo'},r])
 return {profile:'github-release-activity',timeZone:releases.timeZone,requests,
  description:releases.description+' 逐个仓库核对编号，另读最后推送时间、Stars、推送距今和推送日期减发版日期的自然日差，附仓库与 Release 链接。'}
}

function treasuryCurve(text){
 if(!/(?:美国财政部|U\.?S\.?\s+Treasury)/iu.test(text)||!/(?:美债|美国国债|国债|Treasury)/iu.test(text)||
    !/收益率|利差|yield/iu.test(text)||!/曲线|各期限|全期限|期限结构|利差|curve/iu.test(text)||
    !/最近|最新|前一(?:期|个?交易日)|今[天日]|每日|每天|跟踪|追踪|最新两期|latest/iu.test(text)||
    /实际收益率|通胀|通涨|零息|到期收益率预测|远期|久期|债券价格|实时|盘中|收盘价|美联储|拍卖|投标|国库券|预测|基准利率|日内|历史|不使用|不采用|不要用|别用|排除|不含|自定义|换算成|曲率|斜率|蝶式|(?:[三四五六七八九十3-9]|\d{2,})个(?:已公布)?交易日|(?:最近|过去|近)\s*(?:[3-9]|\d{2,}|[三四五六七八九十])\s*(?:个|天|日|周|月|期)|\b(?:bond price|forecast|TIPS|real yields?|spread change alert|SOFR|fed)\b/iu.test(text))return
 const spread=/(?:10|十)\s*年(?:期)?\s*(?:减去?|[-−–])\s*(?:2|二|两)\s*年(?:期)?|10\s*[yY]\s*[-−–]\s*2\s*[yY]/u
 if(/利差|基点|倒挂|spread|\bbps?\b/iu.test(text)&&!spread.test(text))return
 if(/利差|减去?|[-−–]\s*(?:\d|[一二三五七十])|20[0-9]{2}|(?:过去|上周|本月|近一)(?:个?月|周|年|日)/u.test(text.replace(spread,'').replace(/(?:的|期|与|和|看|年|两日|日间|期限)?利差/u,'')))return
 return {profile:'treasury-curve',requests:[query('treasury-curve',{})],
  description:'美国财政部最新两个已公布日期的 14 个期限名义国债平价收益率曲线。逐期限定位、日变动基点、10 年减 2 年利差及其变化。'}
}

function datedOffer(raw,eligible){
 const normalized=raw.normalize('NFKC').replace(/https:\/\/github\.com\/([\w.-]+\/[\w.-]+)(?=$|[，、,。;；\s])/giu,'GitHub $1')
 const text=normalized.replace(/(?:不要|不用|别用|不要用|禁止使用|不能用|无需)(?:用)?\s*(?:push|推送|提交)(?:\s*(?:日期|时间))?(?:替代|代替|充当)?(?=$|[,。;！!])/giu,'')
 if(/(?:不|别|禁止|避免|无需|拒绝|除去|排除|去掉|不要用|不允许)(?:再|仅|只|得|能|要|去|用|采用|使用|访问|查看|允许|通过|来自|取自|接入|提供|由|选|从|参考|的|\s)*(?:美国财政部|U\.?S\.?\s+Treasury|GitHub)/iu.test(text))return
 if(!eligible(text,true)||/附件|来源任选|只读本地|生成文件|离线|导出|下载文件|另[外加做]|通知我|定时推送|报警|提醒我|过去一年|过去\d+|Gitee|GitLab|PyPI|Crossref|世界银行|ECB|腾讯|Kraken|USGS|MET Norway|\bnpm\b/iu.test(text))return
 const github=/GitHub\b/iu.test(text),us=/美国财政部|U\.?S\.?\s+Treasury/iu.test(text)
 if(github===us)return
 // A reading habit is not a second refresh cadence.
 const cadence=text.replace(/每周(?:都)?(?:会|要|想|需要)?看(?=.{0,340}(?:一天|每天|每日|每[\d一二两三四五六七八九十]+个?小时).{0,6}(?:查|刷新|更新))/gu,'看')
  .replace(/(?:一天|每日)(?:只)?(?:查询?|检查|刷新|更新)一[遍次回]/gu,'每天刷新一次')
 const result=us?treasuryCurve(text):publishedReleases(cadence)??(text===normalized?repositoryActivity(cadence):undefined)
 if(!result)return
 return {result,cadence}
}

export function measurementOffer(raw,eligible,observed){
 if(typeof raw!=='string'||raw.length>2000)return
 raw=eventSourceText(raw)
 if(/美国财政部|U\.?S\.?\s+Treasury|稳定版|正式版|stable\s+releases?/iu.test(raw)){
  const dated=datedOffer(raw,eligible)
  if(dated)return offerPanel(dated.result,measurementInterval(dated.cadence))
  if(/美国财政部|U\.?S\.?\s+Treasury|GitHub\b/iu.test(raw))return
 }
 const city=!namedSource.test(raw)||sourceNames[3].test(raw)?urbanForecast(windUnits(raw.normalize('NFKC')),observed)??pairedForecast(raw):undefined
 if(!city&&!namedSource.test(raw))return
 let text=separateRepositoryMetrics(raw.normalize('NFKC')).replace(/https:\/\/github\.com\/([\w.-]+\/[\w.-]+)(?=$|[，、,。;；\s])/giu,'GitHub $1')
  .replace(/(只用|仅用|限用|必须用|严格用|只采用|只从|只允许用)\s+(?=GitHub\b|npm\b|MET\s+Norway\b|USGS\b|挪威气象局)/giu,'$1')
 if(/(?:不|别|禁止|拒绝|排除)(?:要|能|需|必)?\s*(?:再|采用|允许|用|从|访问|读取|接入|看|使用|依据|参考|通过|\s)*(?:挪威气象局|MET Norway|USGS|GitHub|npm)/iu.test(text))return
 // In a daily series, the review routine and the selected row are
 // independent of both the aggregation period and the refresh cadence.
 if(/\bnpm\b/iu.test(text)&&/下载/u.test(text)){
  if(/每(?:天|日)(?:自动)?(?:同步|更新|刷新|拉取|检查)/u.test(text))
   text=text.replace(/每[周月]复盘(?=(?:用的?|的)(?:研究)?(?:工作台|看板|仪表盘))/gu,'查看')
  text=text.replace(/((?:最近|过去|近)\s*(?:的)?\s*(?:[一二两三四五六七八九十]+|\d{1,2}))\s*个?\s*(?:完整的?)?自然日/gu,'$1天')
   .replace(/(?:点选|选择|选中|选|切换到)(?:其中|任意)?(?:一|某|1)(?:天|日)(?=(?:就)?(?:能|可以|来)?(?:查|看|核对|对比|对照|比较|显示))/gu,'选日期')
 }
 if(!eligible(text,true)||fixedPeriod.test(text)||/历史|复盘|昨日|离线|上个月|近一年|截至\s*\d|写入|下载文件|实时推送|秒级|OpenWeather|Open-Meteo|Gitee|GitLab|PyPI|Crossref|世界银行|ECB|腾讯|Kraken/iu.test(text))return
 const kind=city?[sourceNames[3]]:sourceNames.filter(re=>re.test(text))
 const both=kind.length===2&&kind[0]===sourceNames[0]&&kind[1]===sourceNames[1]
 if(kind.length!==1&&!both)return
 if(kind[0]===sourceNames[0]&&!both&&shortProjects(text)){
  const resolved=observed?.length&&observedProjects(text,observed)?.resolved
  if(!resolved)return
  text=resolved
 }
 const result=city?hourly(text,city):both?projectComparison(text):[repositories,downloads,earthquakes,hourly][sourceNames.indexOf(kind[0])](text)
 if(!result)return
 // A speed is not a request to poll every second. Keep independent
 // timing instructions intact, including an explicit 每秒刷新.
 const timingText=result.profile==='npm-daily'?text
  .replace(/(?:每天|每日)(?!\s*(?:自动|定期)?(?:刷新|更新|检查|抓取|打开|看|查看|查|监测|同步|拉取|采集|获取|一[次遍]|早上|凌晨|晚上|\d))/gu,'逐日'):
  result.profile==='met-hourly'?windUnits(Array.isArray(city)?
  text.replace(/周末的?整点(?=\s*(?:$|[,。?!;]|符合|满足|适合))/u,'休息日时点').replace('周末','休息日'):text)
  .replace(/(\d)\s*米每秒(?!\s*(?:自动|定期)?(?:更新|刷新|抓取|检查))/gu,'$1m/s')
  // Departure choices are forecast instants. A request to refresh at
  // the top of the hour must still reach the cadence guard below.
  .replace(/(哪些|哪几个|哪一个|哪个)整点(?=\s*(?:连续)?(?:符合|满足|适合|可以出发|可出发))/gu,'$1时点')
  // “每个小时降水量” describes the observations, not their refresh.
  .replace(/每个?小时\s*的?(?=降水量|降雨量|气温|温度|风速|雨量)/gu,'逐小时'):text
 // A rolling departure board needs current forecasts on later visits.
 // Explicit pauses, one-time checks and custom cadences take precedence.
 const repeated=city&&/(?:上班|下班|出发|出门|出行|通勤)(?:之)?前(?:会|要|要用|都会)?看|日常|每天(?:都)?看|以后(?:也|还)(?:会|能|想|要)?(?:查)?看/u.test(text)
 // A saved event map is a rolling window. A one-off look-up or
 // an explicit refresh preference still takes priority.
 const eventMap=result.profile==='usgs-earthquakes'&&/看板|工作台|仪表盘/u.test(text)&&
  requestsEventMap(text)&&!/本次|这次|这一次|快照|定格|暂时|单次|仅查|仅看|只看一次/u.test(text)
 // "每天查看的工作台" describes revisiting a board, not a second
 // polling frequency. Preserve independent explicit update schedules.
 const mapTiming=eventMap?timingText.replace(/每[天日](?:打开)?查?看(?=的(?:全球|地震|震中|研究|监测)*(?:工作台|看板|仪表盘))/gu,'反复查看'):timingText
 // “实时地震记录，每 15 分钟更新” names the live catalogue and
 // separately states the polling rate. Do not infer a rate from 实时,
 // waive an incompatible schedule, or imply support for instant push.
 if(eventMap&&(mapTiming.match(/每隔?\s*(?:\d+|半|[一二两三四五六七八九十]+)?\s*个?(?:分钟|一刻钟|小时|天|日|周)/gu)?.length??0)>1)return
 const eventTiming=eventMap&&requestedComponentRefreshInterval(mapTiming)>0
  ?mapTiming.replace(/实时(?=\s*地震记录)/u,''):mapTiming
 const cadence=measurementInterval(eventMap?eventTiming+'。持续查看震中':repeated?timingText+'。持续查看逐时预报':timingText)
 return offerPanel(result,cadence)
}
function offerPanel(result,cadence){
 if(cadence===null)return
 try{
  const {description,...config}=result
  const publicData=measurementPanel({...config,intervalMinutes:cadence})
  const minutes=publicData.intervalMinutes
  const timing=minutes===0?'本次获取，仅手动刷新':minutes===1440?'每天更新':'每 '+minutes+' 分钟检查'
  return {id:publicData.profile,type:'market',description:description+' '+timing,publicData}
 }catch{return}
}
