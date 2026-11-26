import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { FactoryProjectStore } from '../src/main/app-factory-projects'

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
