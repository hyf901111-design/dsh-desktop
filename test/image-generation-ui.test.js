import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {JSDOM} from 'jsdom'
import * as react from 'react'
import * as jsx from 'react/jsx-runtime'
import * as dom from 'react-dom'
import {createRoot} from 'react-dom/client'
import {buildSync} from 'esbuild'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
const {patchImageGenerationClient,IMAGE_GENERATION_CSS}=createRequire(import.meta.url)('../scripts/lib/image-generation-client.mjs')
const nativeCode=buildSync({stdin:{resolveDir:process.cwd(),contents:"export {ImageGallery,ImageLightbox} from '@deepseek-ai/dsh-client-ui-attachment';export {Menu,IconPlayOutline16} from '@deepseek-ai/dsh-client-ui-primitives'"},bundle:true,write:false,format:'cjs',platform:'node',loader:{'.css':'empty'},external:['react','react-dom','react/jsx-runtime']}).outputFiles[0].text
const native={exports:{}}
new Function('require','module','exports',nativeCode)(createRequire(import.meta.url),native,native.exports)
const {ImageGallery,ImageLightbox,Menu}=native.exports
const patched=patchImageGenerationClient(readFileSync('node_modules/@deepseek-ai/dsh-client-ui-conversation/lib/client.js','utf8'))
const start=patched.indexOf('/* ODYSSEY_CONVERSATION_IMAGE_GENERATION_V5 */'),end=patched.indexOf('function ToolImageOutputs(',start)
const labels={open:'查看原图',openNamed:name=>name,image:'图片',loading:'载入中',loadFailed:'重试',lightbox:{dialog:'原图预览',close:'关闭原图预览'}}
const {ImageGenerationOutputs,mountImageContextMenu}=new Function('react','react_jsx_runtime','_deepseek_ai_dsh_client_ui_attachment','_deepseek_ai_dsh_client_ui_primitives','messageImageLabels',patched.slice(start,end)+';return {ImageGenerationOutputs,mountImageContextMenu}')(react,jsx,{ImageGallery,ImageLightbox},native.exports,()=>labels)
const image={attachmentId:'image',mediaType:'image/png',name:'原图.png',width:1024,height:1024,bytes:64}
const pending={name:'image_generate',callId:'one',argsRaw:'{}'}
const done={kind:'tool-result',call:{name:'image_generate'},callId:'one',content:[{type:'text',text:JSON.stringify({kind:'odyssey-image-generation',ok:true,image})},{type:'image',attachment:image}]}
let root,host,disposeMenu
let page
globalThis.IS_REACT_ACT_ENVIRONMENT=true
beforeEach(()=>{
 page=new JSDOM('<html><body></body></html>',{url:'http://localhost'})
 for(const name of ['window','document','HTMLElement','HTMLImageElement','Node','MouseEvent','KeyboardEvent'])vi.stubGlobal(name,name==='window'?page.window:name==='document'?page.window.document:page.window[name])
 Object.defineProperties(HTMLImageElement.prototype,{complete:{get:()=>true},naturalWidth:{get:()=>1},naturalHeight:{get:()=>1}})
 window.dshDesktop={imageAction:vi.fn(async()=>({ok:true}))}
 disposeMenu=mountImageContextMenu({jsx:jsx.jsx,Menu,createRoot,createPortal:dom.createPortal})
})
beforeEach(()=>{const style=document.createElement('style');style.textContent=IMAGE_GENERATION_CSS;document.head.append(style)})
afterEach(async()=>{await react.act(()=>{disposeMenu?.();root?.unmount()});root=undefined;host?.remove();page.window.close();vi.unstubAllGlobals()})
const render=async (data,sessionId)=>{
 host=document.createElement('div');document.body.append(host);root=createRoot(host)
 const load=vi.fn(async()=> 'blob:http://localhost/original')
 await react.act(()=>root.render(jsx.jsx(ImageGenerationOutputs,{nodes:[{kind:'tool-call',data:{root:data}}],running:true,loadImage:load,t:v=>v,sessionId})))
 return load
}
const fire=async(el,type,props={})=>react.act(()=>el.dispatchEvent(new MouseEvent(type,{bubbles:true,cancelable:true,...props})))
it('shows the reported video phase and keeps timing across polls and session switches',async()=>{
 vi.useFakeTimers()
 try{
  const startedAt=Date.now()-18_000
  let phase='queued',available=true
  const lookup=vi.fn(async()=>Response.json(available?{progress:{phase,startedAt}}:{} ,{status:available?200:503}))
  vi.stubGlobal('fetch',lookup)
  const call={name:'video_generate',callId:'video:code:1',argsRaw:'{"ratio":"9:16"}'}
  await render(call,'video-session')
  const progress=()=>host.querySelector('.odyssey-video-generation-footer .odyssey-video-generation-progress')
  expect(progress().querySelector('[role=status]').textContent).toBe('排队中')
  expect(progress().querySelector('[role=timer]').textContent).toBe('00:18')
  expect(new URL(lookup.mock.calls[0][0],'http://localhost').searchParams.get('callId')).toBe(call.callId)
  available=false
  await react.act(()=>vi.advanceTimersByTimeAsync(2_000))
  expect(progress().querySelector('[role=status]').textContent).toBe('排队中')
  expect(progress().querySelector('[role=timer]').textContent).toBe('00:20')
  available=true
  phase='running'
  await react.act(()=>root.render(null))
  await react.act(()=>vi.advanceTimersByTimeAsync(3_000))
  expect(lookup).toHaveBeenCalledTimes(2)
  await react.act(()=>root.render(jsx.jsx(ImageGenerationOutputs,{nodes:[{kind:'tool-call',data:{root:call}}],running:true,sessionId:'video-session'})))
  expect(progress().querySelector('[role=status]').textContent).toBe('生成中')
  expect(progress().querySelector('[role=timer]').textContent).toBe('00:23')
 }finally{vi.useRealTimers()}
})
it('reuses the image lightbox for accessible video controls and a session-scoped download',async()=>{
 const reply={kind:'odyssey-video-generation',ok:true,sessionId:'video-session',video:{name:'生成视频.mp4',
  path:'附件-0123456789abcdef/0123456789abcdef-生成视频.mp4',ratio:'9:16',elapsedMs:62_300}}
 await render({kind:'tool-result',callId:'video',call:{name:'video_generate'},content:[{type:'text',text:JSON.stringify(reply)}]})
 const opener=host.querySelector('button[aria-label="预览视频"]')
 expect(opener).not.toBeNull()
 expect(host.querySelector('figcaption').textContent).toBe('用时 01:02')
 opener.focus()
 await fire(opener,'click')
 const lightbox=document.querySelector('[data-image-preview-dialog]')
 const player=lightbox.querySelector('video')
 expect(player.controls).toBe(false)
 expect(lightbox.querySelector('button[aria-label="播放"]')).not.toBeNull()
 expect(lightbox.querySelector('video').autoplay).toBe(false)
 const link=lightbox.querySelector('a')
 expect(new URL(link.href).searchParams.get('sessionId')).toBe('video-session')
 expect(new URL(link.href).searchParams.get('download')).toBe('1')
 const button=name=>lightbox.querySelector('button[aria-label="'+name+'"]')
 const icons=[button('播放'),button('静音'),button('更多播放选项'),link]
 for(const action of icons){
  const icon=action.querySelector('svg')
  expect(icon.getAttribute('viewBox')).toBe('0 0 24 24')
  expect(icon.getAttribute('aria-hidden')).toBe('true')
  expect(action.classList.contains('odyssey-video-control')).toBe(true)
 }
 expect(lightbox.querySelector('button[aria-label*="全屏"]')).toBeNull()
 await fire(button('静音'),'click')
 expect(player.muted).toBe(true)
 await react.act(()=>player.dispatchEvent(new page.window.Event('volumechange')))
 expect(button('取消静音').querySelector('path').getAttribute('d')).toContain('Z M16 9l5 6')
 await fire(button('取消静音'),'click')
 expect(player.muted).toBe(false)
 await fire(button('更多播放选项'),'click')
 expect(button('更多播放选项').getAttribute('aria-expanded')).toBe('true')
 const menu=lightbox.querySelector('[role=menu]')
 expect(menu.textContent).toContain('播放速度')
 await fire([...menu.querySelectorAll('button')].find(element=>element.textContent==='1.5×'),'click')
 expect(player.playbackRate).toBe(1.5)
 expect(button('更多播放选项').getAttribute('aria-expanded')).toBe('false')
 await react.act(()=>window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})))
 expect(document.querySelector('[data-image-preview-dialog]')).toBeNull()
 expect(document.activeElement).toBe(opener)
})
it('describes a silent clip in the audio control without presenting a volume action',async()=>{
 const reply={kind:'odyssey-video-generation',ok:true,sessionId:'silent',video:{path:'附件-0123456789abcdef/0123456789abcdef-生成视频.mp4',
  ratio:'9:16',generate_audio:false}}
 await render({kind:'tool-result',callId:'silent',call:{name:'video_generate'},content:[{type:'text',text:JSON.stringify(reply)}]})
 await fire(host.querySelector('button[aria-label="预览视频"]'),'click')
 const audio=document.querySelector('button[aria-label="此视频无音轨"]')
 expect(audio.disabled).toBe(true)
 expect(audio.title).toBe('此视频无音轨')
 expect(audio.querySelector('path').getAttribute('d')).toContain('Z M16 9l5 6')
})
it('omits redundant captions and renders the live field plus solid breathing star',async()=>{
 await render(pending)
 expect(host.querySelector('figcaption')).toBeNull()
 expect(host.textContent).toBe('正在生成图片')
 expect(host.querySelector('canvas[data-odyssey-image-flow]')).not.toBeNull()
 expect(host.querySelector('svg').getAttribute('fill')).toBe('currentColor')
 await react.act(()=>root.render(jsx.jsx(ImageGenerationOutputs,{nodes:[{kind:'tool-call',data:{root:{...done,isError:true}}}],running:false,t:v=>v})))
 expect(host.querySelector('canvas')).toBeNull()
})
it('displays safe video failure reasons on the card in the selected language',async()=>{
 document.documentElement.dataset.odysseyLocale='en'
 await render({kind:'tool-result',callId:'video-failed',call:{name:'video_generate'},isError:true,
  content:[{type:'text',text:'Error: 视频参数与方舟模型要求不匹配。（方舟错误码：InvalidParameter.TaskTypeConstraint）'}]})
 expect(host.querySelector('[role=status]').textContent).toBe('The video settings are incompatible with the Ark model.')
})
it.each([
 ['zh','本 5 小时可用额度不足','本 5 小时可用额度不足'],
 ['en','本周可用额度不足','Weekly quota is too low for this request.'],
 ['zh','月度总池可用量不足','月度总池可用量不足'],
 ['zh','upstream error at /private/test-account/config','图片生成失败'],
])('explains recognized image quota failures in %s and keeps other errors private',async(locale,error,message)=>{
 document.documentElement.dataset.odysseyLocale=locale
 await render({...done,isError:true,content:[{type:'text',text:'Error: '+error+' 请求编号 fixture-123'}]})
 expect(host.querySelector('[role=status]').textContent).toBe(message)
})
it('keeps image context-menu anchors out of page flow so opening a menu cannot add a viewport scrollbar',async()=>{
 await render(done)
 const inFlowExtras=()=>[...document.body.children].filter(el=>el!==host&&el.getAttribute('role')!=='menu'&&!['fixed','absolute'].includes(window.getComputedStyle(el).position))
 expect(inFlowExtras()).toEqual([])
 await fire(host.querySelector('img'),'contextmenu',{clientX:20,clientY:30})
 expect(document.querySelector('[role=menu]')).not.toBeNull()
 expect(inFlowExtras()).toEqual([])
 await react.act(()=>window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true})))
 expect(document.querySelector('[role=menu]')).toBeNull()
 expect(inFlowExtras()).toEqual([])
})
it('uses the shared menu for thumbnails and lightboxes, keeps Escape local, and acts on original bytes',async()=>{
 const original=new Uint8Array([1,2,3]),action=window.dshDesktop.imageAction
 vi.stubGlobal('fetch',vi.fn(async()=>new Response(original,{headers:{'Content-Type':'image/png'}})))
 await render(done)
 const options=()=>[...document.querySelectorAll('[role=menuitem]')].map(el=>el.textContent)
 await fire(host.querySelector('img'),'contextmenu',{clientX:20,clientY:30})
 expect(options()).toEqual(['复制图片','下载图片'])
 await fire(document.querySelector('[data-odyssey-image-action=copy]').closest('button'),'click')
 expect(action).toHaveBeenLastCalledWith({action:'copy',name:'原图.png',data:original})
 await fire(host.querySelector('button[data-variant=single]'),'click')
 let dialog=document.querySelector('[role=dialog]')
 expect(dialog).not.toBeNull()
 await fire(dialog.querySelector('img'),'contextmenu',{clientX:50,clientY:60})
 expect(options()).toEqual(['复制图片','下载图片'])
 expect(dialog.querySelector('[role=menu]')).not.toBeNull()
 await react.act(()=>window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true})))
 expect(document.querySelector('[role=menu]')).toBeNull();expect(document.querySelector('[role=dialog]')).not.toBeNull()
 await fire(dialog.querySelector('img'),'contextmenu')
 await fire(document.querySelector('[data-odyssey-image-action=download]').closest('button'),'click')
 expect(action).toHaveBeenLastCalledWith({action:'download',name:'原图.png',data:original})
 expect(fetch).toHaveBeenLastCalledWith('blob:http://localhost/original')
})
it('shows the same actions on ordinary gallery images and copies the image that was right-clicked',async()=>{
 document.documentElement.lang='en'
 const first=new Uint8Array([1,2,3]),second=new Uint8Array([4,5,6])
 vi.stubGlobal('fetch',vi.fn(async src=>new Response(src.endsWith('/first')?first:second,{headers:{'Content-Type':'image/png'}})))
 host=document.createElement('div');document.body.append(host);root=createRoot(host)
 const images=[{attachment:{...image,attachmentId:'first',name:'First.png'}},{attachment:{...image,attachmentId:'second',name:'Second.png'}}]
 await react.act(()=>root.render(jsx.jsx(ImageGallery,{images,labels,load:async file=>'blob:http://localhost/'+file.attachmentId})))
 const thumbnails=host.querySelectorAll('img')
 await fire(thumbnails[0],'contextmenu',{clientX:20,clientY:30})
 await fire(thumbnails[1],'contextmenu',{clientX:40,clientY:50})
 expect([...document.querySelectorAll('[role=menuitem]')].map(el=>el.textContent)).toEqual(['Copy Image','Download Image'])
 await fire(document.querySelector('[data-odyssey-image-action=copy]').closest('button'),'click')
 expect(window.dshDesktop.imageAction).toHaveBeenCalledExactlyOnceWith({action:'copy',name:'Second.png',data:second})
 expect(document.querySelector('[role=menu]')).toBeNull()
})

it('shows actual delivered pixel dimensions and aspect ratio only with the matching image attachment',async()=>{
 const attachment={...image,width:1600,height:900};const receipt={kind:'odyssey-image-generation',ok:true,image:attachment}
 await render({...done,content:[{type:'text',text:JSON.stringify(receipt)},{type:'image',attachment}]})
 expect(host.querySelector('figcaption')?.textContent).toBe('1600 × 900 像素 · 16:9')
 const failed={kind:'tool-call',data:{root:{...done,isError:true,content:[]}}}
 await react.act(()=>root.render(jsx.jsx(ImageGenerationOutputs,{nodes:[failed],running:false,t:v=>v})))
 expect(host.querySelector('figcaption')).toBeNull()
})
