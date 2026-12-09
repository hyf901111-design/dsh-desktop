// These helpers are injected into the native conversation bundle. Keep the
// codec self-contained: its offsets belong to the native draft, not the DOM.
export function spreadsheetRangeCodec(){
 const parse=raw=>{
  const value=JSON.parse(raw)
  if(typeof value.sheetName!=='string'||value.sheetName.length>31||!value.sheetName.trim()||/[\u0000-\u001f]/.test(value.sheetName)||
    !/^[A-Z]{1,3}[1-9]\d{0,5}(?::[A-Z]{1,3}[1-9]\d{0,5})?$/.test(value.range)||!(/^[a-f0-9]{12}$/).test(value.id))throw Error('表格选区引用无效。')
  return value
 }
 return {trigger:'@',name:'spreadsheet-range',order:10005,candidates:async()=>[],onPick:()=>undefined,codec:{
  clipboardText:raw=>{try{const r=parse(raw);return r.sheetName+'!'+r.range}catch{return ''}},
  serialize:async raw=>{const r=parse(raw);return '〔表格选区 '+JSON.stringify(r.sheetName)+'!'+r.range+' #'+r.id+'〕'}
 }}
}

export function collectSpreadsheetReferences(state){
 return state.occurrences.filter(o=>o.source==='spreadsheet-range'&&state.draft[o.offset]==='\uFFFC')
  .sort((a,b)=>a.offset-b.offset).map(o=>JSON.parse(o.ref))
}

export function installSpreadsheetReferences({win,doc,sessions,getInput}){
 const selector='[data-research-composer-host] textarea[data-odyssey-file-reference-session]'
 const pendingCarets=new WeakMap()
 let pending
 const clear=()=>{
  if(!pending)return
  const preview=pending
  pending=undefined
  preview.node.remove()
  preview.unsubscribe?.()
 }
 const active=d=>{
  if(!d||sessions.list.getSnapshot().current!==d.sessionId||doc.body.dataset.eworkSpreadsheetSession!==d.sessionId)return
  const chatId=doc.body.dataset.eworkResidentChatMode==='spreadsheet'&&doc.body.dataset.eworkResidentChatSession||d.sessionId
  const input=[...doc.querySelectorAll(selector)].find(el=>el.dataset.odysseyFileReferenceSession===chatId&&
   !el.disabled&&!el.readOnly&&el.getClientRects().length&&!el.closest('[hidden],[aria-hidden="true"],[data-odyssey-subagent-panel]'))
  const shell=getInput(chatId),before=shell?.snapshot
  if(!input||!before||shell.disposed||before.phase!=='plain'||before.researchContextPreparing)return
  return {input,shell,before}
 }
 const insert=(d,{input,shell,before})=>{
  const ranges=before.occurrences.filter(o=>o.source==='spreadsheet-range')
  if(ranges.length>=24){shell.notify('error','一条消息最多引用 24 个表格选区。');return}
  if(!d.explicit&&ranges.some(o=>{try{const r=JSON.parse(o.ref);return r.bookId===d.bookId&&r.sheetId===d.sheetId&&r.range===d.range}catch{return false}}))return
  const caretHint=pendingCarets.get(input)
  const offset=caretHint?.revision===before.draftRev?caretHint.offset:
   input.value.length===before.draft.length?Math.min(input.selectionEnd,before.draft.length):before.draft.length
  const {sessionId,bookId,sheetId,sheetName,range}=d
  const id=win.crypto.randomUUID().replaceAll('-','').slice(0,12)
  const ref=JSON.stringify({sessionId,bookId,sheetId,sheetName,range,id}),label=sheetName+'!'+range
  if(!shell.insertReference({source:'spreadsheet-range',ref,label,clipboardText:label},{start:offset,end:offset,draftRev:before.draftRev}))return
  const revision=shell.snapshot.draftRev,caret=offset+shell.snapshot.draft.length-before.draft.length
  pendingCarets.set(input,{revision,offset:caret})
  win.requestAnimationFrame(()=>{
   if(!input.isConnected||shell.snapshot.draftRev!==revision)return
   if(input.value.length===shell.snapshot.draft.length)input.setSelectionRange(caret,caret)
   pendingCarets.delete(input)
  })
 }
 const onRange=event=>{
  const d=event.detail,state=active(d)
  if(!state)return
  clear()
  if(d.explicit){insert(d,state);return}
  if(state.before.occurrences.some(o=>{try{if(o.source!=='spreadsheet-range')return false;const r=JSON.parse(o.ref);return r.bookId===d.bookId&&r.sheetId===d.sheetId&&r.range===d.range}catch{return false}}))return
  const backdrop=state.input.parentElement?.querySelector('[data-input-backdrop]')
  if(!backdrop)return
  const node=doc.createElement('span')
  node.className='ew-sheet-pending-reference'
  node.dataset.provisional='true'
  node.dataset.referenceSource='spreadsheet-range'
  node.toggleAttribute('data-after-draft', !!state.before.draft)
  const label=doc.createElement('span')
  label.textContent=d.sheetName+'!'+d.range
  node.append(label)
  backdrop.append(node)
  const preview={detail:d,input:state.input,node,unsubscribe:undefined}
  pending=preview
  preview.unsubscribe=state.shell.state?.subscribe(()=>{if(state.shell.snapshot.draftRev!==state.before.draftRev||state.shell.snapshot.phase!=='plain')clear()})
 }
 const confirm=event=>{
  const preview=pending
  if(!preview||!event.isTrusted||!preview.input.parentElement?.contains(event.target))return
  win.queueMicrotask(()=>{
   if(pending!==preview||doc.activeElement!==preview.input)return
   const state=active(preview.detail)
   clear()
   if(state)insert(preview.detail,state)
  })
 }
 const onClear=event=>{if(pending?.detail.sessionId===event.detail?.sessionId)clear()}
 const cancel=event=>{if(event.key==='Escape')clear()}
 const unsubscribe=sessions.list.subscribe(()=>{if(pending&&sessions.list.getSnapshot().current!==pending.detail.sessionId)clear()})
 const observer=new win.MutationObserver(()=>{
  if(pending&&!active(pending.detail))clear()
 })
 observer.observe(doc.body,{attributes:true,attributeFilter:['data-ework-spreadsheet-session','data-ework-resident-chat-session','data-ework-spreadsheet-mode','data-odyssey-global-right-open']})
 win.addEventListener('sherlock:spreadsheet-range',onRange)
 win.addEventListener('sherlock:spreadsheet-range-clear',onClear)
 doc.addEventListener('click',confirm,true)
 doc.addEventListener('keydown',cancel,true)
 return()=>{
  clear();unsubscribe();observer.disconnect()
  win.removeEventListener('sherlock:spreadsheet-range',onRange)
  win.removeEventListener('sherlock:spreadsheet-range-clear',onClear)
  doc.removeEventListener('click',confirm,true)
  doc.removeEventListener('keydown',cancel,true)
 }
}

export function spreadsheetMessageParts(text){
 const pattern=/〔表格选区 ("(?:[^"\\\n]|\\.)*")!([A-Z]{1,3}[1-9]\d{0,5}(?::[A-Z]{1,3}[1-9]\d{0,5})?) #[a-f0-9]{12}〕/g
 if(typeof text!=='string')return null
 const parts=[];let cursor=0
 for(const match of text.matchAll(pattern)){
  let sheet
  try{sheet=JSON.parse(match[1])}catch{continue}
  if(match.index>cursor)parts.push({text:text.slice(cursor,match.index)})
  parts.push({label:sheet+'!'+match[2]});cursor=match.index+match[0].length
 }
 if(!parts.length)return null
 if(cursor<text.length)parts.push({text:text.slice(cursor)})
 return parts
}
