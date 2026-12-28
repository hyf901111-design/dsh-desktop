// Use one representation of each field at all widths. Dates can be
// approximate or include a local time, so retain the source order and text.
export function renderMarketEvents(items,escape){
 const values=field=>[...new Set(items.map(item=>item[field]))]
 const select=(field,label,attribute)=>'<select data-event-'+field+'-filter '+attribute+' aria-label="筛选事件'+label+'"><option value="">全部'+label+'</option>'+
  values(field).map(value=>'<option value="'+escape(value)+'">'+escape(value)+'</option>').join('')+'</select>'
 const statuses=values('status')
 const shortcuts=statuses.length>1&&statuses.length<=3&&statuses.join('').length<=9&&!statuses.includes('全部') ?
  '<div data-market-views role="group" aria-label="选择事件状态" hidden>'+
   ['',...statuses].map(value=>'<button type="button" data-event-view="'+escape(value)+'">'+escape(value||'全部')+'</button>').join('')+'</div>':''
 const controls='<div class="event-filters" data-market-toolbar role="group" aria-label="事件筛选">'+shortcuts+
  (values('object').length>1?select('object','对象',''):'')+
  select('status','状态','')+select('date','日期','data-market-time')+'</div>'
 const rows=items.map(item=>
  '<li class="market-event" data-event-row data-event-date="'+escape(item.date)+'" data-event-object="'+escape(item.object)+'" data-event-status="'+escape(item.status)+'">'+
   '<div class="event-when"><span>'+escape(item.date)+'</span><span>'+escape(item.status)+'</span></div>'+
   '<div class="event-record"><div class="event-heading"><strong>'+escape(item.event)+'</strong><span>'+escape(item.object)+'</span></div>'+
   '<div class="event-focus">'+escape(item.focus)+'</div>'+
   '<div class="event-window">影响窗口　'+escape(item.window)+'</div></div></li>').join('')
 const body='<section class="market-events event-agenda" data-workbench-chart-view="{}" data-workbench-view-key="events">'+
  controls+'<div class="event-overview"><span class="event-count" role="status"></span><button type="button" data-event-reset>清除筛选</button></div>'+
  '<ol aria-label="事件记录">'+rows+'</ol><p class="market-empty" hidden>当前筛选没有匹配的事件，清除筛选可查看全部记录。</p></section>'
 return {body,script:'('+eventsRuntime.toString()+')();'}
}

function eventsRuntime(){
 const root=document.querySelector('.event-agenda')
 if(!root)return
 const rows=[...root.querySelectorAll('[data-event-row]')],reset=root.querySelector('[data-event-reset]')
 const inputs=['object','status','date'].map(name=>[name,root.querySelector('[data-event-'+name+'-filter]')]).filter(([,input])=>input)
 const choices=[...root.querySelectorAll('[data-event-view]')],status=root.querySelector('[data-event-status-filter]')
 if(choices.length){
  status.hidden=true
  root.querySelector('[data-market-views]').hidden=false
  for(const button of choices)button.addEventListener('click',()=>{status.value=button.dataset.eventView;apply()})
 }
 function apply(){
  for(const button of choices)button.setAttribute('aria-pressed',String(status.value===button.dataset.eventView))
  const filters=Object.fromEntries(inputs.map(([name,input])=>[name,input.value]))
  let visible=0
  for(const row of rows){
   row.hidden=inputs.some(([name,input])=>input.value&&row.getAttribute('data-event-'+name)!==input.value)
   if(!row.hidden)visible++
  }
  root.querySelector('.event-count').textContent=visible+' / '+rows.length+' 项'
  root.querySelector('.market-empty').hidden=visible!==0
  reset.disabled=!inputs.some(([,input])=>input.value)
  root.dataset.workbenchChartView=JSON.stringify(filters)
 }
 for(const [,input] of inputs)input.addEventListener('change',apply)
 reset.addEventListener('click',()=>{
  for(const [,input] of inputs)input.value=''
  ;(choices[0]??inputs[0][1]).focus({preventScroll:true})
  apply()
 })
 root.addEventListener('sherlock-chart-restore',e=>{
  if(e.target!==root)return
  for(const [name,input] of inputs){
   const requested=e.detail?.[name]
   input.value=[...input.options].some(v=>v.value===requested)?requested:''
  }
  apply()
 })
 apply()
}

export const EVENT_AGENDA_CSS=`
.event-agenda{min-width:0;line-height:1.45;font-variant-numeric:tabular-nums}
.event-agenda .event-overview{display:flex;align-items:center;gap:10px;min-height:26px;font-size:12px;color:var(--sherlock-muted)}
.event-agenda [data-event-reset]{font-size:12px!important;min-height:26px!important}
.event-agenda [data-event-reset]:disabled{visibility:hidden}
.event-agenda ol{margin:0!important;padding:0!important;list-style:none}
.event-agenda .market-event:not([hidden]){display:grid;grid-template-columns:minmax(104px,19%) minmax(0,1fr);gap:12px;align-items:start;padding:9px 0;font-size:12px;white-space:normal;overflow-wrap:anywhere}
.event-agenda .market-event[hidden]{display:none!important}
.event-agenda .market-event+.market-event{border-top:1px solid var(--sherlock-border)}
.event-agenda .event-when{display:flex;flex-direction:column;gap:2px;color:var(--sherlock-muted)}
.event-agenda .event-when span:first-child{font-weight:550;color:var(--sherlock-text)}
.event-agenda .event-heading{display:flex;align-items:baseline;flex-wrap:wrap;gap:2px 8px;color:var(--sherlock-muted)}
.event-agenda .event-heading strong{font-size:13px;color:var(--sherlock-text)}
.event-agenda .event-focus{margin-top:3px;color:var(--sherlock-text)}
.event-agenda .event-window{margin-top:2px;color:var(--sherlock-muted)}
@media(max-width:455px){
 .event-agenda .market-event:not([hidden]){display:block}
 .event-agenda .event-when{flex-flow:row wrap;justify-content:space-between;gap:2px 6px;margin-bottom:3px}
}
`
