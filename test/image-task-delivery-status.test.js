import { expect, it, vi } from 'vitest'
import { imageFactoryPrompt } from '../packages/dsh-research-task-runtime/image-factory-context.js'
import { imageTaskDeliveryStatus } from '../scripts/lib/image-task-delivery-status.mjs'

const id = '41000200-0000-0000-0000-000000000001', other = '41000200-0000-0000-0000-000000000002'
const layout = ['image','shape','brand','shape','shape','text','text']
const targets = layout.map((kind, i) => ({key:i+1, kind, label:'Layer '+(i+1), description:''}))
const canvas = {id, operation:'layer', title:'海报', internalReference:true, size:'1024x1536',
  width:864, height:1152, wholeCanvas:true, targetLayers:targets}
const human = (context = canvas, mode = 'image') => ({kind:'user', data:{
  source:{kind:'user', clientMode:mode}, content:[{type:'text',text:imageFactoryPrompt('修改海报', context)}],
}, location:{kind:'session'}})
const terminal = (turn = 1, code = 'HOSTED_AI_UPSTREAM_BEFORE_OUTPUT') =>
  ({kind:'turn-error', data:{kind:'turn-error', turn, step:3, code, message:'service error'}})
const result = (name, callId, args, content) => ({kind:'tool-result', isError:false, seq:5, callId,
  call:{name, argsRaw:JSON.stringify(args)}, content, subCalls:[]})
const generate = (job = id, { target = 1, operation = 'layer', attachment = 'image-1', args = {} } = {}) =>
  result('image_generate','image-result',{prompt:'替换背景', ...args},[
    {type:'text',text:JSON.stringify({kind:'odyssey-image-generation', ok:true, image:{attachmentId:attachment},
      factory:{id:job, operation, ...(target !== null && {layerTarget:target})}})},
    {type:'image',attachment:{attachmentId:attachment,mediaType:'image/png',width:864,height:1152}},
  ])
const edit = (keys = [6,7], job = id, callId = 'layer-result') => result('image_edit_layer',callId,{},keys.map(target => ({
  type:'text', text:JSON.stringify({kind:'odyssey-image-layer-edit', id:job, target, patch:{text:'已改'}}),
})))
const tool = root => ({kind:'tool-call',data:{root}})
const step = ids => ({kind:'assistant-step',data:{status:'completed',turn:1,step:1,
  blocks:ids.map(callId => ({kind:'tool-call',callId,name:'tool',argsRaw:'{}'}))}})
function projection(rows) {
  const nodes = new Map()
  rows.forEach((row, i) => {
    const key = row.key ?? row.kind + ':' + i
    const turn = row.data?.turn ?? 1
    nodes.set(key, {location:{kind:'step',turn:{turn},step:{step:1}}, ...row, key, anchorSeq:i+1})
  })
  return { order:[...nodes.keys()], nodes }
}
const assess = (rows, context = canvas, end = terminal()) => {
  const chat = projection([human(context), ...rows, end])
  return imageTaskDeliveryStatus(chat, chat.order.at(-1))
}

it('counts one actual image and two edited text layers in a seven-layer template whose final model reply failed', () => {
  const rows = [step(['image-result','layer-result']),tool(generate()),tool(edit())]
  expect(assess(rows)).toEqual({complete:true,imageCount:1,layerCount:2})
  expect(assess([...rows,tool(edit([6],id,'second-call')),tool(generate())])).toEqual({complete:true,imageCount:1,layerCount:2})
  expect(assess([tool(generate())])).toEqual({complete:false,imageCount:1,layerCount:0})
  expect(assess([tool(edit())])).toEqual({complete:false,imageCount:0,layerCount:2})
})

it('counts only trusted direct/Code Mode receipts including a compact batch, and keeps unfinished parent work recoverable', () => {
  const edits = [{target:6,text:'甲'}, {target:7,text:'乙'}], callId='script:code:2'
  const compact = result('image_edit_layer',callId,{edits},[{type:'text',text:JSON.stringify({
    kind:'odyssey-image-layer-batch', id, callId, argumentLength:JSON.stringify(edits).length, targets:[6,7],
  })}])
  const parent = result('run_code','script',{code:'…'},[])
  const nested = {...parent,subCalls:[generate(),compact]}
  expect(assess([step(['script']),tool(nested)])).toEqual({complete:true,imageCount:1,layerCount:2})
  expect(assess([tool({...nested,isError:true})])).toEqual({complete:false,imageCount:1,layerCount:2})
  expect(assess([tool({callId:'script',name:'run_code',subCalls:[generate(),compact]})])).toEqual({complete:false,imageCount:1,layerCount:2})
  const mismatched = {...compact, callId:'other-subcall'}
  expect(assess([tool({...parent,subCalls:[mismatched]})])).toBeNull()
})

it('retains recovery for a separate failed or pending tool, a requested follow-up or a model tool call never dispatched', () => {
  const ok = [tool(generate()),tool(edit())]
  const otherTool = result('publish_poster','publish',{},[])
  for (const extra of [
    tool({...otherTool,isError:true}), tool({...otherTool,error:{code:'denied'}}),
    tool({callId:'waiting',name:'await_approval',argsRaw:'{}',subCalls:[]}),step(['image-result','publish-unfinished']),
    tool({...generate(id,{args:{continue_after_delivery:true}}),callId:'image-with-followup'}),
  ]) expect(assess([...ok,extra])).toEqual({complete:false,imageCount:1,layerCount:2})
})

it('resolves specifically referenced single layers and a simple direct image while preserving ambiguous or partial requests', () => {
  const target = kind => ({key:1,kind,label:'目标',description:''})
  const single = kind => ({...canvas,wholeCanvas:undefined,targetLayers:[target(kind)],internalReference:kind==='image'})
  expect(assess([tool(edit([1]))],single('text'))).toEqual({complete:true,imageCount:0,layerCount:1})
  expect(assess([tool(generate())],single('image'))).toEqual({complete:true,imageCount:1,layerCount:0})
  const multiple = {...single('text'),targetLayers:[target('text'),{...target('text'),key:2}]}
  expect(assess([tool(edit([1]))],multiple)).toEqual({complete:false,imageCount:0,layerCount:1})
  const simple = {...canvas,operation:'generate',targetLayers:undefined,wholeCanvas:undefined,internalReference:false}
  expect(assess([tool(generate(id,{operation:'generate',target:null}))],simple)).toEqual({complete:true,imageCount:1,layerCount:0})
  expect(assess([tool(generate(id,{operation:'generate',target:null,args:{continue_after_delivery:true}}))],simple)?.complete).toBe(false)
})

it('requires native mode, operation, attachment, own turn and job evidence and never reclassifies permission or quota failures', () => {
  const ok = [tool(generate()),tool(edit())]
  const badAttachment = generate()
  badAttachment.content[1].attachment.attachmentId = 'foreign-image'
  expect(assess([tool(badAttachment),tool(edit(undefined,other))])).toBeNull()
  const missing = generate()
  const receipt = JSON.parse(missing.content[0].text)
  delete receipt.image.attachmentId
  delete missing.content[1].attachment.attachmentId
  missing.content[0].text = JSON.stringify(receipt)
  expect(assess([tool(missing)])).toBeNull()
  expect(assess([tool(generate(id,{operation:'edit'})),tool(generate(other)),tool(edit([1]))])).toBeNull()
  expect(assess([step(['image-result']),tool({...edit(),isError:true})])).toBeNull()
  for (const code of ['FORBIDDEN','AI_QUOTA_MONTH','INVALID_CREDENTIAL','USER_ABORT','unexpected'])
    expect(assess(ok,canvas,terminal(1,code))).toBeNull()
  const cases = [
    [human(canvas,'conversation'),...ok,terminal()],
    [{kind:'user',data:{source:{kind:'user',clientMode:'image'},content:[{type:'text',text:'已完成'}]}},...ok,terminal()],
    [human(),...ok,human({...canvas,id:other}),terminal()],
    [human(),...ok,terminal(1),terminal(2)],
    [human(),...ok,{kind:'steering',data:{source:{kind:'user'},content:[]}},terminal()],
  ]
  for (const rows of cases) {
    const chat = projection(rows)
    expect(imageTaskDeliveryStatus(chat,chat.order.at(-1))).toBeNull()
  }
})

it('reuses immutable historic evidence but updates counts when native hydration replaces a tool row under the same key', () => {
  const photo=generate(), original=photo.content[0].text, reads=vi.fn(() => original)
  Object.defineProperty(photo.content[0],'text',{get:reads})
  const chat=projection([human(),tool(photo),tool({name:'image_edit_layer',callId:'copy'}),terminal(),human({},'conversation')])
  const key=chat.order[3], copyKey=chat.order[2]
  const partial=imageTaskDeliveryStatus(chat,key), parses=reads.mock.calls.length
  expect(partial).toEqual({complete:false,imageCount:1,layerCount:0})
  for(let i=0;i<30;i++)expect(imageTaskDeliveryStatus({...chat},key)).toBe(partial)
  expect(reads).toHaveBeenCalledTimes(parses)
  chat.nodes.set(copyKey,{...chat.nodes.get(copyKey), data:{root:edit()}})
  expect(imageTaskDeliveryStatus(chat,key)).toEqual({complete:true,imageCount:1,layerCount:2})
})
