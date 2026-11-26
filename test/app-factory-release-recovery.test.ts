import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { FactoryProjectStore } from '../src/main/app-factory-projects'
import { serializeFactoryBundle } from '../src/shared/app-factory-bundle'

it('counts only cataloged releases and recovers an interrupted acknowledgement after restart', () => {
  const dir = mkdtempSync(join(tmpdir(), 'factory-release-'))
  const owner = 'author', id = 'factory-app-' + randomUUID()
  const project = {owner,id,name:'草稿名称',description:'草稿说明',icon:'草稿图标',html:'<p>版本内容</p>',
    updatedAt:10,board:{items:[],viewport:{x:0,y:0,zoom:1}}}
  const details = {name:'应用名称',description:'应用说明',icon:'应用图标'}
  let store = new FactoryProjectStore(dir)
  const write = (expected:number, versionId:string) => store.request('save',owner,id,{project,expected,
    snapshot:{versionId, label:'发布 · 应用名称',createdAt:10,publish:'pending',details}})
  const failed = randomUUID(), first = randomUUID(), second = randomUUID()
  try {
    write(0, failed)
    expect(store.request('release', owner, id)).toBeUndefined()
    expect(store.request('versions', owner, id)).toEqual([])
    expect(store.request('list', owner)).toMatchObject([{id,hasRelease:false}])
    store.request('discardRelease', owner, id, failed)
    expect(store.request('version', owner, id, failed)).toBeUndefined()
    write(1, first)
    store.close()
    store = new FactoryProjectStore(dir)
    // The catalog was committed before the process stopped. Its release pointer
    // is supplied by the renderer on the first project read after restart.
    expect(store.request('release',owner,id,first,first)).toMatchObject({...details,versionId:first,releaseNumber:1})
    store.request('confirmRelease',owner,id,first)
    store.request('discardRelease',owner,id,first)
    write(2, second)
    expect(store.request('versions',owner,id)).toMatchObject([{versionId:first,releaseNumber:1}])
    expect(store.request('version',owner,id,second,second)).toMatchObject({...details,html:project.html,releaseNumber:2})
    expect(store.request('versions',owner,id)).toMatchObject([{versionId:second,releaseNumber:2},{versionId:first,releaseNumber:1}])
    expect(store.request('load',owner,id)).toMatchObject({name:project.name,description:project.description,icon:project.icon})
  } finally { store.close(); rmSync(dir,{recursive:true,force:true}) }
})

it('opens only the bundle saved to this draft or a confirmed release of this app',()=>{
  const dir=mkdtempSync(join(tmpdir(),'factory-bundle-project-'))
  const store=new FactoryProjectStore(dir)
  const owner='author',projectId='factory-app-'+randomUUID(),versionId=randomUUID()
  const ref={repo:'example/folio',commit:'a'.repeat(40),entry:'index.html'}
  const request={owner,projectId,ref,scope:'draft' as const,nonce:'nonce',theme:'light' as const}
  const project={id:projectId,owner,name:'作品集',icon:'cube',description:'',html:serializeFactoryBundle(ref),updatedAt:10,board:{items:[],viewport:{x:0,y:0,zoom:1}}}
  try{
    expect(store.allowsBundle(request)).toBe(false)
    store.request('save',owner,projectId,{project,expected:0,snapshot:{versionId,label:'发布作品集',createdAt:10,publish:'pending',details:project}})
    expect(store.allowsBundle(request)).toBe(true)
    expect(store.allowsBundle({...request,owner:'another-account'})).toBe(false)
    expect(store.allowsBundle({...request,projectId:'factory-app-'+randomUUID()})).toBe(false)
    expect(store.allowsBundle({...request,scope:'published'})).toBe(false)
    store.request('confirmRelease',owner,projectId,versionId)
    store.request('save',owner,projectId,{expected:1,project:{...project,html:'<main>草稿</main>'}})
    expect(store.allowsBundle(request)).toBe(false)
    expect(store.allowsBundle({...request,scope:'published'})).toBe(true)
    expect(store.allowsBundle({...request,scope:'published',ref:{...ref,commit:'b'.repeat(40)}})).toBe(false)
  }finally{store.close();rmSync(dir,{recursive:true,force:true})}
})
