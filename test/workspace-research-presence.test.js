import { expect,it,vi } from 'vitest'
import {runInNewContext} from 'node:vm'
import {mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {ResearchCanvasStorage} from '../src/main/state/research-canvas-storage'
import {patchWorkspaceResearchPresence} from '../scripts/lib/workspace-research-presence.mjs'

const vendor=readFileSync('node_modules/@deepseek-ai/dsh-client-ui-workspace/lib/client.js','utf8')
const source=patchWorkspaceResearchPresence(vendor)
const key=(part,id)=>'sherlock.research.'+(part==='marker'?'session-engaged':'canvas.'+part)+'.v1:'+id
function workspace(storage,legacy) {
  const localStorage={getItem:key=>legacy.get(key)??null}
  const window={dshDesktop:{researchCanvasStorage:storage},localStorage,Event:class{},dispatchEvent(){},addEventListener(){}}
  let api
  window.__ModuleLoader__={load:plugin=>{api=plugin.factory(()=>({indexSubagentDescendants:()=>new Map()}))}}
  const exports='exports.apply = apply;'
  runInNewContext(source.replace(exports,'Object.assign(exports,{deriveFlat,deriveGroups,switcherWorkspaceGroups,researchSessionState,withWorkspaceResearchPresence});'+exports),
    {window,localStorage,document:{documentElement:{dataset:{}},querySelector:()=>({})}})
  return api
}
it('keeps published research row titles and visibility equal to scalar reads, without returning stored board contents to the renderer',()=>{
  const dir=mkdtempSync(join(tmpdir(),'sidebar-projections-')),store=new ResearchCanvasStorage(dir),legacy=new Map()
  try {
    const ids=Array.from({length:530},(_,i)=>'session-'+i)
    for(const [i,id] of ids.entries()) {
      const put=(part,value,old=false)=>old?legacy.set(key(part,id),value):store.setItem(key(part,id),value)
      if(i%7===0)put('marker','1')
      if(i%7===1){put('marker','0');put('marker','1',true);put('files','[]');put('files','[{"id":"stale","name":"wrong"}]',true)}
      if(i%7===2)put('files',JSON.stringify([{id:'',name:'invalid'},{id:'f',name:'  ##  First    file\nignored'}]))
      if(i%7===3){put('files','broken json');put('artifacts',JSON.stringify([{id:'n',kind:'assistant-note',title:'fallback',excerpt:'\n### '+ '🙂'.repeat(90)}]),true)}
      if(i%7===4){put('artifacts',JSON.stringify([{id:'a',title:'host artifact'}]));put('files',JSON.stringify([{id:'f',name:'legacy file first'}]),true)}
      if(i%7===5){put('files',JSON.stringify([{id:'f',name:'',title:'valid but empty chosen name'}]));put('artifacts',JSON.stringify([{id:'a',title:'must not replace empty title'}]))}
    }
    const rows=ids.map((id,i)=>[id,{id,displayTitle:'Chat '+id,blank:i!==0,origin:i===1?'subagent':undefined,updatedAt:100+i,title:i%11===0?'Saved '+i:undefined}])
    const list={ids,byId:Object.fromEntries(rows),current:ids[6],phase:'ready'}
    const workspaceState={items:[{workspaceId:'work',sessionIds:ids,title:'Work'}],archivedSessionIds:[ids[2]]}
    const scalar=vi.fn(k=>store.getItem(k)),batches=vi.fn(batch=>batch.map(id=>store.sidebarProjection(id)))
    const original=workspace({getItem:k=>store.getItem(k)},legacy),fast=workspace({getItem:scalar,sidebarProjections:batches},legacy)
    const compare=operation=>{
      batches.mockClear();scalar.mockClear()
      expect(operation(fast)).toEqual(operation(original))
      expect(batches.mock.calls.map(([ids])=>ids.length)).toEqual([256,256,15])
      expect(scalar).not.toHaveBeenCalled()
    }
    compare(ui=>ui.deriveFlat(list,workspaceState.archivedSessionIds))
    compare(ui=>ui.deriveGroups(list,workspaceState.items,workspaceState.archivedSessionIds,{expandedGroups:['work']}))
    compare(ui=>ui.switcherWorkspaceGroups(list,workspaceState,false))
    compare(ui=>ui.withWorkspaceResearchPresence(list,workspaceState.archivedSessionIds,()=>ids.slice(3,30).map(id=>[ui.researchSessionState(id,true),ui.researchSessionState(id,false)])))
    const changed=ids[9]
    store.setItem(key('files',changed),'[{"id":"f","name":"Saved immediately"}]')
    expect(fast.deriveFlat(list,[]).find(row=>row.id===changed)?.title).toBe('Saved immediately')
    store.removeItem(key('files',changed))
    expect(fast.deriveFlat(list,[]).find(row=>row.id===changed)).toBeUndefined()
    legacy.set(key('files',changed),'[{"id":"f","name":"Older window edit"}]')
    expect(fast.deriveFlat(list,[]).find(row=>row.id===changed)?.title).toBe('Older window edit')
    batches.mockImplementation(()=>null)
    expect(fast.deriveFlat(list,[])).toEqual(original.deriveFlat(list,[]))
    expect(scalar).toHaveBeenCalled()
    expect(patchWorkspaceResearchPresence(source)).toBe(source)
  } finally {rmSync(dir,{recursive:true,force:true})}
})

it('skips the native sidebar title migration when the host owns it, retaining browser-only renames',async()=>{
  const runtime=readFileSync('node_modules/@deepseek-ai/dsh-client-runtime/lib/client.js','utf8')
  const read=runtime.indexOf('const research = researchSessionState(id);')
  const start=runtime.lastIndexOf('const reconcile = () => {',read),end=runtime.indexOf('const unsubscribe = this.list.subscribe(reconcile);',read)
  expect(start).toBeGreaterThan(0);expect(end).toBeGreaterThan(read)
  const ids=['one','two'],byId=Object.fromEntries(ids.map(id=>[id,{id,blank:true}]))
  const rename=vi.fn(async()=>({ok:true})),researchSessionState=vi.fn(id=>({engaged:true,title:id}))
  const window={dshDesktop:{researchBoards:{}}}
  const make=runInNewContext('(function(){const pending=new Set(),persisted=new Set();let disposed=false;'+runtime.slice(start,end)+';return reconcile})',{window,researchSessionState})
  const reconcile=make.call({list:{getSnapshot:()=>({ids,byId})},manager:{get:()=>({rename})}})
  reconcile()
  expect(researchSessionState).not.toHaveBeenCalled()
  delete window.dshDesktop.researchBoards
  reconcile()
  await Promise.resolve()
  expect(rename.mock.calls.map(([title])=>title)).toEqual(ids)
})
