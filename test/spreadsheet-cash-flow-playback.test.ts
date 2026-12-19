// @vitest-environment happy-dom
import {expect,it,vi} from 'vitest'
import {mountCashFlowGuide} from '../src/preload/spreadsheet/cash-flow-guide'
import {mountOfficeKnowledgeDrop} from '../src/preload/knowledge/office-drop'
import {KNOWLEDGE_FILE_DRAG_TYPE} from '../src/shared/knowledge-drag'
import type {HomeGuidePointerAction} from '../src/preload/home-guide-pointer'

it.each([true,false])('maintains the right chat and can import with the knowledge tab initially open: %s',async(hasLibrary)=>{
 const controller=new AbortController()
 const toggle=document.createElement('button')
 toggle.dataset.odysseyPanelEntry='right'
 toggle.setAttribute('aria-expanded','true')
 const toggleRight=vi.fn(()=>toggle.setAttribute('aria-expanded',String(toggle.getAttribute('aria-expanded')!=='true')))
 toggle.onclick=toggleRight
 const form=document.createElement('section')
 form.style.cssText='display:contents;overflow:hidden'
 form.getBoundingClientRect=()=>new DOMRect()
 const control=(copy:string,action?:()=>void)=>{
  const button=document.createElement('button')
  button.textContent=copy
  if(action)button.addEventListener('click',action)
  button.getBoundingClientRect=()=>new DOMRect(20,20,100,30)
  form.append(button)
  return button
 }
 let imported=false,menu=false,shown=false,generated=false,moreOpen=false,themesOpen=false,themed=false
 const fileId='12345678-aaaa-4444-aaaa-123456789abc'
 const panel=document.createElement('section')
 panel.id='odyssey-right-workspace-panel'
 panel.getAnimations=()=>[]
 panel.innerHTML=`<div role="tab" data-odyssey-panel-tab-id="sherlock-research-conversation" aria-selected="true">对话</div>
 <div role="tab" data-odyssey-panel-tab-id="sherlock-knowledge-library" aria-selected="false">知识库</div>
 <div data-knowledge-panel-host data-knowledge-panel-session="test-session" hidden>
   <div class="knowledge-panel-rows" data-ready="true"><div draggable="true" data-knowledge-file-id="${fileId}">三家公司季度财报.xlsx</div></div>
 </div>`
 const [chatTab,libraryTab]=panel.querySelectorAll<HTMLElement>('[role=tab]')
 const library=panel.querySelector<HTMLElement>('[data-knowledge-panel-host]')!
 const file=panel.querySelector<HTMLElement>('[draggable=true]')!
 const dropTarget=document.createElement('section')
 dropTarget.innerHTML='<div class="ew-sheet-empty"><h1>把分析，放进表格。</h1></div>'
 const dropHeading=dropTarget.querySelector('h1')!
 const positioned = [chatTab!, libraryTab!, file, dropHeading]
 positioned.forEach((element,index)=>{
  element.getBoundingClientRect=()=>new DOMRect(150+index*40,100,25,25)
  element.checkVisibility=()=>!element.closest('[hidden]')
 })
 const hit=vi.spyOn(document,'elementFromPoint').mockImplementation((x,y)=>positioned.find(element=>{
  const box=element.getBoundingClientRect()
  return x>=box.left&&x<box.right&&y>=box.top&&y<box.bottom
 })??null)
 library.checkVisibility=()=>!library.hidden
 chatTab!.onclick=()=>{chatTab!.setAttribute('aria-selected','true');library.hidden=true}
 libraryTab!.onclick=()=>{chatTab!.setAttribute('aria-selected','false');library.hidden=false}
 const openLibrary=vi.fn(()=>{panel.prepend(libraryTab!);libraryTab!.click()})
 if(!hasLibrary)libraryTab!.remove()
 document.addEventListener('sherlock:knowledge-library-open-tab',openLibrary)
 const nativeDragEvent=window.DragEvent
 class TestDragEvent extends MouseEvent {
  readonly dataTransfer: DataTransfer | null
  constructor(type:string, init:DragEventInit={}) {super(type,init);this.dataTransfer=init.dataTransfer??null}
 }
 window.DragEvent=TestDragEvent as typeof DragEvent
 file.addEventListener('dragstart',event=>event.dataTransfer?.setData(KNOWLEDGE_FILE_DRAG_TYPE,JSON.stringify({id:fileId,label:file.textContent})))
 const importWorkbook=vi.fn(()=>{imported=true})
 const release=mountOfficeKnowledgeDrop(dropTarget,'test-session',importWorkbook,()=>!imported)
 const insert=control('插入',()=>{menu=true})
 const smart=control('智能组件',()=>{if(menu)shown=true})
 const input=document.createElement('textarea')
 input.getBoundingClientRect=()=>new DOMRect(20,60,180,75)
 const submit=control('生成组件')
 const more=control('组件更多操作',()=>{if(generated)moreOpen=true})
 const theme=control('模式切换',()=>{if(moreOpen)themesOpen=true})
 const enterprise=control('易方达模式',()=>{if(themesOpen)themed=true})
 form.append(input)
 document.body.append(toggle,form,panel,dropTarget)
 const view={
  cashFlowGuideDropTarget:()=>imported?undefined:dropTarget,
  get cashFlowGuideImported(){return imported},
  cashFlowGuideInsertButton:()=>insert,
  cashFlowGuideSmartButton:()=>menu?smart:undefined,
  cashFlowGuideComponentForm:()=>shown?{input,submit}:undefined,
  dragCashFlowGuideRange:vi.fn(async()=>{}),
  insertCashFlowGuideComponent:vi.fn(async(wait:()=>Promise<void>)=>{await wait();generated=true;return undefined}),
  cashFlowGuideThemeControl:(action:string)=>action==='more'&&generated?more:action==='theme'&&moreOpen?theme:action==='theme-enterprise'&&themesOpen?enterprise:undefined,
  get cashFlowGuideEnterpriseThemeSaved(){return themed},
  closeCashFlowGuideControls:vi.fn()
 }
 const point=vi.fn(async(action:HomeGuidePointerAction)=>{
  if(action.action==='drag'){
   expect(action.canvasPoints?.from()).toEqual({x:242.5,y:112.5})
   expect(action.canvasPoints?.to()).toEqual({x:282.5,y:112.5})
   const mask=dropTarget.querySelector<HTMLElement>('[data-knowledge-drop-mask]')!
   expect(mask.hidden).toBe(true)
   action.onFrame?.({phase:'pressed',x:242.5,y:112.5})
   expect(mask.hidden).toBe(true)
   action.onFrame?.({phase:'dragging',x:242.5,y:112.5})
   expect(mask.hidden).toBe(true)
   action.onFrame?.({phase:'dragging',x:282.5,y:112.5})
   expect(mask.hidden).toBe(false)
   expect(mask.textContent).toBe('松开以导入工作簿')
   expect(imported).toBe(false)
   action.onFrame?.({phase:'released',x:282.5,y:112.5})
   expect(imported).toBe(true)
  }
  action.onClick?.()
 })
 const wait=vi.fn(async(_ms:number)=>{})
 const adapter=mountCashFlowGuide(document,{
  signal:controller.signal,runId:'test-run',sessionId:'test-session',cwd:'/tmp/demo',fresh:true,
  wait,waitUntilPlaying:async()=>{},onStatus:()=>{},point
 },{cashFlowGuideView:()=>view} as unknown as Parameters<typeof mountCashFlowGuide>[2],async()=>({fileId}))
 try{
  await adapter.runStep('empty')
  expect(imported).toBe(false)
  await adapter.runStep('import-file')
  expect(imported).toBe(true)
  expect(dropTarget.querySelector('[data-knowledge-drop-mask][hidden]')).toBeTruthy()
  expect(importWorkbook).toHaveBeenCalledExactlyOnceWith({id:fileId,label:'三家公司季度财报.xlsx'},true)
  expect(chatTab!.getAttribute('aria-selected')).toBe('true')
  expect(openLibrary).toHaveBeenCalledTimes(hasLibrary?0:1)
  expect(point.mock.calls.find(([action])=>action.action==='drag')?.[0]).toMatchObject({target:dropTarget,fromTarget:file})
  await adapter.runStep('select-component')
  await adapter.runStep('open-component')
  expect(shown).toBe(true)
  expect(input.value).toBe('')
  await adapter.runStep('component')
  await adapter.runStep('component-theme')
  expect(toggleRight).not.toHaveBeenCalled()
  expect(themed).toBe(true)
  expect(input.value).toContain('现金流拆解台')
  expect(view.insertCashFlowGuideComponent).toHaveBeenCalledOnce()
  expect(wait).toHaveBeenCalledWith(1500,expect.any(AbortSignal))
  expect(point.mock.calls.map(([action])=>action.target)).toEqual([...(hasLibrary?[libraryTab]:[]),dropTarget,chatTab,insert,smart,input,submit,more,theme,enterprise])
  expect(point.mock.lastCall?.[0]).toMatchObject({target:enterprise,action:'click',hover:'none',onClick:expect.any(Function)})
 }finally{
  adapter.dispose()
  release()
  hit.mockRestore()
  document.removeEventListener('sherlock:knowledge-library-open-tab',openLibrary)
  window.DragEvent=nativeDragEvent
  toggle.remove()
  form.remove()
  panel.remove()
  dropTarget.remove()
 }
})

it('types after a real range chip while its native display marker changes',async()=>{
 const controller=new AbortController()
 const toggle=document.createElement('button')
 toggle.dataset.odysseyPanelEntry='right'
 toggle.setAttribute('aria-expanded','false')
 toggle.getBoundingClientRect=()=>new DOMRect(20,20,100,30)
 toggle.onclick=()=>toggle.setAttribute('aria-expanded','true')
 const panel=document.createElement('section')
 panel.className='t8lSSG_panel'
 panel.innerHTML='<div class="uV2eYG_root"><div class="uV2eYG_grow"><textarea data-odyssey-file-reference-session="test-session"></textarea><button class="uV2eYG_primary">发送</button></div></div>'
 const input=panel.querySelector('textarea')!
 const send=panel.querySelector('button')!
 for(const control of [input,send])control.getBoundingClientRect=()=>new DOMRect(20,20,220,60)
 Object.assign(input.style,{padding:'12px 16px',fontSize:'16px',lineHeight:'24px'})
 const preview=document.createElement('span')
 preview.dataset.referenceSource='spreadsheet-range'
 preview.dataset.provisional='true'
 preview.getBoundingClientRect=()=>new DOMRect(36,32,110,24)
 input.parentElement!.append(preview)
 input.addEventListener('input',()=>{input.value='\uE002'+input.value.slice(1)})
 const submit=vi.fn(()=>input.value)
 send.addEventListener('click',submit)
 document.body.append(toggle,panel)
 const view={
  cashFlowGuideDropTarget:()=>toggle,
  referenceCashFlowGuideRange:()=>{
   expect(document.activeElement).toBe(input)
   preview.remove()
   const chip=document.createElement('span')
   chip.dataset.referenceSource='spreadsheet-range'
   chip.textContent='季度分析!A1:C5'
   chip.getBoundingClientRect=preview.getBoundingClientRect
   input.parentElement!.append(chip)
   input.value='\uE001 '
  },
  closeCashFlowGuideControls:vi.fn()
 }
 const fetch=vi.spyOn(window,'fetch').mockImplementation(async()=>new Response(JSON.stringify({ok:true})))
 const point=vi.fn(async(action:HomeGuidePointerAction)=>{
  if(action.target===input){
   expect(action.targetPoint?.()).toMatchObject({x:expect.closeTo(150.8),y:44})
   expect(input.value).toBe('')
   expect(preview.isConnected).toBe(true)
  }
  action.onClick?.()
 })
 const adapter=mountCashFlowGuide(document,{
  signal:controller.signal,runId:'test-run',sessionId:'test-session',cwd:'/tmp/demo',fresh:true,
  wait:async()=>{},waitUntilPlaying:async()=>{},onStatus:()=>{},point
 },{cashFlowGuideView:()=>view} as unknown as Parameters<typeof mountCashFlowGuide>[2],async()=>({fileId:''}))
 try{
  await adapter.runStep('empty')
  await adapter.runStep('ask-trend')
  expect(submit.mock.results[0]?.value).toBe('\uE002 给选区画两条同比趋势线，指出利润与经营现金流背离最明显的一季。')
 }finally{
  adapter.dispose()
  fetch.mockRestore()
  toggle.remove()
  panel.remove()
 }
})
