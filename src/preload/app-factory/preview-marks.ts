import {attachPptxAnnotationViewer} from '../../../scripts/lib/pptx-annotation-viewer.mjs'
import annotationStyle from '../pptx-annotations.css?raw'
import closeIcon from '../pptx-annotation-icons/close16.svg?inline'
import pointIcon from '../pptx-annotation-icons/point14-normal.svg?inline'
import rectIcon from '../pptx-annotation-icons/rect14-selected.svg?inline'
import pinSmall from '../pptx-annotation-icons/pin20-selected.svg?inline'
import pinNormal from '../pptx-annotation-icons/pin28-normal.svg?inline'
import pinSelected from '../pptx-annotation-icons/pin28-selected.svg?inline'
import markNormal from '../pptx-annotation-icons/mark16-normal.svg?inline'
import markSelected from '../pptx-annotation-icons/mark16-selected.svg?inline'
import {factoryPreviewMarkEvent,factoryPreviewMarksEvent, type FactoryPreviewMark, type FactoryPreviewMarkAction, type FactoryPreviewMarkRequest,
  type FactoryPreviewMarkRegion, type FactoryPreviewMarkSnapshot, type FactoryPreviewMarkTarget} from '../../shared/app-factory-preview-marks'
import type {FactoryPreviewMarkInspector} from './preview-mark-inspector'

const assets={'close16':closeIcon,'point14-normal':pointIcon,'rect14-selected':rectIcon,'pin20-selected':pinSmall,
  'pin28-normal':pinNormal,'pin28-selected':pinSelected}
const style=annotationStyle.replaceAll('.sherlock-ppt-editor','.af-author-preview')

export function factoryMarkButton(doc:Document) {
  const button=doc.createElement('button'),icon=doc.createElement('img'),caption=doc.createElement('span')
  button.type='button';button.className='af-mark-button';button.title='标注应用预览';button.setAttribute('aria-label',button.title)
  button.setAttribute('aria-pressed','false');button.disabled=true;button.hidden=true
  icon.alt='';icon.width=16;icon.height=16;icon.src=markNormal;caption.textContent='标注'
  button.append(icon,caption)
  return button
}

export function mountFactoryPreviewMarks(stage:HTMLElement,button:HTMLButtonElement,inspector:FactoryPreviewMarkInspector,
  scope:{projectId:string; previewKey:string; current():boolean; showPreview():void; report(message:string):void}) {
  const doc=stage.ownerDocument,win=doc.defaultView!,pane=stage.parentElement!
  const page=doc.createElement('div');page.className='af-preview-mark-page';page.hidden=true;stage.append(page)
  const stop=new win.AbortController(),listen={signal:stop.signal}
  let layer:ReturnType<typeof attachPptxAnnotationViewer>|undefined,unwatch:(()=>void)|undefined,disposed=false,visible=false
  let sessionId=doc.body.dataset.appFactoryChatSession,marks:FactoryPreviewMark[]=[],selectedId:string|null=null,revealSeq=0
  let pendingAdd:string|undefined,problem='',snapshotRevision=0,viewRevision=0,projectionRevision=0,projecting=false
  let positions=new Map<string,FactoryPreviewMarkRegion>(),changed:(()=>void)|undefined
  const isCurrent=()=>!disposed && scope.current() && sessionId===doc.body.dataset.appFactoryChatSession
  function emit(command:FactoryPreviewMarkAction) {
    doc.dispatchEvent(new win.CustomEvent<FactoryPreviewMarkRequest>(factoryPreviewMarkEvent,{detail:{...command,sessionId,projectId:scope.projectId,previewKey:scope.previewKey}}))
  }
  function edit(command:FactoryPreviewMarkAction) {
    if(!isCurrent() || !visible || !sessionId)throw Error('请等待当前应用对话就绪后再标注。')
    if(!snapshotRevision)emit({op:'read'})
    const before=snapshotRevision
    problem='';emit(command)
    if(problem)throw Error(problem)
    if(command.op!=='undo' && before===snapshotRevision)throw Error('当前项目输入框尚未就绪。')
  }
  function syncPositions() {
    projectionRevision++
    if(!layer || projecting || !marks.length)return
    projecting=true
    const version=projectionRevision,viewer=layer,session=sessionId
    void inspector.positions(marks.map(({id,target})=>({id,target}))).then(result=>{
      if(layer===viewer && sessionId===session && isCurrent()){positions=result;changed?.()}
    }).catch(()=>{}).finally(()=>{
      projecting=false
      if(layer && version!==projectionRevision)syncPositions()
    })
  }
  function select(id:string) {
    const mark=marks.find(m=>m.id===id)
    if(!mark)return
    selectedId=id;revealSeq++
    inspector.reveal(mark.target);changed?.()
  }
  const handle={
    getSnapshot:()=>({basis:{documentId:scope.projectId,fileVersion:scope.previewKey},scene:{slides:[{index:0,part:'preview'}]},
      marks:marks.map(mark=>({...mark,kind:mark.target.kind,region:positions.get(mark.id)??mark.target.region,
        slideIndex:0,slidePart:positions.has(mark.id)?'preview':'offscreen',fileVersion:scope.previewKey})),selectedId,revealSeq,error:problem}),
    subscribe(listener:()=>void){changed=listener;return ()=>{changed=undefined}},
    async add(location:{kind:FactoryPreviewMarkTarget['kind'];region:FactoryPreviewMarkRegion}) {
      const version=viewRevision,session=sessionId
      const target=await inspector.locate(location.kind,location.region)
      if(!isCurrent() || !layer || session!==sessionId || version!==viewRevision)return
      const id=win.crypto.randomUUID();pendingAdd=id;positions.set(id,target.region)
      edit({op:'add',id,target})
    },
    select,updateComment:(id:string,comment:string)=>edit({op:'comment',id,comment}),
    remove:(id:string)=>edit({op:'remove',id}),readd:(id:string)=>edit({op:'reference',id}),undo:()=>edit({op:'undo'})
  }
  function close() {
    viewRevision++;projectionRevision++;pendingAdd=undefined
    layer?.destroy();layer=undefined;unwatch?.();unwatch=undefined;page.hidden=true
    stage.querySelector<HTMLElement>('.af-preview-frame')!.inert=false
    button.setAttribute('aria-pressed','false');button.querySelector('img')!.src=markNormal
    selectedId=null;revealSeq++
  }
  function open() {
    if(layer || !visible || !isCurrent())return
    page.hidden=false;stage.querySelector<HTMLElement>('.af-preview-frame')!.inert=true
    button.setAttribute('aria-pressed','true');button.querySelector('img')!.src=markSelected
    layer=attachPptxAnnotationViewer(stage,{uiRoot:pane,handle,assets,style,viewerKey:'factory-preview-'+win.crypto.randomUUID(),
      isCurrent:()=>isCurrent()&&visible,singlePage:page,slideElements:()=>({wrapper:page,content:page}),
      markLabel:(m:FactoryPreviewMark)=>{
        const label=m.target.elements.find(e=>e.text)?.text || (m.target.elements[0]?.tag==='canvas'?'画布':m.target.kind==='rect'?'框选区域':'点选位置')
        return positions.has(m.id)?label:m.target.path+' · '+label
      },
      onState:({error}:{error:string})=>{if(error)scope.report(error)}
    })
    unwatch=inspector.watch(reason=>{
      if(reason==='document'){positions.clear();layer?.closeBubble()}
      if(reason!=='content'){viewRevision++;layer?.geometryChanged()}
      syncPositions()
    })
    syncPositions();emit({op:'read'})
  }
  button.disabled=false
  button.addEventListener('click',()=>{
    if(layer)close()
    else {doc.dispatchEvent(new win.CustomEvent('sherlock:app-factory-show-chat'));open()}
  },listen)
  page.addEventListener('wheel',event=>{
    if(!layer || !isCurrent() || event.ctrlKey || event.metaKey)return
    const box=page.getBoundingClientRect(),unit=event.deltaMode===1?16:event.deltaMode===2?box.height:1
    if(!box.width || !box.height)return
    event.preventDefault();viewRevision++;layer.geometryChanged()
    inspector.scroll((event.clientX-box.left)/box.width,(event.clientY-box.top)/box.height,event.deltaX*unit,event.deltaY*unit)
  },{...listen,passive:false})
  function apply(event:Event) {
    const result=(event as CustomEvent<FactoryPreviewMarkSnapshot>).detail
    if(!isCurrent() || !result || result.projectId!==scope.projectId || result.previewKey!==scope.previewKey || result.sessionId!==sessionId || !Array.isArray(result.marks))return
    snapshotRevision++
    const previous=marks;marks=result.marks;problem=result.error||''
    if(problem)scope.report(problem)
    if(result.revealId && marks.some(m=>m.id===result.revealId)) {
      if(!visible)scope.showPreview()
      open();select(result.revealId)
    } else if(pendingAdd && marks.some(m=>m.id===pendingAdd)) {
      selectedId=pendingAdd;pendingAdd=undefined;revealSeq++
    }
    if(selectedId && !marks.some(m=>m.id===selectedId)){selectedId=null;revealSeq++}
    if(result.submittedIds?.length)layer?.dismissSubmitted(result.submittedIds)
    if(marks.length!==previous.length || marks.some((m,i)=>m.id!==previous[i]?.id))syncPositions()
    changed?.()
  }
  doc.addEventListener(factoryPreviewMarksEvent,apply,listen)
  doc.addEventListener('sherlock:app-factory-session-change',()=>{
    const next=doc.body.dataset.appFactoryChatSession
    if(next===sessionId)return
    const wasOpen=!!layer
    close();sessionId=next;marks=[];positions.clear();problem='';snapshotRevision=0
    if(wasOpen)open();else emit({op:'read'})
  },listen)
  emit({op:'read'})
  return {dismissComment:()=>layer?.closeBubble(),show(value:boolean){visible=value;button.hidden=!value;if(!value&&layer)close()},dispose(){
    disposed=true;stop.abort();close();emit({op:'close'});page.remove()
  }}
}
