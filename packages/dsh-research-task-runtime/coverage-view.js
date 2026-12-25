// The data comes from an already verified component. Only a rank
// or a percentage is kept as interaction state, never a prior total.
export function drawCountShare(slot,ui,d,measure,goal,defaultGoal,onChange){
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
 const upto='前 '+count+' 项'
 const goalMode=goal.endsWith('%')
 const strict=goal.startsWith('>')
 const level=goalMode?Number(goal.replace(/[>%]/gu,'')):undefined
 const card=el(slot,'div','coverage')
 const label=d.name+' · '+ranked.length+' 项合计'
 const head=el(card,'div','cov-head')
 el(head,'span','cov-scope',label)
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
 const title=goalMode?'至少 '+count+' 项':upto
 el(main,'span','',title)
 el(main,'strong','',ratio(taken))
 const values=el(read,'div','cov-volume')
 el(values,'b','',number(taken))
 el(values,'span','', ' / '+number(total)+(unit?' '+unit:''))
 const track=el(card,'div','cov-track')
 track.setAttribute('aria-hidden','true')
 for(const [i,r]of ranked.entries()){
  const cell=el(track,'span',i<count?'inside':'outside')
  cell.style.flexGrow=String(r.n)
 }
 if(goalMode){
  const tick=el(track,'i')
  tick.style.left=level+'%'
 }
 const note=el(card,'div','cov-explain')
 const tied=count<ranked.length&&ranked[count-1].n===ranked[count].n
 const reason=goalMode?(strict?'超过 ':'达到 ')+level+'%'+(count>1?'，前 '+(count-1)+' 项为 '+ratio(ranked[count-2].sum):''):
  '其余 '+(ranked.length-count)+' 项共 '+number(total-taken)+(unit?' '+unit:'')
 el(note,'span','',reason)
 if(defaultGoal&&defaultGoal!==goal)btn(note,'link','恢复'+(defaultGoal.endsWith('%')?' '+defaultGoal:'前 '+defaultGoal+' 项'),()=>onChange(defaultGoal),'cover-reset')
 if(tied)el(card,'div','hint','分界处数值相同，同值按原表顺序排列。')
 if(!cutoff&&goal)el(card,'div','hint','当前项目少于指定数量，已显示第一项。')
 const labels=el(card,'div','cov-line cov-label')
 for(const text of ['#','点选累计至该项','计数','单项占比','累计'])el(labels,'span','',text)
 const list=el(card,'div','cov-list')
 list.setAttribute('role','group')
 list.setAttribute('aria-label','按'+d.name+'从高到低选择累计范围')
 for(const [i,r] of ranked.entries()){
  const n=i+1
  const row=btn(list,'cov-line'+(n<=count?' cov-in':''),'',()=>onChange(String(n)),'cover-row-'+n)
  named(row,r.name+'，'+number(r.n)+unit+'，占 '+ratio(r.n)+'，前 '+n+' 项累计 '+ratio(r.sum))
  row.setAttribute('aria-pressed',String(n===count))
  el(row,'span','cov-index',n)
  el(row,'span','cov-name',r.name)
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
}

export const coverageStyle=`
.coverage{font-size:13px;--track:color-mix(in srgb,var(--ink) 17%,var(--paper));--cov-text:color-mix(in srgb,var(--ink) 70%,var(--sherlock-text))}
.cov-head,.cov-tools,.cov-answer,.cov-explain,.cov-read{display:flex;gap:3px 8px;align-items:center;flex-wrap:wrap;justify-content:space-between}
.cov-head{margin-bottom:7px}
.cov-scope,.cov-explain,.cov-volume,.cov-index,.cov-line.cov-label{color:var(--muted);font-size:12px}
.cov-tools{gap:3px;justify-content:flex-start;font-size:12px}
.cov-tools select{padding:2px 1px;font-size:12px}
.cov-tools input{font:inherit;font-variant-numeric:tabular-nums;appearance:textfield;width:43px;height:28px;text-align:center;border:1px solid var(--rule);border-radius:4px;padding:0 3px;color:inherit;background:transparent}
.cov-tools input:focus-visible{outline:2px solid var(--primary);outline-offset:1px}
.cov-tools input::-webkit-inner-spin-button,.cov-tools input::-webkit-outer-spin-button{-webkit-appearance:none;margin:0}
.cov-tools .link,.cov-explain .link{font-size:12px;padding:4px}
.cov-tools .link{background:var(--wash);padding:5px 7px}
.cov-error:not(:empty){margin:3px 0;color:var(--sherlock-negative,currentColor)}
.cov-answer{justify-content:flex-start;gap:4px 10px;align-items:baseline}
.cov-answer strong{font-size:clamp(21px,7cqi,29px);letter-spacing:-.03em;line-height:1.25}
.cov-read{align-items:baseline}
.cov-volume b{color:var(--sherlock-text);font-weight:560}
.cov-volume>*{white-space:nowrap}
.cov-track{display:flex;position:relative;height:14px;border-radius:3px;background:var(--soft);margin:10px 0 7px}
.cov-track span{flex:0 0 0;background:var(--track);box-shadow:inset 1px 0 var(--paper)}
.cov-track span:first-child{border-radius:3px 0 0 3px;box-shadow:none}
.cov-track span:last-child{border-radius:0 3px 3px 0}
.cov-track .inside{background:var(--ink)}
.cov-track .inside:nth-child(2n){background:color-mix(in srgb,var(--ink) 69%,var(--paper))}
.cov-track i{position:absolute;top:-4px;bottom:-3px;transform:translateX(-1px);width:2px;background:var(--sherlock-text);outline:1px solid var(--paper)}
.cov-explain{justify-content:flex-start;margin-bottom:10px}
.cov-list{max-height:clamp(116px,50vh,388px);overflow:auto;overscroll-behavior:contain}
.cov-line{display:grid;align-items:center;gap:8px;grid-template-columns:20px minmax(0,1fr) minmax(84px,max-content) 60px 60px;width:100%;text-align:right;min-height:34px;font-size:13px;padding:6px 5px;border-radius:0;border-top:1px solid var(--rule)}
.cov-line:focus-visible{outline-offset:-2px}
.cov-line.cov-label{border:none;min-height:0;font-size:11px;padding-top:0}
.cov-line :nth-child(-n+2){text-align:left}
.cov-index{font-variant-numeric:tabular-nums}
.cov-in .cov-index,.cov-in .cov-through{font-weight:650;color:var(--cov-text)}
.cov-line[aria-pressed=true]{box-shadow:inset 2px 0 var(--ink)}
.cov-through,.cov-own,.cov-line b{white-space:nowrap}
@container (max-width:430px){
 .cov-line{grid-template-columns:16px minmax(0,1fr) minmax(80px,max-content) 54px;gap:6px;font-size:12px}
 .cov-line :nth-child(4){display:none}
}
@container (max-width:280px){
 .cov-line{grid-template-columns:17px minmax(0,1fr) 54px;gap:1px 5px}
 .cov-line .cov-name{grid-column:2/-1}
 .cov-line b{grid-column:2;text-align:left}
 .cov-label :nth-child(3){display:none}
}
`
