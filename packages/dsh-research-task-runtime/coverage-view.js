// The data comes from an already verified component. Only a rank
// or a percentage is kept as interaction state, never a prior total.
export function drawCountShare(slot,ui,d,measure,goal,defaultGoal,onChange,evaluate){
 const {el,btn,named}=ui
 const {ranked,total,cutoff}=measure
 const number=n=>n.toLocaleString('zh-CN')
 const count=cutoff??1
 const taken=ranked[count-1].sum
 const ratio=n=>{
  const v=100*n/total
  return n&&v<.01?'<0.01%':n<total&&v>99.99?'>99.99%':
   Number(v.toFixed(2))+'%'
 }
 const unit=d.unit||''
 const noun=ui.data?.columns?.[0]
 const unitName=noun==='包名'?' 个包':noun==='仓库'?' 个仓库':' 项'
 const goalMode=goal.endsWith('%')
 const strict=goal.startsWith('>')
 const level=goalMode?Number(goal.replace(/[>%]/gu,'')):undefined
 const card=el(slot,'div','coverage')
 card.style.setProperty('--digits',Math.max(74,number(ranked[0].n).length*8.5)+'px')
 const maxName=Math.max(...ranked.map(r=>Array.from(r.name).reduce((n,c)=>n+(/[一-龥]/u.test(c)?2:1),0)))
 card.style.setProperty('--cov-name',Math.min(244,Math.max(119,maxName*7+16))+'px')
 const head=el(card,'div','cov-head')
 const heading=el(head,'span','cov-scope',d.name+' · '+ranked.length+unitName)
 el(heading,'span','','合计')
 const tools=el(head,'div','cov-tools')
 const select=el(tools,'select')
 select.dataset.key='cover-mode'
 named(select,'选择累计条件')
 for(const [id,title]of [['min','达到'],['over','超过'],['first','前']]){
  const option=el(select,'option','',title)
  option.value=id
 }
 select.value=goalMode?strict?'over':'min':'first'
 const input=el(tools,'input')
 input.type='number'
 input.inputMode='numeric'
 input.dataset.key='cover-input'
 input.min='1'
 input.step='1'
 const suffix=el(tools,'span')
 function limit(){
  const first=select.value==='first'
  input.max=first?String(ranked.length):select.value==='min'?'100':'99'
  suffix.textContent=first?'项':'%'
  named(input,first?'取前几项':'目标占比，百分数')
 }
 limit()
 input.value=String(level??count)
 select.onchange=()=>{
  error.textContent=''
  limit()
  input.value=select.value==='first'?String(count):
   String(Math.max(1,Math.min(Number(input.max),level??Math.round(100*taken/total))))
  input.focus()
  input.select()
 }
 function apply(){
  if(!input.value||!input.checkValidity()){
   input.focus()
   error.textContent='请输入 1 到 '+input.max+' 的整数'
   return
  }
  const value=String(input.valueAsNumber)
  onChange(select.value==='first'?value:(select.value==='over'?'>':'')+value+'%')
 }
 const submit=btn(tools,'link','定位',apply,'cover-apply')
 named(submit,'按所选条件定位')
 const error=el(card,'div','cov-error')
 error.setAttribute('role','status')
 input.oninput=()=>{error.textContent=''}
 input.onkeydown=e=>{
  if(e.key==='Enter'){e.preventDefault();apply()}
  e.stopPropagation()
 }
 const read=el(card,'div','cov-read')
 read.setAttribute('aria-live','polite')
 const main=el(read,'div','cov-answer')
 const answer=el(main,'span','cov-answer-size')
 const scope=el(main,'span','cov-answer-label')
 const percentage=el(main,'strong','')
 const values=el(read,'div','cov-volume')
 const numerator=el(values,'b')
 el(values,'span','', ' / '+number(total)+(unit?' '+unit:''))
 const track=named(el(card,'div','cov-track'),'拖动或使用方向键调整累计'+(goalMode?'目标':'项数'))
 track.dataset.key='cover-track'
 track.tabIndex=0
 track.setAttribute('role','slider')
 track.setAttribute('aria-valuemin','1')
 const max=goalMode?strict?99:100:ranked.length
 track.setAttribute('aria-valuemax',max)
 const segments=ranked.map(r=>{
  const cell=el(track,'span')
  cell.style.flexGrow=String(r.n)
  return cell
 })
 const tick=el(track,'i')
 const note=el(card,'div','cov-explain')
 const hint=el(note,'span')
 if(defaultGoal&&defaultGoal!==goal)btn(note,'link','恢复'+(defaultGoal.endsWith('%')?' '+defaultGoal:'前 '+defaultGoal+' 项'),()=>onChange(defaultGoal),'cover-reset')
 const tied=el(card,'div','hint','分界处数值相同，同值按原表顺序排列。')
 if(!cutoff&&goal)el(card,'div','hint','当前项目少于指定数量，已显示第一项。')
 const labels=el(card,'div','cov-line cov-label')
 el(labels,'span','','#')
 const description=el(labels,'span','cov-steps')
 const labelTitle=el(description,'span','cov-label-title',noun==='包名'||noun==='仓库'?noun:'名称')
 el(description,'span','cov-guide','累计进度')
 for(const text of [d.name,'单项占比','累计'])el(labels,'span','',text)
 const list=el(card,'div','cov-list')
 // Expose the measured rows for auto-fit, separately from the fixed-
 // height reader and its pager. A short list should fit in one glance.
 if(!ui.hasInspect)list.dataset.fitRows=String(Math.min(7,ranked.length))
 list.setAttribute('role','group')
 list.setAttribute('aria-label','按'+d.name+'从高到低选择累计范围')
 for(const [i,r] of ranked.entries()){
  const n=i+1
  const row=btn(list,'cov-line'+(n<=count?' cov-in':''),'',()=>onChange(String(n)),'cover-row-'+n)
  named(row,r.name+'，'+number(r.n)+unit+'，占 '+ratio(r.n)+'，前 '+n+' 项累计 '+ratio(r.sum))
  el(row,'span','cov-index',n)
  const steps=el(row,'span','cov-steps')
  el(steps,'span','cov-name',r.name)
  const bar=el(steps,'span','cov-step')
  bar.setAttribute('aria-hidden','true')
  bar.style.setProperty('--from',100*(r.sum-r.n)/total+'%')
  bar.style.setProperty('--to',100*r.sum/total+'%')
  el(row,'b','',number(r.n))
  el(row,'span','cov-own',ratio(r.n))
  el(row,'span','cov-through',ratio(r.sum))
  row.onkeydown=e=>{
   const dest={ArrowUp:n-1,ArrowDown:n+1,Home:1,End:ranked.length}
   if(!Object.hasOwn(dest,e.key)||e.altKey||e.ctrlKey||e.metaKey)return
   e.preventDefault()
   e.stopPropagation()
   const next=Math.max(1,Math.min(ranked.length,dest[e.key]))
   onChange(String(next))
   const target=ui.node.shadowRoot?.querySelector('[data-key="cover-row-'+next+'"]')
   target?.focus({preventScroll:true})
   target?.scrollIntoView({block:'nearest'})
  }
 }
 // Keep the input responsive without destroying the drag target or
 // saving intermediate values. On commit the host recomputes all linked
 // views against this same measure, including an open project inspector.
 const entries=Array.from(list.children)
 // A compact frame may hide both ends of the ranking. Move the visible
 // rows without changing the selected threshold, including on a trackpad
 // where scroll bars are normally hidden.
 const pager=el(labelTitle,'span','cov-pages')
 const pageBy=direction=>{
  if((direction<0&&list.scrollTop<=1)||(direction>0&&list.scrollTop+list.clientHeight>=list.scrollHeight-1))return
  const box=list.getBoundingClientRect()
  const delta=direction>0?
   entries.find(el=>el.getBoundingClientRect().bottom>box.bottom+1)?.getBoundingClientRect().top-box.top:
   entries.findLast(el=>el.getBoundingClientRect().top<box.top-1)?.getBoundingClientRect().bottom-box.bottom
  list.scrollTop+=Number.isFinite(delta)&&direction*delta>1?delta:direction*list.clientHeight
  updatePages()
 }
 const back=named(btn(pager,'','',()=>pageBy(-1),'cover-prev'),'查看前面的排名')
 const next=named(btn(pager,'','',()=>pageBy(1),'cover-next'),'查看后面的排名')
 function updatePages(){
  const start=list.scrollTop
  back.setAttribute('aria-disabled',String(start<=1))
  next.setAttribute('aria-disabled',String(start+list.clientHeight>=list.scrollHeight-1))
 }
 list.addEventListener('scroll',updatePages,{passive:true})
 const original=level??count
 const condition=v=>goalMode?(strict?'>':'')+v+'%':String(v)
 let pending
 const draw=(value,k,preview)=>{
  const row=ranked[k-1]
  const target=goalMode?value:100*row.sum/total
  track.setAttribute('aria-valuenow',String(value))
  const line=goalMode?(strict?'超过 ':'达到 ')+value+'%':'前 '+k+unitName
  track.setAttribute('aria-valuetext',line+'，累计至 '+row.name+'，占 '+ratio(row.sum))
  answer.textContent=(goalMode?'至少 ':'前 ')+k+unitName
  scope.textContent='累计至 '+row.name
  percentage.textContent=ratio(row.sum)
  numerator.textContent=number(row.sum)
  tick.style.left=target+'%'
  card.style.setProperty('--cut',target+'%')
  card.toggleAttribute('data-preview',preview)
  for(const [i,segment]of segments.entries()){
   segment.className=i<k?'inside':'outside'
   entries[i].classList.toggle('cov-in',i<k)
   entries[i].toggleAttribute('data-cut',i===k-1)
   entries[i].setAttribute('aria-pressed',String(i===k-1))
  }
  tied.hidden=k===ranked.length||row.n!==ranked[k].n
  const reason=goalMode?(k===1?'仅第一项已'+line:'前 '+(k-1)+unitName+'占 '+ratio(ranked[k-2].sum)+'，未'+line):
   '其余 '+(ranked.length-k)+unitName+'共 '+number(total-row.sum)+(unit?' '+unit:'')
  hint.textContent=(preview?'预览 · ':'')+reason
  reveal(entries[k-1])
 }
 // Limit scrolling to the rows. Recalculate after the toolbar, the
 // question or the selected item wraps at a new card width.
 function reveal(row){
  pager.hidden=true
  // Keep the same 8px bottom inset measured by the host when fitting
  // a table. One extra pixel here can hide an entire last row while
  // the pager, measuring the same list, already considers it visible.
  const space=()=>window.innerHeight-Math.ceil(list.getBoundingClientRect().top+window.scrollY)-8
  // Prefer a whole number of rows, also when package names wrap.
  const selected=entries.indexOf(row),sizes=entries.map(el=>el.getBoundingClientRect().height)
  pager.hidden=Math.ceil(sizes.reduce((a,b)=>a+b,0))<=Math.max(80,Math.min(520,space()))
  const pair=sizes[selected]+(sizes[selected-1]??sizes[selected+1]??0)
  const max=Math.max(80,Math.min(pair,148),Math.min(520,space()))
  let height=sizes[selected]
  let first=selected
  while(first&&height+sizes[first-1]<=max)height+=sizes[--first]
  for(let i=selected+1;i<sizes.length&&height+sizes[i]<=max;i++)height+=sizes[i]
  list.style.maxHeight=Math.ceil(Math.min(max,height||max))+'px'
  const item=row.getBoundingClientRect(),box=list.getBoundingClientRect()
  if(item.bottom>box.bottom)list.scrollTop+=item.bottom-box.bottom
  else if(item.top<box.top)list.scrollTop-=box.top-item.top
  updatePages()
 }
 draw(original,count,false)
 ui.onResize(card,()=>reveal(list.querySelector('[data-cut]')))
 const preview=value=>{
  if(value===pending)return
  const k=goalMode?evaluate(d,condition(value)).cutoff:value
  if(!k)return
  pending=value
  input.value=String(value)
  draw(value,k,true)
 }
 let pointer,draft
 const at=e=>{
  const box=track.getBoundingClientRect()
  const part=Math.max(0,Math.min(1,(e.clientX-box.left)/box.width))
  if(goalMode)return Math.max(1,Math.min(max,Math.round(100*part)))
  const i=ranked.findIndex(r=>r.sum>=part*total)
  return i>=0?i+1:max
 }
 const cancel=()=>{
  if(pointer===undefined)return
  const id=pointer
  pointer=pending=undefined
  if(track.hasPointerCapture(id))track.releasePointerCapture(id)
  select.value=draft.mode
  limit()
  input.value=draft.value
  error.textContent=draft.error
  draw(original,count,false)
  list.scrollTop=draft.scroll
  draft=undefined
 }
 track.onpointerdown=e=>{
  if(e.button!==0||!e.isPrimary||pointer!==undefined)return
  draft={mode:select.value,value:input.value,error:error.textContent,scroll:list.scrollTop}
  pointer=e.pointerId
  track.setPointerCapture(pointer)
  track.focus({preventScroll:true})
  select.value=goalMode?strict?'over':'min':'first'
  limit()
  error.textContent=''
  preview(at(e))
 }
 track.onpointermove=e=>{if(e.pointerId===pointer)preview(at(e))}
 track.onlostpointercapture=track.onpointercancel=e=>{if(e.pointerId===pointer)cancel()}
 track.onpointerup=e=>{
  if(e.pointerId!==pointer)return
  const value=at(e)
  cancel()
  if(value!==original)onChange(condition(value))
  else{select.value=goalMode?strict?'over':'min':'first';limit();input.value=String(value);error.textContent=''}
 }
 track.onkeydown=e=>{
  if(e.altKey||e.ctrlKey||e.metaKey)return
  if(e.key==='Escape'&&pointer!==undefined){e.preventDefault();e.stopPropagation();cancel();return}
  if(pointer!==undefined)return
  const jump=goalMode?5:1
  const next={ArrowRight:original+1,ArrowUp:original+1,ArrowLeft:original-1,ArrowDown:original-1,
   Home:1,End:max,PageUp:original+jump,PageDown:original-jump}
  if(!Object.hasOwn(next,e.key))return
  e.preventDefault()
  e.stopPropagation()
  const value=Math.max(1,Math.min(max,next[e.key]))
  if(value!==original)onChange(condition(value))
 }
}

export const coverageStyle=`
.coverage{font-size:13px;--track:color-mix(in srgb,var(--ink) 17%,var(--paper));--cov-text:color-mix(in srgb,var(--ink) 60%,var(--sherlock-text))}
.cov-head,.cov-tools,.cov-answer,.cov-explain,.cov-read{display:flex;gap:3px 8px;align-items:center;flex-wrap:wrap;justify-content:space-between}
.cov-head{margin-bottom:8px;padding-bottom:6px;border-bottom:1px solid var(--rule)}
.cov-scope,.cov-explain,.cov-volume,.cov-index,.cov-line.cov-label{color:var(--muted);font-size:12px}
.cov-tools{gap:3px;justify-content:flex-start;font-size:12px}
.cov-tools select{padding:2px 1px;font-size:12px}
.cov-tools input{font:inherit;font-variant-numeric:tabular-nums;appearance:textfield;width:43px;height:28px;text-align:center;border:1px solid var(--rule);border-radius:4px;padding:0 3px;color:inherit;background:transparent}
.cov-tools input:focus-visible{outline:2px solid var(--primary);outline-offset:1px}
.cov-tools input::-webkit-inner-spin-button,.cov-tools input::-webkit-outer-spin-button{-webkit-appearance:none;margin:0}
.cov-tools .link,.cov-explain .link{font-size:12px;padding:4px}
.cov-tools .link{background:var(--wash);padding:5px 7px}
.cov-error:not(:empty){margin:3px 0;color:var(--sherlock-negative,currentColor)}
.cov-tools select{height:28px;border-radius:4px;border:1px solid transparent;background:var(--soft)}
.cov-tools .link{height:28px;border-radius:4px}
.cov-answer{justify-content:flex-start;gap:4px 10px;align-items:baseline}
.cov-answer strong{font-size:clamp(21px,7cqi,29px);letter-spacing:-.03em;line-height:1.25}
.cov-read{align-items:baseline}
.cov-volume b{color:var(--sherlock-text);font-weight:560}
.cov-volume>*{white-space:nowrap}
.cov-answer-size{font-size:clamp(17px,3cqi,21px);font-weight:650}
.cov-answer-label{color:var(--muted);font-size:13px;overflow-wrap:anywhere;max-width:100%}
.cov-track{
 display:flex;position:relative;isolation:isolate;height:14px;border-radius:4px;
 background:var(--soft);margin:13px 8px 10px;touch-action:pan-y;cursor:ew-resize
}
.cov-track:focus-visible{outline-offset:4px}
.cov-track::before{content:'';position:absolute;inset:-8px 0}
.cov-track span{flex:0 0 0;background:var(--track);box-shadow:inset 1px 0 var(--paper)}
.cov-track span:first-child{border-radius:4px 0 0 4px;box-shadow:none}
.cov-track span:last-of-type{border-radius:0 4px 4px 0}
.cov-track .inside{background:var(--ink)}
.cov-track .inside:nth-child(2n){background:color-mix(in srgb,var(--ink) 69%,var(--paper))}
.cov-track i{
 position:absolute;top:-5px;bottom:-5px;transform:translateX(-1px);width:2px;background:var(--sherlock-text);
 outline:1px solid var(--paper);pointer-events:none
}
.cov-track i::before{
 content:'';position:absolute;left:1px;top:50%;transform:translate(-50%,-50%);width:15px;height:15px;
 border-radius:50%;background:var(--paper);border:2px solid var(--sherlock-text)
}
.coverage[data-preview] .cov-track i::before,.cov-track:hover i::before{border-color:var(--primary)}
.cov-explain{margin-bottom:7px;min-height:20px}
.cov-explain .link{padding:0 3px}
.coverage[data-preview] .cov-explain{color:var(--cov-text)}
.cov-list{max-height:clamp(80px,50dvh,520px);overflow:auto;overscroll-behavior:contain;scrollbar-width:thin}
.cov-line{
 display:grid;align-items:center;gap:8px;grid-template-columns:20px minmax(0,1fr) var(--digits) 60px 60px;
 width:100%;text-align:right;min-height:36px;font-size:13px;padding:5px;border-radius:0;border-top:1px solid var(--rule)
}
.cov-line:focus-visible{outline-offset:-2px}
.cov-line.cov-label{border:none;min-height:0;font-size:12px;padding-top:0}
.cov-line>:nth-child(-n+2){text-align:left}
.cov-line[aria-pressed=true]:not([data-cut]){background:none}
.cov-line[data-cut]{background:var(--wash);box-shadow:inset 2px 0 var(--ink)}
.cov-in .cov-index,.cov-in .cov-through{font-weight:650;color:var(--cov-text)}
.cov-through,.cov-own,.cov-line b{white-space:nowrap}
.cov-steps{display:grid;grid-template-columns:minmax(0,min(42%,var(--cov-name,156px))) minmax(72px,1fr);align-items:center;gap:9px;overflow-wrap:anywhere}
.cov-step{
 height:7px;position:relative;border-radius:2px;
 background:linear-gradient(to right,var(--track) var(--from),var(--ink) var(--from) var(--to),var(--soft) var(--to))
}
.cov-step::after{position:absolute;content:'';width:1px;top:-4px;bottom:-4px;left:var(--cut);background:var(--muted)}
@container (max-width:590px){
 .cov-steps{display:block}
 .cov-step,.cov-guide{display:none}
}
@container (max-width:430px){
 .cov-answer{gap:2px 6px}
 .cov-answer-label{order:2;flex-basis:100%;font-size:12px}
 .cov-answer strong{font-size:20px}
 .cov-line{grid-template-columns:16px minmax(0,1fr) var(--digits) 54px;gap:6px;font-size:12px}
 .cov-line>:nth-child(4){display:none}
 .cov-line .cov-steps{display:grid;grid-template-columns:minmax(0,1fr);gap:3px}
 .cov-line .cov-step{display:block;height:4px}
 .cov-line .cov-step::after{top:-1px;bottom:-1px}
}
@container (max-width:246px){
 .cov-line{grid-template-columns:17px minmax(0,1fr) 54px;gap:1px 5px}
 .cov-line .cov-steps{grid-area:1/2;display:block}
 .cov-line .cov-through,.cov-label>:last-child{grid-column:3;grid-row:1 / span 2}
 .cov-line .cov-step,.cov-label>:nth-child(3){display:none}
 .cov-line b{grid-area:2/2;text-align:left}
}
.cov-label .cov-steps{position:relative}
.cov-pages{display:inline-flex;align-items:center;gap:2px;vertical-align:middle;margin-left:4px}
.cov-pages button{border:1px solid var(--rule);color:var(--sherlock-text);border-radius:4px;width:24px;height:23px;display:grid;place-items:center;padding:0}
.cov-pages button::before{content:'';width:7px;height:7px;border-top:1.5px solid currentColor;border-left:1.5px solid currentColor;transform:translateY(2px) rotate(45deg)}
.cov-pages button:last-child::before{transform:translateY(-2px) rotate(225deg)}
.cov-pages button[aria-disabled=true]{cursor:default;opacity:.48}
.cov-pages button:not([aria-disabled=true]):hover{color:var(--action);background:var(--wash)}
.cov-label .cov-label-title{display:inline-flex;align-items:center;white-space:nowrap;gap:1px}
@container (max-width:430px){
 .cov-steps .cov-name{line-height:17px}
 .coverage .cov-line .cov-steps{gap:2px}
 .coverage .cov-answer-label{flex-basis:auto;order:2}
 .coverage .cov-answer{align-items:baseline}
 .coverage .cov-read{row-gap:1px}
}
@container (max-width:306px){
 .cov-label>:first-child,.cov-scope>span{display:none}
 .coverage .cov-label .cov-steps{grid-area:1 / 1 / 2 / 3}
 .cov-head{column-gap:4px}
}
@media (max-height:380px){
 .coverage .cov-line:not(.cov-label){min-height:31px;padding-block:4px;font-size:12px}
 @container (max-width:430px){
  .coverage .cov-step{display:none}
  .coverage .cov-steps{display:block}
 }
 .cov-explain{margin-bottom:4px}
 .cov-head{margin-bottom:4px}
 .cov-track{margin:10px 8px 8px;height:12px}
}
`
