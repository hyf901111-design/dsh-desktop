import {timelineDataIssue,timelineOrder,timelineDisplayTime,timelineWallTime} from './timeline-template-contract.js';
import {TIMELINE_PRESENTATION_CSS} from './timeline-presentation.js';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function activityRuntime(){
 const rows=[...document.querySelectorAll('.activity-row')],ids=rows.map(r=>r.dataset.eventId),button=document.getElementById('activity-latest'),status=document.getElementById('activity-status');let context={readOnly:true,connected:false},current={version:1,open:[],selected:null};
 const safeId=id=>typeof id==='string'&&id.trim().length>0&&id.length<=512&&!/[\u0000-\u001f\u007f]/.test(id);
 const valid=s=>s?.version===1&&Array.isArray(s.open)&&s.open.length<=60&&s.open.every(safeId)&&new Set(s.open).size===s.open.length&&(s.selected===null||safeId(s.selected));
 const normalize=s=>valid(s)?{version:1,open:s.open.filter(id=>ids.includes(id)),selected:ids.includes(s.selected)?s.selected:null}:{version:1,open:[],selected:null};
 const reduce=(s,a)=>{const clean=normalize(s);if(a?.kind==='details'&&ids.includes(a.id)&&typeof a.open==='boolean')return {...clean,open:a.open?[...new Set([...clean.open,a.id])]:clean.open.filter(id=>id!==a.id)};if(a?.kind==='latest'&&!button.disabled)return {...clean,selected:ids[0]};return s;};
 const render=(s,c)=>{context=c;current=normalize(s);rows.forEach(row=>{row.querySelector('details').open=current.open.includes(row.dataset.eventId);row.dataset.selected=String(current.selected===row.dataset.eventId);});};
 const handle=window.sherlockShared.register({initialState:current,reduce,render});
 const dispatch=a=>{if(context.readOnly||!context.connected)render(reduce(current,a),context);else handle.dispatch(a);};
 rows.forEach(row=>row.querySelector('details').addEventListener('toggle',()=>{const el=row.querySelector('details');if(el.open===current.open.includes(row.dataset.eventId))return;dispatch({kind:'details',id:row.dataset.eventId,open:el.open});}));
 button.onclick=()=>{if(button.disabled)return;dispatch({kind:'latest'});document.getElementById('activity-list').scrollTop=0;status.textContent=button.hasAttribute('data-next-event')?'已定位最近的后续节点。':'已定位已提供的最新动态，未重新取数。';};
}
export function renderTimelineArtifact(spec){
 if(timelineDataIssue(spec))return null;
 const order=timelineOrder(spec),day=/^\d{4}-\d{2}-\d{2}$/u;
 const plannedStatus=/^(?:预计|待确认|待定|已确认|已排期|tentative|expected|unconfirmed|confirmed|scheduled)$/iu;
 const upcoming=day.test(spec.asOf??'')&&order.sortable&&order.items.every(item=>day.test(item.time??''))?
  order.items.filter(item=>item.time>=spec.asOf&&plannedStatus.test(String(item.status??'').trim())).sort((a,b)=>a.time.localeCompare(b.time)):[];
 const upcomingIds=new Set(upcoming.map(item=>item.id));
 const other=order.items.filter(item=>!upcomingIds.has(item.id));
 const tracked=upcoming.length>0&&other.some(item=>item.time<spec.asOf);
 const items=tracked?[...upcoming,...other]:order.items;
 const times=items.map(item=>timelineDisplayTime(item,spec)),dates=new Set(times.map(t=>t.date).filter(Boolean));
 const labels={id:'记录ID',title:'事件',time:'原发生时间',timeMissing:'发生时间缺失原因',summary:'原摘要',actor:'参与人',object:'关联对象',source:'原来源',status:'状态'};
 const rows=items.map((item,index)=>{
  const t=times[index],status=typeof item.status==='string'?item.status.trim():'';
  const tone=/^(?:预计|待确认|待定|tentative|expected|unconfirmed)$/iu.test(status)?'tentative'
   :/^(?:已确认|已排期|confirmed|scheduled)$/iu.test(status)?'upcoming':'recorded';
  const badge=status?`<span class="activity-event-status" data-status-tone="${tone}" data-ui-preserve>${esc(status)}</span>`:'';
  const description=item.summary??[item.actor,item.object,item.timeMissing].filter(Boolean).join(' · ');
  return `<article class="activity-row" data-event-id="${esc(item.id)}"><time class="activity-time">${esc(t.clock)}${t.date&&(dates.size>1||t.date!==spec.date)?'<span class="activity-date">'+esc(t.date)+'</span>':''}${t.offset?'<span class="activity-offset">'+esc(t.offset)+'</span>':''}</time><details class="activity-details"><summary class="activity-summary" aria-label="${esc([item.title,status,'展开完整事件'].filter(Boolean).join('，'))}"><span class="activity-title-line"><span class="activity-title">${esc(item.title)}</span>${badge}</span>${description?'<span class="activity-description">'+esc(description)+'</span>':''}</summary><div class="activity-fields">${Object.entries(item).filter(([key])=>key!=='url').map(([key,v])=>'<p>'+esc(labels[key]??key)+'：'+esc(v===null?'未提供':v)+'</p>').join('')}${item.url?'<a href="'+esc(item.url)+'" target="_blank" rel="noopener noreferrer">原关联记录 ↗</a>':''}</div></details></article>`;
 });
 const sections=tracked?[
  ['后续关键节点',rows.slice(0,upcoming.length)],['最近记录',rows.slice(upcoming.length)]
 ].map(([label,entries])=>`<section class="activity-section" aria-label="${label}"><h3>${label}</h3>${entries.join('')}</section>`).join(''):rows.join('');
 const wideDate=times.some(t=>/^\d{4}-\d{2}-\d{2}$/u.test(t.clock));
 const showTimeZone=!wideDate||times.some(t=>t.date||t.offset);
 const zoneLabel=spec.timeZone?'展示时区：'+spec.timeZone:items.some(item=>timelineWallTime(item.time))?'时间按原文显示，未换算时区':'展示时区：未提供，时间列保留原偏移';
 return {version:1,type:'html',title:spec.title,html:`<!doctype html><html><head><meta charset="utf-8"><style>${TIMELINE_PRESENTATION_CSS}</style></head><body data-sherlock-template="timeline" data-research-kind="timeline" ${wideDate?'data-wide-date':''} aria-label="${esc(spec.title)}"><header class="activity-heading"${spec.subject?'':' data-default-heading'}><strong>${esc(spec.subject??'工作台动态')}</strong>${spec.range?'<span class="activity-range">'+esc(spec.range)+'</span>':''}</header><section class="activity-list" id="activity-list" aria-label="完整活动时间线">${sections||'<p>没有提供活动记录，不生成示例事件。</p>'}</section><button id="activity-latest" type="button" ${tracked?'data-next-event':''} ${order.sortable?'':'disabled'}>${tracked?'定位最近的后续节点':'显示最新动态'}</button><footer class="activity-footer">${spec.date?'<p>记录日期：'+esc(spec.date)+'</p>':''}${showTimeZone?'<p>'+esc(zoneLabel)+'</p>':''}${order.sortable?'':'<p>时间口径未齐全或无法比较，保留原记录顺序。</p>'}${spec.asOf?'<p>数据时点：'+esc(spec.asOf)+'</p>':''}${spec.note?'<p>'+esc(spec.note)+'</p>':''}<p id="activity-status" class="activity-status" role="status"></p></footer><script>(${activityRuntime.toString()})();</script></body></html>`};
}
