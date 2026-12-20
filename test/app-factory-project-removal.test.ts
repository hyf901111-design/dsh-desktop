import { createHash, randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { expect,it } from 'vitest'
import { serializeFactoryBundle } from '../src/shared/app-factory-bundle'
import { FactoryProjectStore, registerFactoryProjects } from '../src/main/app-factory-projects'

it('deletes drafts, versions and exclusive files only for the requested project and revision',()=>{
  const root=mkdtempSync(join(tmpdir(),'factory-delete-'))
  const store=new FactoryProjectStore(root), owner='a'
  const a='factory-app-'+randomUUID(),b='factory-app-'+randomUUID()
  const exclusive=randomUUID(),shared=randomUUID()
  const folder=join(root,'assets',createHash('sha256').update(owner).digest('hex'))
  mkdirSync(folder,{recursive:true})
  const file=(id:string)=>join(folder,id+'.blob')
  for(const id of [exclusive,shared])writeFileSync(file(id),'text/plain\nexample')
  function save(id:string,assets:string[],revision:number,publish=false){
    const project={owner,id,name:'示例',description:'功能',icon:'icon',html:'<html></html>',updatedAt:Date.now(),
      board:{viewport:{x:0,y:0,zoom:1},items:assets.map(id=>({kind:'document',asset:{id}}))}}
    store.request('save',owner,id,{project,expected:revision,snapshot:publish?{publish:true,versionId:randomUUID(),createdAt:1,label:'v1'}:undefined})
  }
  try{
    save(a,[exclusive,shared],0,true)
    save(a,[],1)
    save(b,[shared],0,true)
    expect(()=>store.request('remove',owner,a,1)).toThrow(/更新/)
    expect(existsSync(file(exclusive))).toBe(true)
    store.request('remove',owner,a,2)
    expect(existsSync(file(exclusive))).toBe(false)
    expect(existsSync(file(shared))).toBe(true)
    expect(store.request('versions',owner,a)).toEqual([])
    expect(store.request('release',owner,a)).toBeUndefined()
    expect(store.request('release',owner,b)).toMatchObject({name:'示例',description:'功能',releaseNumber:1})
    expect(store.request('release','other',b)).toBeUndefined()
    expect(()=>store.request('updateData',owner,a,{scope:'draft',change:{op:'set',key:'record',value:'stale'}})).toThrow(/删除/)
    store.request('remove',owner,b,1)
    expect(existsSync(file(shared))).toBe(false)
  }finally{store.close();rmSync(root,{recursive:true,force:true})}
})

it('only asks the runtime to forget a project after the owner and revision were verified',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'factory-removed-'))
  const id='factory-app-'+randomUUID(), owner='demo'
  const handlers=new Map<string,Function>(),released:string[]=[]
  const frame={processId:1,routingId:1},contents={mainFrame:frame}
  const ipc={handle:(name:string,handler:Function)=>handlers.set(name,handler)}
  registerFactoryProjects(ipc as any,()=>({isDestroyed:()=>false,webContents:contents}),dir,()=>owner,undefined,
    async(account,project)=>{released.push(account+':'+project)})
  const call=(method:string,account:string,value:unknown)=>handlers.get('app-factory:project')!({sender:contents,senderFrame:frame},method,account,id,value)
  try{
    const project={id,owner,name:'示例',description:'功能',icon:'icon',html:'<html></html>',updatedAt:1,board:{items:[],viewport:{x:0,y:0,zoom:1}}}
    await call('save',owner,{project,expected:0})
    expect(()=>call('remove','other',1)).toThrow()
    expect(()=>call('remove',owner,0)).toThrow()
    expect(released).toEqual([])
    await call('remove',owner,1)
    expect(released).toEqual([owner+':'+id])
    expect(call('load',owner,undefined)).toBeFalsy()
  }finally{rmSync(dir,{recursive:true,force:true})}
})

it('removes only unreferenced local chat builds, with no traversal through symlinks',()=>{
  const parent=mkdtempSync(join(tmpdir(),'factory-build-remove-')), root=join(parent,'factory')
  const owner='demo',store=new FactoryProjectStore(root)
  function create(repo:string) {
    const id='factory-app-'+randomUUID(),versionId=randomUUID()
    const html=serializeFactoryBundle({repo,commit:'b'.repeat(40)})
    const project={owner,id,name:'示例',description:'应用',icon:'icon',html,updatedAt:1,board:{items:[],viewport:{x:0,y:0,zoom:1}}}
    store.request('save',owner,id,{expected:0,project,snapshot:{publish:'pending',createdAt:1,label:'草稿',versionId,
      chatSource:{sessionId:'demo-session',kind:'file',value:'index.html'}}})
    store.request('confirmRelease',owner,id,versionId)
    return id
  }
  try{
    const repo='odyssey-local/'+'d'.repeat(40), bundle=join(root,'bundles',repo,'b'.repeat(40))
    mkdirSync(bundle,{recursive:true})
    const a=create(repo),b=create(repo)
    store.request('remove',owner,a,1)
    expect(existsSync(bundle)).toBe(true)
    store.request('remove',owner,b,1)
    expect(existsSync(bundle)).toBe(false)
    const fixture=join(parent,'source'), linked='odyssey-local/'+'e'.repeat(40)
    mkdirSync(join(fixture,'b'.repeat(40)),{recursive:true})
    symlinkSync(fixture,join(root,'bundles',linked),process.platform==='win32'?'junction':'dir')
    store.request('remove',owner,create(linked),1)
    expect(existsSync(join(fixture,'b'.repeat(40)))).toBe(true)
    const remote=join(root,'bundles','other','app','b'.repeat(40))
    mkdirSync(remote,{recursive:true})
    store.request('remove',owner,create('other/app'),1)
    expect(existsSync(remote)).toBe(true)
  }finally{store.close();rmSync(parent,{recursive:true,force:true})}
})
