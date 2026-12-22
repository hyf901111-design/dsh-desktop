import {afterEach, expect, it, vi} from 'vitest'
import {markAgentLoopRequest} from '@deepseek-ai/dsh-llm'
import {registerImageGenerationTool,registerImageRegionDispatch,conversationImageReferences} from '../packages/dsh-research-task-runtime/image-generation-tool.js'
import {clientModeTurn,routeModeTools} from '../packages/dsh-research-task-runtime/client-mode-profile.js'
import {prepareLayoutRequest} from '../packages/dsh-research-task-runtime/image-layout-request.js'
import {imageFactoryPrompt} from '../packages/dsh-research-task-runtime/image-factory-context.js'
import {apply as applySpillPolicy} from '@deepseek-ai/dsh-spill-policy'
import {readImageLayerReceipts} from '../scripts/lib/image-factory-layer-references.mjs'
import sharp from 'sharp'

const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aP1sAAAAASUVORK5CYII=','base64')
const cleanups=[]
afterEach(async()=>{await Promise.all(cleanups.splice(0).map(fn=>fn()))})
function fixture({uploaded=false,...options}={}){
 const tools=new Map(),prompts=[],saved=[],reads=[],state={live:true,key:'test-private-key',profile:{apiKeyEnv:'CUSTOM_IMAGE_KEY'}}
 const ref={attachmentId:'user-image',mediaType:'image/png',bytes:png.length,width:1,height:1,name:'参考图.png'}
 const agent={id:'chat',session:{id:'chat',header:{cwd:'/workspace'},events:[{type:'turn/start',data:{turn:1}},{type:'user/message',data:{id:'human-1',source:{kind:'user'},content:[{type:'text',text:'画一只猫'},...(uploaded?[{type:'image',attachment:ref}]:[])]}}]}}
 const attachments={imageLimits:{maxImageBytes:20*1024*1024},readImage:async r=>{reads.push(r);return{ref:r,data:png}},saveImage:async input=>{saved.push(input);return{...ref,attachmentId:'generated-'+saved.length,name:input.name}}}
 const credentials={resolve:vi.fn(async()=>state.key?{value:state.key}:undefined)}
 const ctx={tools:{register:t=>{tools.set(t.name,t);return()=>tools.delete(t.name)},schemas:()=>[...tools.values()]},agents:{get:()=>state.live?agent:undefined},systemPrompt:{context:p=>{prompts.push(p);return()=>{}}},get:n=>({attachments,credentials,settings:{get:()=>({providers:{openai:state.profile}})}}[n])}
 const request=vi.fn(async()=>new Response(JSON.stringify({data:[{b64_json:png.toString('base64')}]})))
 const dispose=registerImageGenerationTool(ctx,{fetch:request,...options});cleanups.push(dispose)
 const concludeTurn=vi.fn()
 const call=(args={},signal,scope={})=>tools.get('image_generate').execute({prompt:'水彩橘猫',...args},{agent,callId:'call-'+Math.random(),signal,concludeTurn,...scope})
 return{tools,prompts,state,agent,attachments,credentials,request,saved,reads,call,ref,concludeTurn}
}
it('generates using the configured credential and returns a durable native image without credentials',async()=>{
 const f=fixture(),result=await f.call()
 expect(result).toMatchObject({kind:'odyssey-image-generation',ok:true,model:'gpt-image-2.6-flare',image:{attachmentId:'generated-1'}})
 expect(f.credentials.resolve).toHaveBeenCalledWith('CUSTOM_IMAGE_KEY')
 const [url,init]=f.request.mock.calls[0]
 expect(url).toBe('https://api.openai.com/v1/images/generations');expect(init.redirect).toBe('error')
 expect(JSON.parse(init.body)).toMatchObject({model:'gpt-image-2.6-flare',prompt:'水彩橘猫',n:1,output_format:'png'})
 expect(f.saved[0].data).toEqual(png)
 expect(JSON.stringify(f.tools.get('image_generate').output.render({},result))).not.toContain(f.state.key)
 expect(f.tools.get('image_generate').output.render({},result)[1]).toEqual({type:'image',attachment:result.image})
 expect(f.prompts[0].text({agent:f.agent})).toContain('image_generate')
})
it('deduplicates concurrent and repeated requests for the same human instruction, but permits the next request',async()=>{
 const f=fixture(),[a,b]=await Promise.all([f.call(),f.call()]);expect(a).toEqual(b)
 expect(await f.call()).toEqual(a);expect(f.request).toHaveBeenCalledTimes(1)
 f.agent.session.events.push({type:'user/message',data:{id:'human-2',source:{kind:'user'},content:[{type:'text',text:'再画一张'}]}})
 await f.call();expect(f.request).toHaveBeenCalledTimes(2)
})
it('edits only images already present in this session',async()=>{
 const f=fixture({uploaded:true});await f.call({reference_image_ids:[f.ref.attachmentId]})
 expect(f.reads).toEqual([f.ref]);const [url,init]=f.request.mock.calls[0]
 expect(url).toContain('/images/edits');expect(init.body).toBeInstanceOf(FormData);expect(init.body.get('image[]')).toBeInstanceOf(Blob)
 await expect(f.call({reference_image_ids:['another-session-image']})).rejects.toThrow(/当前会话/)
 expect(f.request).toHaveBeenCalledTimes(1)
})
it.each(['帮我把图片中的水印去除掉','去掉水印'])('routes the work conversation edit to the attached image bytes: %s',async prompt=>{
 const f=fixture({uploaded:true}),message=f.agent.session.events[1].data
 message.source.clientMode='conversation'
 message.content[0].text=prompt
 const schemas=['image_generate','Bash','read_image'].map(name=>({name}))
 const wire=routeModeTools({tools:schemas},clientModeTurn(f.agent.session))
 expect(wire.tools.map(tool=>tool.name)).toEqual(['image_generate'])
 const result=await f.call({prompt})
 expect(f.reads).toEqual([f.ref])
 const [url,init]=f.request.mock.calls[0]
 expect(url).toContain('/images/edits')
 expect(Buffer.from(await init.body.get('image[]').arrayBuffer())).toEqual(png)
 expect(result.image.attachmentId).toBe('generated-1')
})
it.each(['告诉我如何去除图片水印','帮我看看截图，不要去掉水印'])('keeps an attached screenshot read-only when an edit was not requested: %s',text=>{
 const f=fixture({uploaded:true}),message=f.agent.session.events[1].data
 message.source.clientMode='conversation'
 message.content[0].text=text
 expect(clientModeTurn(f.agent.session).image).toBe(false)
})
it('routes the factory crop and concludes a standalone edit through the native turn lifecycle',async()=>{
 const f=fixture({uploaded:true}),content=f.agent.session.events[1].data.content
 const workspace={id:'11898f5e-5fab-4913-b241-267ac863be0c',title:'蓝色海报',operation:'region',
  size:'1024x1536',width:180,height:300,internalReference:true}
 content[0].text=imageFactoryPrompt('把这里换成蓝色',workspace)
 content.splice(1,0,{type:'image',attachment:{...f.ref,attachmentId:'older'}})
 const args={size:'1536x1024',reference_image_ids:['older']}
 const result=await f.call({...args,continue_after_delivery:true})
 expect(f.reads).toEqual([f.ref])
 expect(f.request.mock.calls[0][1].body.get('size')).toBe('1024x1536')
 expect(result.factory).toEqual({id:workspace.id,title:workspace.title,operation:'region'})
 expect(f.concludeTurn).not.toHaveBeenCalled()
 expect(await f.call(args,undefined,{parent:Symbol('code-mode')})).toEqual(result)
 expect(f.concludeTurn).not.toHaveBeenCalled()
 f.concludeTurn.mockImplementationOnce(()=>expect(f.saved).toHaveLength(1))
 expect(await f.call(args)).toEqual(result)
 expect(f.request).toHaveBeenCalledOnce()
 expect(f.concludeTurn).toHaveBeenCalledOnce()
 expect(result.guidance).toContain('已放入当前图像画布')
 expect(f.prompts[0].text({agent:f.agent})).toContain('180 × 300')
})
it('sends the current canvas first and appended mood references next for whole-image edits', async () => {
 const f=fixture({uploaded:true})
 const {content}=f.agent.session.events[1].data
 const palette={...f.ref,attachmentId:'palette',name:'色卡.png'}
 content[0].text=imageFactoryPrompt('参考色卡修改花朵颜色', {
  id:'11898f5e-5fab-4913-b241-267ac863be0c',title:'花市海报',operation:'edit',
  size:'1024x1536',width:1080,height:1350,internalReference:true
 })
 content.splice(1,0,{type:'image',attachment:palette})
 await f.call({prompt:'参考色卡修改花朵颜色',reference_image_ids:[palette.attachmentId]})
 expect(f.reads).toEqual([f.ref,palette])
 expect(f.request.mock.calls[0][1].body.get('prompt')).toContain('第一张参考图是要编辑的画布')
})
it('requires the promised canvas reference before dispatching an edit', async () => {
 const f=fixture()
 f.agent.session.events[1].data.content[0].text=imageFactoryPrompt('修改当前图', {
  id:'11898f5e-5fab-4913-b241-267ac863be0c',title:'花市海报',operation:'edit',
  size:'1024x1536',width:1080,height:1350,internalReference:true
 })
 await expect(f.call()).rejects.toThrow('当前画布未能作为图片参考')
 expect(f.request).not.toHaveBeenCalled()
})
it('keeps the rendered canvas for model context and sends only the source raster and user references to the image provider', async () => {
 const f = fixture({uploaded:true})
 const user = f.agent.session.events[1].data
 user.source.clientMode = 'image'
 const moodImages = ['palette','material','motif'].map(attachmentId=>({...f.ref,attachmentId}))
 const preview = {...f.ref,attachmentId:'rendered-canvas',mediaType:'image/jpeg'}
 const workspace = {
  id:'11898f5e-5fab-4913-b241-267ac863be0c',operation:'layer',size:'1024x1536',
  width:600,height:900,title:'展览',wholeCanvas:true,canvasPreview:true,internalReference:true,
  targetLayers:[
   {key:1,kind:'image',label:'底图',description:'{}'},
   {key:2,kind:'text',label:'展览标题',description:'植物标本展'},
  ],
 }
 user.content[0].text=imageFactoryPrompt('换成星空主题，同步更新标题和画面',workspace)
 user.content.splice(1,0,...[...moodImages,preview].map(attachment=>({type:'image',attachment})))
 expect([...conversationImageReferences(f.agent.session).keys()]).toEqual([...moodImages,f.ref].map(ref=>ref.attachmentId))
 const edit = await f.tools.get('image_edit_layer').execute({edits:[{target:2,text:'星空摄影展'}]},{agent:f.agent})
 expect(edit.edits[0]).toMatchObject({id:workspace.id,target:2,patch:{text:'星空摄影展'}})
 expect(f.prompts[0].text({agent:f.agent})).toContain('倒数第二张图是整幅画布的合成预览')
 await f.call({layer_target:1,prompt:'星空摄影夜景',reference_image_ids:[preview.attachmentId]})
 expect(f.reads).toEqual([f.ref,...moodImages])
 expect(f.request.mock.calls[0][1].body.getAll('image[]')).toHaveLength(4)
 f.agent.session.events.push({type:'user/message',data:{id:'next',source:{kind:'user'},content:[{type:'text',text:'重绘前一张参考图'}]}})
 await expect(f.call({reference_image_ids:[preview.attachmentId]})).rejects.toThrow('当前会话已有')
})
it('finishes a safe automatic layout after a single validated batch with real editor receipts',async()=>{
 const f=fixture({uploaded:true}), session=f.agent.session, user=session.events[1].data
 user.source.clientMode='image'
 const layer=(key,kind,details)=>({key,kind,label:kind,description:JSON.stringify({x:0,y:0,width:1,...details})})
 const workspace={id:'11898f5e-5fab-4913-b241-267ac863be0c',operation:'layer',size:'1024x1024',
  width:900,height:900,title:'方形图',wholeCanvas:true,canvasPreview:true,internalReference:true,
  targetLayers:[layer(1,'image',{height:1}),layer(2,'text',{fontSize:44,align:'center',content:'新产品'})]}
 user.content[0].text=imageFactoryPrompt('整理一下画布排版',workspace)
 user.content.splice(1,0,{type:'image',attachment:{...f.ref,attachmentId:'preview'}})
 const turn=clientModeTurn(session)
 const tool=f.tools.get('image_edit_layer'),exec={agent:f.agent,concludeTurn:f.concludeTurn}
 const request=await prepareLayoutRequest({get:()=>f.attachments},session,turn,
   {tools:[{name:tool.name}],messages:[{role:'user',...user}]},undefined,
   async()=>[{type:'object',x:.15,y:.01,width:.7,height:.75}])
 expect(request.tools[0].parameters.properties.layout.enum).toContain('bottom')
 await expect(tool.execute({layout:'top'},exec)).rejects.toThrow()
 expect(f.concludeTurn).not.toHaveBeenCalled()
 const args={layout:'bottom'}
 const batch=await tool.execute(args,exec)
 expect(f.concludeTurn).toHaveBeenCalledTimes(1)
 const content=tool.output.render(args,batch)
 const receipts=readImageLayerReceipts([{kind:'tool-call',data:{root:{name:tool.name,content}}}],workspace.id)
 expect(receipts.get(1)).toEqual({cover:true})
 expect(receipts.get(2).y).toBeGreaterThan(.76)
 expect(f.request).not.toHaveBeenCalled()
})
it('reflows a poster in one batch without changing the original copy, colors or underlying asset',async()=>{
 const f=fixture({uploaded:true}), user=f.agent.session.events[1].data
 user.source.clientMode='image'
 user.content[0].text=imageFactoryPrompt('重新整理下排版',{
  id:'11898f5e-5fab-4913-b241-267ac863be0c',operation:'layer',size:'1024x1536',
  width:900,height:1200,title:'海报',wholeCanvas:true,canvasPreview:true,internalReference:true,
  targetLayers:[{key:1,kind:'image',label:'底图',description:'{}'},{key:2,kind:'text',label:'标题',description:'山海长跑'},
    {key:3,kind:'brand',label:'标识',description:'logo-blue'}],
 })
 const apply=args=>f.tools.get('image_edit_layer').execute(args,{agent:f.agent})
 const result=await apply({edits:[{target:1,cover:true},{target:2,y:.8,align:'center'},{target:3,x:.1}]})
 expect(result.edits.map(e=>e.patch)).toEqual([{cover:true},{y:.8,align:'center'},{x:.1}])
 expect(f.prompts[0].text({agent:f.agent})).toContain('画布排版')
 for(const edit of [{target:2,text:'别的标题'},{target:3,asset:'logo-white'},{target:2,color:'#ffffff'},{target:1,cover:true,x:0},{target:1,markColor:'#111111'}])
  await expect(apply(edit)).rejects.toThrow(/排版/)
 expect(f.request).not.toHaveBeenCalled()
})
it('edits the sole native text layer from the current canvas without generating an image', async () => {
 const f=fixture({uploaded:true}),user=f.agent.session.events[1].data
 user.source.clientMode='image'
 user.content[0].text=imageFactoryPrompt('标题换成春季展览', {
  id:'11898f5e-5fab-4913-b241-267ac863be0c',operation:'layer',size:'1024x1536',
  width:600,height:900,title:'展览',wholeCanvas:true,canvasPreview:true,internalReference:false,
  targetLayers:[{key:1,kind:'text',label:'展览标题',description:'冬季展览'}],
 })
 const edit=await f.tools.get('image_edit_layer').execute({edits:[{target:1,text:'春季展览'}]},{agent:f.agent})
 expect(edit.edits[0]).toMatchObject({target:1,patch:{text:'春季展览'}})
 expect(f.prompts[0].text({agent:f.agent})).toContain('最后一张图是整幅画布的合成预览')
 await expect(f.call()).rejects.toThrow('没有引用图片图层')
 expect(f.request).not.toHaveBeenCalled()
})
it('restores all validated large batch edits from their own successful native or Code Mode call after the real spill policy',async()=>{
 const f=fixture(),user=f.agent.session.events[1].data
 const id='11898f5e-5fab-4913-b241-267ac863be0c',callId='long-copy',targetLayers=Array.from({length:100},(_,i)=>({
  key:i+1,kind:'text',label:'标题',description:'原文',
 }))
 user.source.clientMode='image'
 user.content[0].text=imageFactoryPrompt('将画布文字改为新主题',{
  id,title:'满层模板',operation:'layer',wholeCanvas:true,internalReference:false,
  size:'1536x1024',width:4096,height:1953,targetLayers,
 })
 const tool=f.tools.get('image_edit_layer'), edits=targetLayers.map(({key})=>({target:key,text:'展'.repeat(498)+key,color:'#5599aa'}))
 edits.at(-1).text='百'.repeat(500)
 const args={edits},exec={agent:f.agent,callId,name:tool.name}
 f.agent.session.header.id=f.agent.id
 const result=await tool.execute(args,exec),content=tool.output.render(args,result)
 const original=result.edits.map(edit=>({type:'text',text:JSON.stringify(edit)}))
 expect(Buffer.byteLength(original.map(block=>block.text).join(''))).toBeGreaterThan(50000)
 const hooks=new Map(),saveText=vi.fn(async()=>({locator:'fixture',retrievalHint:'test'}))
 applySpillPolicy({on:(name,hook)=>hooks.set(name,hook),get:()=>({saveText}),logger:console},{maxInlineBytes:50000})
 const direct=async blocks=>(await hooks.get('tools/post-execute')(exec,{content:blocks},async()=>({kind:'accept'}))).content??blocks
 const nested=blocks=>hooks.get('tools/code-dispatch-log')({exec,name:tool.name,subCallId:callId},async()=>blocks)
 const read=(root,job=id)=>readImageLayerReceipts([{kind:'tool-call',data:{root}}],job)
 const call={name:tool.name,argsRaw:JSON.stringify(args)}
 for(const mode of ['native','code']){
  const project=mode==='native'?direct:nested
  const stored=await project(content)
  const root={kind:'tool-result',isError:false,callId,call,content:stored}
  const transport=mode==='native'?root:{kind:'tool-result',call:{name:'run_code'},content:[],subCalls:[root]}
  expect(read(transport)).toEqual(new Map(edits.map(({target,...patch})=>[target,patch])))
  expect(read(transport,'other-job').size).toBe(0)
  expect(read({...root,callId:'other-call'}).size).toBe(0)
  expect(read({...root,isError:true}).size).toBe(0)
  expect(read({...root,call:{name:tool.name}}).size).toBe(0)
  for(const wrong of [edits.slice(1),[edits[1],edits[0],...edits.slice(2)],edits.map(({target,text})=>({target,text}))])
   expect(read({...root,call:{...call,argsRaw:JSON.stringify({edits:wrong})}}).size).toBe(0)
  expect(read({...root,content:await project(original)}).size).toBe(0)
 }
 expect(saveText).toHaveBeenCalledTimes(2)
})
it('uses the hosted image model mask to deliver an aligned transparent PNG with the original foreground colors',async()=>{
 const width=12,height=6
 const rgba=Buffer.from(Array.from({length:width*height},(_,i)=>[170,70,35,i%width===7?150:255]).flat())
 const source=await sharp(rgba,{raw:{width,height,channels:4}}).png().toBuffer()
 const generate=vi.fn(async({references})=>{
  const {data,info}=await sharp(references[0].data).removeAlpha().raw().toBuffer({resolveWithObject:true})
  const mask=Buffer.from(Array.from({length:info.width*info.height},(_,pixel)=>pixel%info.width>=info.width/2&&data[pixel*3]>20?255:0))
  return {data:await sharp(mask,{raw:{width:info.width,height:info.height,channels:1}}).png().toBuffer()}
 })
 const f=fixture({uploaded:true,hosted:{models:[{id:'mask-model'}],available:()=>true,generate}})
 f.attachments.readImage=async ref=>({ref,data:source})
 f.agent.session.events[1].data.content[0].text=imageFactoryPrompt('去除背景',{
  id:'11898f5e-5fab-4913-b241-267ac863be0c',title:'商品照片',operation:'cutout',
  size:'1536x1024',width,height,internalReference:true
 })
 const result=await f.call({
  prompt:'把背景换成红色',background:'transparent',reference_image_ids:[],
  foreground_subjects:['画面右半部的银色泵头瓶，瓶身上有紫色透明环']
 })
 expect(generate).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
  prompt:expect.stringContaining('前景分割遮罩'),background:'opaque',size:'1536x1024'
 }),expect.anything())
 const maskPrompt=generate.mock.calls[0][0].prompt
 expect(maskPrompt).toContain('画面右半部的银色泵头瓶，瓶身上有紫色透明环')
 expect(maskPrompt).not.toContain('把背景换成红色')
 expect(f.prompts[0].text({agent:f.agent})).toContain('foreground_subjects')
 expect(await f.call({foreground_subjects:['右侧瓶子']})).toEqual(result)
 expect(generate).toHaveBeenCalledTimes(1)
 expect(result).toMatchObject({factory:{operation:'cutout'},guidance:expect.stringContaining('透明通道')})
 const output=await sharp(f.saved[0].data).raw().toBuffer({resolveWithObject:true})
 expect(output.info).toMatchObject({width,height,channels:4})
 const pixel=(x,y)=>Array.from(output.data.subarray((y*width+x)*4,(y*width+x+1)*4))
 expect(pixel(1,3)).toEqual([0,0,0,0])
 expect(pixel(7,3)).toEqual([170,70,35,150])
 expect(pixel(10,3)).toEqual([170,70,35,255])
})

it('sends the framed selection to the image provider with its bounds and full-frame composition',async()=>{
 const f=fixture({uploaded:true})
 f.agent.session.events[1].data.content[0].text=imageFactoryPrompt('只移动选区里的花', {
  id:'11898f5e-5fab-4913-b241-267ac863be0c',title:'海报',operation:'region',
  size:'1536x1024',width:180,height:30,internalReference:true,
  editBounds:{left:.1,top:.45,right:.9,bottom:.55}
 })
 await f.call({prompt:'给花换颜色'})
 const body=f.request.mock.calls[0][1].body
 expect(body.get('size')).toBe('1536x1024')
 expect(body.get('prompt')).toContain('给花换颜色')
 expect(body.get('prompt')).toContain('水平 10% 至 90%、垂直 45% 至 55%')
 expect(f.prompts[0].text({agent:f.agent})).toContain('返回完整参考画面')
})
it('uses the current upload directly and concludes only a successfully delivered standalone request',async()=>{
 const f=fixture({uploaded:true})
 const result=await f.call({continue_after_delivery:true})
 expect(f.request.mock.calls[0][0]).toContain('/images/edits')
 expect(f.reads).toEqual([f.ref])
 expect(f.concludeTurn).not.toHaveBeenCalled()
 expect(await f.call({},undefined,{parent:Symbol('code-mode')})).toEqual(result)
 expect(f.concludeTurn).not.toHaveBeenCalled()
 f.concludeTurn.mockImplementationOnce(()=>expect(f.saved).toHaveLength(1))
 expect(await f.call()).toEqual(result)
 expect(f.request).toHaveBeenCalledTimes(1)
 expect(f.concludeTurn).toHaveBeenCalledOnce()
 const noReference=fixture({uploaded:true})
 await noReference.call({reference_image_ids:[]})
 expect(noReference.reads).toEqual([])
 expect(noReference.request.mock.calls[0][0]).toContain('/images/generations')
})
it('rejects arbitrary URLs, unknown models, invalid sizes, excess references and delegate sessions before billing',async()=>{
 const f=fixture()
 for(const args of[{url:'https://other.test'},{model:'not-a-model'},{size:'9999x9999'},{prompt:' '},{reference_image_ids:Array(5).fill('user-image')}])await expect(f.call(args)).rejects.toThrow()
 f.agent.session.header.origin='subagent';await expect(f.call()).rejects.toThrow(/主会话/)
 expect(f.request).not.toHaveBeenCalled()
})
it('never starts a request without credentials or with a custom endpoint credential',async()=>{
 const f=fixture();f.state.key='';await expect(f.call()).rejects.toThrow(/OpenAI/)
 f.state.key='test';f.state.profile.baseURL='https://other.test/v1';await expect(f.call({prompt:'另一只猫'})).rejects.toThrow(/官方/)
 expect(f.request).not.toHaveBeenCalled()
})
it('does not repeat a failed paid call or reflect provider errors / keys',async()=>{
 const f=fixture();f.request.mockResolvedValue(new Response(JSON.stringify({error:{message:'test-private-key secret'}}),{status:429}))
 await expect(f.call()).rejects.toThrow(/额度|频率/);await expect(f.call()).rejects.toThrow(/额度|频率/)
 expect(f.request).toHaveBeenCalledTimes(1);expect(f.saved).toHaveLength(0)
 expect(f.concludeTurn).not.toHaveBeenCalled()
})
it('cancellation discards late success and exposes no generated image',async()=>{
 const f=fixture(),controller=new AbortController();let resolve,started
 const ready=new Promise(r=>started=r);f.request.mockImplementation(()=>{started();return new Promise(r=>resolve=r)})
 const pending=f.call({},controller.signal);await ready;controller.abort()
 resolve(new Response(JSON.stringify({data:[{b64_json:png.toString('base64')}]})))
 await expect(pending).rejects.toThrow(/取消/);expect(f.saved).toHaveLength(0)
})
it('rejects late results when the live session or human authority changes',async()=>{
 const f=fixture();f.request.mockImplementation(async()=>{f.state.live=false;return new Response(JSON.stringify({data:[{b64_json:png.toString('base64')}]}))})
 await expect(f.call()).rejects.toThrow(/会话/);expect(f.saved).toHaveLength(0)
})
it('bounds and validates provider response before publishing an attachment',async()=>{
 const f=fixture();f.request.mockResolvedValue(new Response(JSON.stringify({data:[{b64_json:Buffer.from('not an image').toString('base64')}]})))
 await expect(f.call()).rejects.toThrow(/图片/);expect(f.saved).toHaveLength(0)
 f.request.mockResolvedValue(new Response('{}',{headers:{'content-length':'999999999'}}))
 await expect(f.call({prompt:'different'})).rejects.toThrow(/过大/)
})
it('supports a future built-in provider without changing the tool or image UI',async()=>{
 const generate=vi.fn(async()=>({data:png,mediaType:'image/png'}))
 const f=fixture({providers:[{models:[{id:'builtin-art',name:'内置生图'}],generate}],defaultModel:'builtin-art'})
 const result=await f.call();expect(result.model).toBe('builtin-art');expect(generate).toHaveBeenCalledOnce();expect(f.request).not.toHaveBeenCalled()
})
it('preserves the requested factory aspect ratio when the hosted gateway maps fixed sizes to presets',async()=>{
 const providerImage=await sharp({create:{width:20,height:30,channels:3,background:'#eee'}}).png().toBuffer()
 const generate=vi.fn(async()=>({data:providerImage,mediaType:'image/png'}))
 const hosted={available:()=>true,models:[{id:'seedream-flash',name:'Seedream Flash'}],generate}
 const f=fixture({hosted})
 const workspace={id:'11898f5e-5fab-4913-b241-267ac863be0c',title:'留白海报',operation:'generate',
   size:'1024x1536',width:1080,height:1350,internalReference:false}
 f.agent.session.events[1].data.content[0].text=imageFactoryPrompt('制作一张宽高比为 4:5 的海报',workspace)
 const result=await f.call({prompt:'制作一张留白海报',size:'1024x1536'})
 const [forwarded]=generate.mock.calls[0]
 expect(forwarded.size).toBe('auto')
 expect(forwarded.prompt).toContain('宽高比为 4:5')
 expect(result.guidance).toContain('1080 × 1350')
})

it('uses Seedream for stale OpenAI model arguments when hosted image generation is available',async()=>{
 const generate=vi.fn(async()=>({data:png,mediaType:'image/png'}))
 let available=true
 const hosted={available:()=>available,models:[{id:'doubao-seedream-5.5',name:'Seedream 5.5'}],generate,
  resolveModel:id=>id==='doubao-seedream-5-0-pro'?'doubao-seedream-5.5':id}
 const f=fixture({uploaded:true,hosted})
 const result=await f.call({model:'gpt-image-2.6-sunburst'})
 expect(result.model).toBe('doubao-seedream-5.5')
 expect(await f.call()).toEqual(result)
 expect(await f.call({model:'doubao-seedream-5-0-pro'})).toEqual(result)
 expect(generate).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({model:'doubao-seedream-5.5',references:[expect.objectContaining({data:png})]}),expect.objectContaining({requestId:expect.stringMatching(/^[0-9a-f]{64}$/)}))
 expect(f.prompts[0].text({agent:f.agent})).not.toContain('gpt-image')
 expect(f.credentials.resolve).not.toHaveBeenCalled()
 expect(f.request).not.toHaveBeenCalled()
 available=false
 expect((await f.call({model:'gpt-image-2.6-sunburst'})).model).toBe('gpt-image-2.6-sunburst')
 expect(f.request).toHaveBeenCalledOnce()
})
it('keeps image requests on the hosted route while the account catalog is unavailable', async () => {
 const generate = vi.fn()
 const f = fixture({hosted:{
  available:()=>false, unavailable:()=>true, models:[{id:'seedream-flash',name:'Seedream Flash'}], generate
 }})
 await expect(f.call({model:'gpt-image-2.6-sunburst'})).rejects.toThrow('套餐生图服务暂时不可用')
 expect(f.prompts[0].text({agent:f.agent})).not.toContain('gpt-image')
 expect(f.credentials.resolve).not.toHaveBeenCalled()
 expect(f.request).not.toHaveBeenCalled()
 expect(generate).not.toHaveBeenCalled()
})
it('waits for initial hosted discovery before choosing the image provider', async () => {
 let ready, available = false
 const pending = new Promise(resolve => { ready = resolve })
 const generate = vi.fn(async () => ({ data: png, mediaType: 'image/png' }))
 const f = fixture({hosted:{
  ready:()=>pending, available:()=>available, models:[{id:'seedream-flash',name:'Seedream Flash'}], generate
 }})
 const image = f.call()
 await Promise.resolve()
 expect(f.request).not.toHaveBeenCalled()
 available = true
 ready()
 expect(await image).toMatchObject({model:'seedream-flash'})
 expect(generate).toHaveBeenCalledOnce()
 expect(f.request).not.toHaveBeenCalled()
})
it('recovers code-mode image receipts after restart and permits editing them in the next turn',async()=>{
 const f=fixture(),result=await f.call(),content=f.tools.get('image_generate').output.render({},result)
 const events=[...f.agent.session.events,{type:'tool/code-dispatch',data:{name:'image_generate',isError:false,content}},{type:'user/message',data:{source:{kind:'plugin',plugin:'tools-code-mode'},content}}]
 expect(conversationImageReferences({events}).has(result.image.attachmentId)).toBe(true)
 const fresh=fixture();fresh.agent.session.events=events
 expect(await fresh.call()).toEqual(result);expect(fresh.request).not.toHaveBeenCalled()
 fresh.agent.session.events.push({type:'user/message',data:{id:'human-2',source:{kind:'user'},content:[{type:'text',text:'修改刚才的图片'}]}})
 await fresh.call({prompt:'换成蓝色',reference_image_ids:[result.image.attachmentId]})
 expect(fresh.reads).toEqual([result.image])
})
it('rechecks the live human authority after credentials resolve, before a billed POST',async()=>{
 const f=fixture();let release,started
 const ready=new Promise(r=>started=r)
 f.credentials.resolve.mockImplementation(()=>{started();return new Promise(r=>release=r)})
 const pending=f.call();await ready
 f.agent.session.events.push({type:'user/message',data:{id:'human-2',source:{kind:'user'},content:[{type:'text',text:'不用生成了'}]}})
 release({value:'test-private-key'})
 await expect(pending).rejects.toThrow(/会话|要求/);expect(f.request).not.toHaveBeenCalled()
})

it('validates targeted edits by layer type and emits a patch without rasterizing text', async () => {
 const f=fixture(),content=f.agent.session.events[1].data.content
 const edit=f.tools.get('image_edit_layer'),exec={agent:f.agent,concludeTurn:f.concludeTurn}
 await expect(edit.execute({text:'新品发布'},exec)).rejects.toThrow('选择要修改的图层')
 const id='11898f5e-5fab-4913-b241-267ac863be0c'
 const workspace={id,title:'企业模板',operation:'layer',size:'1024x1536',width:1080,height:1350,
  internalReference:false,targetLayer:{kind:'text',label:'主标题',description:'原始标题'}}
 content[0].text=imageFactoryPrompt('把标题改为新品发布',workspace)
 expect(f.prompts[0].text({agent:f.agent})).toContain('image_edit_layer')
 await expect(f.call()).rejects.toThrow('image_edit_layer')
 await expect(edit.execute({asset:'logo-blue'},exec)).rejects.toThrow('无法应用')
 expect(await edit.execute({text:'新品发布'},exec)).toEqual({kind:'odyssey-image-layer-edit',id,patch:{text:'新品发布'}})
 expect(f.request).not.toHaveBeenCalled()
 expect(f.concludeTurn).toHaveBeenCalledOnce()
})

it('routes mixed layer edits to their explicit numbers and keeps the turn open for the other layers', async () => {
 const f=fixture({uploaded:true}),content=f.agent.session.events[1].data.content
 const id='11898f5e-5fab-4913-b241-267ac863be0c'
 const targetLayers=[{key:1,kind:'text',label:'主标题',description:'旧标题'},
  {key:2,kind:'image',label:'图片',description:''},{key:3,kind:'shape',label:'版式色块',description:'#005098'}]
 content[0].text=imageFactoryPrompt('把〔图层 1：主标题〕改为新品发布，〔图层 2：图片〕换成雪山，同时将〔图层 3：版式色块〕改为黑色。',{
  id,title:'易方达模板',operation:'layer',size:'1024x1536',width:1080,height:1350,internalReference:true,targetLayers
 })
 const edit=f.tools.get('image_edit_layer'),exec={agent:f.agent,concludeTurn:f.concludeTurn}
 await expect(edit.execute({text:'新品发布'},exec)).rejects.toThrow('编号')
 await expect(edit.execute({target:2,text:'新品发布'},exec)).rejects.toThrow('编号')
 await expect(f.call({layer_target:3})).rejects.toThrow('编号')
 const raster=await f.call({layer_target:2,prompt:'换成雪山'})
 expect(raster.factory).toMatchObject({id,layerTarget:2})
 expect(await f.call({layer_target:2,prompt:'雪山日出'})).toEqual(raster)
 expect(f.request).toHaveBeenCalledOnce()
 expect(f.reads).toEqual([f.ref])
 expect(await edit.execute({target:1,text:'新品发布'},exec)).toMatchObject({id,target:1,patch:{text:'新品发布'}})
 expect(await edit.execute({target:3,color:'#000000'},exec)).toMatchObject({id,target:3,patch:{color:'#000000'}})
 expect(f.prompts[0].text({agent:f.agent})).toContain('根据每个标签在句子中的位置和上下文')
 expect(f.concludeTurn).not.toHaveBeenCalled()
})

it('blocks model-initiated image generation on an image-workspace discussion before accessing the paid provider',async()=>{
 const f=fixture({uploaded:true})
 const user=f.agent.session.events.findLast(event=>event.type==='user/message').data
 user.source={kind:'user',clientMode:'image'}
 user.content=[{type:'text',text:imageFactoryPrompt('给我三条构图建议，不用改图。',{id:'12345678-aaaa-4aaa-8aaa-123456789012',operation:'edit',size:'1024x1024',width:1024,height:1024,title:'海报',internalReference:true})}]
 await expect(f.call()).rejects.toThrow('没有要求生成或修改')
 expect(f.request).not.toHaveBeenCalled()
 expect(f.prompts[0].text({agent:f.agent})).toBe('')
})

it('saves an explicit 16:9 image at its requested aspect when a hosted preset returns 3:2',async()=>{
 const raw=await sharp({create:{width:24,height:16,channels:4,background:'#112233'}}).png().toBuffer()
 const generate=vi.fn(async()=>({data:raw,mediaType:'image/png'}))
 const f=fixture({hosted:{available:()=>true,models:[{id:'doubao-seedream-5.5',name:'Seedream'}],generate}})
 const user=f.agent.session.events[1].data
 user.source.clientMode='image'
 user.content[0].text='现在请生成一张 16:9 的研究晨会封面。'
 await f.call({prompt:'蓝色研究封面',size:'1536x1024'})
 expect(generate).toHaveBeenCalledTimes(1)
 expect(generate.mock.calls[0][0]).toMatchObject({size:'auto',prompt:expect.stringContaining('16:9')})
 expect(await sharp(f.saved[0].data).metadata()).toMatchObject({format:'png',width:1600,height:900})
})

it('preserves a square canvas and saved attachment requested in words even with a portrait preset',async()=>{
 const raw=await sharp({create:{width:16,height:20,channels:3,background:'#ffffff'}}).png().toBuffer()
 const generate=vi.fn(async()=>({data:raw,mediaType:'image/png'}))
 const f=fixture({hosted:{available:()=>true,models:[{id:'doubao-seedream-5.5',name:'Seedream'}],generate}})
 const user=f.agent.session.events[1].data
 user.source.clientMode='image'
 user.content[0].text=imageFactoryPrompt('生成一张方形图片，白底，中央一颗蓝色球。',{
  id:'11898f5e-5fab-4913-b241-267ac863be0c',title:'蓝色球',operation:'generate',
  size:'1024x1024',width:1024,height:1024,internalReference:false})
 await f.call({prompt:'白底蓝色球',size:'1024x1536'})
 expect(generate.mock.calls[0][0]).toMatchObject({size:'auto',prompt:expect.stringContaining('1:1')})
 expect(await sharp(f.saved[0].data).metadata()).toMatchObject({width:1024,height:1024})
})

it('keeps the full composition and alpha when fitting mismatched attachment dimensions',async()=>{
 const {fitGeneratedImage}=await import('../packages/dsh-research-task-runtime/image-generation-provider.js')
 const raw=Buffer.from([255,0,0,0,0,0,255,255,255,0,0,0,0,0,255,255])
 const src=await sharp(raw,{raw:{width:2,height:2,channels:4}}).png().toBuffer()
 const exact=await fitGeneratedImage(src,{width:2,height:2})
 expect(exact).toBe(src)
 const fit=await fitGeneratedImage(src,{width:4,height:2})
 const pixels=await sharp(fit).ensureAlpha().raw().toBuffer()
 expect([...pixels.subarray(0,16)]).toEqual([255,0,0,0,255,0,0,0,0,0,255,255,0,0,255,255])
})


it('dispatches a canvas selection directly with public progress and a real image edit receipt', async () => {
 const f = fixture({uploaded:true})
 const user = f.agent.session.events[1].data
 user.role = 'user'
 user.source.clientMode = 'image'
 const prompt = '增加一个热气球在这里'
 const id = '11898f5e-5fab-4913-b241-267ac863be0c'
 user.content[0].text = imageFactoryPrompt(prompt,{id,title:'山海长跑',operation:'region',size:'1536x1024',
   width:280,height:166,internalReference:true,editBounds:{left:.2,top:.25,right:.8,bottom:.7}})
 let dispatch
 registerImageRegionDispatch({agents:{get:() => f.agent},on(name, callback) {
   expect(name).toBe('llm/stream')
   dispatch = callback
   return () => {}
 }})
 const next = vi.fn()
 const request = markAgentLoopRequest({sessionId:f.agent.id,messages:[user],tools:[{name:'image_generate'}]})
 const stream = dispatch(request,next)
 const chunks = []
 for await (const chunk of stream) chunks.push(chunk)
 expect(chunks[1]).toMatchObject({type:'text-delta',text:'已取得当前画布和选区，正在修改选区。'})
 const tool = chunks.find(chunk => chunk.block?.type === 'tool-call').block
 expect(tool).toMatchObject({name:'image_generate',arguments:JSON.stringify({prompt})})
 expect(next).not.toHaveBeenCalled()
 expect(f.request).not.toHaveBeenCalled()
 const result = await f.call(JSON.parse(tool.arguments))
 expect(result.factory).toMatchObject({id,operation:'region'})
 expect(f.reads).toEqual([f.ref])
 expect(f.request.mock.calls[0][0]).toContain('/images/edits')
 f.agent.session.events.push({type:'tool/call',data:{name:tool.name,callId:tool.id}})
 const after = []
 for await (const chunk of dispatch(request,next)) after.push(chunk)
 expect(after).not.toContainEqual(expect.objectContaining({blockType:'tool-call'}))
 expect(after.at(-1)).toMatchObject({reason:{kind:'stop'}})
 expect(dispatch({...request,purpose:'session-title'},next)).toBeUndefined()
 expect(next).toHaveBeenCalledOnce()
})

it('lets the selected model read sources before editing a region and use the SDK when required',()=>{
 const f=fixture({uploaded:true}),user=f.agent.session.events[1].data
 user.role='user';user.source.clientMode='image'
 const context={id:'11898f5e-5fab-4913-b241-267ac863be0c',title:'海报',operation:'region',size:'1536x1024',
   width:280,height:166,internalReference:true,editBounds:{left:.2,top:.25,right:.8,bottom:.7}}
 let dispatch
 registerImageRegionDispatch({agents:{get:()=>f.agent},on(_name,handler){dispatch=handler;return ()=>{}}})
 for(const [prompt,tools] of [['先查看官网标志，再放到选区。',['image_generate','web_search','web_fetch']],['把选区改成绿色',['run_code']]]){
  const current={...user,id:prompt,content:[{type:'text',text:imageFactoryPrompt(prompt,context)}]}
  f.agent.session.events.push({type:'user/message',data:current})
  const request=markAgentLoopRequest({sessionId:f.agent.id,messages:[current],tools:tools.map(name=>({name}))})
  expect(dispatch(request,()=>'model')).toBe('model')
 }
})

it('projects independent brand mark and container colors from single-layer and whole-poster tool calls', async () => {
 const f=fixture(), tool=f.tools.get('image_edit_layer'), user=f.agent.session.events[1].data
 user.source.clientMode='image'
 const id='11898f5e-5fab-4913-b241-267ac863be0c'
 const context={id,title:'品牌海报',operation:'layer',size:'1024x1024',width:512,height:512,internalReference:false}
 const layer=(kind,description)=>({kind,label:'图层',description})
 const controls=target=>{
  const text=imageFactoryPrompt('请修改所选图层的颜色。',{...context,...target})
  f.agent.session.events.push({type:'user/message',data:{...user,id:'brand-'+f.agent.session.events.length,content:[{type:'text',text}]}})
 }
 const run=async args=>{
  const result=await tool.execute(args,{agent:f.agent,callId:'brand-edit'})
  const content=tool.output.render(args,result)
  return readImageLayerReceipts([{kind:'tool-call',data:{root:{kind:'tool-result',name:tool.name,isError:false,content}}}],id)
 }
 for(const asset of ['logo-blue','logo-white','graphic-top','graphic-bottom','graphic-top-bright','graphic-bottom-bright']){
  controls({targetLayer:layer('brand',asset)})
  expect(await run({markColor:'#A3c245'})).toEqual(new Map([[1,{markColor:'#A3c245'}]]))
  await expect(run({backgroundColor:'#dbeeff'})).rejects.toThrow()
 }
 for(const asset of ['container-left','container-right','container-left-white','container-right-white']){
  controls({targetLayers:[{key:1,...layer('brand',JSON.stringify({asset,colors:{mark:'#112233'}}))}]})
  expect(await run({target:1,backgroundColor:'#ffffff'})).toEqual(new Map([[1,{backgroundColor:'#ffffff'}]]))
 }
 controls({wholeCanvas:true,targetLayers:[
  {key:1,...layer('brand',JSON.stringify({content:'container-left',x:0,width:.4}))},
  {key:2,...layer('brand','logo-blue')},{key:3,...layer('text','标题')},{key:4,...layer('shape','#ffffff')},
 ]})
 const colors={markColor:'#b50a24',backgroundColor:'#dbeeff'}
 expect(await run({edits:[{target:1,...colors},{target:2,asset:'container-right',...colors}]})).toEqual(
  new Map([[1,colors],[2,{asset:'container-right',...colors}]]))
 for(const args of [{target:1,asset:'logo-white',backgroundColor:'#ffffff'},{target:1,backgroundColor:'white'},
  {target:1,markColor:'#abc'},{target:1,color:'#000000'},{target:3,markColor:'#000000'},{target:4,backgroundColor:'#000000'}]){
  await expect(run(args)).rejects.toThrow()
 }
 controls({targetLayer:layer('brand','未知图层容器')})
 await expect(run({backgroundColor:'#112233'})).rejects.toThrow()
 expect(f.request).not.toHaveBeenCalled()
})

it('updates verified fund facts, colors and brand artwork separately from the matching image layer', async () => {
 const f = fixture({uploaded:true})
 const user = f.agent.session.events[1].data
 user.source.clientMode = 'image'
 const workspace = {
   id:'29f98f5e-5fab-4913-b241-267ac863be0c',operation:'layer',size:'1024x1536',
   width:1008,height:1792,title:'主动有章法',wholeCanvas:true,internalReference:true,
   targetLayers:[
    {key:1,kind:'image',label:'背景图片',description:''},
    {key:2,kind:'text',label:'主动有章法',description:'模板标题'},
    {key:3,kind:'text',label:'〔代码〕',description:'基金代码'},
    {key:4,kind:'text',label:'产品介绍占位符',description:'产品介绍'},
    {key:5,kind:'shape',label:'版式色块',description:'#083363'},
    {key:6,kind:'brand',label:'品牌图形',description:'graphic-top'},
   ],
 }
 user.content[0].text=imageFactoryPrompt('把这个宣传海报改成易方达蓝筹基金的宣传海报，提供对应的产品代码、产品介绍和配图。',workspace)
 const tool=f.tools.get('image_edit_layer'),exec={agent:f.agent,concludeTurn:f.concludeTurn}
 const intended=[
   {target:2,text:'易方达蓝筹精选混合',fontSize:51},
   {target:3,text:'005827'},
   {target:4,text:'主动管理混合型基金，聚焦蓝筹股，可通过港股通投资香港市场。'},
   {target:5,color:'#0E345D'},
   {target:6,asset:'graphic-top-bright'},
 ]
 const patch=await tool.execute({edits:intended},exec)
 expect(patch.edits).toHaveLength(intended.length)
 for(const [i,{target,...properties}] of intended.entries())
  expect(patch.edits[i]).toEqual({id:workspace.id,target,patch:properties,kind:'odyssey-image-layer-edit'})
 expect(f.concludeTurn).not.toHaveBeenCalled()
 await expect(tool.execute({edits:[{target:1,text:'禁止在背景上写字'}]},exec)).rejects.toThrow()
 expect(f.prompts[0].text({agent:f.agent})).toContain('查阅基金管理人官方资料')
 const delivered=await f.call({layer_target:1,prompt:'海军蓝和银蓝色抽象城市建筑，低饱和，左上留白。'})
 expect(delivered.factory).toMatchObject({id:workspace.id,layerTarget:1})
 expect(f.request.mock.calls[0][1].body.get('prompt')).toContain('只绘制图片图层')
 expect(f.concludeTurn).not.toHaveBeenCalled()
})

it('never short-circuits ambiguous, stale, restricted or already attempted storyboard work',()=>{
 const f=fixture()
 let dispatch
 registerImageRegionDispatch({agents:{get:()=>f.agent},on(_name,handler){dispatch=handler;return ()=>{}}})
 const user=(id,text)=>({id,role:'user',source:{kind:'user',clientMode:'conversation'},content:[{type:'text',text}]})
 const prior=user('brief','帮我生成一段10秒短片，海边的灯塔在暴风雨中亮起来。')
 const followup='先生成一个这个画面的分镜图片'
 const next=()=>null
 for(const variant of ['discussion','no cloud','other work','reference','tool missing','compacted','changed','attempted','goal']){
  const current=user('latest',variant==='discussion'?'不要生成这个画面的分镜图片':variant==='other work'?followup+'，再写一份文案':followup)
  const first=structuredClone(prior)
  if(variant==='no cloud')first.content[0].text+='禁止联网。'
  if(variant==='reference')first.content.push({type:'image',attachment:f.ref})
  const events=[{type:'user/message',data:first},{type:'turn/start',data:{turn:2}},{type:'user/message',data:current}]
  if(variant==='attempted')events.push({type:'tool/call',data:{name:'image_generate',callId:'already'}})
  if(variant==='goal')events.push({type:'user/message',data:{source:{kind:'goal'}}})
  f.agent.session={id:f.agent.id,header:{},events}
  const messages=variant==='compacted'?[current]:[variant==='changed'?user('brief','另一个请求'):first,current]
  const tools=variant==='tool missing'?[{name:'run_code'}]:[{name:'image_generate'}]
  expect(dispatch(markAgentLoopRequest({sessionId:f.agent.id,messages,tools}),next),variant).toBeNull()
 }
})
