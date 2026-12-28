import {installTableReader,tableReaderControls} from './source-table-reader.js'

// Only group complete, literal bibliographies. Keep a partial export or a
// projected matrix on the host's sortable table instead of guessing which
// article, author or edition a row represents.
function bibliography(model){
 const {templateId,reading,data}=model
 if(templateId!=='market.table'||reading||data.version!==1||data.type!=='market'||
    data.variant!=='table'||data.exploration||data.rowLinks||data.tones)return
 const {columns,rows}=data
 if(!Array.isArray(columns)||!Array.isArray(rows)||rows.length<4||rows.length>1200)return
 const fields=columns.map(c=>typeof c==='string'?c.normalize('NFKC').trim().toLowerCase():'')
 if(!fields.every(Boolean)||new Set(fields).size!==fields.length)return
 const find=re=>fields.findIndex(label=>re.test(label))
 const paper=find(/^(?:(?:本批上线)?论文(?:题名|标题)?|文章标题|(?:article |paper )?title)$/u)
 const link=find(/^(?:论文链接|原文链接|doi(?:链接)?|paper link|article link)$/u)
 const author=find(/^(?:作者|作者姓名|署名作者|author|author name)$/u)
 const year=find(/^(?:年份|发表年[份度]?|出版年[份度]?|year)$/u)
 const venue=find(/^(?:发表载体|期刊名称|期刊|venue|journal)$/u)
 const co=find(/^(?:(?:同论文)?合作者|合作作者|co.?authors?)$/u)
 const rank=find(/^(?:署名位次|署名顺序|作者位次|author position)$/u)
 const orcid=find(/^orcid$/u)
 const date=find(/^(?:上线日期|首次上线日期|online date)$/u)
 const total=find(/^(?:该论文作者数|作者数|author count)$/u)
 const kind=rank>=0?'credits':date>=0?'issue':'works'
 const schema=kind==='credits'?[paper,link,author,rank,orcid]:
   kind==='issue'?[paper,link,author,co,date,total]:[paper,link,year,venue,co]
 if(schema.length!==fields.length||schema.includes(-1)||new Set(schema).size!==fields.length)return
 const groups=new Map()
 for(const row of rows){
  if(!Array.isArray(row)||row.length!==fields.length||row.some((v,i)=>
     typeof v!=='string'&&!(Number.isSafeInteger(v)&&(i===total||i===year))||
     !String(v).trim()||String(v).length>1200))return
  const url=row[link]
  if(!/^https:\/\/(?:doi\.org\/10\.\d{4,9}\/[^\s?#]+|www\.sciencedirect\.com\/science\/article\/pii\/[A-Za-z0-9]+)$/u.test(url))return
  if(kind==='works'&&!/^(?:19|20)\d\d$/u.test(row[year]))return
  if(kind==='issue'&&!/^\d{4}-\d\d-\d\d$/u.test(row[date]))return
  if(kind==='credits'&&!/^(?:—|-|\d{4}-\d{4}-\d{4}-\d{3}[\dX])$/u.test(row[orcid]))return
  if(!groups.has(url))groups.set(url,[])
  groups.get(url).push(row)
 }
 if(groups.size<2||groups.size>300)return
 for(const lines of groups.values()){
  if(kind==='works'&&lines.length!==1)return
  if(lines.some(r=>r[paper]!==lines[0][paper]))return
  if(kind==='credits'&&lines.some((r,i)=>r[rank]!==String(i+1)+'/'+lines.length))return
  if(kind==='issue'&&lines.some(r=>Number(r[total])!==lines.length||r[date]!==lines[0][date]))return
 }
 return {kind,paper,link,author,year,venue,co,rank,orcid,date}
}

export function literatureTable(html,encoded,model){
 const plan=bibliography(model)
 return plan?installTableReader(html,encoded,plan,mount,tableReaderControls+style):html
}

// Serialized into the trusted preview. Reuse the exact source anchor and
// read the displayed cells back before offering a second representation.
function mount(plan,styles){
 const body=document.body
 const pane=body.querySelector(':scope > .market-table-wrap')
 const toolbar=body.querySelector(':scope > .terminal-table-toolbar')
 if(!pane||!toolbar||body.hasAttribute('data-period-view')||body.querySelector('[data-reading-composition]'))return
 const {kind,paper,link,author,year,venue,co,rank,orcid,date}=plan
 const {rows,columns}=JSON.parse(document.getElementById('sherlock-template-data').textContent).data
 const originals=Array.from(pane.querySelectorAll('tbody tr'))
 if(originals.length!==rows.length||originals.some((tr,i)=>
    tr.cells.length!==rows[i].length||Array.from(tr.cells).some((td,j)=>td.textContent!==String(rows[i][j]))||
    tr.cells[link].querySelector('a')?.getAttribute('href')!==rows[i][link]))return
 const en=document.documentElement.lang.startsWith('en'),t=(zh,english)=>en?english:zh
 const host=document.createElement('section')
 host.dataset.periodReader=''
 host.dataset.datedReader='literature'
 host.dataset.workbenchViewKey='literature-'+kind
 const root=host.attachShadow({mode:'open'})
 const add=(parent,tag,cls,content)=>{
  const el=document.createElement(tag)
  if(cls)el.className=cls
  if(content!==undefined)el.textContent=String(content)
  parent.append(el)
  return el
 }
 const button=(parent,label,action,cls)=>{
  const b=add(parent,'button',cls,label)
  b.type='button'
  b.addEventListener('click',action)
  return b
 }
 add(root,'style','',styles)
 const groups=new Map()
 rows.forEach((row,i)=>{
  const id=row[link]
  if(!groups.has(id))groups.set(id,[])
  groups.get(id).push(i)
 })
 const papers=[...groups.values()]
 const bar=add(root,'div','bar'),views=add(bar,'div','views')
 views.setAttribute('role','tablist')
 views.setAttribute('aria-label',t('文献浏览','Literature view'))
 const tabs=[kind==='works'?t('合作论文','Works'):t('按论文','Papers'),t('原始表','Source')].map((label,i)=>{
  const tab=button(views,label,()=>switchView(!!i))
  tab.setAttribute('role','tab')
  tab.addEventListener('keydown',e=>{
   const j=({ArrowLeft:1-i,ArrowRight:1-i,Home:0,End:1})[e.key]
   if(!Number.isInteger(j))return
   e.preventDefault();tabs[j].focus();tabs[j].click()
  })
  return tab
 })
 const time=add(bar,'div','time')
 const yearSelect=add(time,'select')
 yearSelect.setAttribute('aria-label',t('发表年份','Publication year'))
 const years=year<0?[]:[...new Set(rows.map(r=>String(r[year])))].sort().reverse()
 add(yearSelect,'option','',t('全部年份','All years')).value=''
 for(const y of years)add(yearSelect,'option','',y).value=y
 const panel=add(root,'div','panel')
 panel.setAttribute('role','tabpanel')
 panel.setAttribute('aria-label',tabs[0].textContent)
 const tools=add(panel,'div','filter')
 const search=add(tools,'input')
 search.type='search'
 search.placeholder=kind==='credits'?t('搜论文、作者或 ORCID','Title, author or ORCID'):
   t('搜论文或合作者','Title or collaborator')
 search.setAttribute('aria-label',search.placeholder)
 const count=add(tools,'span')
 count.setAttribute('role','status')
 const list=add(panel,'div','papers')
 const nav=add(panel,'nav')
 nav.setAttribute('aria-label',t('论文翻页','Paper pages'))
 const range=add(nav,'span')
 const prev=button(nav,t('上一页','Previous'),()=>turn(-1))
 const next=button(nav,t('下一页','Next'),()=>turn(1))
 const fold=s=>String(s).normalize('NFKC').toLowerCase().replace(/\s+/gu,' ').trim()
 const terms=rows.map(r=>fold(r.join(' ')))
 const notice=add(root,'div','notice')
 notice.hidden=true
 add(notice,'span','',t('所选论文不在当前筛选结果中','The source filter excludes this paper'))
 button(notice,t('清除筛选并定位','Clear filter and locate'),()=>{
  const field=toolbar.querySelector('[data-market-search]')
  if(!field)return
  field.value=''
  field.dispatchEvent(new Event('input',{bubbles:true}))
  notice.hidden=true
  locate()
  tabs[1].focus({preventScroll:true})
 },'inspect')
 const size=4
 let source=false,start=0,active=-1,visible=papers
 function remember(){
  // Search text is transient. Persist only the source switch, year and
  // an exact current DOI/credit so a refresh cannot retarget a row by index.
  const row=rows[active]
  const id=row?.[link]??rows[visible[start]?.[0]]?.[link]??''
  host.dataset.workbenchChartView=JSON.stringify({source,year:yearSelect.value,id,by:row?.[author]??''})
  host.dispatchEvent(new Event('input',{bubbles:true}))
  window.dispatchEvent(new Event('sherlock-presentation-change'))
 }
 function locate(){
  const row=originals[active]
  if(!row)return
  if(row.hidden&&!toolbar.querySelector('[data-market-search]')?.value){
   const controls=body.querySelectorAll('.terminal-table-pagination select')
   const page=Math.floor(row.sectionRowIndex/Number(controls[0]?.value))
   if(controls[1]?.options[page]?.value===String(page)){
    controls[1].value=String(page)
    controls[1].dispatchEvent(new Event('change',{bubbles:true}))
   }
  }
  notice.hidden=!row.hidden
  if(row.hidden)return
  row.click()
  const offset=row.getBoundingClientRect().top-pane.getBoundingClientRect().top
  const header=pane.querySelector('thead')?.offsetHeight||0
  if(offset<header||offset+row.offsetHeight>pane.clientHeight)pane.scrollTop+=offset-header
 }
 function toggle(i){
  active=active===i?-1:i
  paint()
  list.querySelector('[data-credit="'+i+'"]')?.focus({preventScroll:true})
  remember()
 }
 function showRow(i){
  active=i
  switchView(true)
  tabs[1].focus({preventScroll:true})
 }
 function paint(){
  list.replaceChildren()
  const query=fold(search.value)
  const credits=visible.reduce((n,group)=>n+group.length,0)
  count.textContent=t(visible.length+' 篇',visible.length+' papers')+
   (author<0?'':t(' · '+credits+' 条署名',' · '+credits+' credits'))
  if(!visible.length){
   const blank=add(list,'p','empty',t('没有符合条件的论文','No matching papers'))
   button(blank,t('清除条件','Clear filters'),()=>{
    search.value='';yearSelect.value='';filter();search.focus()
   })
  }
  for(const group of visible.slice(start,start+size)){
   const i=group[0],row=rows[i],item=add(list,'article',kind)
   if(year>=0)add(item,'time','stamp',row[year])
   const top=add(item,'div','headline')
   const a=add(top,'a','',row[paper])
   a.href=originals[i].cells[link].querySelector('a').getAttribute('href')
   a.rel='noopener noreferrer';a.target='_blank';a.title=row[link]
   if(kind==='works'){
    const meta=add(item,'div','meta')
    add(meta,'span','',row[venue])
    button(meta,t('查原表','Source'),()=>showRow(i),'inspect')
    add(item,'div','co',row[co])
    continue
   }
   if(date>=0)add(item,'time','posted',row[date])
   const names=add(item,'div','authors')
   for(const index of group){
    const credit=rows[index]
    const b=button(names,credit[author],()=>toggle(index),'person')
    b.dataset.credit=String(index)
    b.title=rank>=0?credit[author]+' · '+credit[rank]+' · ORCID '+credit[orcid]:credit[author]
    b.setAttribute('aria-expanded',String(index===active))
    b.toggleAttribute('data-found',!!query&&[credit[author],credit[orcid]].some(s=>s&&fold(s).includes(query)))
   }
   if(group.includes(active)){
    const focus=rows[active],detail=add(item,'div','detail')
    add(detail,'strong','',focus[author])
    if(rank>=0){
     add(detail,'span','',columns[rank]+' '+focus[rank])
     add(detail,'span','', 'ORCID '+focus[orcid])
    }else add(detail,'span','',columns[co]+' '+focus[co])
    button(detail,t('查原表','Source'),()=>showRow(active),'inspect')
   }
  }
  nav.hidden=visible.length<=size
  range.textContent=(start+1)+'–'+Math.min(start+size,visible.length)+' / '+visible.length
  prev.disabled=!start;next.disabled=start+size>=visible.length
 }
 function turn(step){
  start+=step*size
  active=-1
  paint()
  if(prev.disabled&&step<0)next.focus({preventScroll:true})
  if(next.disabled&&step>0)prev.focus({preventScroll:true})
  remember()
 }
 function filter(keep=false){
  const query=fold(search.value)
  visible=papers.filter(group=>(!yearSelect.value||String(rows[group[0]][year])===yearSelect.value)&&
    (!query||group.some(i=>terms[i].includes(query))))
  if(!keep)active=-1
  const at=visible.findIndex(group=>group.includes(active))
  start=at<0?0:Math.floor(at/size)*size
  paint()
  if(!keep)remember()
 }
 function switchView(raw,notify=true){
  const entering=raw&&!source
  source=raw
  body.dataset.periodView=raw?'source':'values'
  time.hidden=raw||years.length<2
  panel.hidden=raw
  tabs.forEach((tab,i)=>{
   tab.tabIndex=i===Number(raw)?0:-1
   tab.setAttribute('aria-selected',String(!tab.tabIndex))
  })
  notice.hidden=true
  if(entering&&notify)locate()
  if(!raw)paint()
  if(notify)remember()
 }
 function follow(e){
  if(!source)return
  const index=originals.indexOf(e.target.closest('tbody tr'))
  if(index<0||index===active)return
  notice.hidden=true
  active=index
  if(!visible.some(group=>group.includes(active))){
   search.value='';yearSelect.value=''
  }
  filter(true)
  remember()
 }
 toolbar.addEventListener('input',()=>{notice.hidden=true})
 pane.addEventListener('focusin',follow)
 pane.addEventListener('click',follow)
 search.addEventListener('input',()=>filter())
 yearSelect.addEventListener('change',()=>filter())
 host.addEventListener('sherlock-chart-restore',e=>{
  const s=e.detail
  if(e.target!==host||!s||typeof s.source!=='boolean'||typeof s.by!=='string'||
     s.year!==''&&!years.includes(s.year))return
  const group=groups.get(s.id)
  if(!group||s.year&&String(rows[group[0]][year])!==s.year)return
  const match=s.by?group.filter(i=>rows[i][author]===s.by):[]
  if(s.by&&match.length!==1)return
  yearSelect.value=s.year
  search.value=''
  active=match[0]??group[0]
  filter(true)
  if(!s.by)active=-1
  switchView(s.source,false)
 })
 body.append(host)
 switchView(false,false)
}
const style=`
 .views button:first-child{padding-inline-start:1px}
 .views button:first-child::after{left:0}
 :is(.filter,nav,.headline,.meta,.detail){display:flex;align-items:center;gap:4px 10px}
 .notice{display:flex;align-items:center;padding:5px 0;gap:8px;font-size:12px;color:var(--quiet);flex-wrap:wrap}
 .filter{padding:7px 0;justify-content:space-between;flex-wrap:wrap}
 .filter input{
  flex:1 1 110px;appearance:auto;max-width:360px;padding:4px 7px;height:28px;
  color:inherit;font:inherit;font-size:12px;border:0;border-radius:5px;
  background:var(--sherlock-surface-muted,#80808015)
 }
 .filter input::placeholder{color:var(--quiet)}
 .filter span,nav span{font-size:12px;line-height:18px;color:var(--quiet)}
 .filter span{margin-left:auto}
 :is(a,input):focus-visible{outline:2px solid var(--ink);outline-offset:1px}
 article{padding:10px 0 9px;border-top:1px solid var(--rule);overflow-wrap:anywhere}
 article:first-child{padding-top:6px;border-top:none}
 .works{display:grid;grid-template-columns:4ch minmax(0,1fr);column-gap:9px;align-items:baseline}
 .works :is(.headline,.meta,.co){grid-column:2}
 .headline{align-items:baseline}
 .stamp{font-size:12px;font-weight:550}
 .posted{display:block;font-size:12px;margin-top:4px}
 .headline a{font-weight:600;color:inherit;line-height:1.46;text-decoration:none}
 .headline a:hover{color:var(--ink);text-decoration:underline;text-underline-offset:3px}
 .headline a::after{content:' ↗';font-size:11px;color:var(--ink);white-space:nowrap}
 .meta{font-size:12px;margin:3px 0;align-items:baseline}
 .meta span,article time{color:var(--quiet)}
 .authors{display:flex;flex-wrap:wrap;gap:1px 11px;margin:4px 0 -3px -4px;overflow:clip}
 .person,.inspect{display:inline;height:auto;line-height:1.45;font-size:12px;padding:3px 4px;overflow-wrap:anywhere;text-align:left}
 .person{position:relative;color:var(--quiet);max-width:100%;line-height:18px}
 .person::before{content:'';position:absolute;inset:6px auto 6px -6px;width:1px;background:var(--rule)}
 .person:hover,.person[data-found],.person[aria-expanded=true]{color:var(--ink);background:var(--wash)}
 .person[data-found]{text-decoration:underline;text-underline-offset:2px}
 .person[aria-expanded=true]{font-weight:550}
 .inspect{flex:none;margin-inline-start:auto;color:var(--ink);font-weight:500}
 .co{font-size:12px;line-height:1.55;text-wrap:pretty}
 .detail{
  flex-wrap:wrap;margin-top:8px;gap:2px 10px;padding:6px 8px;border-left:2px solid var(--ink);
  font-size:12px;background:var(--wash)
 }
 .detail strong{font-weight:600}
 nav{padding-top:5px;border-top:1px solid var(--rule);font-size:12px;gap:4px}
 nav span{margin-right:auto}
 nav button{padding-inline:5px}
 .empty{margin:0;padding:10px 0;color:var(--quiet)}
 .empty button{font-size:12px;color:var(--ink)}
 @container detail (min-width:720px){
  .works{grid-template-columns:4ch minmax(0,1fr) minmax(184px,26%);column-gap:16px;row-gap:5px;grid-template-rows:auto 1fr}
  .works .co{grid-row:2}
  .works .meta{
   grid-column:3;grid-row:1/span 2;align-self:stretch;display:grid;grid-template-rows:auto 1fr;
   padding-left:14px;border-left:1px solid var(--rule);margin:0
  }
  .works .inspect{margin-left:-4px;justify-self:start;align-self:end}
  .issue{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:baseline;column-gap:18px}
  .issue .posted{margin:0}
  .issue :is(.authors,.detail){grid-column:1/-1}
 }
 @container detail (max-width:350px){
  .bar{column-gap:4px}
  .views button,.time select{font-size:12px}
  .headline{column-gap:6px}
  .filter{gap:4px}
  .filter span{font-size:11px}
 }
`
