// Crossref "published" can be precise to a year, month or day. Retain the
// date-parts precision, the publisher's spelling and Crossref's tie order.
// A journal identity is reproducible. A search phrase ranked by relevance
// must never silently turn into an unfiltered latest-publications feed.
export function validIssn(value){
 // ISSN Manual, check digit. Only the last position can be X.
 if(typeof value!=='string'||!/^\d{4}-\d{3}[\dX]$/u.test(value)||value==='0000-0000')return false
 return [...value.replace('-','')].reduce((sum,c,i)=>sum+(c==='X'?10:Number(c))*(8-i),0)%11===0
}

export function journalWindow(parameters,archive){
 const {issn,year,limit=10}=parameters
 if(Object.keys(parameters).some(k=>!['issn','limit','year'].includes(k))||
    !validIssn(issn)||
    !Number.isInteger(limit)||limit<1||limit>40)
   throw Error('期刊阅读需要一个已核实的 ISSN 和 1–40 篇的条数。按主题检索请使用 Crossref 的 query。')
 if(archive? !Number.isInteger(year)||year<1600||year>=new Date().getUTCFullYear():year!==undefined)
   throw Error('固定期刊档案请指定一个已结束的出版年。追踪最新发表请省略 year。')
 return {issn,limit,...(archive?{year}:{})}
}

export function journalArticles(mapping,response){
 const {parameters}=mapping.observedWorkbench
 const {issn,year,limit}=journalWindow(parameters,parameters.year!==undefined)
 const {coverage,records,sourceId,sourceUrl,receivedAt}=response
 const endpoint=new URL(sourceUrl)
 const through=year?year+'-12-31':coverage?.through
 const end=new Date(receivedAt).toISOString()
 const expected=['type:journal-article','issn:'+issn,...(year?['from-pub-date:'+year+'-01-01']:[]),'until-pub-date:'+through].join(',')
 if(mapping.type!=='reports'||sourceId!=='crossref'||endpoint.origin!=='https://api.crossref.org'||
    endpoint.pathname!=='/works'||endpoint.searchParams.get('filter')!==expected||
    endpoint.searchParams.get('sort')!=='published'||endpoint.searchParams.get('order')!=='desc'||
    endpoint.searchParams.get('rows')!==String(limit)||!through||through>end.slice(0,10)||
    !coverage||coverage.issn!==issn||coverage.year!==year||coverage.limit!==limit||
    !Number.isInteger(coverage.total)||coverage.total<0||!Array.isArray(records))
   throw Error('期刊、出版年或检索条件与对应的 Crossref 来源不符。')
 const expectedCount=Math.min(limit,coverage.total)
 if(!expectedCount||records.length!==expectedCount)
   throw Error(expectedCount?'Crossref 期刊记录数不符，收到 '+records.length+' 篇，应为 '+expectedCount+' 篇。':'该出版范围内没有可用的期刊记录。')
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
 const notice=coverage.total>count?'展示 '+coverage.total+' 条记录中按出版时间降序的前 '+count+' 篇':'共 '+count+' 篇'
 const data={version:1,type:'reports',title:mapping.title,items,
   asOf:year?year+' 年出版 · 固定档案':'检索于 '+end.slice(0,16).replace('T',' ')+' UTC',
   note:'ISSN '+issn+' · '+notice+'。出版时间按来源精度显示，同期沿用来源排序。条目为出版元数据，点击标题打开 DOI。',
   sources:[{label:'Crossref · '+issn,url:sourceUrl}]}
 return data
}
