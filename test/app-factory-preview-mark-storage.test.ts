import {createHash,randomUUID} from 'node:crypto'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {expect,it} from 'vitest'
import {Window} from 'happy-dom'
import {createRequire} from 'node:module'
const {installFactoryPreviewMarkReferences}=createRequire(import.meta.url)('../scripts/lib/app-factory-preview-marks.mjs')
import {FactoryProjectStore} from '../src/main/app-factory-projects'

it('restores only marks belonging to the saved user, project, conversation and exact preview version after restart',async()=>{
  const root=mkdtempSync(join(tmpdir(),'factory-preview-notes-'))
  const projectId='factory-app-'+randomUUID(),sessionId='session-'+randomUUID(),otherSession='session-'+randomUUID()
  const html='<button>发送</button>',previewKey=createHash('sha256').update(html).digest('hex')
  const owner='test-owner',id=randomUUID(),later=randomUUID()
  const target={kind:'point',region:{x:0.5,y:0.2},viewport:{width:820,height:640,scrollX:0,scrollY:60},path:'app.html',elements:[{tag:'button',selector:'#send',text:'发送'}]}
  let store=new FactoryProjectStore(root)
  const mark=(action:Record<string,unknown>,scope={owner,projectId,sessionId,previewKey})=>
    store.request('previewMarks',scope.owner,scope.projectId,{sessionId:scope.sessionId,previewKey:scope.previewKey,...action})
  try {
    store.request('save',owner,projectId,{project:{owner,id:projectId,name:'测试',description:'',icon:'icon',html,updatedAt:1,board:{items:[],viewport:{x:0,y:0,zoom:1}}},expected:0})
    for(const session of [sessionId,otherSession])store.request('bindConversation',owner,projectId,session)
    mark({op:'add',id,target});mark({op:'comment',id,comment:'保留原交互'})
    mark({op:'add',id:later,target});mark({op:'remove',id})
    expect(mark({op:'read'})).toEqual([{id:later,target,comment:''}])
    mark({op:'restore',id})
    store.close()
    store=new FactoryProjectStore(root)
    expect(mark({op:'read'})).toEqual([{id,target,comment:'保留原交互'},{id:later,target,comment:''}])
    const scope={owner,projectId,sessionId,previewKey}

    const win=new Window(),doc=win.document,seen:Array<{sessionId:string;marks:Array<{id:string;comment:string;referenced:boolean}>}>=[]
    const state={current:sessionId},shell={snapshot:{occurrences:[]}}
    Object.assign(doc.body.dataset,{workspaceSurface:'app-factory',appFactoryProject:projectId,appFactoryChatSession:sessionId})
    Object.assign(win,{dshDesktop:{appFactoryPreviewMarkStorage:async(project:string,query:unknown)=>store.request('previewMarks',owner,project,query)}})
    const ui=installFactoryPreviewMarkReferences({win,doc,sessions:{list:{getSnapshot:()=>state}},getInput:()=>shell})
    const readPins=()=>doc.dispatchEvent(new win.CustomEvent('sherlock:app-factory-preview-mark',{detail:{projectId,sessionId:state.current,previewKey,op:'read'}}))
    doc.addEventListener('sherlock:app-factory-preview-marks',e=>seen.push((e as unknown as CustomEvent).detail))
    try {
      readPins()
      await expect.poll(()=>seen.at(-1)?.marks.map(m=>[m.id,m.comment,m.referenced])).toEqual([[id,'保留原交互',false],[later,'',false]])
      doc.body.dataset.appFactoryChatSession=state.current=otherSession
      readPins()
      await expect.poll(()=>seen.at(-1)).toMatchObject({sessionId:otherSession,marks:[]})
    }finally{ui.dispose();await win.happyDOM.abort()}
    expect(mark({op:'read'},{...scope,previewKey:'b'.repeat(64)})).toEqual([])
    expect(mark({op:'read'},{...scope,sessionId:otherSession})).toEqual([])
    expect(()=>mark({op:'read'},{...scope,owner:'other'})).toThrow(/不属于/)
    expect(()=>mark({op:'comment',id,comment:'异常编辑'},{...scope,projectId:'factory-app-'+randomUUID()})).toThrow(/不属于/)
    expect(()=>mark({op:'add',id:randomUUID(),target:{...target,region:{x:4,y:.2}}})).toThrow(/位置/)
    store.request('remove',owner,projectId,1)
    expect(()=>mark({op:'read'})).toThrow(/删除/)
  } finally{store.close();rmSync(root,{recursive:true,force:true})}
})
