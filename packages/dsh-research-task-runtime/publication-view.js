const css=`
@layer ework-workbench.ework-workbench{
 body[data-publications] :is(.journal-names,.journal-matches) button,
 body[data-publications] .months > button{
  background:transparent!important;color:var(--sherlock-text)!important;appearance:none!important;
  border:0!important;box-shadow:none!important;font-size:12px!important;font-weight:400!important;
  height:auto!important;line-height:19px!important;white-space:normal!important;min-width:0!important;
  text-align:left!important;max-width:100%!important;border-radius:4px!important
 }
 body[data-publications] :is(.journal-names,.journal-matches) button{
  min-height:0!important;padding:0!important;display:inline!important;color:var(--journal-dim)!important
 }
 body[data-publications] .months > button{min-height:27px!important;padding:3px 7px!important;display:flex!important}
 body[data-publications] .months > button:is([aria-pressed=true],:hover),
 body[data-publications] .journal-names button[aria-pressed=true]{background:var(--journal-tint)!important;color:var(--journal-link)!important}
 body[data-publications] :is(.journal-names,.journal-matches) button:is(:hover,.more,.journal-reset){color:var(--journal-link)!important}
 body[data-publications] .feed-copy h2 a[href]{color:var(--sherlock-text)!important;text-decoration:none!important}
 body[data-publications] .feed-copy h2 a[href]:hover{color:var(--journal-link)!important;text-decoration:underline!important}
 body[data-publications] :is(.journal-names,.journal-matches,.controls) [hidden]{display:none!important}
 body[data-publications] .feed-copy h2{font-size:clamp(13px,2.3vw,14px)!important;line-height:1.4!important}
 body[data-publications] article.single-column{grid-template-columns:minmax(0,1fr)!important}
 body[data-publications] article .feed-meta[hidden]{display:none!important}
 body[data-publications] :is(.research-feed-item,.journal-period)[hidden]{display:none!important}
 body[data-publications] article.research-feed-item:focus-within{background:var(--journal-tint)!important}
 body[data-publications] .journal-names button{min-height:22px!important}
 body[data-publications] .feed-copy h2 a:focus-visible{outline:0!important}
 body[data-publications] .journal-names .more{padding-inline:4px!important}
}
body[data-publications]{
 --journal-dim:var(--sherlock-muted);--journal-rule:var(--sherlock-border);
 --journal-link:var(--sherlock-control-primary);--journal-tint:color-mix(in srgb,var(--journal-link) 9%,transparent);
 color:var(--sherlock-text);padding:8px 11px 12px
}
body[data-publications] .feed-context{margin:0;border:0;white-space:normal;padding:0 0 6px}
body[data-publications] .journal-issue{display:flex;flex-wrap:wrap;gap:3px 13px;align-items:baseline;justify-content:space-between}
.journal-issue strong{font-size:14px;font-weight:570;line-height:20px;color:var(--sherlock-text)}
body[data-publications] .feed-context summary{cursor:pointer;font-size:12px;line-height:19px}
body[data-publications] .feed-context p{margin-top:4px}
body[data-publications] .controls{
 display:flex;gap:6px;align-items:center;margin:0;padding:3px 0 5px;flex-wrap:wrap;
 background:var(--sherlock-bg);position:sticky;top:0;z-index:2
}
body[data-publications] .controls #search{min-width:min(153px,100%);flex:2 1 188px}
body[data-publications] .controls select{min-width:0;max-width:100%;flex:1 1 auto}
body[data-publications] .controls #expand{flex:none}
body[data-publications] .controls [hidden],body[data-publications] .research-feed-item[hidden]{display:none!important}
body[data-publications] .months{display:flex;gap:4px;flex-wrap:wrap;margin:1px 0 7px;align-items:center}
.months > button,.journal-names button,.journal-reset{
 padding:0;border:none;background:none;text-align:left;cursor:pointer;color:inherit;font:inherit;
 line-height:inherit;border-radius:3px;max-width:100%;letter-spacing:inherit;white-space:normal;overflow-wrap:anywhere
}
body[data-publications] .months > button{
 display:flex;position:relative;gap:7px;align-items:baseline;justify-content:space-between;flex:0 1 auto;min-height:27px;
 font-size:12px;line-height:18px;min-width:67px;padding:4px 7px;color:var(--journal-dim)
}
body[data-publications] .months b{font-size:12px;color:var(--sherlock-text);font-weight:550}
body[data-publications] .months > button::after{
 position:absolute;bottom:0;left:5px;height:2px;width:calc((100% - 10px)*var(--share));
 background:var(--journal-link);content:'';opacity:.5;border-radius:2px
}
body[data-publications] .months > button[aria-pressed=true]{background:var(--journal-tint);color:var(--journal-link)}
body[data-publications] .months > button:hover,body[data-publications] .journal-names button:hover{background:var(--journal-tint)}
body[data-publications] .journal-matches{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-left:auto}
body[data-publications] #count{font-size:12px;line-height:19px;margin:0;color:var(--journal-dim)}
body[data-publications] .journal-reset{font-size:12px;color:var(--journal-link)}
body[data-publications] .journal-reset[hidden]{display:none!important}
body[data-publications] .research-feed{display:block}
body[data-publications] article.research-feed-item,body[data-publications] article.research-feed-item:first-child{
 display:grid;grid-template-columns:82px minmax(0,1fr);gap:0 9px;align-items:baseline;
 padding:10px 0;margin:0;border:none;border-top:1px solid var(--journal-rule);background:none;min-height:0
}
body[data-publications] .feed-meta{font-size:12px;line-height:18px;color:var(--journal-dim);font-variant-numeric:tabular-nums}
body[data-publications] .feed-meta time{font-size:inherit;color:inherit;overflow-wrap:anywhere}
body[data-publications] .feed-copy h2{
 font:560 14px/1.43 var(--sherlock-font-sans);color:var(--sherlock-text);margin:0;overflow-wrap:anywhere;text-wrap:pretty
}
body[data-publications] .feed-copy h2 a{color:inherit;text-decoration:none}
body[data-publications] .feed-copy h2 a:hover{color:var(--journal-link);text-decoration:underline;text-underline-offset:3px}
body[data-publications] .feed-copy h2 a::after{content:' ↗';font-size:12px;color:var(--journal-link)}
body[data-publications] .journal-names{color:var(--journal-dim);font-size:12px;line-height:19px;margin-top:4px;overflow-wrap:anywhere}
body[data-publications] .journal-names button{display:inline;padding:0;color:inherit;border:none;background:none}
body[data-publications] .journal-names .journal-first{font-weight:540}
body[data-publications] .journal-names button.more{min-height:20px;white-space:nowrap}
body[data-publications] .journal-names button:focus-visible{outline-offset:2px}
body[data-publications] .journal-names button:hover{color:var(--journal-link);text-decoration:underline}
body[data-publications] .journal-names button[aria-pressed=true]{font-weight:560;color:var(--journal-link)}
body[data-publications] .journal-names .more{color:var(--journal-link);margin-left:6px}
body[data-publications] .journal-doi{color:var(--journal-dim);font-size:12px;overflow-wrap:anywhere;line-height:19px;margin-top:3px;font-variant-numeric:tabular-nums}
body[data-publications] button:focus-visible,body[data-publications] a:focus-visible{outline:2px solid var(--journal-link);outline-offset:1px}
body[data-publications] .journal-period{
 display:flex;align-items:baseline;gap:9px;font:560 13px/1.5 var(--sherlock-font-sans);
 margin:8px 0 0;padding:5px 0 1px;color:var(--sherlock-text);font-variant-numeric:tabular-nums
}
body[data-publications] .journal-period::after{content:'';align-self:center;height:1px;flex:1;background:var(--journal-rule)}
body[data-publications] .journal-period span{font-size:12px;font-weight:450;color:var(--journal-dim)}
body[data-publications] .journal-period[hidden],body[data-publications] article .feed-meta[hidden]{display:none!important}
body[data-publications] .journal-matches.one-period{justify-content:flex-start;flex-wrap:wrap;gap:3px 9px;padding:3px 0;border-bottom:1px solid var(--journal-rule)}
body[data-publications] .one-period .journal-period{padding:0;margin:0}
body[data-publications] .one-period .journal-period::after{display:none}
body[data-publications] .one-period .journal-reset{margin-left:auto}
body[data-publications] :is(article.research-feed-item,.journal-names button,.feed-copy h2 a){
 scroll-margin-top:calc(var(--journal-toolbar,36px) + 36px);scroll-margin-bottom:5px
}
body[data-publications] .research-feed > .journal-period,
body[data-publications] .journal-matches.one-period{
 position:sticky;top:var(--journal-toolbar,36px);background:var(--sherlock-bg);z-index:1;
 margin-top:0;padding-block:5px;min-height:30px
}
body[data-publications] .feed-copy h2:has(a:focus-visible){
 outline:2px solid var(--journal-link);outline-offset:2px;border-radius:2px
}
@media(max-width:492px){
 body[data-publications] article.research-feed-item,body[data-publications] article.research-feed-item:first-child{
  grid-template-columns:minmax(0,1fr);row-gap:3px;padding:9px 0
 }
 body[data-publications] .feed-copy h2{font-size:13px}
 body[data-publications] .journal-issue{display:block}
 body[data-publications] .journal-issue strong{display:block}
 body[data-publications] .controls #search{flex-basis:139px;min-width:min(132px,100%)}
 body[data-publications] .months > button{min-width:52px;padding-inline:5px;gap:4px}
}
`

// Progressive enhancement of an existing, source-backed bibliography.
// Reuse the approved title links. Page scripts cannot supply a URL, an
// author or a date. Other report feeds keep their ordinary controls.
export function mountPublications(css){
 const body=document.body
 if(!body||body.hasAttribute('data-publications')||body.dataset.researchKind!=='reports')return
 const query=s=>body.querySelector(s)
 const source=document.getElementById('sherlock-template-data')
 const group=query('.controls'),context=query('.feed-context'),search=query('#search'),select=query('#category')
 const expand=query('#expand'),count=query('#count'),empty=query('#empty')
 if(!source||!group||!context||!search||!select||!expand||!count||!empty)return
 let data
 try{data=JSON.parse(source.textContent).data}catch{return}
 if(data?.type!=='reports'||!/^Crossref · \d{4}-\d{3}[\dX]$/u.test(data.sources?.[0]?.label)||
    !Array.isArray(data.items)||!data.items.length||data.items.length>40)return
 const rows=[...body.querySelectorAll('article.research-feed-item')]
 if(rows.length!==data.items.length)return
 const fold=str=>str.normalize('NFKD').replace(/\p{M}+/gu,'').toLowerCase().trim().replace(/\s+/gu,' ')
 const periods=new Map(),articles=[]
 for(const [index,item] of data.items.entries()){
  const row=rows[index],meta=row.querySelector('.feed-meta'),date=meta?.querySelector('time')
  const copy=row.querySelector('.feed-copy'),link=copy?.querySelector('h2 a'),details=copy?.querySelector('details')
  if(!link||!details||!date||!item||typeof item.summary!=='string'||!item.publisher||
     item.title!==link.textContent||item.date!==date.getAttribute('datetime')||
     !/^\d{4}(?:-\d{2}(?:-\d{2})?)?$/u.test(item.date)||item.url!==link.href||
     !item.url.startsWith('https://doi.org/'))return
  const pos=item.summary.lastIndexOf(' · DOI ')
  if(pos<1)return
  const authors=item.summary.slice(0,pos),doi=item.summary.slice(pos+3)
  try{if('DOI '+decodeURIComponent(new URL(link.href).pathname.slice(1))!==doi)return}catch{return}
  const key=item.date.slice(0,7)
  periods.set(key,1+(periods.get(key)||0))
  articles.push({row,meta,copy,link,details,date,item,authors,doi,key,
   text:fold([item.title,authors,doi,item.date].join(' '))})
 }
 const el=(p,tag,cls,text)=>{
  const a=document.createElement(tag)
  if(cls)a.className=cls
  if(text!==undefined)a.textContent=text
  p.append(a)
  return a
 }
 const button=(p,cls,name,action)=>{
  const b=el(p,'button',cls,name)
  b.type='button'
  b.addEventListener('click',action)
  return b
 }
 const heading=el(context,'div','journal-issue')
 const common=articles.every(a=>a.item.publisher===articles[0].item.publisher)
 el(heading,'strong','',common?articles[0].item.publisher:data.sources[0].label)
 const sourceInfo=el(heading,'details')
 el(sourceInfo,'summary','',data.asOf||data.sources[0].label)
 el(sourceInfo,'p','',data.sources[0].label+' · '+data.note)
 context.replaceChildren(heading)
 search.placeholder='搜索标题、作者或 DOI'
 search.setAttribute('aria-label',search.placeholder)
 search.type='search'
 select.setAttribute('aria-label','筛选出版时间')
 const periodsByDate=[...periods.keys()].sort().reverse()
 const sameYear=periodsByDate.every(t=>t.slice(0,4)===periodsByDate[0].slice(0,4))
 const format=t=>t.length===4?t+' 年（仅年）':(sameYear?'':t.slice(0,4)+' 年 ')+Number(t.slice(5))+' 月'
 const monthBar=document.createElement('div')
 monthBar.className='months'
 monthBar.setAttribute('role','group')
 monthBar.setAttribute('aria-label','按出版时间浏览，数量限本次结果')
 const compact=periods.size<=6
 select.hidden=compact
 select.replaceChildren()
 const tabs=new Map()
 const total=articles.length,largest=Math.max(...periods.values())
 const input=(node,event)=>node.dispatchEvent(new Event(event,{bubbles:true}))
 for(const t of ['',...periodsByDate]){
  const n=t?periods.get(t):total
  const title=t?format(t):'全部'
  const option=el(select,'option','',title+' · '+n+' 篇')
  option.value=t
  if(!compact||periods.size<2)continue
  const tab=button(monthBar,'',title,()=>{
   select.value=t
   input(select,'change')
  })
  tab.setAttribute('aria-label',(t||title)+' · '+n+' 篇')
  tab.style.setProperty('--share',t?String(n/largest):'0')
  el(tab,'b','',n)
  tabs.set(t,tab)
 }
 const matches=document.createElement('div')
 matches.className='journal-matches'
 matches.append(count)
 const reset=button(matches,'journal-reset','清除筛选',()=>{
  select.value=''
  search.value=''
  input(select,'change')
  input(search,'input')
  search.focus()
 })
 if(tabs.size){
  group.after(monthBar)
  monthBar.append(matches)
 }else group.after(matches)
 // Keep the source order. A month is a group, not a series of
 // identical dates. Never turn a month-only record into the first day.
 const sections=[]
 for(const a of articles){
  let section=sections.at(-1)
  if(!section||section.key!==a.key){
   section={key:a.key,items:[]}
   sections.push(section)
  }
  section.items.push(a)
 }
 const longDate=day=>{
  const [y,m,d]=day.split('-')
  return y+' 年'+(m?' '+Number(m)+' 月':'（仅年）')+(d?' '+Number(d)+' 日':'')
 }
 const single=sections.length===1
 for(const [i,s] of sections.entries()){
  const first=s.items[0]
  const date=s.items.every(a=>a.item.date===first.item.date)?first.item.date:s.key
  const head=el(body,'h3','journal-period')
  const stamp=el(head,'time','',longDate(date))
  stamp.dateTime=date
  head.id='issue-period-'+i
  if(single){
   matches.prepend(head)
   matches.classList.add('one-period')
  }else{
   first.row.before(head)
   s.total=el(head,'span')
  }
  s.head=head
  for(const a of s.items){
   a.row.setAttribute('aria-describedby',head.id)
   a.keepDate=date!==a.item.date
   a.meta.hidden=!a.keepDate&&common
   if(a.meta.hidden)a.row.classList.add('single-column')
   a.link.setAttribute('aria-keyshortcuts','ArrowUp ArrowDown')
   a.link.addEventListener('keydown',event=>{
    if(event.ctrlKey||event.altKey||event.metaKey||event.shiftKey)return
    const step=event.key==='ArrowDown'?1:event.key==='ArrowUp'?-1:0
    if(!step)return
    const shown=articles.filter(p=>!p.row.hidden)
    const next=shown[shown.indexOf(a)+step]
    if(!next)return
    event.preventDefault()
    next.link.focus({preventScroll:true})
    next.row.scrollIntoView({block:'nearest',inline:'nearest'})
   })
  }
 }
 count.setAttribute('role','status')
 const reserve=()=>body.style.setProperty('--journal-toolbar',group.offsetHeight+'px')
 if(typeof ResizeObserver==='function')new ResizeObserver(reserve).observe(group)
 // The normal form snapshot retains search and month. Author lists use
 // their publication's DOI, since a new arrival can move every row. Avoid
 // a positional fallback if an identifier would exceed the view key limit.
 const disclosure=(node,key,set)=>{
  if(key.length>120)return ()=>{}
  node.setAttribute('data-workbench-view-key',key)
  node.addEventListener('sherlock-chart-restore',event=>{
   if(event.target===node&&typeof event.detail==='boolean')set(event.detail)
  })
  return visible=>node.setAttribute('data-workbench-chart-view',String(visible))
 }
 let expanded=false
 const saveDetails=disclosure(expand,'publication-details-v1',v=>{
  if(expanded!==v){expanded=v;apply()}
 })
 const showAuthors=(a,terms)=>{
  // An author search opens hidden co-authors. An explicit collapse
  // remains possible without first clearing the search.
  const reveal=terms.length>0&&terms.some(q=>fold(a.extra.textContent).includes(q))
  a.extra.hidden=!expanded&&!a.more&&(!reveal||a.folded===search.value)
  if(a.toggle){
   a.saveMore(!!a.more)
   a.toggle.hidden=expanded
   a.toggle.textContent=a.extra.hidden?a.hint:'收起'
   a.toggle.title=(a.extra.hidden?'展开':'收起')+'署名 · '+a.item.title
   a.toggle.setAttribute('aria-expanded',String(!a.extra.hidden))
  }
 }
 const apply=()=>{
  if(select.selectedIndex<0)select.value=''
  const word=fold(search.value)
  const terms=word.split(' ').filter(Boolean)
  let n=0
  for(const a of articles){
   a.row.hidden=!!(select.value&&a.key!==select.value)||!terms.every(q=>a.text.includes(q))
   if(!a.row.hidden)n++
   for(const btn of a.authorsList){
    btn.setAttribute('aria-pressed',String(fold(btn.textContent)===word))
   }
   showAuthors(a,terms)
   a.id.hidden=!expanded&&!terms.some(q=>fold(a.doi).includes(q))
  }
  for(const section of sections){
   const shown=section.items.filter(a=>!a.row.hidden)
   section.head.hidden=!shown.length
   if(section.total)section.total.textContent=(shown.length<section.items.length?shown.length+' / ':'')+section.items.length+' 篇'

  }
  for(const [t,tab] of tabs)tab.setAttribute('aria-pressed',String(select.value===t))
  reset.hidden=!terms.length&&!select.value
  count.textContent=(reset.hidden?total:n+' / '+total)+' 篇'
  empty.hidden=!!n
  expand.textContent=expanded?'收起详情':'展开详情'
  expand.setAttribute('aria-pressed',String(expanded))
  saveDetails(expanded)
 }
 for(const a of articles){
  a.meta.replaceChildren(...(a.keepDate?[a.date]:[]))
  if(!common)el(a.meta,'span','',a.item.publisher)
  a.details.remove()
  a.link.title=a.doi
  const names=el(a.copy,'div','journal-names')
  const note=a.authors.match(/ 等（来源共 \d+ 人）$/u)?.[0]||''
  const authors=(note?a.authors.slice(0,-note.length):a.authors).split('、')
  const line=document.createElement('span')
  a.authorsList=[]
  a.extra=line
  authors.forEach((name,i)=>{
   if(name==='来源未列作者'){names.append(name);return}
   const parent=i===0?names:line
   if(i)parent.append('、')
   const filter=()=>{
    search.value=fold(search.value)===fold(name)?'':name
    input(search,'input')
   }
   const author=button(parent,i===0?'journal-first':'',name,filter)
   author.title=(i===0?'首位署名 · ':'')+'筛选作者 '+name
   a.authorsList.push(author)
  })
  names.append(line)
  if(note)line.append(note)
  if(authors.length>1||note){
   a.hint=note?'查看署名（部分）':'另 '+(authors.length-1)+' 人'
   a.toggle=button(names,'more',a.hint,()=>{
    a.more=a.extra.hidden
    a.folded=a.more?undefined:search.value
    apply()
   })
   a.toggle.setAttribute('aria-expanded','false')
   a.saveMore=disclosure(names,'publication-byline:'+a.doi.slice(4).toLowerCase(),v=>{
    a.more=v
    showAuthors(a,fold(search.value).split(' ').filter(Boolean))
   })
  }
  a.id=el(a.copy,'div','journal-doi',a.doi)
 }
 search.oninput=select.onchange=apply
 expand.onclick=()=>{expanded=!expanded;apply()}
 el(document.head,'style','',css)
 body.setAttribute('data-publications','')
 reserve()
 apply()
}

export const PUBLICATION_RUNTIME=[
 '<script data-publication-runtime>(',mountPublications.toString(),')(',JSON.stringify(css),')</script>'
].join('')

export function enhancePublications(html){
 if(typeof html!=='string'||!html.includes('data-research-kind="reports"')||
    !html.includes('Crossref · ')||html.includes('data-publication-runtime'))return html
 return html.replace(/<script id="sherlock-template-data" type="application\/json">[^<]*<\/script>/u,
   tag=>tag+PUBLICATION_RUNTIME)
}
