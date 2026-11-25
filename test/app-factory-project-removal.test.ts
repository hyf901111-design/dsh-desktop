import { createHash, randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { expect,it } from 'vitest'
import { FactoryProjectStore } from '../src/main/app-factory-projects'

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
