// Crossref "published" can be precise to a year, month or day. Retain the
// date-parts precision, the publisher's spelling and Crossref's tie order.
// A journal identity is reproducible. A search phrase ranked by relevance
// must never silently turn into an unfiltered latest-publications feed.
export function validIssn(value){
 // ISSN Manual, check digit. Only the last position can be X.
 if(typeof value!=='string'||!/^\d{4}-\d{3}[\dX]$/u.test(value)||value==='0000-0000')return false
 return [...value.replace('-','')].reduce((sum,c,i)=>sum+(c==='X'?10:Number(c))*(8-i),0)%11===0
}

// A prohibition on filling an online window with print dates adds
// no second clock. Leave positive requests and mixed clauses intact.
export function journalScope(text){
 return text.replace(/(?:^|[，,。；;！!\s])(?:请|也)?(?:别|不要|不必|不用|不能|不得|禁止)(?:再)?(?:用|拿|按|采用|使用|以)?(?:纸刊|纸质版?|纸版|印刷)(?:的)?(?:出[版刊]|发行|发表)?(?:日期|日|时间)(?:来)?(?:补[齐足数]?|填[充数]?|凑[齐数]?|代替|替代)(?:篇数|缺口|数量|上线日[期]?)?(?=[，,。；;！!\s]|$)/gu,' ')
}

// A local search box and a month selector operate on the retrieved
// window. Only remove complete navigation clauses. A search phrase,
// a date range, or a condition on the provider result stays in scope.
export function journalBrowsingScope(text){
 const boundary='(?=[，,。；;！!、\\s]|$)'
 const month='按(?:上线|发表|出版)?月份?(?:翻阅?|浏览|切换|查看|翻页)'
 const title='(?:(?:按|用)关键[词字])?(?:检索|搜索|查找)(?:文章|论文)?(?:标题|题名)'
 const local=new RegExp('(?:^|[，,。；;！!、\\s])(?:支持|可以|能够?|可|希望|允许)?(?:'+month+'(?:(?:和|并|及|以及)'+title+')?|'+title+')'+boundary,'gu')
 return journalScope(text).replace(local,' ')
  .replace(/(展开|查看|查阅)(?:全部|所有)(作者|署名)(?=[，,。；;！!、\s]|$)/gu,'$1完整$2')
}

// A maximum can be repeated in a request to disclose a shortfall.
// No second cap, threshold or supplemental query is implied by it.
export function journalLimit(text){
 const counts=[...text.matchAll(/(\d+)\s*篇/gu)]
 if(!counts.length||counts.length>2)return
 const limit=Number(counts[0][1])
 if(limit<1||limit>40)return
 if(counts.length===2){
  const [,again]=counts
  if(Number(again[1])!==limit||!/(?:不足|不够|少于|不到|未满|不满)\s*$/u.test(text.slice(0,again.index))||
     !/^\s*(?:时|的话)?[，,\s]*(?:就|请|要|务必|则|也)?(?:如实|明确|清楚|直接)?(?:标明|注明|说明|写明|写清|提示|告知|展示|显示|标注)/u.test(text.slice(again.index+again[0].length)))return
 }
 return limit
}

// A publication date can be months ahead of first online availability.
// Do not assign a publication-only list to an online-first question.
export function journalDateKind(text){
 text=journalScope(text)
 if(!/上线(?:日|日期|时间|的|文章|论[文著]|[，,。；;\s]|$)|(?:在线|线上)(?:发表|出版|刊发|发布)|\bpublished[- ]online\b|\bonline first\b/iu.test(text))return 'published'
 if(/纸[刊版质]|印刷|收录日期|电子版以外|(?:不|别|不要|不按|无须|忽略|不看|不算|排除|不用)(?:再|按|看|拿|用|使用|比较)?(?:上线|在线|线上)/u.test(text))return
 return 'online'
}

export function journalWindow(parameters,archive){
 return windowParameters(parameters,archive,40)
}
function windowParameters(parameters,archive,maxLimit){
 const {issn,year,limit=10,dateField}=parameters
 if(Object.keys(parameters).some(k=>!['issn','limit','year','dateField'].includes(k))||
    dateField!==undefined&&(dateField!=='online'||archive)||
    !validIssn(issn)||
    !Number.isInteger(limit)||limit<1||limit>maxLimit)
   throw Error('期刊阅读需要一个已核实的 ISSN 和 1–40 篇的条数。按主题检索请使用 Crossref 的 query。')
 if(archive? !Number.isInteger(year)||year<1600||year>=new Date().getUTCFullYear():year!==undefined)
   throw Error('固定期刊档案请指定一个已结束的出版年。追踪最新发表请省略 year。')
 return {issn,limit,...(archive?{year}:dateField?{dateField}:{})}
}

// An empty check of the *same* ISSN and publication clock contributes
// neither dates nor titles. It must not invalidate a successful publisher
// read. Never accept a topical search, a print date or another period.
function emptyOnlineCheck(record,issn){
 const a=record?.args,r=record?.response,c=r?.coverage
 if(record?.tool!=='public_data_query'||a?.operation!=='query'||a.source!=='crossref'||
    r?.sourceId!==a.source||r.quality!=='empty-result'||!Array.isArray(r.records)||r.records.length||
    c?.issn!==issn||c.dateField!=='online'||c.total!==0||c.order!=='published-online-desc')return false
 try{
  const q=journalWindow(JSON.parse(a.parameters_json),false)
  return q.issn===issn&&q.dateField==='online'&&q.limit===c.limit
 }catch{return false}
}

// Some planning turns look up both clocks in the same tool batch.
// A publication query is only an ancillary check of the journal. Never
// include these dates, titles or counts in the online publication window.
export function publicationProbe(record,edition){
 const {args,response:r}=record??{}
 if(record?.tool!=='public_data_query'||args?.operation!=='query'||args.source!=='crossref'||
    r?.sourceId!==args.source||r.quality!=='source-response'||!edition?.journal||
    r.coverage?.issn!==edition.issn||r.coverage?.order!=='published-desc')return false
 try{
  const parameters=JSON.parse(args.parameters_json)
  if(Object.keys(parameters).length!==2||parameters.issn!==edition.issn||!Number.isInteger(parameters.limit)||parameters.limit>edition.limit)return false
  journalArticles({type:'reports',observedWorkbench:{source:args.source,parameters}},r)
  return r.records.every(article=>article.journal===edition.journal)
 }catch{return false}
}

// The lookup that resolved a journal title has no publication clock.
// Accept at most one small exact-title search, corroborated by the
// publisher feed. Never use its ranked hits as articles or evidence
// of an ISSN, a date or the requested number of publications.
export function journalTitleProbe(record,journal){
 const a=record?.args,r=record?.response
 if(record?.tool!=='public_data_query'||a?.source!=='crossref'||a.operation!=='query'||
    r?.sourceId!==a.source||r.quality!=='source-response'||r.coverage!==undefined||
    typeof journal!=='string'||!journal.trim()||!Array.isArray(r.records)||!r.records.length)return false
 try{
  const params=JSON.parse(a.parameters_json)
  const {query,limit}=params
  if(Object.keys(params).length!==2||typeof query!=='string'||!Number.isInteger(limit)||
     limit<1||limit>10||r.records.length>limit)return false
  const fold=s=>s.normalize('NFKC').trim().toLowerCase().replace(/\s+/gu,' ').replace(/\s*&\s*/gu,'&')
  if(fold(query)!==fold(journal))return false
  const target=new URL('https://api.crossref.org/works')
  target.search=new URLSearchParams({query,rows:String(limit),select:'DOI,title,author,published,publisher,URL,type'})
  return r.sourceUrl===target.href
 }catch{return false}
}

// A bibliographic identity search can precede a verified subscription.
// Only the validated publisher receipt may establish journal identity.
export function journalLookup(text,search,observed){
 const actual=namedJournal(text,observed)
 if(!actual||typeof search?.query!=='string'||search.query.length>400||
    Object.keys(search).some(key=>key!=='query'))return false
 const fold=s=>s.normalize('NFKC').toLowerCase().replace(/\s+/gu,' ').replace(/\s*&\s*/gu,'&').trim()
 const journal=actual.publisher?observed.find(r=>r.args.source==='sciencedirect-online').response.coverage.journal:
    observed[0].response.records[0].journal
 const parts=fold(search.query).split(fold(journal))
 if(parts.length!==2)return false
 const words=parts.join(' ').trim().split(/\s+/u)
 const allowed=new Set(['journal','issn','issn:','期刊','刊号',...(actual.publisher?['sciencedirect','elsevier']:['crossref']),'site:issn.org',
  'site:portal.issn.org',actual.issn.toLowerCase(),actual.issn.toLowerCase().replace('-','')])
 return words.every(w=>allowed.has(w))&&words.some(w=>['issn','issn:','刊号'].includes(w))
}

// A wider discovery read may confirm a title. Never install its size as
// a saved recipe. If the planner widened a previous read, require exactly
// the same edition and original order for their shared prefix.
function checkedJournalPreview(record){
 const {args,response,tool}=record
 if(tool!=='public_data_query'||args?.operation!=='query'||args.source!=='crossref'||
    response?.quality!=='source-response')throw Error('未核实的期刊预查。')
 const parameters=JSON.parse(args.parameters_json)
 const mapping={type:'reports',observedWorkbench:{source:args.source,parameters}}
 const result=crossrefArticles(mapping,response,100)
 const {records}=response
 if(records.some((r,i)=>i>0&&records[i-1].time<r.time))throw Error('预查顺序与上线时间不符。')
 return result.items
}
function matchingCrossrefWindows(records){
 if(records.length!==2||records.some(r=>r.args?.source!=='crossref'))return false
 try{
  const [a,b]=records.map(r=>r.response.coverage)
  if(!a||!b||a.dateField!=='online'||b.dateField!=='online'||a.issn!==b.issn||
    a.through!==b.through||a.total!==b.total||a.limit>=b.limit)return false
  const first=checkedJournalPreview(records[0]),next=checkedJournalPreview(records[1])
  return first.every((r,i)=>JSON.stringify(r)===JSON.stringify(next[i]))
 }catch{return false}
}

// Resolve a named publication from the same turn, not from a list of
// approximate title aliases. A topical search, a print-only receipt or a
// second journal cannot establish an online feed for this request.
export function namedJournal(text,observed){
 if(!Array.isArray(observed)||!observed.length||observed.length>3||!text)return
 const wider=matchingCrossrefWindows(observed)
 const primary=wider?observed[1]:observed.length===1?observed[0]:observed.find(r=>r?.args?.source==='sciencedirect-online')
 if(!primary)return
 const {tool,args,response}=primary
 if(tool!=='public_data_query'||args?.operation!=='query'||
   !['sciencedirect-online','crossref'].includes(args.source)||response?.sourceId!==args.source||
   !response.records?.length||/ISSN|(?:\d{4}[-‐‑–]\d{3}[\dX])|多种期刊|各刊|跨刊|另外|另[外加]|全网|刊外|综述|专题|只要.{1,18}的论文/iu.test(text))return
 const publisher=args.source==='sciencedirect-online'
 if(publisher?/Crossref|\bDOI\b/iu.test(text):/ScienceDirect|RSS/iu.test(text))return
 let parameters
 try{
  parameters=JSON.parse(args.parameters_json)
  if(publisher&&parameters.dateField!==undefined)return
  const others=observed.filter(r=>r!==primary)
  if(others.length!==observed.length-1)return
  if(others.length&&!wider){
   const titles=others.filter(r=>journalTitleProbe(r,response.coverage?.journal))
   const empty=others.filter(r=>emptyOnlineCheck(r,parameters.issn))
   const printed=others.filter(r=>publicationProbe(r,response.coverage))
   if(titles.length>1||empty.length>1||printed.length>1||titles.length+empty.length+printed.length!==others.length)return
  }
  if(publisher)journalArticles({type:'reports',observedWorkbench:{source:args.source,parameters}},response)
  else if(!wider)checkedJournalPreview(primary)
 }catch{return}
 const fold=value=>(typeof value==='string'?value:'').normalize('NFKC').toLowerCase().replace(/\s+/gu,' ').replace(/\s*&\s*/gu,'&').trim()
 const title=fold(response.records[0].journal)
 if(!title||title.length<3||title.length>160||!/[a-z]/iu.test(title)||response.records.some(r=>fold(r.journal)!==title))return
 const parts=fold(text).split(title)
 if(parts.length!==2||/[a-z0-9]$/u.test(parts[0])||/^[a-z0-9]/u.test(parts[1])||
    /[a-z]/iu.test(parts.join(' ').replace(/\b(?:crossref|sciencedirect|rss|doi|online first)\b/giu,'')))return
 const online=publisher||parameters.dateField==='online'
 if(journalDateKind(text)!==(online?'online':'published'))return
 return {issn:parameters.issn,publisher,count:response.records.length}
}

export function journalHint(text){
 if(text)text=journalBrowsingScope(text)
 if(!text||text.length>750||!(/期刊|论文|学术|杂志/u.test(text)||/Crossref/iu.test(text)&&/文章|文献/u.test(text))||!/[a-z]{3}/iu.test(text)||
    /ISSN|DOI[:/]|关键词|主题|只收录|只看|作者为|全文|摘要|引用|预印本|筛选出|单独|分别|只用|必须|仅用|出版年|知网|PubMed|OpenAlex|Scopus|arxiv|[12]\d{3}\s*年/iu.test(text)||
    !/最新|最近|跟踪|追踪|定期/u.test(text))return
 const limit=journalLimit(text),kind=journalDateKind(text)
 if(!limit||!kind)return
 const subscription=kind==='online'&&!/Crossref|\bDOI\b/iu.test(text)
 if(!subscription&&/ScienceDirect|RSS/iu.test(text))return
 return '本轮若是追踪一本明确点名的期刊，直接用一次 public_data_query 核对刊名和 ISSN。operation="query"，parameters_json 为 JSON 字符串，填可核实的 issn 和 limit='+limit+'。'+
   (subscription?'如果该期刊由 Elsevier 的 ScienceDirect 发行，优先用 source="sciencedirect-online" 和纸刊 ISSN，取出版方本批明确的上线日。其他期刊':'')+
   '用 source="crossref"'+(kind==='online'?'，另填 dateField="online"，不能用普通出版、抓取或注册日代替上线日。':'。')+
   '必须核对返回的完整刊名。无把握先查证。内置阅读视图可按月份翻阅、按文章名和作者筛选、查看全部来源署名和原文链接，含作者索引和共同署名跳转，限本批数据，数量不足时保留真实缺口，按所需的篇数配置后续检查，不用同名检索或普通出版日补齐。用户明确要查刊外作品时另行查证。无需抄录题名或自建静态作者表。'
}

// Avoid mounting a second, known-empty check of the same online window.
// Keep explicit source comparisons, different cadences, private scopes,
// unsupported calls and all non-empty receipts untouched.
export function omitEmptyJournalDuplicate(input,text,observed){
 if(!Array.isArray(input?.panels)||input.panels.length<2||!Array.isArray(observed)||
    !journalHint(text)||/Crossref|两[种个套份张]|双源|分开|对照|对比|互证|备用|兜底|备选|即使|即便|暂无|缺失|空白|空卡|篇数限制/iu.test(text))return input
 const parse=(panel,source)=>{
  const p=panel?.publicData,q=p?.requests?.[0]
  if(panel?.type!=='reports'||p?.profile!=='journal-latest'||p?.requests?.length!==1||
     q?.source!==source||typeof q.parameters_json!=='string'||
     Object.keys(panel).some(k=>!['title','type','prompt','size','layout','publicData'].includes(k))||
     Object.keys(p).some(k=>!['profile','requests','intervalMinutes'].includes(k))||
     Object.keys(q).some(k=>!['source','parameters_json'].includes(k)))return
  try{
   const params=journalWindow(JSON.parse(q.parameters_json),false)
   if((source==='crossref')!==(params.dateField==='online'))return
   return {panel,issn:params.issn,limit:params.limit,minutes:p.intervalMinutes??1440}
  }catch{return}
 }
 const find=source=>input.panels.map(p=>parse(p,source)).filter(Boolean)
 const first=find('sciencedirect-online'),second=find('crossref')
 if(first.length!==1||second.length!==1)return input
 const a=first[0],b=second[0]
 if(a.issn!==b.issn||a.limit!==b.limit||a.minutes!==b.minutes||
    !observed.some(r=>r?.args?.source==='sciencedirect-online'&&
       namedJournal(text,[r])?.issn===a.issn&&r.response.coverage.limit>=a.limit))return input
 const same=observed.filter(r=>r?.args?.source==='crossref'&&r.response?.coverage?.issn===a.issn&&
   r.response.coverage.dateField==='online')
 if(!same.length||!same.every(r=>emptyOnlineCheck(r,a.issn)))return input
 return {...input,panels:input.panels.filter(p=>p!==b.panel)}
}

// This subscription is one publisher batch with mixed date semantics,
// never a proxy for an entire back catalogue or a DOI registration feed.
function publisherArticles(mapping,response){
 const {issn,limit}=journalWindow(mapping.observedWorkbench.parameters,false)
 const compact=issn.replace('-','')
 const {sourceUrl,receivedAt,records,coverage:c,dataTime}=response
 const base='https://www.sciencedirect.com/science/article/pii/'
 if(mapping.type!=='reports'||response.sourceId!=='sciencedirect-online'||
   sourceUrl!=='https://rss.sciencedirect.com/publication/science/'+compact||
   !c?.journal||c.issn!==issn||c.limit!==limit||c.order!=='available-online-desc'||
   !Number.isInteger(c.feedSize)||!Number.isInteger(c.total)||c.total>c.feedSize||
   !Array.isArray(records)||!records.length||records.length!==Math.min(c.total,limit)||
   !Number.isFinite(Date.parse(dataTime))||!(Date.parse(receivedAt)+300000>=Date.parse(dataTime)))
   throw Error('订阅来源、期刊、篇数或更新时间不符。当前批次可能没有明确上线日期。')
 const seen=new Set()
 const items=records.map((r,i)=>{
  if(!r?.title||r.journal!==c.journal||r.issn!==issn||!Array.isArray(r.authors)||
     !/^S[A-Z0-9]{16}$/u.test(r.pii)||!r.pii.startsWith('S'+compact)||r.url!==base+r.pii||
     seen.has(r.pii)||!/^\d{4}-\d{2}-\d{2}$/u.test(r.time)||
     new Date(r.time).toISOString().slice(0,10)!==r.time||r.time>dataTime.slice(0,10)||
     i&&r.time>records[i-1].time)throw Error('订阅条目的上线日期或出版方链接无法核实。')
  seen.add(r.pii)
  return {title:r.title,publisher:r.journal,date:r.time,category:r.time.slice(0,4)+' 年',url:r.url,
    summary:(r.authors.join('、')||'来源未列作者')+' · PII '+r.pii}
 })
 const stamp=t=>t.slice(0,16).replace('T',' ')+' UTC'
 return {version:1,type:'reports',title:mapping.title,items,
   asOf:'线上发表 · 本批可核实 '+c.total+' 篇'+(limit>c.total?'，不足 '+limit+' 篇':limit<c.total?'，显示前 '+limit+' 篇':''),
   note:'订阅更新于 '+stamp(dataTime)+'，获取于 '+stamp(receivedAt)+'。本批 '+c.feedSize+' 条中仅列标有 Available online 的文章。编入卷期后可能移出，不代表全刊历史。点击题名查看出版方原文，署名仅在本批内检索。',
   sources:[{label:'ScienceDirect RSS · '+issn,url:sourceUrl}]}
}

export function journalArticles(mapping,response){
 if(mapping.observedWorkbench.source==='sciencedirect-online')return publisherArticles(mapping,response)
 return crossrefArticles(mapping,response,40)
}
function crossrefArticles(mapping,response,maxLimit){
 const {parameters}=mapping.observedWorkbench
 const {issn,year,limit,dateField}=windowParameters(parameters,parameters.year!==undefined,maxLimit)
 const online=dateField==='online'
 const sort=online?'published-online':'published'
 const basis=online?'上线':'出版'
 const {coverage,records,sourceId,sourceUrl,receivedAt}=response
 const endpoint=new URL(sourceUrl)
 const through=year?year+'-12-31':coverage?.through
 const end=new Date(receivedAt).toISOString()
 const expected=['type:journal-article','issn:'+issn,...(year?['from-pub-date:'+year+'-01-01']:[]),(online?'until-online-pub-date:':'until-pub-date:')+through].join(',')
 if(mapping.type!=='reports'||sourceId!=='crossref'||endpoint.origin!=='https://api.crossref.org'||
    endpoint.pathname!=='/works'||endpoint.searchParams.get('filter')!==expected||
    endpoint.searchParams.get('sort')!==sort||endpoint.searchParams.get('order')!=='desc'||
    coverage?.dateField!==dateField||coverage?.order!==sort+'-desc'||
    [...endpoint.searchParams.keys()].sort().join()!=='filter,order,rows,select,sort'||
    !endpoint.searchParams.get('select').split(',').includes(sort)||
    endpoint.searchParams.get('rows')!==String(limit)||!through||through>end.slice(0,10)||
    !coverage||coverage.issn!==issn||coverage.year!==year||coverage.limit!==limit||
    !Number.isInteger(coverage.total)||coverage.total<0||!Array.isArray(records))
   throw Error('期刊、出版年或检索条件与对应的 Crossref 来源不符。')
 const expectedCount=Math.min(limit,coverage.total)
 if(!expectedCount||records.length!==expectedCount)
   throw Error(expectedCount?'Crossref 期刊记录数不符，收到 '+records.length+' 篇，应为 '+expectedCount+' 篇。':online?'Crossref 未登记该刊的上线日。请另查出版方，不要用印刷日期或 DOI 注册日期补齐。':'该出版范围内没有可用的期刊记录。')
 const seen=new Set()
 const items=records.map(r=>{
   if(!r||r.issn!==issn||r.type!=='journal-article'||!r.title||!r.doi||!r.url||
       typeof r.time!=='string'||!/^(\d{4})(?:-\d{2}(?:-\d{2})?)?$/u.test(r.time)||
       r.time>through||year&&!r.time.startsWith(String(year))||seen.has(r.doi.toLowerCase()))
     throw Error('出版范围、论文日期或 DOI 与本次期刊检索不符。')
   const target=new URL(r.url)
   if(target.origin!=='https://doi.org'||decodeURIComponent(target.pathname.slice(1))!==r.doi)
     throw Error('论文原文链接无法核实。')
   seen.add(r.doi.toLowerCase())
   const names=r.authors.length?r.authors.join('、')+(r.authorCount>r.authors.length?' 等（来源共 '+r.authorCount+' 人）':''):'来源未列作者'
   return {title:r.title,date:r.time,category:r.time.slice(0,4)+' 年',summary:names+' · DOI '+r.doi,
     publisher:r.journal||r.publisher||'ISSN '+issn,url:r.url}
 })
 const count=items.length
 const notice=coverage.total>count?'展示 '+coverage.total+' 条记录中按'+basis+'时间降序的前 '+count+' 篇':'共 '+count+' 篇'
 const scope=online?'线上发表 · ':''
 const data={version:1,type:'reports',title:mapping.title,items,
   asOf:year?year+' 年出版 · 固定档案':scope+'检索于 '+end.slice(0,16).replace('T',' ')+' UTC',
   note:'ISSN '+issn+' · '+notice+'。'+(online?'仅统计登记了上线日期的论文。':'')+basis+'时间按来源精度显示，同期沿用来源排序。条目为出版元数据，点击标题打开 DOI。',
   sources:[{label:'Crossref · '+issn,url:sourceUrl}]}
 return data
}
