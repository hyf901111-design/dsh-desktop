import {expect,it,vi} from 'vitest'
import {clientModeTurn,routeModeTools} from '../packages/dsh-research-task-runtime/client-mode-profile.js'
import {imageFactoryPrompt} from '../packages/dsh-research-task-runtime/image-factory-context.js'
import {titleGroup,layoutOptions} from '../packages/dsh-research-task-runtime/image-layout.js'
import {prepareLayoutRequest,resolveLayout} from '../packages/dsh-research-task-runtime/image-layout-request.js'
import {detectSubjects,subjectBoxes} from '../packages/dsh-research-task-runtime/image-subjects.js'

const photo = {width:800,height:1000}
const layer = (key,kind,values) => ({key,kind,label:kind,description:JSON.stringify(values)})
const factory = {...photo,id:'11898f5e-5fab-4913-b241-267ac863be0c',operation:'layer',size:'1024x1536',
  title:'夏日展览',wholeCanvas:true,canvasPreview:true,internalReference:true,targetLayers:[
    layer(1,'image',{x:-.32,y:.2,width:1,height:1}),
    layer(2,'shape',{x:.06,y:.68,width:.88,height:.17,content:'#183040'}),
    layer(3,'shape',{x:.12,y:.74,width:.18,height:.006,content:'#e0eaff'}),
    layer(4,'brand',{x:0,y:.03,width:.17,height:.06,content:'container-left'}),
    layer(5,'text',{x:.09,y:.85,width:.7,fontSize:60,align:'left',content:'看见自然'}),
    layer(6,'text',{x:.18,y:.94,width:.7,fontSize:24,align:'left',content:'城市博物馆'}),
  ]}
const group = titleGroup(factory)
const box = (x,y,width,height,type='person')=>({type,x,y,width,height,confidence:.9})
const overlaps = (a,b) => a.x<b.x+b.width && a.x+a.width>b.x && a.y<b.y+b.height && a.y+a.height>b.y

it.each([
  ['top', [box(.2,0,.6,.3,'object')]],
  ['bottom', [box(.32,.63,.4,.37)]],
  ['several', [box(.2,.4,.18,.6),box(.56,.45,.2,.55),box(.4,.3,.25,.09,'face')]],
  ['close-up', [box(.25,.08,.69,.92),box(.29,.08,.5,.48,'face')]],
])('keeps text, backing, marks and full subjects apart for %s',(_,boxes)=>{
  const choices=layoutOptions(group,photo,boxes)
  expect(choices.length).toBeGreaterThan(0)
  for(const {rect,edits} of choices) {
    expect(edits).toHaveLength(factory.targetLayers.length)
    expect(edits[0]).toEqual({target:1,cover:true})
    const brand=edits.find(e=>e.target===4)
    for(const b of boxes) {
      expect(overlaps(rect,b)).toBe(false)
      expect(overlaps(brand,b)).toBe(false)
    }
    expect(overlaps(rect,brand)).toBe(false)
    for(const e of edits.filter(e=>e.fontSize)) {
      expect(e.x).toBeGreaterThanOrEqual(rect.x)
      expect(e.x+e.width).toBeLessThanOrEqual(rect.x+rect.width+.0001)
      expect(e.y+1.2*e.fontSize/photo.height).toBeLessThanOrEqual(rect.y+rect.height)
    }
  }
})
it('changes the recommended position with the subjects, crops to focus and reserves a band for a wide group',()=>{
  expect(layoutOptions(group,photo,[box(.1,.03,.85,.6)])[0].slot).toBe('bottom')
  expect(layoutOptions(group,photo,[box(.1,.36,.88,.64)])[0].slot).toMatch(/^top/u)
  const wide={width:1600,height:1000}
  const focus=layoutOptions(group,wide,[box(.01,.32,.18,.4)])[0].edits[0]
  expect(focus.x+.01*focus.width).toBeGreaterThanOrEqual(0)
  const crowd=box(.05,.1,.88,.8)
  const choices=layoutOptions(group,wide,[crowd])
  expect(choices.length).toBeGreaterThan(0)
  for (const {edits:[image,band]} of choices) {
    expect(image.width).toBeGreaterThanOrEqual(1)
    expect(image.x+image.width*crowd.x).toBeGreaterThanOrEqual(0)
    expect(image.x+image.width*(crowd.x+crowd.width)).toBeLessThanOrEqual(1)
    expect(band.height+image.width/2).toBeGreaterThanOrEqual(1)
  }
  expect(layoutOptions(group,photo,[box(0,0,1,1,'face')])).toEqual([])
})
it('rejects malformed geometry, ignores bad detections and respects cancellation', async()=>{
  for (const patch of [{rotation:22},{content:'first\nsecond'},{fontSize:NaN}]) {
    const layers=factory.targetLayers.slice()
    layers[4]=layer(5,'text',{...JSON.parse(layers[4].description),...patch})
    expect(titleGroup({...factory,targetLayers:layers})).toBeUndefined()
  }
  const found=subjectBoxes([null,{...box(.1,.2,.3,.4),confidence:.01},box(NaN,.2,.3,.4),
    box(-.1,.2,.4,.3),box(0,0,1,1,'attention')])
  expect(found).toHaveLength(2)
  expect(found[0].x).toBe(0)
  expect(found[1].soft).toBe(true)
  await expect(detectSubjects(Buffer.alloc(0),AbortSignal.abort())).rejects.toThrow()
})

function prepare(text='重新整理下排版',detect=async()=>[box(.33,.53,.37,.47)],canvas=factory) {
  const content=[{type:'text',text:imageFactoryPrompt(text,canvas)},
    ...['preview','original'].map(attachmentId=>({type:'image',attachment:{...photo,attachmentId,bytes:16}}))]
  const user={role:'user',id:'current',source:{kind:'user',clientMode:'image'},content}
  const session={events:[{type:'turn/start',data:{turn:1}},{type:'user/message',data:user}]}
  const turn=clientModeTurn(session)
  const readImage=vi.fn(async ref=>({data:Buffer.from('photo'),ref}))
  const ctx={get:()=>({readImage})}
  const request=routeModeTools({system:'base',messages:[{role:'assistant',content:[]},user],
    tools:['image_edit_layer','Bash','image_generate'].map(name=>({name}))},turn)
  return {session,turn,user,readImage,wire:()=>prepareLayoutRequest(ctx,session,turn,request,undefined,detect)}
}
it('shows a complex poster and its actual layers, binding position recovery to this turn alone',async()=>{
  const targetLayers=Array.from({length:22},(_,i)=>layer(i+1,i?'text':'image',{
    x:.5,y:.5,width:.2,height:.03,content:'内容'+i,templatePosition:{x:i ? .05 : 0,y:i/24},
  }))
  const canvas={...factory,targetLayers}
  const {wire,session,turn}=prepare('整理下这个海报',undefined,canvas)
  const req=await wire()
  const content=req.messages[0].content
  expect(content[1].attachment.attachmentId).toBe('preview')
  expect(JSON.parse(content[0].text).layers).toHaveLength(22)
  expect(content[0].text).toContain('内容21')
  const edits=resolveLayout(session,turn,{layout:'template'})
  expect(edits).toHaveLength(22)
  expect(edits[0]).toEqual({target:1,cover:true})
  expect(edits[21]).toEqual({target:22,x:.05,y:21/24})
  expect(()=>resolveLayout({},turn,{layout:'template'})).toThrow()
  expect(()=>resolveLayout(session,turn,{layout:'template',text:'replace'})).toThrow()
  const custom=prepare('重新整理排版，只调整标题字号',undefined,canvas)
  expect((await custom.wire()).messages[0].content).toHaveLength(3)
  targetLayers[1].description='{}'
  const incomplete=prepare('整理下这个海报',undefined,canvas)
  expect((await incomplete.wire()).messages[0].content).toHaveLength(3)
})
it('projects only safe options for the current human, never edits a stale or unrelated canvas',async()=>{
  const {session,turn,user,wire,readImage}=prepare()
  const request=await wire()
  expect(request.messages).toHaveLength(1)
  expect(request.messages[0].content).toHaveLength(1)
  expect(user.content).toHaveLength(3)
  expect(readImage.mock.calls.map(([r])=>r.attachmentId)).toEqual(['original'])
  expect(request.tools.map(t=>t.name)).toEqual(['image_edit_layer'])
  const choices=request.tools[0].parameters.properties.layout.enum
  expect(choices).not.toContain('bottom')
  expect(resolveLayout(session,turn,{layout:choices[0]})).toHaveLength(6)
  for (const args of [{layout:'bottom'},{layout:'top',subjects:[]},{edits:[]},{layout:'top',text:'change'}])
    expect(()=>resolveLayout(session,turn,args)).toThrow()
  expect(()=>resolveLayout(session,{...turn,messageId:'other'},{layout:choices[0]})).toThrow()
  expect(()=>resolveLayout({},turn,{layout:choices[0]})).toThrow()
})
it('retains one real source when the detector is unavailable and validates normalized model boxes',async()=>{
  const {session,turn,wire}=prepare('请帮我优化画布布局',async()=>[])
  const req=await wire()
  expect(req.messages[0].content.map(b=>b.attachment?.attachmentId)).toEqual([undefined,'original'])
  const edits=resolveLayout(session,turn,{subjects:[{x:.05,y:.63,width:.89,height:.37}],layout:'bottom'})
  expect(edits[1].y+edits[1].height).toBeLessThan(.63)
  expect(()=>resolveLayout(session,turn,{subjects:[{x:1,y:1,width:10,height:10}],layout:'top'})).toThrow()
})
it('retains the full editor for explicit constraints and stops if the admitted message changes',async()=>{
  const original=prepare('重新整理排版，只调整标题字号')
  const req=await original.wire()
  expect(req.messages[0].content).toHaveLength(3)
  expect(req.system).toContain('原图主体框')
  const pending=prepare()
  const wire=pending.wire()
  pending.session.events.push({type:'user/message',data:{...pending.user,id:'new'}})
  await expect(wire).rejects.toThrow('已变化')
})
