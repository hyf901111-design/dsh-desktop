// Crossref "published" can be precise to a year, month or day. Retain the
// date-parts precision, the publisher's spelling and Crossref's tie order.
// A journal identity is reproducible. A search phrase ranked by relevance
// must never silently turn into an unfiltered latest-publications feed.
export function validIssn(value){
 // ISSN Manual, check digit. Only the last position can be X.
 if(typeof value!=='string'||!/^\d{4}-\d{3}[\dX]$/u.test(value)||value==='0000-0000')return false
 return [...value.replace('-','')].reduce((sum,c,i)=>sum+(c==='X'?10:Number(c))*(8-i),0)%11===0
}

// A publication date can be months ahead of first online availability.
// Do not assign a publication-only list to an online-first question.
export function journalDateKind(text){
 if(!/上线(?:日|日期|时间|的|文章|论[文著]|[，,。；;\s]|$)|(?:在线|线上)(?:发表|出版|刊发|发布)|\bpublished[- ]online\b|\bonline first\b/iu.test(text))return 'published'
 if(/纸[刊版质]|印刷|收录日期|电子版以外|(?:不|不要|不按|无须|忽略|不看|不算|排除|不用)(?:再|按|看|使用|比较)?(?:上线|在线|线上)/u.test(text))return
 return 'online'
}

export function journalWindow(parameters,archive){
 const {issn,year,limit=10,dateField}=parameters
 if(Object.keys(parameters).some(k=>!['issn','limit','year','dateField'].includes(k))||
    dateField!==undefined&&(dateField!=='online'||archive)||
    !validIssn(issn)||
    !Number.isInteger(limit)||limit<1||limit>40)
   throw Error('期刊阅读需要一个已核实的 ISSN 和 1–40 篇的条数。按主题检索请使用 Crossref 的 query。')
 if(archive? !Number.isInteger(year)||year<1600||year>=new Date().getUTCFullYear():year!==undefined)
   throw Error('固定期刊档案请指定一个已结束的出版年。追踪最新发表请省略 year。')
 return {issn,limit,...(archive?{year}:dateField?{dateField}:{})}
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
 const {parameters}=mapping.observedWorkbench
 const {issn,year,limit,dateField}=journalWindow(parameters,parameters.year!==undefined)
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
