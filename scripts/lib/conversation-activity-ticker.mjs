// Input is the text a person can already see in this conversation. Linked page
// contents, document receipts and opaque references belong to their own views.
export function conversationActivityExcerpt(value, project) {
 if(typeof value!=='string')return ''
 const prose=value.replace(/<(browser-source|knowledge-reference|odyssey-[\w-]+)\b[^>]*>[\s\S]*?<\/\1>/giu,' ')
  .replace(/<(?:browser-source|knowledge-reference|odyssey-[\w-]+)\b[\s\S]*$/iu,'')
  .replace(/〔odyssey-[^〕]*〕|\uFFFC/gu,' ')
 const visible=project?project(prose):prose
 if(!visible)return ''
 const line=visible.replace(/\x60{3}[\s\S]*?(?:\x60{3}|$)/gu,' ').replace(/https?:\/\/[^\s<>"'）)]+/giu,address=>{
  try{return new URL(address).hostname}catch{return ''}
 }).replace(/\s+/gu,' ').trim()
 if(!line||/^[{[<␞]|data:[\w.+/-]+;base64,|(?:bearer\s+\S+|(?:password|access[_-]?token|api[_-]?key|密钥|密码)\s*[:=：])/iu.test(line))return ''
 const chars=Array.from(line)
 return chars.length>96?chars.slice(0,95).join('')+'…':line
}

export function conversationActivityDetail(state,props,english) {
 const initial=['pending','sending'].includes(state.kind)
 const pending=initial&&props.flow?.find(entry=>entry.kind==='native-submitted-user'&&entry.submission?.initialImmediate&&entry.submission.mode!=='steer'&&!entry.submission.admitted)?.submission
 const betweenSteps=state.kind==='thinking'||state.kind==='model-wait'
 let content=pending?.content,lastPublic
 if(!initial&&Number.isSafeInteger(props.runningTurn)){
  for(let i=(props.order?.length??0)-1;i>=0;i--){
   const node=props.nodeStore?.get(props.order[i]),turn=node?.location?.turn?.turn??node?.data?.turn
   if(Number.isSafeInteger(turn)&&turn<props.runningTurn)break
   if(!node||turn!==props.runningTurn)continue
   if(betweenSteps&&!lastPublic&&node.kind==='assistant-step')lastPublic=assistantStepText(node)
   if(['user','steering'].includes(node.kind)&&node.data?.source?.kind==='user'){content=node.data.content;break}
  }
 }
 const subject=conversationActivityExcerpt(content?.find(part=>part.type==='text'&&part.text?.trim())?.text,odysseyTaskVisibleText)
 const label=state.label.replace(/[.…]+$/u,'')
 const update=conversationActivityExcerpt(lastPublic)
 if(update)return label+(english?' · Latest note: ':' · 最近说明：')+update
 return subject?label+' · '+subject:label
}

export function ConversationActivityTicker({prefix,detail,kind,inline=false}) {
 const viewport=react.useRef(null),copy=react.useRef(null)
 react.useLayoutEffect(()=>{
  const frame=viewport.current,text=copy.current
  if(!frame||!text)return
  const measure=()=>{
   const distance=Math.max(0,text.scrollWidth-frame.clientWidth)
   frame.toggleAttribute('data-overflow',distance>1)
   frame.style.setProperty('--activity-offset',-distance+'px')
   frame.style.setProperty('--activity-duration',Math.max(2,distance/80+1)+'s')
  }
  measure()
  const observer=new ResizeObserver(measure)
  observer.observe(frame);observer.observe(text)
  return ()=>observer.disconnect()
 },[detail])
 return react.createElement(inline?'span':'div',{'data-activity-line':'',...inline?{}:{'data-conversation-live-activity':kind,role:'status','aria-live':'polite','aria-atomic':true}},
  react.createElement('span',{'data-activity-prefix':''},prefix),' ',
  react.createElement('span',{ref:viewport,'data-activity-viewport':'',title:detail},
   react.createElement('span',{key:detail,'data-activity-change':''},react.createElement('span',{ref:copy,'data-activity-copy':''},detail))))
}

export function ConversationOwnerActivityText({children,...props}) {
 const english=document.documentElement.dataset.odysseyLocale==='en'||document.documentElement.lang?.startsWith('en')
 return react.createElement('span',props,react.createElement(ConversationActivityTicker,{inline:true,prefix:english?'Working…':'处理中…',detail:children}))
}

export const activityTickerCss=String.raw`
[data-activity-line]{display:flex;align-items:baseline;gap:8px;min-width:0;max-width:100%;line-height:20px;text-align:start}
[data-activity-prefix]{flex:none;white-space:nowrap}
[data-activity-viewport]{display:block;flex:1 1 0;min-width:0;overflow:hidden;white-space:nowrap;color:var(--dsw-alias-label-secondary,#626870)}
[data-activity-change],[data-activity-copy]{display:block;width:max-content}
[data-activity-change]{animation:ework-activity-arrive .16s ease-out}
[data-activity-viewport][data-overflow] [data-activity-copy]{animation:ework-activity-scroll var(--activity-duration) linear infinite alternate}
[data-activity-line]:hover [data-activity-copy],[data-activity-line]:focus-within [data-activity-copy]{animation-play-state:paused}
@keyframes ework-activity-arrive{from{transform:translateY(.4em);opacity:.4}to{transform:translateY(0);opacity:1}}
@keyframes ework-activity-scroll{0%,12%{transform:translateX(0)}88%,100%{transform:translateX(var(--activity-offset))}}
@media(prefers-reduced-motion:reduce){[data-activity-change],[data-activity-viewport][data-overflow] [data-activity-copy]{animation:none}[data-activity-change],[data-activity-copy]{max-width:100%;overflow:hidden;text-overflow:ellipsis}}
`
