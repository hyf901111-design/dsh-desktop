import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, vi } from 'vitest'
import { installPresentation } from '../src/main/presentation/service'
import { blankDeck, PresentationStore } from '../src/main/presentation/store'
import { ClientCapabilityService } from '../src/main/state/client-capability-service'

vi.mock('electron', () => ({ dialog: {}, nativeImage: {
  createFromBuffer: () => ({ isEmpty: () => false, getSize: () => ({ width: 320, height: 240 }) })
} }))

it.each(['named', 'blank'])('reads the first image immediately after insertion into a %s Athena presentation', async mode => {
  const directory = mkdtempSync(join(tmpdir(), 'athena-presentation-inspect-'))
  const store = new PresentationStore(directory)
  const key = { owner: 'reviewer', sessionId: 'review' }
  try {
    const options = { owner: () => key.owner, canRead: () => true, scheduled: () => false, canvasAvailable: () => false,
      canvas: vi.fn(), window: vi.fn(), send: vi.fn(), presentation: undefined as ReturnType<typeof installPresentation> | undefined }
    const service = new ClientCapabilityService(options)
    const presentation = installPresentation({ store, canWrite: () => true, getWindow: () => undefined,
      ipcMain: { handle: vi.fn() } as any, visible: () => service.currentVisibleContext('document') })
    options.presentation = presentation
    service.bind({ sessionId: key.sessionId, mode: 'presentation', active: true })
    const { generation } = service.currentVisibleContext('document')!
    const view = { app: 'presentation' as const, sessionId: key.sessionId, generation }
    const authority = { id: 'athena-test', owner: key.owner, text: '新建验收演示，将原图插入演示首页并读取。' }
    const signal = new AbortController().signal
    if (mode === 'named') {
      presentation.createAthenaPresentation(key.sessionId, generation, key.owner, '验收演示', signal)
      expect(store.activeTitle(key)).toBe('验收演示')
      expect(() => presentation.createAthenaPresentation(key.sessionId, generation, key.owner, '重复新建', signal)).toThrow('已有文稿')
    }
    await service.athenaWorkspace(view, { operation: 'catalog' }, authority, signal)
    const receipt = presentation.insertAthenaImage(key.sessionId, generation, key.owner, { mime: 'image/png', bytes: Uint8Array.of(1) }, 1, signal)
    service.refreshAthenaPresentation(view, authority, receipt.data.documentId)
    const result = await service.athenaWorkspace(view, { operation: 'execute', capability: 'presentation.inspect', requestId: 'read-after-insert',
      arguments: { startPage: 1 } }, authority, signal)
    expect(result).toMatchObject({ status: 'succeeded', data: { title: mode === 'named' ? '验收演示' : '未命名演示文稿',
      revision: receipt.data.revision, currentSlide: { elements: [expect.objectContaining({ id: receipt.data.elementId, type: 'image' })] } } })
    expect(store.read(key).deck?.slides[0]?.elements[0]?.id).toBe(receipt.data.elementId)
    store.save(key, receipt.data.revision, blankDeck('用户后来切换的文稿'), true)
    const switched = await service.athenaWorkspace(view, { operation: 'execute', capability: 'presentation.inspect', requestId: 'read-after-switch',
      arguments: { startPage: 1 } }, authority, signal)
    expect(switched).toMatchObject({ status: 'failed', message: '演示文稿已切换，请重新读取。' })
  } finally {
    store.close()
    rmSync(directory, { force: true, recursive: true })
  }
})

it('inspects only admitted notes, elements and marked chart values from their real slides', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'odyssey-reference-inspect-'))
  const store = new PresentationStore(directory)
  try {
    const key = { owner: 'reviewer', sessionId: 'review' }
    const deck = blankDeck('美国财政部每日国债收益率')
    const first = deck.slides[0]!
    first.remark = '<p>2024-12-27｜4.62%。2024-12-30｜4.55%。补充：2 年期 4.24%，30 年期 4.77%。</p>'
    const box = { left: 20, top: 20, width: 100, height: 40 }
    first.elements.push({ ...box, id: 'observed', type: 'text', content: '<p>10 年期国债收益率</p>' })
    const chart = { ...box, id: 'yield', type: 'chart', chartType: 'line',
      data: { labels: ['2024-12-27','2024-12-30','2024-12-31'], legends: ['10 年期'], series: [[4.62,4.55,4.58]] } }
    deck.slides.push({ id:'historical', remark:'<p>2024-12-31｜4.58%。</p>',elements:[chart],
      marks:[{id:'closing',ordinal:1,kind:'point',region:{x:1,y:1,width:1,height:1},nodeIds:['yield'],comment:'年末读数',
        chartPoints:[{elementId:'yield',seriesIndex:0,pointIndex:2,label:'2024-12-31'}]}] })
    store.save(key,0,deck,true)
    const handlers=new Map(),frame={processId:1,routingId:2}
    const window={isDestroyed:()=>false,webContents:{mainFrame:frame,send:vi.fn()}}
    const host=installPresentation({store,canWrite:()=>true,getWindow:()=>window as any,
      ipcMain:{handle:(name:string,handler:any)=>handlers.set(name,handler)} as any,
      visible:()=>({mode:'presentation',sessionId:key.sessionId,ownerAccountId:key.owner,generation:'g'})})
    const prompt='只读选中范围'
    const makeRef=(kind:string,slideId:string,label:string,props:object)=>({documentId:deck.id,kind,slideId,label,...props})
    const refs=[makeRef('notes',first.id,'4.62%',{start:11,quote:'4.62%'}),makeRef('element',first.id,'10 年期国债收益率',{id:'observed'}),
      makeRef('mark','historical','标注 1',{id:'closing'})]
    const admit=(instruction:string,references:unknown[],useSlide:boolean)=>handlers.get('presentation:request')(
      {sender:window.webContents,senderFrame:frame},'admit',
      {sessionId:key.sessionId,documentId:deck.id,slideId:first.id,prompt:instruction,references,useSlide})
    await admit(prompt,refs,false)
    await admit('默认页',[],true)
    await admit('关闭当前页',[],false)
    store.setPosition(key,deck.id,'historical')
    expect(host.referenceSettings(key,prompt)).toMatchObject({referenceScope:'selection'})
    const evidence=host.referenceSettings(key,'默认页',undefined,true)
    expect(evidence).toMatchObject({referenceScope:'slide',snapshot:{slideId:first.id,notes:expect.stringContaining('2 年期 4.24%，30 年期 4.77%'),elements:expect.arrayContaining([expect.objectContaining({text:'10 年期国债收益率'})])}})
    expect(JSON.stringify(evidence)).not.toContain('4.58')
    for(const instruction of ['关闭当前页',prompt,'未受理的提示'])expect(host.referenceSettings(key,instruction,undefined,true)).not.toHaveProperty('snapshot')
    const inspect=(instruction:string,args:any)=>host.handlers(key,()=>true,instruction).inspectPresentation(args,{} as any)
    const result:any=await inspect(prompt,{scope:'reference'})
    expect(result.data.references).toMatchObject([{quote:'4.62%'},{element:{text:'10 年期国债收益率'}},
      {slideId:'historical',comment:'年末读数',targets:[{points:[{label:'2024-12-31',value:4.58}]}]}])
    expect(JSON.stringify(result.data)).not.toContain('4.55')
    expect(Object.keys(result.data).sort()).toEqual(['references','revision'])
    expect((await inspect('默认页',{}) as any).data.currentSlide.id).toBe(first.id)
    expect((await inspect('关闭当前页',{}) as any).data.currentSlide).toBeUndefined()
    await expect(inspect('关闭当前页',{scope:'reference'})).rejects.toThrow('已受理')

    const inline = '只改引文'
    const range = { start: 5, quote: '国债' }
    await expect(admit(inline,[makeRef('element',first.id,'国债',{id:'observed', ...range, start: 0})],false)).rejects.toThrow('文本选区')
    await admit(inline,[makeRef('element',first.id,'国债',{id:'observed', ...range})],false)
    const selected = await inspect(inline,{scope:'reference'}) as any
    expect(selected.data.references[0]).toMatchObject({ ...range, element:{ id:'observed', text:'国债' } })
    expect(JSON.stringify(selected.data)).not.toContain('收益率')
    const apply = host.handlers(key,()=>true,inline).applyPresentation
    const operation = { op:'text', slideId:first.id, elementId:'observed', text:'美债' }
    await expect(apply({ revision:1, operations:[{ ...operation, quote:'收益率', start:7 }] },{} as any)).rejects.toThrow('文本选区')
    await apply({ revision:1, operations:[operation] },{} as any)
    expect(store.inspect(key,first.id).currentSlide?.elements[0]?.text).toBe('10 年期美债收益率')
    await expect(inspect(inline,{scope:'reference'})).rejects.toThrow('文本选区')
  } finally {
    store.close()
    rmSync(directory,{force:true,recursive:true})
  }
})

it('opens a generated PPTX only in the same empty workspace revision and view', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'odyssey-empty-presentation-'))
  const store = new PresentationStore(directory)
  try {
    const key = {owner:'owner', sessionId:'session'}
    const handlers = new Map(), frame = {processId:1,routingId:2}
    const window = {isDestroyed:()=>false,webContents:{mainFrame:frame,send:vi.fn()}}
    let generation = 'first'
    const host = installPresentation({store, canWrite:()=>true, getWindow:()=>window as any,
      ipcMain:{handle:(name:string,handler:any)=>handlers.set(name,handler)} as any,
      workspaceRoot:async()=>directory, visible:()=>({mode:'presentation',sessionId:key.sessionId,ownerAccountId:key.owner,generation})})
    const prompt='制作季度汇报'
    await handlers.get('presentation:request')({sender:window.webContents,senderFrame:frame},'admit',
      {sessionId:key.sessionId,documentId:null,generation,prompt,references:[]})
    expect(host.referenceSettings(key,prompt,undefined,true)).toEqual({mode:'presentation',referenceScope:'empty',revision:0})
    generation='reopened'
    expect(host.referenceSettings(key,prompt)).toEqual({})
    await expect(host.handlers(key,()=>true,prompt).openPresentation!({revision:0,path:'final.pptx'},{} as any)).rejects.toThrow('页签')
    generation='first'
    store.save(key,0,blankDeck('用户另行打开的文稿'),true)
    expect(host.referenceSettings(key,prompt)).toEqual({})
    await expect(host.handlers(key,()=>true,prompt).openPresentation!({revision:0,path:'final.pptx'},{} as any)).rejects.toThrow('切换')
    expect(window.webContents.send).not.toHaveBeenCalled()
  } finally { store.close(); rmSync(directory,{recursive:true,force:true}) }
})

it('saves one editable draft from selected PPTX pages and authored text and preserves the earlier deck on failures', async () => {
 const directory = mkdtempSync(join(tmpdir(), 'odyssey-compose-deck-'))
 try {
  const key={owner:'alice',sessionId:'document'}
  const store=new PresentationStore(directory)
  const earlier=blankDeck('原有文稿')
  store.save(key,0,earlier,true)
  const parsed=blankDeck('知识库原稿')
  const shape={id:'editable',type:'text',left:40,top:60,width:600,height:90,content:'<p>可编辑的研发里程碑</p>'}
  parsed.slides.push({id:'source-page-2',elements:[shape],remark:'<p>原备注</p>'})
  const handlers=new Map(),frame={processId:1,routingId:2}
  const window={isDestroyed:()=>false,webContents:{mainFrame:frame,send:vi.fn((channel,claim)=>{
   if(channel==='presentation:parse-source')queueMicrotask(()=>handlers.get('presentation:request')(
    {sender:window.webContents,senderFrame:frame},'parse-source-result',{...claim,deck:parsed}))
  })}}
  const filename='知识库原稿.pptx'
  const fixture=join(process.cwd(),'packages/dsh-research-task-runtime/assets/home-presentation/company-research-briefing.pptx')
  const source=vi.fn(async(id:string)=>{
   if(id==='source-deck')return {document:{name:filename,size:1},source:fixture}
   if(id==='source-note')return {document:{name:'周报.md',size:1},source:Buffer.from('周报')}
   throw Error('不可访问的文件')
  })
  const host=installPresentation({store,canWrite:()=>true,getWindow:()=>window as any,knowledgeSource:source,
   ipcMain:{handle:(name:string,handler:any)=>handlers.set(name,handler)} as any,
   visible:()=>({mode:'presentation',sessionId:key.sessionId,ownerAccountId:key.owner,generation:'g'})})
  const compose=host.handlers(key,()=>true,'把材料做成演示').composePresentation!
  const signal=new AbortController().signal
  const original={revision:1,title:'研发工作总结'}
  await expect(compose({...original,pages:[{kind:'reuse',sourceId:'source-deck',page:9}]},{} as any,signal)).rejects.toThrow('没有第 9 页')
  await expect(compose({...original,pages:[{kind:'text',title:'总结',text:'内容',sourceIds:['other-account']}]},{} as any,signal)).rejects.toThrow('不可访问')
  expect(store.read(key).deck?.id).toBe(earlier.id)
  const result=await compose({...original,pages:[
   {kind:'text',title:'年度研发',text:'成果与下一步',sourceIds:['source-note']},
   {kind:'reuse',sourceId:'source-deck',page:2},
   {kind:'reuse',sourceId:'source-deck',page:2}
  ]},{} as any,signal)
  expect(result).toMatchObject({status:'succeeded',data:{pages:3,reusedPages:2,saved:true,revision:2}})
  const active=store.read(key).deck!
  expect(active.title).toBe(original.title)
  expect(active.slides[0]?.remark).toContain('周报.md')
  expect(active.slides[1]?.remark).toContain('原备注')
  expect(active.slides[1]?.remark).toContain('知识库原稿.pptx · 第 2 页')
  expect(active.slides[1]?.elements).toEqual([shape])
  expect(active.slides[1]?.id).not.toBe(active.slides[2]?.id)
  expect(store.position(key)).toBe(active.slides[0]?.id)
  expect(store.recent(key).map(doc=>doc.title)).toEqual([original.title,earlier.title])
  expect(window.webContents.send.mock.calls.filter(([name])=>name==='presentation:parse-source')).toHaveLength(2)
 } finally {rmSync(directory,{recursive:true,force:true})}
})
