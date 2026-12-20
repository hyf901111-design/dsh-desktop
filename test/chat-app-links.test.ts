import {randomUUID} from 'node:crypto'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {it,expect} from 'vitest'
import {FactoryProjectStore} from '../src/main/app-factory-projects'

function workspace() {
  const dir=mkdtempSync(join(tmpdir(),'chat-app-links-'))
  let store=new FactoryProjectStore(dir)
  const sessionId='session-'+randomUUID(), owner='mine'
  const request=(method:string,id?:string,value?:unknown,release?:string)=>store.request(method,owner,id,value,release)
  function stage(id:string,expected:number,value:string,html:string) {
    const versionId=randomUUID(), details={name:'番茄钟',description:'计时',icon:'icon'}
    const project={owner,id,...details,html,updatedAt:100+expected,board:{items:[],viewport:{x:0,y:0,zoom:1}}}
    request('save',id,{project,expected,snapshot:{versionId,label:'发布',createdAt:100+expected,publish:'pending',details,
      chatSource:{sessionId,kind:'file',value}}})
    return versionId
  }
  return {sessionId,request,stage,links:()=>request('chatLinks',sessionId),
    other:()=>store.request('chatLinks','someone-else',sessionId),
    restart(){store.close();store=new FactoryProjectStore(dir)},
    dispose(){store.close();rmSync(dir,{recursive:true,force:true})}}
}
it('only binds a confirmed release and never turns a normal chat into an app editor session',()=>{
  const w=workspace(), id='factory-app-'+randomUUID(), other='factory-app-'+randomUUID()
  try {
    const first=w.stage(id,0,'timer.html','<p>v1</p>')
    expect(w.request('load',id)).toBeUndefined()
    expect(w.links()).toEqual([])
    expect(()=>w.stage(id,0,'timer.html','competing')).toThrow(/发布/)
    w.restart()
    expect(w.request('release',id,first,first)).toMatchObject({releaseNumber:1})
    expect(w.request('load',id)).toMatchObject({html:'<p>v1</p>',revision:1})
    expect(w.links()).toMatchObject([{id,source:{kind:'file',value:'timer.html'}}])
    expect(w.other()).toEqual([])
    expect(w.request('chatLinks','session-another')).toEqual([])
    expect(w.request('conversationLocation',w.sessionId)).toBeUndefined()
    const different=w.stage(other,0,'calculator.html','<p>calculator</p>')
    w.request('confirmRelease',other,different)
    expect(w.links()).toMatchObject([{id:other},{id}])
    w.request('remove',other,1)
    expect(w.links()).toHaveLength(1)
  } finally {w.dispose()}
})
it('leaves the old draft and running data untouched until commit, preserves prior versions and rejects stale edits',()=>{
  const w=workspace(), id='factory-app-'+randomUUID()
  try {
    const first=w.stage(id,0,'timer.html','<p>v1</p>')
    w.request('confirmRelease',id,first)
    w.request('updateData',id,{scope:'published',change:{op:'set',key:'count',value:'13'}})
    const cancelled=w.stage(id,1,'timer-preview.html','<p>draft</p>')
    expect(w.request('load',id)).toMatchObject({html:'<p>v1</p>',revision:1})
    w.request('discardRelease',id,cancelled)
    expect(w.links()).toMatchObject([{id,source:{value:'timer.html'}}])
    const second=w.stage(id,1,'timer-new.html','<p>v2</p>')
    w.request('confirmRelease',id,second)
    w.request('confirmRelease',id,second)
    w.restart()
    expect(w.links()).toMatchObject([{id,source:{value:'timer-new.html'}}])
    expect(w.request('load',id)).toMatchObject({html:'<p>v2</p>',revision:2})
    expect(w.request('versions',id)).toMatchObject([{releaseNumber:2},{releaseNumber:1}])
    expect(w.request('version',id,first)).toMatchObject({html:'<p>v1</p>'})
    expect(w.request('readData',id,{scope:'published'})).toEqual({count:'13'})
    expect(()=>w.stage(id,1,'timer.html','<p>old</p>')).toThrow(/更新/)
    const draft=w.request('load',id) as Record<string,unknown>
    w.request('save',id,{project:{...draft,html:'separate draft'},expected:2})
    const third=w.stage(id,3,'timer-new.html','<p>v3</p>')
    w.request('confirmRelease',id,third)
    expect(w.request('load',id)).toMatchObject({html:'separate draft',revision:3})
    expect(w.request('version',id,third)).toMatchObject({html:'<p>v3</p>',releaseNumber:3})
  } finally {w.dispose()}
})
