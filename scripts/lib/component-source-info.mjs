// Source details are inert saved content. Never execute a generated document to
// discover provenance, and never guess a file path or a network provider.
export function componentRecordedProvenance(node){
 const html=node?.containerSpec?.html
 const raw=typeof html==='string'&&html.match(/<script id="sherlock-observed-provenance" type="application\/json">([^<]*)<\/script>/)?.[1]
 if(!raw||raw.length>256000)return []
 try{const rows=JSON.parse(raw);return Array.isArray(rows)&&rows.length<=128?rows.filter(row=>row&&typeof row==='object'&&!Array.isArray(row)):[]}catch{return []}
}
export function componentSavedSourceModel(spec,limit=Infinity){
 if(typeof spec.html==='string'){
  const raw=spec.html.match(/<script id="sherlock-template-data" type="application\/json">([^<]*)<\/script>/)?.[1]
  if(raw&&raw.length<=limit){try{const saved=JSON.parse(raw).data;if(saved)return saved}catch{}}
  const legacy=spec.html.match(/<script id="dataset-view-source" type="application\/json">([^<]*)<\/script>/)?.[1]
  if(legacy&&legacy.length<=limit){try{const saved=JSON.parse(legacy);if(saved?.type==='view')return saved}catch{}}
 }
 return spec
}
export function componentLinkedDatasetProvenance(data){
 if(data.type!=='view'||typeof data.dataset?.id!=='string'||data.view?.dataset!==data.dataset.id)return {}
 const dataset=data.dataset
 let source
 if(typeof dataset.sourceUrl==='string'){
  try{
   const url=new URL(dataset.sourceUrl)
   if(['http:','https:'].includes(url.protocol)&&!url.username&&!url.password&&
     ![...url.searchParams.keys()].some(key=>/token|secret|credential|auth|signature|api[_-]?key/iu.test(key))){
    source={label:dataset.note?.split?.('\n')[0]||dataset.label||url.hostname,url:url.href}
   }
  }catch{}
 }
 return {source,asOf:dataset.asOf}
}
export function getComponentSourceInfo(node){
 const spec=node?.containerSpec||{},records=[],notes=[],seen=new Set(),byUrl=new Map()
 const data=componentSavedSourceModel(spec),dataset=componentLinkedDatasetProvenance(data)
 // A source can reach the host through the saved model and its rendered footer.
 // A bare link identifies the document. A passage, local file or named section
 // can carry additional evidence even when its URL is identical.
 const isLinkCaption=(label,url)=>{
  if(!label||/^(?:原文|原始链接|查看原文|来源链接|source|original link)$/iu.test(label))return true
  const address=new URL(url)
  if(label.toLowerCase()===address.hostname.toLowerCase())return true
  if(!/^https?:\/\//i.test(label))return false
  try{return new URL(label).href===address.href}catch{return false}
 }
 const add=value=>{
  if(!value)return
  const row=typeof value==='string'?{label:value}:value
  if(typeof row!=='object')return
  const label=[row.label,row.name,row.title,row.provider].find(v=>typeof v==='string'&&v.trim())?.trim()||''
  let url='';try{const u=new URL(row.url||row.sourceUrl||(/^https?:\/\//i.test(label)?label:''));if(['http:','https:'].includes(u.protocol)&&!u.username&&!u.password)url=u.href}catch{}
  const explicit=typeof row.path==='string'?row.path:typeof row.filePath==='string'?row.filePath:''
  const fileLabel=label.replace(/^(?:(?:来源文件|参考文件|整理文档|来源文档|文档|文件|附件)\s*[:：]\s*)+/u,'')
  const filename=fileLabel.match(/(?:^|[：:\s])([^/\\\n]+\.(?:pdf|docx?|pptx?|xlsx?|csv|txt|md|html?))(?=$|[\s·（(])/i)?.[1]?.trim()||fileLabel.match(/[（(]([^/\\\n（()）]+\.(?:pdf|docx?|pptx?|xlsx?|csv|txt|md|html?))[）)]/i)?.[1]?.trim()||(/^[^/\\\n]+\.(?:pdf|docx?|pptx?|xlsx?|csv|txt|md|html?)$/i.test(fileLabel)?fileLabel:'')
  const path=explicit&&!explicit.includes('\0')?explicit:''
  const text=typeof row.text==='string'?row.text:''
  const key=JSON.stringify([label,url,path,text]);if(seen.has(key)||!label&&!url&&!path&&!text)return;seen.add(key)
  if(url&&!path){
   const candidates=byUrl.get(url)||[]
   const linkCaption=isLinkCaption(label,url)
   const existing=candidates.find(record=>(!text||!record.text||record.text===text)&&
    (record.label===label||linkCaption||isLinkCaption(record.label,url)))
   if(existing){
    if(!linkCaption&&isLinkCaption(existing.label,url))existing.label=label
    if(text&&!existing.text)existing.text=text
    return
   }
  }
  const record={label:label||url||path.split(/[\\/]/).pop()||'来源',url,path,filename:path?path.split(/[\\/]/).pop():filename,text}
  records.push(record)
  if(url&&!path){
   if(!byUrl.has(url))byUrl.set(url,[])
   byUrl.get(url).push(record)
  }
 }
 for(const row of Array.isArray(data.sources)?data.sources:[])add(row)
 add(data.source)
 add(dataset.source)
 // Frozen prose sources keep their exact text, plus actionable original URLs.
 // Do not reinterpret business paragraphs or guess an endpoint from a domain.
 for(const source of [data.source,...(Array.isArray(data.sources)?data.sources:[])]){
  const text=typeof source?.text==='string'?source.text:''
  for(const match of text.matchAll(/https?:\/\/[^\s<>"'\x60\[\]（）]+/gu)){
   const raw=match[0].replace(/[),.;，。；、]+$/gu,'')
   try{const url=new URL(raw);if(url.username||url.password||[...url.searchParams.keys()].some(key=>/token|secret|credential|auth|signature|api[_-]?key/iu.test(key)))continue;add({label:url.hostname,url:url.href})}catch{}
  }
 }
 for(const row of node?.generationSources||[])add(row)
 for(const row of componentRecordedProvenance(node))add(row)
 // Feeds and articles retain every recorded original URL, not just a hostname.
 for(const row of [...(Array.isArray(data.feeds)?data.feeds:[]),...(Array.isArray(data.items)?data.items:[])]){
  if(row.url)add({label:row.title||row.source?.name||row.source||row.url,url:row.url})
 }
 if(typeof data.note==='string'&&data.note.trim())notes.push(data.note)
 if(typeof spec.html==='string'&&typeof DOMParser!=='undefined'){
  const doc=new DOMParser().parseFromString(spec.html,'text/html')
  for(const el of doc.querySelectorAll('[data-component-source-info],.market-footer,.indicator-method,.trend-provenance,.chart-source,.source-info,.src,footer')){
   // An attribute value is metadata, not a request to collect/hide its owner.
   // The owner can be the entire graph, table, or interactive application.
   const annotation=el.getAttribute('data-component-source-info')?.trim()
   const business=el.querySelector('table,svg,canvas,button,input,select,textarea,[data-sherlock-structure],[data-node-id]')
   if(!annotation&&business&&el.matches('[data-component-source-info],.source-info,.chart-source'))continue
   const text=annotation||el.textContent?.trim()
   if(el.matches('.src,footer')&&!annotation&&!/^(?:来源|资料来源|数据来源|参考来源|口径|Sources?\s*[:：])/iu.test(text||''))continue
   const modeled=data!==spec&&el.matches('.market-footer,.indicator-method,footer.indicator-footer')
   // A generated aside contains one paragraph per citation. Joining
   // their text first loses boundaries, so no single caption can match.
   const paragraphs=!annotation&&el.matches('aside[data-component-source-info]')&&el.children.length&&
    [...el.childNodes].every(n=>n.nodeName==='P'||n.nodeType===3&&!n.textContent.trim())
   if(!modeled)for(const line of paragraphs?[...el.children].map(p=>p.textContent.trim()):[text])
    if(line&&!notes.includes(line)&&!records.some(row=>row.label===line))notes.push(line)
   if(annotation)continue
   for(const a of el.querySelectorAll('a[href]'))add({label:a.textContent,url:a.getAttribute('href')})
  }
 }
 const normalized=value=>value.replace(/\s+/gu,' ').trim()
 const captions=new Set()
 for(const record of records){
  captions.add(normalized(record.label))
  if(record.url)captions.add(normalized(record.label+' '+record.url))
 }
 return {records,notes:notes.filter(note=>!captions.has(normalized(note))),asOf:typeof data.asOf==='string'?data.asOf:typeof dataset?.asOf==='string'?dataset.asOf:'',range:typeof data.range==='string'?data.range:''}
}
export function openComponentSource(sessionId,node,mode,trigger,info=getComponentSourceInfo(node)){
 const owner=trigger?.closest?.('[data-research-node-id]')
 if(!owner||owner.dataset.researchNodeId!==node.id||!['details','files'].includes(mode))return false
 window.dispatchEvent(new CustomEvent('sherlock:component-source-open',{detail:{sessionId,nodeId:node.id,title:node.title||node.containerSpec?.title||'组件',mode,info,owner,trigger}}));return true
}
// Only mounted cards publish here. A tab opened before a refresh, or
// restored before the canvas, must follow that exact session and card.
// Reading the snapshot never starts a new query or reopens a hidden tab.
export function createMountedSources(){
 const cards=new Map(),listeners=new Map()
 return {
  publish(key,source){
   cards.set(key,source)
   listeners.get(key)?.forEach(notify=>notify(source))
   return ()=>{if(cards.get(key)===source)cards.delete(key)}
  },
  watch(key,notify){
   const set=listeners.get(key)||new Set()
   set.add(notify)
   listeners.set(key,set)
   if(cards.has(key))notify(cards.get(key))
   return ()=>{set.delete(notify);if(!set.size)listeners.delete(key)}
  }
 }
}
export const mountedComponentSources=createMountedSources()
export function ComponentSourceDetailsTab({tab,scope,coordinator}){
 const {jsx,jsxs}=react_jsx_runtime,sessionId=scope.sessionId
 const [live,setLive]=react.useState(null)
 const key=tab.id?.startsWith('component-source:'+sessionId+':')?tab.id:null
 react.useLayoutEffect(()=>key?mountedComponentSources.watch(key,setLive):undefined,[key])
 const current=live?.key===key?live:null
 const info=current?.info||tab.meta.sourceInfo||{records:[],notes:[]}
 const stamp=/^(发布（(?:北京时间|UTC)）) · (.+)$/u.exec(info.asOf||'')
 // Locations may publish separately. Keep each name alongside its
 // own clock, even when two reports use different forecast runs.
 const releases=stamp?.[2].split('；').map(s=>/^(.{1,64}) (\d{4}-\d\d-\d\d \d\d:\d\d)$/u.exec(s))
 const issued=releases?.length>1&&releases.every(Boolean)?
  jsx('div',{className:'ew-source-issues',children:releases.map(([,name,at],i)=>
   jsxs('div',{children:[
    jsx('span',{children:name+' '}),jsx('time',{children:at}),
    i<releases.length-1&&jsx('span',{hidden:true,children:'；'})
   ]},i))}):stamp?.[2]||info.asOf
 const times=[[stamp?.[1]||'数据时点',issued],['数据范围',info.range]].filter(([,v])=>v)
 if(info.forecast){
  const {start,end,zone}=info.forecast
  times.push(['预报时刻（'+zone+'）',jsxs(react.Fragment,{children:[
   jsx('time',{children:start+' 至'}),jsx('time',{children:end})
  ]})])
 }
 const [expanded,setExpanded]=react.useState(false)
 const compact=info.records.some(row=>row.url?.length>38&&row.label!==row.url)
 const address=row=>{
  if(!expanded&&compact&&row.label!==row.url){
   try{return new URL(row.url).host+' ↗'}catch{}
  }
  return row.url
 }
 const [error,setError]=react.useState('');const open=e=>{e.preventDefault();const url=e.currentTarget.href;setError('');Promise.resolve().then(()=>{if(!window.dshDesktop?.conversationBrowser?.openSource)throw Error('浏览器暂不可用');return window.dshDesktop.conversationBrowser.openSource({sessionId,url})}).catch(e=>setError(e.message||'来源网页暂时无法打开'))}
 return jsxs('section',{className:'ew-component-source-details','aria-label':'查看来源信息',children:[
  jsx('h3',{children:current?.title||tab.meta.componentTitle}),error&&jsx('p',{role:'alert',children:error}),
  times.length>0&&jsx('dl',{children:times.map(([k,v])=>jsxs(react.Fragment,{children:[jsx('dt',{children:k}),jsx('dd',{children:v})]},k))}),
  !info.records.length&&!info.notes.length&&jsx('p',{children:'此组件尚未记录来源信息。'}),
  compact&&jsxs('div',{className:'ew-source-heading',children:[
   jsx('span',{children:info.records.length+' 条来源'}),
   jsx('button',{type:'button','aria-expanded':expanded,onClick:()=>setExpanded(v=>!v),children:expanded?'收起网址':'显示完整网址'})
  ]}),
  info.records.map((row,i)=>jsxs('section',{children:[
   row.label!==row.url&&jsx('h4',{children:row.label}),
   row.url&&jsx('a',{href:row.url,title:row.url,onClick:open,children:address(row)}),
   row.text&&jsx('pre',{children:row.text})
  ]},String(i))),
  info.notes.map((text,i)=>jsx('pre',{children:text},'note:'+i))
 ]})
}
export function componentSourceReferencedFiles(snapshot,filename,parsePrompt){
 const paths=new Set(),nodes=snapshot?.chat?.nodes
 if(!nodes?.values)return []
 const add=path=>{if(typeof path==='string'&&!path.includes('\0')&&path.split(/[\\/]/).pop()===filename)paths.add(path)}
 for(const node of nodes.values()){
  if(!['user','steering'].includes(node?.kind)||node.data?.source?.kind!=='user')continue
  for(const part of Array.isArray(node.data.content)?node.data.content:[]){
   if(part.type!=='text'||typeof part.text!=='string')continue
   if(parsePrompt){for(const file of parsePrompt(part.text)?.files||[])add(file.path)}
   for(const match of part.text.matchAll(/📎\s*文件：`((?:\\`|[^`])+)`/g))add(match[1].replace(/\\`/g,'`'))
  }
 }
 return [...paths]
}
export function ComponentSourceFilesPopup({target,coordinator,onClose}){
 const {jsx,jsxs}=react_jsx_runtime,[state,setState]=react.useState({loading:true,paths:[],missing:[],error:''}),close=react.useRef(null)
 const sessionId=target.sessionId,cwd=coordinator.sessions.list.getSnapshot().byId[sessionId]?.cwd
 react.useEffect(()=>{
  const request=new AbortController(),previous=target.trigger;setState({loading:true,paths:[],missing:[],error:''});close.current?.focus()
  void (async()=>{
   const paths=new Set(),missing=[]
   for(const row of target.info.records){
    if(!row.filename&&!row.path)continue
    if(row.path){paths.add(row.path);continue}
    const references=componentSourceReferencedFiles(coordinator.sessions.binding?.(sessionId)?.session.getSnapshot(),row.filename,typeof parseResearchPrompt==='function'?parseResearchPrompt:null)
    if(references.length){for(const path of references)paths.add(path);continue}
    const response=await fetch('/sidebar/api/fs.search',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({sessionId,cwd,query:row.filename}),signal:request.signal}),payload=await response.json()
    if(!response.ok||!payload.ok)throw Error(payload.error?.message||'无法查找来源文件')
    const matches=payload.value.matches.filter(path=>path.split(/[\\/]/).pop()===row.filename)
    for(const path of matches)paths.add(path)
    if(!matches.length||payload.value.truncated)missing.push(row.filename+(payload.value.truncated?'（搜索未完整返回，请核对文件）':'（当前工作目录中未找到）'))
   }
   if(!request.signal.aborted)setState({loading:false,paths:[...paths],missing,error:''})
  })().catch(e=>{if(!request.signal.aborted)setState({loading:false,paths:[],missing:[],error:e.message})})
  return()=>{request.abort();if(previous?.isConnected)previous.focus?.({preventScroll:true})}
 },[target])
 const openFile=path=>{coordinator.service.openFile({sessionId,cwd},path);coordinator.service.setPanelState({open:true},{sessionId});onClose()}
 return react_dom.createPortal(jsx('div',{className:'odyssey-data-backdrop',onPointerDown:e=>e.stopPropagation(),onClick:e=>{e.stopPropagation();if(e.target===e.currentTarget)onClose()},children:jsxs('section',{className:'odyssey-data-settings ew-component-source-files',role:'dialog','aria-modal':true,'aria-label':'来源文件',onKeyDown:e=>{e.stopPropagation();if(e.key==='Escape')onClose();if(e.key==='Tab'){const all=[...e.currentTarget.querySelectorAll('button:not(:disabled),[tabindex="0"]')],first=all[0],last=all.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus()}}},children:[
  jsxs('header',{children:[jsx('h3',{children:'来源文件'}),jsx('button',{ref:close,type:'button',className:'odyssey-data-close','aria-label':'关闭来源文件',onClick:onClose,children:'×'})]}),
  state.loading&&jsx('p',{role:'status',children:'正在定位来源文件…'}),state.error&&jsx('p',{role:'alert',children:state.error}),
  jsx('div',{className:'ew-delivery',children:state.paths.map(path=>jsx(DeliveryFileCard,{path,sessionId,openFile,openSystemFile:coordinator.sourceWorkspaces?path=>coordinator.sourceWorkspaces.openPath(path):undefined,canOpenSystem:!!coordinator.sourceWorkspaces,localFiles:true},path))}),
  state.missing.map(text=>jsx('p',{role:'status',children:text},text))
 ]})}),document.body)
}
export function ComponentSourceHost({coordinator}){
 const [target,setTarget]=react.useState(null)
 const active=react.useSyncExternalStore(fn=>coordinator.sessions.list.subscribe?.(fn)||(()=>{}),()=>coordinator.sessions.list.getSnapshot().current)
 react.useEffect(()=>{if(target&&target.sessionId!==active)setTarget(null)},[active,target])
 react.useEffect(()=>{
  const open=event=>{
   const d=event.detail;if(!d||coordinator.sessions.list.getSnapshot().current!==d.sessionId||!d.owner?.isConnected||d.owner.dataset.researchNodeId!==d.nodeId||!d.owner.contains(d.trigger))return
   if(d.mode==='files')setTarget(d)
   else{const scope={sessionId:d.sessionId};coordinator.service.openTab({id:'component-source:'+d.sessionId+':'+d.nodeId,type:'sherlock-component-sources',title:'来源信息',meta:{sherlockPanel:'right',sourceInfo:d.info,componentTitle:d.title}},scope);coordinator.service.setPanelState({open:true},scope)}
  }
  window.addEventListener('sherlock:component-source-open',open);return()=>window.removeEventListener('sherlock:component-source-open',open)
 },[coordinator])
 return target?react_jsx_runtime.jsx(ComponentSourceFilesPopup,{target,coordinator,onClose:()=>setTarget(null)}):null
}
export const componentSourceCss=`
[data-research-node-id]:has(.odyssey-data-stamp .ew-source-actions) [data-sherlock-market-native="table"]>.terminal-native-context{display:none!important}
.odyssey-data-stamp .ew-source-actions{display:flex;align-items:center;gap:8px;flex:none}
.odyssey-data-stamp button{border:0;background:transparent;color:inherit;font:inherit;padding:0;cursor:pointer;line-height:16px;text-align:left}
.odyssey-data-stamp .ew-source-file{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:100%}
.odyssey-data-stamp .ew-source-actions button{white-space:nowrap}.odyssey-data-stamp button:hover{text-decoration:underline}
.ew-component-source-details{
 --source-rule:var(--dsw-alias-border-secondary,color-mix(in srgb,currentColor 15%,transparent));
 --source-muted:var(--dsw-alias-label-secondary,color-mix(in srgb,currentColor 74%,transparent));
 container:source-rail / inline-size;height:100%;box-sizing:border-box;overflow:auto;
 padding:16px;color:var(--dsw-alias-label-primary);font:13px/1.55 var(--odyssey-font-ui,system-ui);
 overflow-wrap:anywhere;font-variant-numeric:tabular-nums
}
.ew-component-source-details h3{font-size:15px;margin:0 0 10px;text-wrap:balance}
.ew-component-source-details time{display:block;width:fit-content;max-width:100%}
.ew-source-issues{display:grid;gap:3px 8px;grid-template-columns:auto minmax(8.5em,1fr);align-items:baseline}
.ew-source-issues>div{display:grid;grid-column:1/-1;grid-template-columns:subgrid;align-items:baseline}
.ew-source-issues time{font-variant-numeric:tabular-nums}
@container source-rail (max-width:208px){
 .ew-source-issues{grid-template-columns:minmax(0,1fr);gap:4px}
 .ew-source-issues>div{gap:0}
 .ew-source-issues time{color:var(--source-muted)}
}
.ew-source-heading{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:2px 10px;margin:8px 0 4px;font-size:12px;color:var(--source-muted)}
.ew-source-heading button{font:inherit;color:inherit;border:0;padding:4px 0;cursor:pointer;background:transparent}
.ew-source-heading button:hover,.ew-source-heading button:focus-visible{text-decoration:underline;color:var(--dsw-alias-label-primary)}
.ew-component-source-details>section,.ew-component-source-details>pre{
 margin:0;padding:11px 0;border-top:1px solid var(--source-rule)
}
.ew-component-source-details h4{font-size:13px;font-weight:560;margin:0 0 3px;text-wrap:balance}
.ew-component-source-details pre{font:inherit;white-space:pre-wrap;overflow-wrap:anywhere;color:var(--source-muted)}
.ew-component-source-details section pre{margin:6px 0 0}
.ew-component-source-details a{display:block;color:var(--dsw-alias-text-link,var(--grid-accent,#168fff));font-size:12px;overflow-wrap:anywhere;text-decoration:underline;text-underline-offset:3px;text-decoration-color:color-mix(in srgb,currentColor 48%,transparent)}
.ew-component-source-details dl{display:grid;grid-template-columns:max-content minmax(0,1fr);margin:0 0 12px;gap:5px 12px;font-size:12px}
.ew-component-source-details dt{color:var(--source-muted)}
.ew-component-source-details dd{margin:0}
@container source-rail (max-width:308px){
 .ew-component-source-details dl{grid-template-columns:minmax(0,1fr);gap:2px}
 .ew-component-source-details dd+dt{margin-top:5px}
}
.ew-component-source-files .ew-delivery-open{background:transparent;border:0;padding:0;font:inherit;color:inherit}.ew-component-source-files .ew-delivery-options{padding:3px 7px;font:400 11px/20px var(--odyssey-font-ui,system-ui);background:var(--dsw-alias-bg-base,#fff)}.ew-component-source-files .ew-delivery-menu button{display:block;width:100%;padding:7px 10px;border:0;border-radius:6px;background:transparent;color:inherit;text-align:left;font:400 13px/20px var(--odyssey-font-ui,system-ui)}
.ew-component-source-files .ew-delivery-card:hover{background:var(--dsw-alias-interactive-bg-hover,#f2f3f5)}.ew-component-source-files .ew-delivery-card .ew-delivery-open:hover{background:transparent}.ew-component-source-files .ew-delivery-card:hover .ew-delivery-options{background:transparent}
.ew-component-source-files{overflow:visible;max-width:600px}.ew-component-source-files .ew-delivery{max-height:60vh;overflow:auto}.ew-component-source-files{background:var(--dsw-alias-bg-base,#242424);color:var(--dsw-alias-label-primary,#eee)}
`
export function componentSourceDefinitions(){return 'const mountedComponentSources=('+createMountedSources.toString()+')();\n'+[componentRecordedProvenance,componentSavedSourceModel,componentLinkedDatasetProvenance,getComponentSourceInfo,openComponentSource,ComponentSourceDetailsTab,componentSourceReferencedFiles,ComponentSourceFilesPopup,ComponentSourceHost].map(fn=>fn.toString()).join('\n')}
export function patchComponentSourceHost(source){
 const marker='/* EWORK_COMPONENT_SOURCE_HOST */'
 if(source.includes(marker))return source.replace('children:[react_jsx_runtime.jsx(ComponentSourceHost,{coordinator:researchSidebar})','children:[!subagentPanel&&react_jsx_runtime.jsx(ComponentSourceHost,{coordinator:researchSidebar})')
 const exact=(a,b)=>{if(source.split(a).length!==2)throw Error('Component source host anchor missing: '+a);source=source.replace(a,b)}
 exact('attach(service, t, sessions) {','attach(service, t, sessions, sourceWorkspaces) { this.sourceWorkspaces=sourceWorkspaces;')
 exact('researchSidebar.attach(sidebarCtx.betterSidebar, t, sessions)','researchSidebar.attach(sidebarCtx.betterSidebar, t, sessions, ctx.get("workspaces"))')
 exact("const unregisterGenerated=service.registerTab(",marker+"\nconst unregisterSources=service.registerTab({id:'sherlock-component-sources',title:()=> '来源信息',hidden:true,single:false,component:props=>react_jsx_runtime.jsx(ComponentSourceDetailsTab,{...props,coordinator})});\nconst unregisterGenerated=service.registerTab(")
 exact('unregisterGenerated?.();','unregisterSources?.();unregisterGenerated?.();')
 exact('react_jsx_runtime.jsx(OdysseySubagentPortals,{snapshot:researchSidebarSnapshot,renderSlot,renderSlotChain})','react_jsx_runtime.jsxs(react.Fragment,{children:[!subagentPanel&&react_jsx_runtime.jsx(ComponentSourceHost,{coordinator:researchSidebar}),react_jsx_runtime.jsx(OdysseySubagentPortals,{snapshot:researchSidebarSnapshot,renderSlot,renderSlotChain})]})')
 return source
}
