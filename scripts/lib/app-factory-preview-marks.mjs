import { createAnnotationDraftBinding } from './pptx-annotation-input.mjs'
import { readFactoryMarkTarget } from '../../packages/dsh-research-task-runtime/app-factory-marks.js'

export function factoryMarkLocatorKey(raw) {
  const r = typeof raw === 'string' ? JSON.parse(raw) : raw
  if (!r || typeof r.projectId !== 'string' || !r.projectId || typeof r.sessionId !== 'string' || !r.sessionId ||
      !/^[a-f0-9]{64}$/u.test(r.previewKey) || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/iu.test(r.id))
    throw Error('应用标记引用无效。')
  return JSON.stringify({projectId:r.projectId,sessionId:r.sessionId,previewKey:r.previewKey,id:r.id})
}

export function factoryMarkLabel(target) {
  const el = target.elements[0]
  const name = el?.text.trim() || el?.selector || el?.tag || (target.kind === 'rect' ? '框选区域' : '位置')
  return name.replace(/\s+/gu,' ').slice(0,48)
}

export function factoryMarkReferenceCodec(runtime) {
  return {trigger:'@', name:'app-factory-mark', order:10008, candidates:async()=>[], onPick:()=>undefined,
    codec:{
      clipboardText:raw => runtime()?.clipboardText(raw) ?? '应用标记',
      serialize:async raw => {
        const marks = runtime()
        if (!marks) throw Error('请在原应用会话中发送标记。')
        return marks.serialize(raw)
      }
    }}
}

export function factoryMarkMessageParts(text) {
  if (typeof text !== 'string') return null
  let cursor = 0
  const parts = []
  for (const hit of text.matchAll(/〔应用标记 #(\d+) ("(?:[^"\\\n]|\\.)*")〕/gu)) {
    let label
    try {label=JSON.parse(hit[2])} catch {continue}
    if (hit.index > cursor) parts.push({text:text.slice(cursor,hit.index)})
    parts.push({ordinal:Number(hit[1]),label})
    cursor = hit.index + hit[0].length
  }
  if (!parts.length) return null
  if (cursor < text.length) parts.push({text:text.slice(cursor)})
  return parts
}

export function renderFactoryMarkPin(react, ordinal, src) {
  return react.createElement('span',{className:'pptxa-reference-pin','data-app-factory-mark-pin':'','aria-hidden':true},
    react.createElement('img',{src,width:18,height:18,alt:'',draggable:false}),
    react.createElement('span',{className:'pptxa-reference-number'},ordinal ?? '·'))
}

/** The preview owns the gesture. The native project shell owns the reference and its editable comment. */
export function installFactoryPreviewMarkReferences({win,doc,sessions,getInput}) {
  const records = new Map(), bindings = new Map(), frozen = new Map()
  const source = 'app-factory-mark'
  const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/iu
  const scopeKey = r => JSON.stringify([r.projectId,r.sessionId,r.previewKey])
  let activePreview, composing
  const active = scope => typeof scope?.sessionId === 'string' && !!scope.sessionId && doc.body.dataset.workspaceSurface === 'app-factory' && !doc.body.dataset.appFactoryAppId &&
    doc.body.dataset.appFactoryProject === scope.projectId && doc.body.dataset.appFactoryChatSession === scope.sessionId &&
    sessions.list.getSnapshot().current === scope.sessionId
  const inputFor = id => [...doc.querySelectorAll('#odyssey-right-workspace-panel textarea[data-odyssey-file-reference-session]')]
    .find(el => el.dataset.odysseyFileReferenceSession === id && !el.disabled && !el.readOnly && !el.closest('[hidden],[aria-hidden="true"]'))
  const locate = raw => {
    const ref = JSON.parse(factoryMarkLocatorKey(raw))
    const record = records.get(scopeKey(ref))
    return {record,mark:record?.marks.find(mark => mark.id === ref.id),ref}
  }
  const keyFor = (record,id) => factoryMarkLocatorKey({...record.scope,id})
  const write = detail => doc.dispatchEvent(new win.CustomEvent('sherlock:app-factory-preview-marks',{detail}))
  function publish(record, extra = {}) {
    if (!record || activePreview !== scopeKey(record.scope) || !active(record.scope)) return
    const shell = getInput(record.scope.sessionId)
    const refs = new Set(shell?.snapshot.occurrences.filter(o=>o.source===source).map(o=>o.ref))
    write({...record.scope,marks:record.marks.map((mark,index)=>({...mark,ordinal:index+1,referenced:refs.has(keyFor(record,mark.id))})),...extra})
  }
  const refFor = (record,mark) => {
    const label = factoryMarkLabel(mark.target), ordinal = record.marks.indexOf(mark)+1
    return {source,ref:keyFor(record,mark.id),label,clipboardText:'应用标记 '+ordinal+' · '+label}
  }
  // The host database is account-scoped and lives outside the rotating Harness origin.
  // Load lazily and serialize local mutations so rapid comments and undo keep their order.
  function persist(record,action) {
    const database=win.dshDesktop?.appFactoryPreviewMarkStorage
    if (!database) return
    if (action) {
      const last=record.pending.at(-1)
      if (last && last!==record.writing && last.op==='comment' && action.op==='comment' && last.id===action.id)
        record.pending[record.pending.length-1]=action
      else record.pending.push(action)
    }
    if (record.saving || record.loaded && !record.pending.length) return
    const key=scopeKey(record.scope), {projectId,sessionId,previewKey}=record.scope
    const run=command=>database(projectId,{sessionId,previewKey,...command})
    record.saving=true
    void (async()=>{
      if(!record.loaded) {
        const saved=await run({op:'read'})
        if(records.get(key)!==record)return
        const localIds=new Set(record.marks.map(mark=>mark.id))
        for(const {mark} of record.removed)localIds.add(mark.id)
        const restored=saved.filter(mark=>!localIds.has(mark.id))
        record.marks.unshift(...restored)
        record.loaded=true
        if(restored.length && active(record.scope)){
          const shell=getInput(sessionId)
          if(shell&&!shell.disposed)renumber(record,shell)
          publish(record)
        }
      }
      while(records.get(key)===record && record.pending.length) {
        record.writing=record.pending[0]
        await run(record.writing)
        record.pending.shift()
      }
    })().catch(error=>publish(record,{error:'应用标记未能同步至本机：'+error.message}))
      .finally(()=>{record.saving=false;record.writing=undefined})
  }
  function updateStoredComment(record,mark,comment) {
    if (mark.comment===comment)return
    mark.comment=comment
    persist(record,{op:'comment',id:mark.id,comment})
  }
  function bindingFor(shell,id) {
    let binding = bindings.get(shell)
    if (binding) return binding
    binding = createAnnotationDraftBinding(shell,{
      source, locatorKey:factoryMarkLocatorKey, inline:true,
      isComposing:()=>composing === inputFor(id) && !!composing,
      onReferenceState:()=>publish(records.get(activePreview)),
      onComments:changes=>{
        for (const change of changes) {
          const {record,mark} = locate(change.key)
          if (mark) updateStoredComment(record,mark,change.comment)
        }
        publish(records.get(activePreview))
      }
    })
    bindings.set(shell,binding)
    return binding
  }
  function markReference(record,mark,shell,input,binding) {
    const before = shell.snapshot, ref = refFor(record,mark)
    if (before.occurrences.some(o=>o.source===source && o.ref===ref.ref)) return
    if (before.occurrences.filter(o=>o.source===source).length >= 24) throw Error('一条消息最多引用 24 处应用标记。')
    const hint = input && input.value.length === before.draft.length ? input.selectionEnd : null
    const id = binding.insert(ref,mark.comment,hint ?? before.draft.length)
    const after = shell.snapshot, range = binding.ranges().find(r=>r.occurrenceId===id)
    if (!range || !input) return
    win.requestAnimationFrame(()=>{
      if (active(record.scope) && input.isConnected && shell.snapshot.draftRev === after.draftRev && input.value.length === after.draft.length)
        input.setSelectionRange(range.blockEnd,range.blockEnd)
    })
  }
  function renumber(record,shell) {
    for (const mark of record.marks) {
      const ref = refFor(record,mark)
      for (const occurrence of shell.snapshot.occurrences) {
        if (occurrence.source === source && occurrence.ref === ref.ref && occurrence.clipboardText !== ref.clipboardText)
          shell.updateReferenceOccurrence(occurrence.occurrenceId,ref)
      }
    }
  }
  function receive(event) {
    const value = event.detail
    if (!value || !/^[a-f0-9]{64}$/u.test(value.previewKey)) return
    const {projectId,sessionId,previewKey} = value, scope = {projectId,sessionId,previewKey}, key = scopeKey(scope)
    if (value.op === 'close') {if (activePreview===key) activePreview=undefined;return}
    if (!active(scope)) return
    let record = records.get(key)
    try {
      if (value.op === 'read') {
        if (!record) {record={scope,marks:[],removed:[],pending:[],loaded:false,saving:false};records.set(key,record)}
        activePreview=key
        persist(record)
        publish(record)
        return
      }
      if (!record || activePreview !== key) return
      const shell = getInput(sessionId), input = inputFor(sessionId)
      if (!shell || shell.disposed || shell.snapshot.phase !== 'plain' || shell.snapshot.researchContextPreparing)
        throw Error('当前项目输入框尚未就绪。')
      if (composing && composing === input) throw Error('请先完成输入法编辑。')
      const binding = bindingFor(shell,sessionId)
      const index = record.marks.findIndex(m=>m.id===value.id), mark=record.marks[index]
      if (value.op === 'add') {
        if (!uuid.test(value.id) || mark) return
        doc.dispatchEvent(new win.CustomEvent('sherlock:app-factory-show-chat'))
        const added={id:value.id,target:readFactoryMarkTarget(value.target),comment:''}
        record.marks.push(added)
        try {markReference(record,added,shell,input,binding)}
        catch (error) {record.marks.pop();throw error}
        persist(record,{op:'add',id:added.id,target:added.target})
      } else if (value.op === 'undo') {
        const previous = record.removed.at(-1)
        if (!previous) return
        record.marks.splice(Math.min(previous.index,record.marks.length),0,previous.mark)
        try {if (previous.referenced) markReference(record,previous.mark,shell,input,binding)}
        catch (error) {record.marks.splice(record.marks.indexOf(previous.mark),1);throw error}
        record.removed.pop()
        persist(record,{op:'restore',id:previous.mark.id})
        renumber(record,shell)
        publish(record,{revealId:previous.mark.id})
        return
      } else if (!mark) return
      else if (value.op === 'comment') {
        if (typeof value.comment !== 'string' || value.comment.length>16000 || value.comment.includes('\0')) throw Error('标记备注过长或无效。')
        binding.update(keyFor(record,mark.id),value.comment)
        updateStoredComment(record,mark,value.comment)
      } else if (value.op === 'reference') markReference(record,mark,shell,input,binding)
      else if (value.op === 'remove') {
        const referenced=binding.remove(keyFor(record,mark.id))
        record.removed.push({mark,index,referenced})
        record.marks.splice(index,1)
        persist(record,{op:'remove',id:mark.id})
        renumber(record,shell)
      }
      publish(record)
    } catch(error) {publish(record,{error:error.message})}
  }
  function capture(event) {
    const record=records.get(activePreview)
    if (!record || !active(record.scope)) return
    const id=record.scope.sessionId, input=event.target
    if (input!==inputFor(id)) return
    const binding=bindings.get(getInput(id))
    binding?.setSelection({start:input.selectionStart,end:input.selectionEnd})
    if (event.type==='compositionstart') composing=input
  }
  function compositionEnd() {
    composing=undefined
    for(const binding of bindings.values()) binding.flush()
  }
  function reset() {
    activePreview=composing=undefined
    records.clear();frozen.clear()
    for (const binding of bindings.values()) binding.dispose()
    bindings.clear()
  }
  doc.addEventListener('sherlock:app-factory-preview-mark',receive)
  doc.addEventListener('sherlock:knowledge-identity-changed',reset)
  doc.addEventListener('beforeinput',capture,true)
  doc.addEventListener('compositionstart',capture,true)
  doc.addEventListener('compositionend',compositionEnd,true)
  return {
    info(raw) {try{const {record,mark}=locate(raw);return mark?{ordinal:record.marks.indexOf(mark)+1}:undefined}catch{return undefined}},
    clipboardText(raw) {const {record,mark}=locate(raw);return mark?refFor(record,mark).clipboardText:'应用标记'},
    reveal(raw) {const {record,mark}=locate(raw);if(mark)publish(record,{revealId:mark.id})},
    removeReference(shell,id) {
      const binding=bindings.get(shell), range=binding?.ranges().find(r=>r.occurrenceId===id)
      if (range && binding.remove(range.key)) return range.blockStart
    },
    serialize(raw) {
      const {record,mark}=locate(raw)
      if (!mark || !active(record.scope)) throw Error('请在标记所属的应用项目和会话中发送。')
      const shell=getInput(record.scope.sessionId), binding=bindings.get(shell)
      const range=binding?.ranges().find(r=>r.key===raw)
      const token=win.crypto.randomUUID()
      frozen.set(token,{scope:record.scope,mark:structuredClone({...mark,ordinal:record.marks.indexOf(mark)+1,comment:range?.comment??''})})
      if(frozen.size>512)frozen.delete(frozen.keys().next().value)
      return '〔odyssey-app-mark:'+token+'〕'
    },
    bind(content,sessionId) {
      const marks=new Map()
      let scope
      const parts=content.map(part=>{
        if(part.type!=='text' || !part.text.includes('〔odyssey-app-mark:'))return part
        const text=part.text.replace(/〔odyssey-app-mark:([a-f0-9-]{36})〕/gu,(_,token)=>{
          const entry=frozen.get(token)
          if(!entry || !active(entry.scope) || entry.scope.sessionId!==sessionId || scope && scopeKey(scope)!==scopeKey(entry.scope))
            throw Error('应用标记或会话已变化，请重新引用。')
          scope=entry.scope
          marks.set(entry.mark.id,entry.mark)
          return '〔应用标记 #'+entry.mark.ordinal+' '+JSON.stringify(factoryMarkLabel(entry.mark.target))+'〕'
        })
        return {...part,text}
      })
      return {parts,submission:scope&&{...scope,marks:[...marks.values()]}}
    },
    submitted(submission){if(submission)publish(records.get(scopeKey(submission)),{submittedIds:submission.marks.map(m=>m.id)})},
    dispose(){
      doc.removeEventListener('sherlock:app-factory-preview-mark',receive)
      doc.removeEventListener('sherlock:knowledge-identity-changed',reset)
      doc.removeEventListener('beforeinput',capture,true)
      doc.removeEventListener('compositionstart',capture,true)
      doc.removeEventListener('compositionend',compositionEnd,true)
      reset()
    }
  }
}
