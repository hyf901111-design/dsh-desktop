// Project completed turns without changing the native message order or storage.
// User input, errors and separately rendered task receipts are boundaries.
export function renderConversationTurnHistory(flow,nodeStore,timeline,seatProps,keepVisible,render) {
 const result=[],timed=new Set()
 let rows=[],turn,elapsed
 function flush() {
  if(!rows.length)return
  const {t}=seatProps
  const tails=rows.filter(row=>row.node?.kind==='turn-tail')
  const closing=tails.at(-1)?.node.data?.closing?.finalNode?.seq
  const answers=rows.filter(row=>row.node?.kind==='assistant-step')
  const answer=closing==null?answers.at(-1):answers.find(row=>row.node.data?.finalNode?.seq===closing)
  const process=rows.filter(row=>row!==answer&&row.node?.kind!=='turn-tail')
  const execution=process.filter(row=>row.entry.kind==='execution').flatMap(row=>row.entry.nodeKeys.map(key=>nodeStore.get(key)).filter(Boolean))
  const duration=elapsed!==null&&!timed.has(turn)?t('execution.status.elapsed',{duration:formatRunDuration(elapsed,t)}).replace(/^[\s·•]+/u,''):null
  if(duration)timed.add(turn)
  const key='response-history:'+(seatProps.annotationSessionId??seatProps.sessionId??'')+':'+rows[0].entry.key
  if(duration){
   result.push(react.createElement(ConversationTurnDisclosure,{key,summary:duration,anchor:key,
    children:process.map(({entry})=>render({...entry,outputsInReply:true}))}))
  }else if(process.length)result.push(...process.map(({entry})=>render({...entry,outputsInReply:true})))
  if(answer)result.push(render(answer.entry))
  if(execution.length)result.push(react.createElement(ConversationExecutionOutputs,{key:key+':outputs',nodes:execution,seatProps,running:false}))
  result.push(...tails.map(({entry})=>render(entry)))
  rows=[]
 }
 for(const entry of flow){
  const node=entry.kind==='node'?nodeStore.get(entry.key):undefined
  const nextTurn=entry.kind==='execution'?entry.turn:conversationNodeTurn(node)
  const timing=timeline?.turns?.get(nextTurn)
  const ordinaryExecution=entry.kind==='execution'&&!entry.running&&!entry.noteTask&&!entry.canvasTask
  const protectedRow=keepVisible?.(entry)
  if(ordinaryExecution&&!protectedRow&&!executionDetailGroups(entry.nodeKeys.map(key=>nodeStore.get(key)).filter(Boolean)).length)continue
  const foldable=ordinaryExecution||node?.kind==='assistant-step'||node?.kind==='turn-tail'
  if(!foldable||!timing?.end&&timing?.status!=='closed'||protectedRow){
   flush()
   result.push(render(entry))
   continue
  }
  if(nextTurn!==turn)flush()
  turn=nextTurn
  elapsed=conversationResponseElapsed({startTime:timing.start?.time,endTime:timing.end?.time})
  rows.push({entry,node})
 }
 flush()
 return result
}

export function ConversationTurnDisclosure({summary,anchor,children}) {
 const [open,setOpen]=react.useState(false)
 const id=react.useId()
 return react.createElement('section',{'data-response-history-header':'','data-chat-anchor-key':anchor},
  children.length?react.createElement('button',{type:'button','data-response-total-time':'','aria-expanded':open,'aria-controls':id,
   onClick:()=>setOpen(value=>!value)},summary,react.createElement(ConversationDisclosureArrow,{open})):
   react.createElement('span',{'data-response-total-time':''},summary),
  children.length?react.createElement('div',{id,hidden:!open,'data-response-history-body':''},open?children:null):null)
}

export function ConversationDisclosureArrow({open}) {
 return react.createElement('span',{'data-conversation-disclosure-arrow':'','data-open':open||undefined,'aria-hidden':true},
  react.createElement(_deepseek_ai_dsh_client_ui_primitives.IconChevronRightOutline14,{}))
}

export function ConversationExecutionOutputs({nodes,seatProps,running}) {
 const {openFile,loadImage,t}=seatProps
 return react.createElement(react.Fragment,null,
  react.createElement(ImageGenerationOutputs,{nodes,running,loadImage,t}),
  react.createElement(ToolImageOutputs,{nodes,openFile,loadImage,t}))
}

export function conversationCommandLabel(name,args) {
 if(!/bash|shell|terminal|command|pwsh|^exec/.test(name)||typeof args?.command!=='string')return ''
 const line=args.command.replace(/\s+/gu,' ').trim()
 // Raw output remains available in the tool card; keep access-bearing values
 // out of the running and collapsed summaries.
 if(/api[ _-]?key|token|authorization|bearer|cookie|credential|password|secret|https?:\/\/[^/\s]+@/iu.test(line))return ''
 return line.length>240?line.slice(0,237)+'…':line
}

export function ConversationActionIcon({id}) {
 if(id==='command'||id==='search'){
  const icon=id==='command'?_deepseek_ai_dsh_client_ui_primitives.IconCodeOutline16:_deepseek_ai_dsh_client_ui_primitives.IconSearchOutline16
  return react.createElement(icon,{size:14})
 }
 return react.createElement(ExecutionDetailGroupIcon,{id})
}

export function conversationActionFailed(root) {
 const result=root?.resultView
 return !!conversationToolFailureLabel(root)||executionToolFailed(root)||root?.error!=null||
  result?.card==='terminal'&&(Number.isInteger(result.exitCode)&&result.exitCode!==0||result.signal!=null)
}

export function ConversationTurnActionDetails({activityNodes,detailGroups,seatProps,t,running}) {
 const allowed=new Set(detailGroups.flatMap(group=>group.nodeKeys))
 const english=document.documentElement.dataset.odysseyLocale==='en'||document.documentElement.lang?.startsWith('en')
 function record(node){
  const root=node.data?.root,{name,args}=executionToolArgs(root)
  const webFailure=conversationToolFailureLabel(root,english),failed=conversationActionFailed(root)
  const [icon,zh,en]=conversationActionDescriptor(node)
  const command=conversationCommandLabel(name,args)
  const path=icon==='read-search'&&(args?.file_path??args?.path)
  const filename=typeof path==='string'?path.split(/[\\/]/u).at(-1):null
  const pattern=icon==='search'&&safeExecutionTask(args?.pattern??args?.query)
  const label=webFailure||command||(english?(failed?'Failed to ':running&&!root?.kind?'In progress: ':'Completed: ')+en:
   (failed?'未完成：':running&&!root?.kind?'正在':'已')+zh)+(filename?' · '+filename:pattern?' · '+pattern:'')
  const fallback=react.createElement(ChatNodeSeat,{nodeKey:node.key,...seatProps})
  const output=root&&!root.subCalls?.length?
   seatProps.renderSlot?.('conversation.details.tool',{block:root,cwd:seatProps.cwd},{fallback,hookContext:node.key})??fallback:fallback
  const terminal=root?.resultView?.card==='terminal'
  return react.createElement('details',{key:node.key,'data-activity-record':node.key,'data-error':failed?'':undefined},
   react.createElement('summary',{title:label},react.createElement(ConversationActionIcon,{id:icon}),
    react.createElement('span',{'data-conversation-record-label':''},label),react.createElement(ConversationDisclosureArrow,{})),
   react.createElement('div',{'data-conversation-record-output':'','data-conversation-terminal':terminal?'':undefined},
    terminal&&react.createElement('div',{'data-conversation-terminal-title':''},'Shell'),output))
 }
 return react.createElement('div',{'data-conversation-turn-records':'',role:'group','aria-label':t('execution.details.title')},
  ...conversationActivityRecords(activityNodes.filter(node=>allowed.has(node.key))).map(group=>{
   if(group.length===1)return record(group[0])
   const label=english?`${group.length} page reads failed`:`${group.length} 次网页读取未成功`
   return react.createElement('details',{key:group[0].key,'data-activity-read-failures':'','data-error':''},
    react.createElement('summary',{title:label},react.createElement(ConversationActionIcon,{id:'read-search'}),
     react.createElement('span',{'data-conversation-record-label':''},label),react.createElement(ConversationDisclosureArrow,{})),...group.map(record))
  }))
}

export const conversationTurnDisclosureCss=`
[data-response-history-header]{min-width:0}
[data-response-total-time]{display:inline-flex;align-items:center;gap:6px;min-height:24px;padding:0;border:0;background:none;color:var(--dsw-alias-label-tertiary,#80858e);font:inherit;font-size:13px;font-variant-numeric:tabular-nums;text-align:start}
button[data-response-total-time]{cursor:pointer}
button[data-response-total-time]:is(:hover,:focus-visible){color:var(--dsw-alias-label-primary,#ddd)}
[data-response-history-body]:not([hidden]){display:flex;flex-direction:column;gap:12px;padding-block-start:8px;min-width:0}
[data-response-history-body] [data-chat-flow-kind="assistant-step"]{min-width:0}
[data-conversation-disclosure-arrow]{display:inline-flex;flex:none;margin-inline-start:1px;width:14px;height:14px;transform:rotate(0deg)}
[data-conversation-disclosure-arrow][data-open],details[open]>summary>[data-conversation-disclosure-arrow]{transform:rotate(90deg)}
[data-conversation-actions]>.Md3f7G_executionTrigger>[data-conversation-disclosure-arrow],
[data-conversation-turn-records] summary>[data-conversation-disclosure-arrow]{opacity:0}
[data-conversation-actions]>.Md3f7G_executionTrigger:is(:hover,:focus-visible,[aria-expanded=true])>[data-conversation-disclosure-arrow],
[data-conversation-turn-records] :is(summary:hover,summary:focus-visible,details[open]>summary)>[data-conversation-disclosure-arrow]{opacity:1}
[data-conversation-actions]>.Md3f7G_executionTrigger:is(:hover,:focus-visible),
[data-conversation-turn-records] summary:is(:hover,:focus-visible){color:var(--dsw-alias-label-primary,#ddd)}
[data-conversation-turn-records]{margin:3px 0 3px 7px;padding-inline-start:13px;border-inline-start:1px solid var(--dsw-alias-border-l2,#383838);min-width:0;display:grid;grid-template-columns:minmax(0,1fr);gap:3px}
[data-conversation-turn-records] summary{max-width:100%;width:fit-content;min-height:24px}
[data-conversation-turn-records] summary>[data-conversation-disclosure-arrow]{flex:none;overflow:visible}
[data-conversation-record-output]{min-width:0;margin:4px 0 7px;overflow:auto}
[data-conversation-terminal]{padding:9px 10px;border:1px solid var(--dsw-alias-border-l2,#7776);border-radius:9px;background:var(--dsw-alias-bg-l1,#7771)}
[data-conversation-terminal-title]{margin-bottom:7px;color:var(--dsw-alias-label-secondary,#80858e);font-size:12px}
[data-conversation-terminal] [data-terminal]{font:12px/1.55 ui-monospace,SFMono-Regular,monospace}
[data-conversation-terminal] [data-terminal]>div:first-child{display:flex;justify-content:space-between;align-items:flex-start;gap:10px}
[data-conversation-terminal] [data-terminal]>div:first-child>div:first-child>div{display:flex;gap:.55em;min-width:max-content}
[data-conversation-terminal] [data-terminal]>div:nth-child(2){margin-top:5px;max-height:18em;overflow:auto;white-space:pre}
[data-conversation-live-operation]{display:flex;align-items:center;gap:6px;min-width:0;color:var(--dsw-alias-label-tertiary,#80858e);font-size:13px;line-height:22px}
[data-conversation-live-operation]>svg{flex:none}
[data-conversation-live-operation]>span{min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
`
