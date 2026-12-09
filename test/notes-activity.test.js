import {beforeAll,expect,it,vi} from 'vitest'
import {createNotesActivityStore} from '../scripts/lib/notes-activity.mjs'
import React from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {readFile} from 'node:fs/promises'
import {createRequire} from 'node:module'
import {stripConversationLiveUi} from './fixtures/strip-conversation-live-ui.mjs'
import {patchNotesActivity} from '../scripts/lib/notes-activity.mjs'
import {patchFigmaFinalConversation} from '../scripts/lib/patch-figma-final-shell.mjs'
import {capabilityReceiptText} from '../packages/dsh-research-task-runtime/client-capabilities.js'
const require=createRequire(import.meta.url)
const {stripConversationResponseHistory}=require('../scripts/lib/conversation-response-history.mjs')

// Prepare the two real installer states once. The migration tests each receive
// immutable snapshots and keep the normal per-test timeout.
let activityPatchFixture
beforeAll(async()=>{
 const latest=await readFile('node_modules/@deepseek-ai/dsh-client-ui-conversation/lib/client.js','utf8')
 const production=stripConversationLiveUi(latest)
 // The later history layer extends the shared disclosure condition. Unwind it
 // with the production inverse before exercising the older Notes migrations.
 const source=stripConversationResponseHistory(production)
 const installed=patchNotesActivity(patchFigmaFinalConversation(source))
 const rebuilt=patchNotesActivity(patchFigmaFinalConversation(production))
 activityPatchFixture=Object.freeze({source,installed,rebuilt})
})
const conciseProgress='/* ework:notes-concise-progress:v1 */ const expandable = entry.noteTask ? false : !!entry.canvasTask || detailGroups.length > 0;'
const originalProgress='const expandable = !!entry.canvasTask || detailGroups.length > 0;'
const previousProgress='/* ework:notes-shared-reasoning:v1 */ const expandable = !!entry.noteTask?.reasoning || !!entry.canvasTask || detailGroups.length > 0;'
const previousDetails="open && entry.noteTask?.reasoning && react.createElement('div',{className:ChatView_module_css_default.executionDetails},react.createElement(AssistantMarkdown,{blocks:[{kind:'text',text:entry.noteTask.reasoning}],streaming:false,interrupted:false,t})), "

it('keeps ordinary right-side replies unchanged while obsolete guide preview markers cannot create another card',async()=>{
 const {EWorkNoteConversationRow}=await import('../scripts/lib/notes-activity.mjs');globalThis.react=React
 const doc=new EventTarget();doc.documentElement={dataset:{homeGuidePointerRun:'run'}};const store=createNotesActivityStore(doc)
 const send=(phase,extra={})=>doc.dispatchEvent(new CustomEvent('sherlock:notes-task-state',{detail:{sessionId:'s',requestId:'r',phase,...extra}}))
 const mark=(runId,active)=>doc.dispatchEvent(new CustomEvent('sherlock:home-guide-notes-summary-preview',{detail:{sessionId:'s',requestId:'r',runId,active}}))
 const props={sessionId:'s',t:key=>key,UserBubble:()=>null,Progress:()=>React.createElement('p',null,'真实执行状态'),Markdown:({blocks})=>React.createElement('p',null,blocks.map(b=>b.text).join('')),Actions:({extraActions})=>React.createElement('footer',null,extraActions),renderSlot:()=>React.createElement('button',{'aria-label':'添加到笔记'},'添加')}
 const render=()=>renderToStaticMarkup(React.createElement(EWorkNoteConversationRow,{...props,row:store.snapshot('s')[0]}))
 try{
  send('preparing',{prompt:'简短总结'});mark('foreign',true);expect(render()).not.toContain('data-note-result-preview')
  mark('run',true);expect(render()).not.toContain('data-note-summary-pending');expect(render()).not.toContain('添加到笔记')
  send('ready',{result:{kind:'text',markdown:'完整的短总结'}})
  const html=render();expect(html).not.toContain('data-note-result-preview');expect(html).toContain('完整的短总结');expect(html.match(/aria-label="添加到笔记"/g)).toHaveLength(1)
  mark('foreign',false);expect(render()).not.toContain('data-note-result-preview')
  mark('run',false);expect(render()).not.toContain('data-note-result-preview');expect(render()).toContain('完整的短总结')
 }finally{store.dispose();delete globalThis.react}
})

it('retains note reference chips when the production shell patch runs again during a rebuild',async()=>{
 const {installed}=activityPatchFixture
 expect(patchFigmaFinalConversation(installed)).toBe(installed)
 expect(patchNotesActivity(patchFigmaFinalConversation(installed))).toBe(installed)
 expect(installed).toContain('noteReferences?.map(reference=>react.createElement(EWorkNoteMessageReference')
})

it('keeps actual requests per session through generation, adoption and account reset',()=>{
  const doc=new EventTarget(),store=createNotesActivityStore(doc),seen=[]
  const off=store.subscribe(()=>seen.push(store.snapshot('a')))
  const send=(sessionId,requestId,phase,extra={})=>doc.dispatchEvent(new CustomEvent('sherlock:notes-task-state',{detail:{sessionId,requestId,phase,...extra}}))
  send('a','old','ready');expect(store.snapshot('a')).toEqual([])
  send('a','r','preparing',{prompt:'撰写新内容'});const first=store.snapshot('a');expect(store.snapshot('b')).toEqual([])
  send('a','r','generating');expect(store.snapshot('a')[0].prompt).toBe('撰写新内容');expect(first[0].phase).toBe('preparing')
  send('b','s','preparing',{prompt:'另一个会话'});send('a','r','ready');const completedAt=store.snapshot('a')[0].finishedAt;send('a','r','accepted');expect(store.snapshot('a')[0].finishedAt).toBe(completedAt)
  expect(store.snapshot('a')[0]).toMatchObject({phase:'accepted',prompt:'撰写新内容'});expect(store.snapshot('b')[0].phase).toBe('preparing')
  doc.dispatchEvent(new Event('sherlock:notes-reset'));expect(store.snapshot('a')).toEqual([]);expect(store.snapshot('b')).toEqual([])
  off();store.dispose();const count=seen.length;send('a','t','preparing');expect(seen).toHaveLength(count)
})
it('shows only a short note stage for live and replayed reasoning while preserving actual results',async()=>{
 const {EWorkNoteConversationRow}=await import('../scripts/lib/notes-activity.mjs');globalThis.react=React
 const progress=[],markdown=[]
 const props={t:key=>key,UserBubble:()=>null,Progress:({entry})=>{progress.push(entry);return React.createElement('div',{'data-running':entry.running},entry.noteTask.status)},Markdown:({blocks})=>{markdown.push(blocks);return React.createElement('div',null,blocks.map(b=>b.text).join(''))}}
 renderToStaticMarkup(React.createElement(EWorkNoteConversationRow,{...props,row:{requestId:'r',phase:'generating',stage:'thinking',reasoning:'process detail'}}))
 expect(progress[0]).toMatchObject({running:true,noteTask:{status:'正在思考'}});expect(progress[0].noteTask).not.toHaveProperty('reasoning');expect(markdown).toEqual([])
 const final=renderToStaticMarkup(React.createElement(EWorkNoteConversationRow,{...props,row:{requestId:'r',phase:'accepted',reasoning:'process detail',result:{kind:'text',markdown:'正文内容'}}}))
 expect(final).toContain('本次修改已应用，以下为修改预览。');expect(final).toContain('正文内容');expect(progress.at(-1).noteTask.status).toBe('笔记已更新');expect(progress.at(-1).noteTask).not.toHaveProperty('reasoning');expect(markdown.flat().some(block=>block.kind==='reasoning')).toBe(false);expect(markdown.flat().map(block=>block.text)).not.toContain('本次修改已应用，以下为修改预览。\n\n正文内容');expect(final).not.toContain('process detail')
 delete globalThis.react
})

it('replaces the receipt with the public reply in the same row and ignores late progress on stop or failure',async()=>{
 const {EWorkNoteConversationRow}=await import('../scripts/lib/notes-activity.mjs')
 vi.stubGlobal('react',React)
 const doc=new EventTarget(),store=createNotesActivityStore(doc)
 const send=(requestId,phase,extra={})=>doc.dispatchEvent(new CustomEvent('sherlock:notes-task-state',{detail:{sessionId:'note',requestId,phase,...extra}}))
 const props={UserBubble:()=>null,Progress:({ticker})=>React.createElement('span',{'data-owner-progress':ticker?.streamKey},ticker?.detail),Markdown:({blocks})=>React.createElement('div',null,blocks.map(block=>block.text).join(''))}
 const render=requestId=>renderToStaticMarkup(React.createElement(EWorkNoteConversationRow,{...props,row:store.snapshot('note').find(row=>row.requestId===requestId)}))
 const publicLead='3.81% 相当于 381 个基点。'
 try{
  for(const end of ['failed','stopped','replied']){
   send(end,'preparing');send(end,'generating',{publicModelSummary:{part:'0:0',text:'核对公开日期。'}})
   expect(render(end)).toContain('核对公开日期。')
   send(end,'generating',{publicLead,publicModelSummary:{part:'0:0',text:publicLead}})
   expect(render(end).split(publicLead)).toHaveLength(2)
   expect(render(end)).toContain('data-note-public-lead');expect(render(end)).not.toContain('data-note-feedback')
   send(end,end,end==='replied'?{result:{kind:'conversation',markdown:publicLead+'每个百分点是 100 个基点。'}}:{})
   send(end,'generating',{publicLead:'过期消息。'})
   expect(render(end)).not.toMatch(/data-note-public-lead|过期消息/u)
   const row=store.snapshot('note').find(row=>row.requestId===end)
   expect(row.phase).toBe(end);expect(row.publicModelSummary).toBeUndefined()
  }
  expect(render('replied').split(publicLead)).toHaveLength(2)
  expect(store.reveal('note','replied').text).toBe(publicLead)
  expect(store.snapshot('note')).toHaveLength(3)
 }finally{store.dispose();vi.unstubAllGlobals()}
})
it('merges replayed durable notes with current task state and native message order',async()=>{
 const {mergeNoteConversationFlow}=await import('../scripts/lib/notes-activity.mjs')
 const doc=new EventTarget(),store=createNotesActivityStore(doc)
 doc.dispatchEvent(new CustomEvent('sherlock:notes-history',{detail:{sessionId:'s',rows:[{requestId:'first',phase:'accepted',prompt:'以前的笔记任务',seq:3,startedAt:100,finishedAt:200,result:{kind:'text',markdown:'已采纳正文'}}]}}))
 doc.dispatchEvent(new CustomEvent('sherlock:notes-task-state',{detail:{sessionId:'s',requestId:'new',phase:'preparing',prompt:'新请求'}}))
 doc.dispatchEvent(new CustomEvent('sherlock:notes-history',{detail:{sessionId:'s',rows:[{requestId:'new',phase:'preparing',seq:7,startedAt:300}]}}))
 expect(store.snapshot('s').find(r=>r.requestId==='new').prompt).toBe('新请求')
 const flow=mergeNoteConversationFlow([{kind:'node',key:'user'},{kind:'execution',nodeKeys:['assistant'],key:'answer'}],new Map([['user',{anchorSeq:1}],['assistant',{anchorSeq:6}]]),store.snapshot('s'))
 expect(flow.map(e=>e.key)).toEqual(['user','note:first','answer','note:new'])
 expect(flow.find(e=>e.key==='note:first').row.result.markdown).toBe('已采纳正文');store.dispose()
})

it('shows completed host actions while the model is still thinking, keeps their effects on stop, and avoids a second final receipt',async()=>{
 const {EWorkNoteConversationRow}=await import('../scripts/lib/notes-activity.mjs')
 vi.stubGlobal('react',React);vi.stubGlobal('eworkNoteCapabilityReceiptText',capabilityReceiptText)
 vi.stubGlobal('document',{documentElement:{dataset:{odysseyLocale:'en'}}})
 const doc=new EventTarget(),store=createNotesActivityStore(doc)
 const send=(phase,extra={})=>doc.dispatchEvent(new CustomEvent('sherlock:notes-task-state',{detail:{sessionId:'a',requestId:'r',phase,...extra}}))
 const props={t:key=>key,UserBubble:()=>null,Progress:({entry})=>React.createElement('div',{'data-running':entry.running},entry.noteTask.status),Markdown:({blocks})=>React.createElement('div',null,blocks.map(b=>b.text).join('\n'))}
 const render=()=>renderToStaticMarkup(React.createElement(EWorkNoteConversationRow,{...props,row:store.snapshot('a')[0]}))
 const receipt={requestId:'style',capability:'notes.components.style',status:'succeeded',message:'已保存 1 个组件的样式。',effect:{state:'saved',changedBlockIds:['r']},data:{internal:'not-for-display'}}
 try{
  send('preparing',{prompt:'保存样式后导出'})
  send('generating',{capabilityProgress:[receipt]})
  send('generating',{stage:'thinking',reasoning:'actual model reasoning'})
  const running=render()
  expect(running).toContain('data-note-client-progress');expect(running).toContain('Component style: Completed')
  expect(running).toContain('Saved styles for 1 components.');expect(running).not.toContain('data-note-feedback=')
  expect(running).not.toMatch(/not-for-display|正在分析内容与修改要求|已用时/)
  send('stopped');expect(render()).toContain('Saved styles for 1 components.')
  send('replied',{result:{kind:'conversation',markdown:'untrusted model completion',capabilityReceipts:[receipt]}})
  const final=render()
  expect(final).not.toContain('data-note-client-progress');expect(final.split('Component style: Completed')).toHaveLength(2)
  expect(final).not.toContain('untrusted model completion')
  doc.dispatchEvent(new Event('sherlock:notes-reset'));expect(store.snapshot('a')).toEqual([])
  for(const result of [{kind:'text',markdown:'新文章预览'},{kind:'component',node:{title:'预览组件'}}]){
   // Durable replay contains no transient capabilityProgress field.
   doc.dispatchEvent(new Event('sherlock:notes-reset'))
   doc.dispatchEvent(new CustomEvent('sherlock:notes-history',{detail:{sessionId:'a',rows:[{requestId:'r',phase:'ready',startedAt:1,finishedAt:2,result:{...result,capabilityReceipts:[receipt]}}]}}))
   const restored=render()
   expect(restored).toContain('data-note-client-receipts');expect(restored).not.toContain('data-note-client-progress')
   expect(restored.split('Component style: Completed')).toHaveLength(2)
   expect(restored).toContain(result.kind==='text'?'新文章预览':'预览组件')
  }
 }finally{store.dispose();vi.unstubAllGlobals()}
})


it('drops internal reasoning only from the Notes presentation store without changing event or persisted payloads',()=>{
 const doc=new EventTarget(),store=createNotesActivityStore(doc)
 const detail={sessionId:'s',requestId:'live',phase:'preparing',prompt:'创建表格',reasoning:'Let me analyze private wireToken instructions',stage:'thinking',outputChars:42}
 doc.dispatchEvent(new CustomEvent('sherlock:notes-task-state',{detail}))
 expect(store.snapshot('s')[0]).not.toHaveProperty('reasoning')
 expect(store.snapshot('s')[0]).toMatchObject({prompt:'创建表格',stage:'thinking',outputChars:42})
 expect(detail.reasoning).toBe('Let me analyze private wireToken instructions')
 const row={requestId:'old',phase:'failed',error:'TIMEOUT',reasoning:'old private protocol',startedAt:1,finishedAt:2}
 doc.dispatchEvent(new CustomEvent('sherlock:notes-history',{detail:{sessionId:'s',rows:[row]}}))
 expect(store.snapshot('s').find(value=>value.requestId==='old')).toMatchObject({phase:'failed',error:'TIMEOUT'})
 expect(store.snapshot('s').find(value=>value.requestId==='old')).not.toHaveProperty('reasoning')
 expect(row.reasoning).toBe('old private protocol');store.dispose()
})

it('keeps concise Notes progress and canvas/native detail bodies during a current reinstall',async()=>{
 const {installed,rebuilt}=activityPatchFixture
 expect(installed.includes('/* ework:notes-concise-progress:v1 */')).toBe(true)
 expect(installed.includes('const expandable = entry.noteTask ? false : !!entry.canvasTask || detailGroups.length > 0;')).toBe(true)
 expect(installed.includes('text:entry.noteTask.reasoning')).toBe(false)
 expect(installed.includes('row.outputChars,row.reasoning?.length')).toBe(false)
 expect(installed.includes('open && entry.canvasTask && react.createElement')).toBe(true)
 expect(patchNotesActivity(installed)).toBe(installed)
 expect(stripConversationResponseHistory(rebuilt)===installed).toBe(true)
 expect(patchNotesActivity(rebuilt)===rebuilt).toBe(true)
})

it('installs concise Notes progress from a real disclosure-free production-shell baseline',async()=>{
 const {source,installed}=activityPatchFixture
 // A fully patched SDK no longer contains the old disclosure. Explicitly
 // restore the disclosure-free anchor rather than letting replace be a no-op.
 const fresh=source.replace(previousProgress,originalProgress).replace(previousDetails,'').replace(conciseProgress,originalProgress)
 expect(fresh).not.toContain('/* ework:notes-concise-progress:v1 */')
 expect(fresh.split(originalProgress)).toHaveLength(2)
 expect(patchNotesActivity(patchFigmaFinalConversation(fresh))===installed).toBe(true)
})

it('migrates the old Notes reasoning disclosure without changing canvas and native detail bodies',async()=>{
 const {installed}=activityPatchFixture,canvas='open && entry.canvasTask && react.createElement',signature='row.outputChars].join'
 for(const anchor of [conciseProgress,canvas,signature])expect(installed.split(anchor)).toHaveLength(2)
 const previous=installed.replace(conciseProgress,previousProgress).replace(canvas,previousDetails+canvas).replace(signature,'row.outputChars,row.reasoning?.length].join')
 expect(previous).toContain(previousProgress);expect(previous).toContain(previousDetails)
 expect(previous).toContain('row.outputChars,row.reasoning?.length')
 expect(()=>patchNotesActivity(previous.replace(previousDetails,''))).toThrow('笔记无法移除旧思考过程。')
 expect(patchNotesActivity(patchFigmaFinalConversation(previous))).toBe(installed)
})

it('shows remaining public replies after real receipts in the injected projection, live and on cold history replay',async()=>{
 const {EWorkNoteConversationRow}=await import('../scripts/lib/notes-activity.mjs')
 const {installed}=activityPatchFixture
 expect(installed).toContain(EWorkNoteConversationRow.toString())
 const raw=await readFile('scripts/lib/notes-activity.mjs','utf8'),source=raw.slice(raw.indexOf('export function EWorkNoteConversationRow')+7,raw.indexOf('export function EWorkNotesActivity'))
 const Projected=new Function('react','eworkNoteCapabilityReceiptText','noteUiText','useNotesActivityLocale','document','return ('+source+')')(React,capabilityReceiptText,value=>value,()=>{}, {documentElement:{dataset:{odysseyLocale:'en'}}})
 const receipt={capability:'notes.blocks.read',status:'succeeded'},summary=capabilityReceiptText([receipt]),answer='No current comments are available; no edits were made.'
 const result={kind:'conversation',capabilityReceipts:[receipt],capabilitySummary:summary,requiresReply:true,markdown:summary+'\n\n'+answer}
 const doc=new EventTarget(),store=createNotesActivityStore(doc),props={sessionId:'s',t:key=>key,UserBubble:()=>null,Progress:()=>null,Markdown:({blocks})=>React.createElement('div',null,blocks.map(block=>block.text).join(''))}
 const render=()=>renderToStaticMarkup(React.createElement(Projected,{...props,row:store.snapshot('s')[0]}))
 try{
  doc.dispatchEvent(new CustomEvent('sherlock:notes-task-state',{detail:{sessionId:'s',requestId:'r',phase:'preparing',prompt:'Optimize comments'}}))
  doc.dispatchEvent(new CustomEvent('sherlock:notes-task-state',{detail:{sessionId:'s',requestId:'r',phase:'replied',result}}))
  const live=render();expect(live).toContain('role="status"');expect(live).toMatch(/<div>No current comments are available/);expect(live).toContain(answer);expect(live).not.toContain(summary);expect(live.match(/No current comments/g)).toHaveLength(1)
  const coldDoc=new EventTarget(),cold=createNotesActivityStore(coldDoc)
  coldDoc.dispatchEvent(new CustomEvent('sherlock:notes-history',{detail:{sessionId:'s',rows:JSON.parse(JSON.stringify(store.snapshot('s')))}}))
  expect(renderToStaticMarkup(React.createElement(Projected,{...props,row:cold.snapshot('s')[0]}))).toBe(live)
  cold.dispose()
 }finally{store.dispose()}
})

it('localizes only the explicit host read-only notice in live and cold English replies',async()=>{
 const {noteUiText}=await import('../packages/dsh-research-task-runtime/notes-locale.js')
 const raw=await readFile('scripts/lib/notes-activity.mjs','utf8'),source=raw.slice(raw.indexOf('export function EWorkNoteConversationRow')+7,raw.indexOf('export function EWorkNotesActivity'))
 const document={documentElement:{dataset:{odysseyLocale:'en'}}},Projected=new Function('react','eworkNoteCapabilityReceiptText','noteUiText','useNotesActivityLocale','document','return ('+source+')')(React,capabilityReceiptText,noteUiText,()=>{},document)
 const receipt={capability:'notes.blocks.read',status:'succeeded'},summary=capabilityReceiptText([receipt]),key='已读取当前内容，本次尚未生成修改或答复。',result={kind:'conversation',notice:'read-only-incomplete',capabilityReceipts:[receipt],capabilitySummary:summary,requiresReply:true,markdown:summary+'\n\n'+key}
 const doc=new EventTarget(),store=createNotesActivityStore(doc),props={sessionId:'s',t:value=>value,UserBubble:()=>null,Progress:()=>null,Markdown:({blocks})=>React.createElement('div',null,blocks.map(block=>block.text).join(''))}
 const render=row=>renderToStaticMarkup(React.createElement(Projected,{...props,row}))
 try{
  doc.dispatchEvent(new CustomEvent('sherlock:notes-task-state',{detail:{sessionId:'s',requestId:'r',phase:'preparing',prompt:'Polish notes'}}))
  doc.dispatchEvent(new CustomEvent('sherlock:notes-task-state',{detail:{sessionId:'s',requestId:'r',phase:'replied',result}}))
  const live=render(store.snapshot('s')[0]);expect(live).toContain('The current content was read. No edits or reply were generated.');expect(live).not.toContain(key)
  const coldDoc=new EventTarget(),cold=createNotesActivityStore(coldDoc);coldDoc.dispatchEvent(new CustomEvent('sherlock:notes-history',{detail:{sessionId:'s',rows:JSON.parse(JSON.stringify(store.snapshot('s')))}}));expect(render(cold.snapshot('s')[0])).toBe(live);cold.dispose()
  document.documentElement.dataset.odysseyLocale='zh';expect(render(store.snapshot('s')[0])).toContain(key)
  document.documentElement.dataset.odysseyLocale='en';expect(render({...store.snapshot('s')[0],result:{...result,notice:undefined}})).toContain(key)
  expect(render({...store.snapshot('s')[0],result:{...result,markdown:summary+'\n\n'+key+'模型额外正文保留。'}})).toContain('模型额外正文保留')
 }finally{store.dispose()}
})


it.each(['ready','accepted','discarded'])('renders settled native preview receipts correctly on replay: %s',async phase=>{
 const {EWorkNoteConversationRow}=await import('../scripts/lib/notes-activity.mjs')
 vi.stubGlobal('react',React);vi.stubGlobal('eworkNoteCapabilityReceiptText',capabilityReceiptText)
 vi.stubGlobal('document',{documentElement:{dataset:{odysseyLocale:'zh'}}})
 const preview={requestId:'op',capability:'notes.blocks.apply',status:'succeeded',message:'修改建议已准备，等待用户确认；笔记正文尚未修改。',data:{pendingPreview:true,actionId:'r'}}
 const saved={requestId:'style',capability:'notes.components.style',status:'succeeded',message:'已保存 1 个组件的样式。',effect:{state:'saved',changedBlockIds:['b']}}
 const props={sessionId:'s',t:key=>key,UserBubble:()=>null,Progress:({entry})=>React.createElement('div',null,entry.noteTask.status),Markdown:({blocks})=>React.createElement('div',null,blocks.map(b=>b.text).join(''))}
 try{
  const result={kind:'conversation',markdown:capabilityReceiptText([preview,saved]),capabilityReceipts:[preview,saved]},row={requestId:'r',phase,result}
  const html=renderToStaticMarkup(React.createElement(EWorkNoteConversationRow,{...props,row}))
  expect(html).toContain('已保存 1 个组件的样式。')
  if(phase==='ready'){expect(html).toContain('预览待确认');expect(html).toContain('笔记正文尚未修改')}
  else{
   expect(html).toContain(phase==='accepted'?'本次笔记修改已确认并应用。':'本次笔记修改已放弃，未应用到正文。')
   expect(html).not.toContain('预览待确认');expect(html).not.toContain('笔记正文尚未修改')
   const live=renderToStaticMarkup(React.createElement(EWorkNoteConversationRow,{...props,row:{...row,result:{kind:'text',markdown:'修改预览'},capabilityProgress:[preview,saved]}}))
   expect(live).not.toContain('笔记正文尚未修改');expect(live).toContain('已保存 1 个组件的样式。')
  }
  expect(preview.data.pendingPreview).toBe(true)
 }finally{vi.unstubAllGlobals()}
})
