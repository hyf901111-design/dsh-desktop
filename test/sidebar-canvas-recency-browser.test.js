import {createRequire} from 'node:module'
import {afterEach,expect,it,vi} from 'vitest'
import {financialClientFixture} from './helpers/financial-widget-client-fixture.js'

const require=createRequire(import.meta.url)
const text=id=>({id,kind:'pasted-text',messageId:id,title:id,excerpt:'研究正文',x:260,y:160,width:480,height:280,sizeMode:'manual'})
const geometry=(w,id)=>{const {x,y,width,height}=w.getSnapshot().artifacts.find(n=>n.id===id);return {x,y,width,height}}
let f
afterEach(async()=>{await f?.dispose();f=null})

it('窗口宽度改变和响应式整理仅更改呈现，用户从工具栏整理并完成后才更新最近时间',async()=>{
 f=await financialClientFixture({}, {sourceTransform:require('../scripts/lib/sidebar-session-recency.mjs').patchCanvasSessionActivity})
 const w=f.workspace, clock=()=>JSON.parse(f.win.localStorage.getItem('sherlock.sidebar.content-activity.v1')??'{}')['financial-test']
 const saved=vi.spyOn(w,'saveWorkbenchResponsiveLayout')
 await f.act(()=>{
  w.setArtifacts([text('a'),text('b')])
  w.applyWorkbenchCells([{id:'a',x:0,y:0,w:20,h:16},{id:'b',x:0,y:100,w:20,h:16}],true)
 })
 const previous=clock()
 expect(previous).toBeGreaterThan(0)
 await f.event('click', f.document.querySelector('[data-workbench-arrange-toggle]'))
 await f.event('click', f.document.querySelector('[data-arrange-mode="auto"]'))
 await f.act(async()=>{await vi.waitFor(()=>expect(saved).toHaveBeenCalled(),{timeout:2500})})
 expect(clock()).toBe(previous)
 const first=geometry(w,'a')
 saved.mockClear()
 await f.act(()=>w.setCanvasSize({width:1600,height:700,availableWidth:1600}))
 await f.act(async()=>{await vi.waitFor(()=>expect(saved).toHaveBeenCalled(),{timeout:2500})})
 expect(geometry(w,'a')).not.toEqual(first)
 await f.act(()=>{w.setViewport({y:-40});w.updateSelection(['b'],'replace');w.persist()})
 expect(clock()).toBe(previous)
 const beforeManual=w.getWorkbenchCells(), manualPersist=vi.spyOn(w,'persist')
 await f.event('click',f.document.querySelector('[data-workbench-arrange-toggle]'))
 await f.event('click',f.document.querySelector('[data-arrange-mode="one"]'))
 await f.act(async()=>{await vi.waitFor(()=>expect(manualPersist).toHaveBeenCalled(),{timeout:2500})})

 expect(w.getWorkbenchCells()).not.toEqual(beforeManual)
 expect(clock()).toBeGreaterThan(previous)
 const afterManual=clock()
 await f.act(()=>w.persist());expect(clock()).toBe(afterManual)
 let nav
 await f.act(()=>{nav=w.createBoardTabs()})
 expect(clock()).toBeGreaterThan(afterManual)
 const afterTabs=clock()
 await f.act(()=>{w.selectBoardTab(nav.containerSpec.tabs[1].id); w.persist()})
 expect(clock()).toBe(afterTabs)
 await f.act(()=>expect(w.removeBoardTabs()).toBe(true))
 expect(clock()).toBeGreaterThan(afterTabs)
})
