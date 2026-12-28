// The durable artifact is a standard sortable source table. Only a matching
// provider identity, calendar and complete row shape get a dedicated reader.
const treasury='https://home.treasury.gov/resource-center/data-chart-center/interest-rates/pages/xml?data=daily_treasury_yield_curve&field_tdr_date_value_month='
const releaseUrl=name=>'https://api.github.com/repos/'+name+'/releases?per_page=5'
const tenors=['1MONTH','1_5MONTH','2MONTH','3MONTH','4MONTH','6MONTH','1YEAR','2YEAR','3YEAR','5YEAR','7YEAR','10YEAR','20YEAR','30YEAR']
const captions=tenors.map(t=>t.replace('_','.').replace('MONTH','个月').replace('YEAR','年'))
const day=t=>typeof t==='string'&&/^\d{4}-\d\d-\d\d$/u.test(t)&&Number.isFinite(Date.parse(t))&&new Date(t).toISOString().startsWith(t)
const stamp=t=>typeof t==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/u.test(t)&&Number.isFinite(Date.parse(t))&&day(t.slice(0,10))
const positive=n=>Number.isSafeInteger(n)&&n>0
const guard=(value,message)=>{if(!value)throw Error(message)}
const month=t=>t.slice(0,7).replace('-','')
const datesOf=t=>t.slice(0,10)
const basis=y=>Math.round(y*100)
const rate=y=>Number.isFinite(y)&&Math.abs(y)<100&&y===basis(y)/100
const curveTitles=(a,b)=>['期限',a+'（%）',b+'（%）','日变动（基点）']
const matched=(a,b)=>Array.isArray(a)&&a.length===b.length&&a.every((v,i)=>v===b[i])
const curveName='美国财政部 · 名义国债平价收益率'
const zoneLabel=local=>local?'北京时间':'UTC'
const releaseTitles=(local,threshold)=>['仓库','稳定版本','发布时间（'+zoneLabel(local)+'）','距今（天）',
 ...(threshold?['超过 '+threshold+' 天']:[]),'仓库编号','Release 编号']
const version=s=>typeof s==='string'&&/^v?\d{1,8}\.\d{1,8}(?:\.\d{1,8}){1,2}$/iu.test(s)
const page=(repo,tag)=>'https://github.com/'+repo+'/releases/tag/'+tag
const calendar=(t,local)=>new Date(Date.parse(t)+(local?28800000:0)).toISOString().slice(0,19).replace('T',' ')
const elapsed=(today,t)=>(Date.parse(today)-Date.parse(datesOf(t)))/86400000
const repoName=s=>typeof s==='string'&&/^[\w.-]{1,80}\/[\w.-]{1,100}$/u.test(s)&&s.split('/').every(p=>p!=='.'&&p!=='..')

export function curveTable(sample){
 const {r}=sample
 const [a,b]=r.records
 const urls=[r.previousSourceUrl,r.sourceUrl].filter(Boolean)
 const fail='未核实财政部两期完整的名义收益率，已停止更新。'
 guard(r.records.length===2&&r.units?.yields==='%'&&day(a?.time)&&day(b?.time)&&a.time<b.time&&
   r.dataTime===b.time&&b.time<=datesOf(r.receivedAt)&&r.quality==='source-response'&&
   urls.every(u=>typeof u==='string'&&u.startsWith(treasury)&&/^\d{4}(?:0[1-9]|1[0-2])$/u.test(u.slice(treasury.length)))&&
   [a,b].every(x=>urls.includes(treasury+month(x.time))&&Object.keys(x.yields??{}).length===tenors.length&&tenors.every(k=>rate(x.yields[k]))),fail)
 const sources=[...new Set([a.time,b.time].map(t=>t.slice(0,7)))].map(t=>({label:'美国财政部 · '+t,url:treasury+month(t)}))
 const rows=tenors.map((name,i)=>{
  const x=a.yields[name],y=b.yields[name]
  return [captions[i],x,y,basis(y)-basis(x)]
 })
 return {asOf:curveName+' · '+b.time,columns:curveTitles(a.time,b.time),rows,sources,
  note:'收益率取公布日原值。日变动为后一期减前一期，每 0.01 个百分点等于 1 个基点。'}
}

export function releaseTable(samples,ids,local,threshold){
 const fail='版本来源、仓库、发布时间或原始链接与请求不符。'
 guard(Array.isArray(ids)&&ids.length===samples.length&&ids.every(positive)&&new Set(ids).size===ids.length,fail)
 const visits=samples.map(({r})=>r.windowAt??r.receivedAt)
 guard(visits.every(stamp),fail)
 const checked=calendar(new Date(Math.max(...visits.map(t=>Date.parse(t)))).toISOString(),local)
 const today=datesOf(checked),sources=[],rowLinks=[]
 const rows=samples.map(({p,r},i)=>{
  const item=r.records[0]
  guard(r.sourceUrl===releaseUrl(p.repo)&&r.quality==='source-response'&&r.records.length===1&&
   repoName(item?.name)&&item.name.toLowerCase()===p.repo.toLowerCase()&&version(item.version)&&
   item.repositoryId===ids[i]&&positive(item.releaseId)&&item.url===page(item.name,item.version)&&
   r.coverage?.criteria==='versioned-release'&&r.coverage.limit===5&&positive(r.coverage.inspected)&&r.coverage.inspected<=5&&
   r.dataTime===item.time&&stamp(item.time)&&Date.parse(item.time)<=Date.parse(r.receivedAt)&&Date.parse(r.receivedAt)<=Date.parse(visits[i]),fail)
  const time=calendar(item.time,local),days=elapsed(today,time)
  sources.push({label:item.name,url:r.sourceUrl})
  rowLinks.push(item.url)
  return [item.name,item.version,time,days,...(threshold?[days>threshold?'是':'否']:[]),String(item.repositoryId),String(item.releaseId)]
 })
 return {asOf:'GitHub · '+today+' · '+zoneLabel(local),columns:releaseTitles(local,threshold),rows,rowLinks,sources,
  note:'每个仓库核对首屏 5 条 Release，取三至四段数字版本中最新的正式发布。按发布日期与检查日期相差的自然日计。'}
}

const activityTitles=local=>['仓库','稳定版本','发布时间（'+zoneLabel(local)+'）','距发版（天）',
 '最后推送（'+zoneLabel(local)+'）','距推送（天）','推送减发版（天）','Stars','仓库编号','Release 编号']

// Join by the persisted repository ID as well as name. Keep the sign of
// the date difference: a release can follow the most recent push.
export function activityTable(samples,ids,local){
 const metadata=samples.filter((_,i)=>i%2===0)
 const published=releaseTable(samples.filter((_,i)=>i%2===1),ids,local)
 const visits=samples.map(({r})=>r.windowAt??r.receivedAt)
 const fail='最后推送或仓库身份与发版记录不匹配，未替换当前数据。'
 guard(visits.every(stamp)&&metadata.length===published.rows.length,fail)
 const today=datesOf(calendar(new Date(Math.max(...visits.map(t=>Date.parse(t)))).toISOString(),local))
 const sources=[],rowLinks=[]
 const rows=metadata.map(({p,r},i)=>{
  const [name,tag,time,,repoId,releaseId]=published.rows[i],item=r.records[0]
  guard(p.repo.toLowerCase()===name.toLowerCase()&&r.sourceUrl==='https://api.github.com/repos/'+p.repo&&
   r.quality==='source-response'&&r.records.length===1&&item?.name===name&&item.repositoryId===ids[i]&&
   item.url==='https://github.com/'+name&&Number.isSafeInteger(item.stars)&&item.stars>=0&&
   stamp(item.pushedAt)&&Date.parse(item.pushedAt)<=Date.parse(r.receivedAt)&&Date.parse(r.receivedAt)<=Date.parse(visits[2*i]),fail)
  const push=calendar(item.pushedAt,local)
  sources.push({label:name+' · 仓库',url:r.sourceUrl},{label:name+' · 发版',url:published.sources[i].url})
  rowLinks.push(item.url)
  return [name,tag,time,elapsed(today,time),push,elapsed(today,push),elapsed(datesOf(push),time),item.stars,repoId,releaseId]
 })
 return {asOf:'GitHub · '+today+' · '+zoneLabel(local),columns:activityTitles(local),rows,rowLinks,sources,
  note:'取各仓库前 5 条 Release 中最新的正式数字版本。推送取 pushed_at，间隔按同一时区的自然日相减。Stars 是检查时的计数。'}
}

function activityView(data,today,zone){
 const {rows,sources,columns,rowLinks}=data
 if(!matched(columns,activityTitles(zone==='北京时间'))||sources.length!==2*rows.length||
    new Set(rows.map(r=>r[8])).size!==rows.length||new Set(rows.map(r=>String(r[0]).toLowerCase())).size!==rows.length)return
 const valid=(date,days)=>typeof date==='string'&&stamp(date.replace(' ','T')+'Z')&&days===elapsed(today,date)&&days>=0
 if(rows.some(([name,tag,time,days,push,since,gap,stars,repoId,id],i)=>
    !repoName(name)||!version(tag)||rowLinks[i]!=='https://github.com/'+name||
    String(sources[2*i]?.url).toLowerCase()!=='https://api.github.com/repos/'+name.toLowerCase()||
    String(sources[2*i+1]?.url).toLowerCase()!==releaseUrl(name).toLowerCase()||
    !valid(time,days)||!valid(push,since)||days-since!==gap||!Number.isSafeInteger(stars)||stars<0||
    ![repoId,id].every(k=>typeof k==='string'&&/^[1-9]\d{0,15}$/u.test(k)&&positive(Number(k)))))return
 return {kind:'activity',today,zone,links:rows.map(([name,tag])=>page(name,tag))}
}

export function datedView(data){
 if(data?.type!=='market'||data.variant!=='table'||!Array.isArray(data.rows)||!data.rows.length||
    !Array.isArray(data.columns)||!Array.isArray(data.sources)||data.rows.some(r=>!Array.isArray(r)||r.length!==data.columns.length))return
 const {columns,rows,asOf,sources,rowLinks}=data
 if(columns[0]==='期限'){
  const [a,b]=columns.slice(1,3).map(c=>String(c).slice(0,10))
  if(!day(a)||!day(b)||a>=b||asOf!==curveName+' · '+b||rowLinks||!matched(columns,curveTitles(a,b))||
   rows.length!==captions.length||![a,b].every(t=>sources.some(s=>s?.url===treasury+month(t)))||
   rows.some(([label,x,y,delta],i)=>label!==captions[i]||!rate(x)||!rate(y)||delta!==basis(y)-basis(x)))return
  return {kind:'curve',a,b}
 }
 if(typeof asOf!=='string')return
 const clock=/^GitHub · (\d{4}-\d\d-\d\d) · (UTC|北京时间)$/u.exec(asOf)
 if(!clock||!day(clock[1])||rows.length>6||!Array.isArray(rowLinks)||rowLinks.length!==rows.length)return
 const [,today,zone]=clock,limit=Number(/^超过 ([1-9]\d{0,3}) 天$/u.exec(columns[4])?.[1]??0)
 if(columns[4]?.startsWith?.('最后推送'))return activityView(data,today,zone)
 if(sources.length!==rows.length||!matched(columns,releaseTitles(zone==='北京时间',limit))||rows.some(([name,tag,time,days,...tail],i)=>
     !repoName(name)||!version(tag)||rowLinks[i]!==page(name,tag)||typeof sources[i]?.url!=='string'||sources[i].url.toLowerCase()!==releaseUrl(name).toLowerCase()||
     typeof time!=='string'||!stamp(time.replace(' ','T')+'Z')||days!==elapsed(today,time)||days<0||
     (limit&&tail[0]!== (days>limit?'是':'否'))||tail.slice(-2).some(v=>!/^[1-9]\d{0,15}$/u.test(v))))return
 return {kind:'releases',today,zone,limit}
}

export function checkDatedProgress(prior,next){
 const old=datedView(prior)
 if(!old)return
 const current=datedView(next)
 const fail='新记录的标识、日期或时间窗口未通过核对，已保留上次数据。'
 guard(current?.kind===old.kind,fail)
 if(old.kind==='curve')guard(current.a>=old.a&&current.b>=old.b,fail)
 else guard(current.today>=old.today&&current.zone===old.zone&&current.limit===old.limit&&
   prior.rows.length===next.rows.length&&prior.rows.every((r,i)=>r.at(-2)===next.rows[i].at(-2)&&r[2]<=next.rows[i][2]&&
    (old.kind!=='activity'||r[4]<=next.rows[i][4])),fail)
}
