import { mountImageContextMenu } from './image-context-menu.mjs'
import { commonRatios, ratios, requestedImageSize, validImageOutputSize } from '../../packages/dsh-research-task-runtime/image-output-size.js'
import { readImageFactoryContext } from '../../packages/dsh-research-task-runtime/image-factory-context.js'
import { authoredInstruction } from '../../packages/dsh-research-task-runtime/client-web-scope.js'
import { requestedVideoRatio, seedanceFailureMessages, videoRatios } from '../../packages/dsh-research-task-runtime/seedance-profile.js'

function generationTurnText(order,nodeStore,turn){
 if(turn==null)return ''
 for(let i=order.length-1;i>=0;i--){
  const node=nodeStore.get(order[i])
  if(node?.kind==='user'&&(node.data?.turn??node.location?.turn?.turn??node.location?.turn)===turn)
   return contentParts(node.data?.content??[]).text
 }
 return ''
}

function generationShape(args,request,isVideo,completed){
 if(isVideo){
  const ratio=completed?.ratio??requestedVideoRatio(authoredInstruction(request))??args.ratio
  return (videoRatios.includes(ratio)?ratio:'16:9').split(':').join(' / ')
 }
 if(completed?.width>0&&completed?.height>0)return completed.width+' / '+completed.height
 const canvas=readImageFactoryContext(request)
 const text=canvas?.text??request
 const explicit=(!canvas||canvas.operation==='generate')&&requestedImageSize(text,true)
 if(explicit)return explicit.width+' / '+explicit.height
 if(canvas)return canvas.width+' / '+canvas.height
 if(args.size==='1536x1024')return '3 / 2'
 if(args.size==='1024x1536')return '2 / 3'
 if(args.size==='1024x1024')return '1 / 1'
 const assumed=requestedImageSize(text)||requestedImageSize(typeof args.prompt==='string'?args.prompt:'')
 return assumed?assumed.width+' / '+assumed.height:'1 / 1'
}

/** Project native tool lifecycle, including nested code-mode calls, into one image card. */
export function imageGenerationCalls(nodes,running,request=''){
 const calls=new Map()
 function visit(root){
  if(!root)return
  const name=root.name??root.call?.name
  const isVideo=name==='video_generate'
  if((name==='image_generate'||isVideo)&&typeof root.callId==='string'){
   let args={};try{args=JSON.parse(root.argsRaw??root.call?.argsRaw??'{}')}catch{}
   let receipt
   for(const block of root.content??[])if(block.type==='text'){try{const value=JSON.parse(block.text);if(value.kind===(isVideo?'odyssey-video-generation':'odyssey-image-generation')&&value.ok===true)receipt=value}catch{}}
   const image=(root.content??[]).find(block=>block.type==='image'&&block.attachment?.attachmentId===receipt?.image?.attachmentId)?.attachment
   const video=isVideo&&/^[a-z\d_-]{1,256}$/i.test(receipt?.sessionId??'')&&/^附件-[a-f0-9]{16}\/[a-f0-9]{16}-生成视频\.mp4$/u.test(receipt?.video?.path??'')?{...receipt.video,sessionId:receipt.sessionId}:undefined
   const errorText=(root.content??[]).filter(b=>b.type==='text').map(b=>b.text).join(' ')
   const stopped=root.error?.code==='interrupted'||root.isError&&/已取消|cancelled|canceled/i.test(errorText)
   const state=stopped?'cancelled':root.isError?'failed':image||video?'completed':'kind'in root?'failed':running?'running':'interrupted'
   const ratio=generationShape(args??{},request,isVideo,video??image)
   calls.set(root.callId,{id:root.callId,state,ratio,...(isVideo&&{isVideo:true}),...(root.isError && errorText && {error:errorText.slice(0,240)}),...state==='completed'?(video?{video}:{image,...receipt.factory&&{factory:receipt.factory}}):{}})
  }
  for(const child of root.subCalls??[])visit(child)
 }
 for(const node of nodes??[])if(node.kind==='tool-call')visit(node.data?.root)
 return [...calls.values()]
}

export const IMAGE_GENERATION_CSS=`
.odyssey-image-generations{display:flex;flex-direction:column;align-items:flex-start;gap:16px;margin:12px 0 4px;max-width:100%}
.odyssey-image-generation{width:min(500px,100%,calc(min(68vh,580px) * var(--image-ratio-factor,1)));margin:0;color:var(--dsw-alias-label-primary,#25272d)}
.odyssey-image-generation-stage{box-sizing:border-box;position:relative;aspect-ratio:var(--image-ratio,1);overflow:hidden;border-radius:14px;isolation:isolate;background:#ececec;display:grid;place-items:center;border:1px solid color-mix(in srgb,currentColor 7%,transparent)}
.odyssey-image-generation-stage canvas{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
.odyssey-image-generation[data-state=running] .odyssey-image-generation-stage::after{content:'';position:absolute;inset:45% 0 0;background:linear-gradient(to bottom,transparent,#ecececaa);pointer-events:none}
.odyssey-image-generation-status{display:flex;align-items:center;gap:7px;position:absolute;left:14px;bottom:12px;max-width:calc(100% - 28px);color:#424242;font:500 13px/20px var(--odyssey-font-ui,system-ui,sans-serif);text-shadow:0 1px 8px #ffffff66}
.odyssey-image-generation-status svg{width:16px;height:16px;flex:none;transform-origin:center}
.odyssey-image-generation[data-state=running] .odyssey-image-generation-status{z-index:1}
.odyssey-image-generation[data-state=running] .odyssey-image-generation-status svg{animation:odyssey-image-breathe 3s ease-in-out infinite}
.odyssey-video-generation-footer{position:absolute;inset:auto 14px 12px;z-index:1;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:4px 8px}
.odyssey-video-generation-footer .odyssey-image-generation-status{position:static;max-width:100%}
.odyssey-video-generation-progress{display:inline-flex;align-items:center;gap:6px;margin-inline-start:auto;white-space:nowrap;font-size:12px;font-weight:500;font-variant-numeric:tabular-nums}
.odyssey-video-generation-elapsed{text-align:end;font-variant-numeric:tabular-nums}
.odyssey-image-generation[data-state=failed] .odyssey-image-generation-stage,.odyssey-image-generation[data-state=cancelled] .odyssey-image-generation-stage,.odyssey-image-generation[data-state=interrupted] .odyssey-image-generation-stage{background:var(--dsw-alias-bg-l1,#f4f4f6)}
.odyssey-image-generation-result{border-radius:18px;overflow:hidden;max-width:100%}
.odyssey-image-generation-result [data-align]{display:block;width:100%}
.odyssey-image-generation-result button[data-variant=single]{width:100%!important;height:auto!important;aspect-ratio:var(--image-ratio,1);max-width:none;max-height:none;border-radius:18px}
.odyssey-image-generation figcaption{margin-top:6px;font:400 12px/18px var(--odyssey-font-ui,system-ui,sans-serif);color:var(--dsw-alias-label-secondary,#6d6c73)}
.odyssey-image-generation-result img{display:block;width:100%;max-width:100%;height:100%;object-fit:contain}
.odyssey-video-open{position:relative;width:100%;aspect-ratio:var(--image-ratio,16 / 9);border:0;border-radius:14px;overflow:hidden;background:#1f1f1f;color:white;cursor:pointer;padding:0}
.odyssey-video-open video{width:100%;height:100%;object-fit:contain;display:block;pointer-events:none}
.odyssey-video-open span{position:absolute;inset:0;display:grid;place-items:center}
.odyssey-video-open svg{width:42px;height:42px;padding:10px;border-radius:50%;background:#000a}
.odyssey-video-viewer{--video-toolbar-height:44px;position:relative;width:min(calc(100vw - 40px),1080px,max(276px,calc((100vh - 128px - var(--video-toolbar-height)) * var(--video-aspect))));height:100%;min-height:0;display:flex;flex-direction:column;align-items:stretch;justify-content:center;color:#f5f5f5}
.odyssey-video-viewport{display:grid;place-items:center;flex:0 1 auto;min-height:0;overflow:hidden;border-radius:12px 12px 0 0;background:#141414}
.odyssey-video-viewer video{display:block;width:100%;height:auto;max-height:calc(100vh - 128px - var(--video-toolbar-height));object-fit:contain;cursor:pointer}
.odyssey-video-controls{
 --video-control-size:32px;container-type:inline-size;box-sizing:border-box;display:flex;align-items:center;
 gap:4px;flex:none;min-height:var(--video-toolbar-height);padding:4px 8px;border-radius:0 0 12px 12px;background:#242424;
}
.odyssey-video-control,.odyssey-video-options{flex:none;inline-size:var(--video-control-size);block-size:var(--video-control-size)}
.odyssey-video-control{
 box-sizing:border-box;appearance:none;display:grid;place-items:center;margin:0;padding:0;border:0;border-radius:8px;
 background:transparent;color:inherit;text-decoration:none;line-height:1;cursor:pointer;
}
.odyssey-video-control:not(:disabled):is(:hover,:focus-visible,[aria-expanded=true]){background:color-mix(in srgb,currentColor 12%,transparent)}
.odyssey-video-control:not(:disabled):active{background:color-mix(in srgb,currentColor 20%,transparent)}
.odyssey-video-control:focus-visible{outline:2px solid currentColor;outline-offset:-2px}
.odyssey-video-control:disabled{color:#919191;cursor:default}
.odyssey-video-control>svg{display:block;inline-size:18px;block-size:18px;pointer-events:none}
.odyssey-video-progress{flex:1;min-width:24px;margin:0 3px;accent-color:#eee;cursor:pointer}
.odyssey-video-clock{flex:none;white-space:nowrap;padding-inline:2px;color:#ccc;font:500 11px/16px var(--odyssey-font-ui,system-ui,sans-serif);font-variant-numeric:tabular-nums}
.odyssey-video-options{display:flex;align-items:center;justify-content:center}
@container(max-width:284px){.odyssey-video-control,.odyssey-video-options{--video-control-size:28px}.odyssey-video-clock{font-size:10px}}
body[data-ds-dark-theme] .odyssey-image-generation .odyssey-image-generation-stage{background:#202020}
body[data-ds-dark-theme] .odyssey-image-generation[data-state=running] .odyssey-image-generation-stage::after{background:linear-gradient(to bottom,transparent,#202020b3)}
body[data-ds-dark-theme] .odyssey-image-generation-status{color:#fff;text-shadow:0 1px 8px #0009}
/* The shared Menu still renders an anchor span when anchor=null. A body-level
   span after the full-height app would add a line box and a viewport scrollbar. */
body .odyssey-image-menu-anchor{position:fixed;top:0;left:0;width:0;height:0}
body [role=menu]:has([data-odyssey-image-action]){z-index:2147483001}
.odyssey-image-action-notice{position:fixed;bottom:24px;left:50%;transform:translateX(-50%);z-index:2147483002;padding:10px 16px;border-radius:10px;background:var(--odyssey-menu,#333);color:var(--odyssey-text,#fff);box-shadow:var(--odyssey-menu-shadow);font:400 13px/20px var(--odyssey-font-ui,system-ui,sans-serif);pointer-events:none}
@keyframes odyssey-image-breathe{0%,100%{opacity:.66;transform:scale(.93)}50%{opacity:1;transform:scale(1.02)}}
@media(prefers-reduced-motion:reduce){.odyssey-image-generation-status svg{animation:none!important}}
`

function GeneratedConversationImage({image,loadImage,t}){
 const jsx=react_jsx_runtime.jsx
 return jsx('div',{className:'odyssey-image-generation-result',children:jsx(_deepseek_ai_dsh_client_ui_attachment.ImageGallery,{
  images:[{attachment:image}],load:loadImage??(()=>Promise.reject(new Error(t('image.serviceUnavailable')))),
  align:'start',labels:messageImageLabels(t)
 })})
}

function GeneratedConversationVideo({video,en,aspect}){
 const h=react.createElement
 const {Menu,IconPlayOutline16}=_deepseek_ai_dsh_client_ui_primitives
 const [open,setOpen]=react.useState(false)
 const [menu,setMenu]=react.useState(false)
 const [playing,setPlaying]=react.useState(false)
 const [muted,setMuted]=react.useState(false)
 const [duration,setDuration]=react.useState(0)
 const [time,setTime]=react.useState(0)
 const [rate,setRate]=react.useState(1)
 const player=react.useRef(null)
 const hasAudio=video.generate_audio!==false
 const labelFor=(zh,enText)=>en?enText:zh
 const closeMenu=react.useCallback(()=>setMenu(false),[])
 const params=new URLSearchParams({sessionId:video.sessionId,path:video.path})
 const url='/sidebar/file?'+params.toString()
 const label=labelFor('预览视频','Preview video')
 function close(){
  if(menu){closeMenu();return}
  setOpen(false)
  setTime(0)
  setPlaying(false)
 }
 function togglePlayback(){
  const media=player.current
  if(!media)return
  if(media.paused)void media.play().catch(()=>{})
  else media.pause()
 }
 function toggleMute(){
  if(player.current)player.current.muted=!player.current.muted
 }
 function clock(seconds){
  const value=Math.floor(seconds)
  return Math.floor(value/60)+':'+String(value%60).padStart(2,'0')
 }
 const control=(name,icon,onClick,extra)=>h('button',{type:'button',className:'odyssey-video-control','aria-label':name,title:name,onClick,...extra},icon)
 const icon=(d,strokeWidth=1.8)=>h('svg',{viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',strokeWidth,
  strokeLinecap:'round',strokeLinejoin:'round','aria-hidden':true,focusable:'false'},h('path',{d}))
 const soundIcon='M3 9v6h4l5 4V5L7 9H3Z '+(muted||!hasAudio?'M16 9l5 6m0-6-5 6':'M16 9a4 4 0 0 1 0 6m3-9a8 8 0 0 1 0 12')
 const more=labelFor('更多播放选项','More playback options')
 const download=labelFor('下载视频','Download video')
 return h(react.Fragment,null,
  h('button',{type:'button',className:'odyssey-video-open','aria-label':label,onClick:()=>setOpen(true)},
   h('video',{src:url,preload:'metadata',muted:true,playsInline:true,'aria-hidden':true}),
   h('span',{'aria-hidden':true},h(IconPlayOutline16))),
  open&&h(_deepseek_ai_dsh_client_ui_attachment.ImageLightbox,{onClose:close,
   labels:{dialog:label,close:labelFor('关闭预览','Close preview')}},
   h('div',{className:'odyssey-video-viewer',style:{'--video-aspect':aspect}},
    h('div',{className:'odyssey-video-viewport'},
     h('video',{ref:player,src:url,preload:'metadata',muted,playsInline:true,'aria-label':label,onClick:togglePlayback,
      onLoadedMetadata:({currentTarget:media})=>{setDuration(Number.isFinite(media.duration)?media.duration:0);media.playbackRate=rate},
      onDurationChange:({currentTarget:media})=>setDuration(Number.isFinite(media.duration)?media.duration:0),
      onTimeUpdate:({currentTarget:media})=>setTime(media.currentTime),
      onVolumeChange:({currentTarget:media})=>setMuted(media.muted),
      onPlay:()=>setPlaying(true),onPause:()=>setPlaying(false),onEnded:()=>setPlaying(false)})),
    h('div',{className:'odyssey-video-controls','aria-label':labelFor('视频播放控件','Video playback controls')},
     control(playing?labelFor('暂停','Pause'):labelFor('播放','Play'),icon(playing?'M9 5v14m6-14v14':'m7 5 12 7-12 7Z'),togglePlayback),
     h('input',{className:'odyssey-video-progress',type:'range',min:0,max:duration||1,step:'any',value:Math.min(time,duration),
      disabled:!duration,'aria-label':labelFor('视频进度','Video progress'),'aria-valuetext':clock(time)+' / '+clock(duration),
      onChange:event=>{const next=Number(event.currentTarget.value);if(player.current){player.current.currentTime=next;setTime(next)}}}),
     h('span',{className:'odyssey-video-clock','aria-hidden':true},clock(time)+' / '+clock(duration)),
     control(hasAudio?(muted?labelFor('取消静音','Unmute'):labelFor('静音','Mute')):labelFor('此视频无音轨','This video has no audio track'),
      icon(soundIcon),toggleMute,{disabled:!hasAudio}),
     h(Menu,{open:menu,align:'end',side:'top',compact:true,className:'odyssey-video-options',
      anchor:control(more,icon('M5 12h.01M12 12h.01M19 12h.01',3),()=>setMenu(value=>!value),{'aria-haspopup':'menu','aria-expanded':menu}),
      items:[{type:'label',id:'speed',text:labelFor('播放速度','Playback speed')},...[0.75,1,1.25,1.5,2].map(value=>({id:String(value),label:value+'×'}))],
      selectedId:String(rate),onClose:closeMenu,onSelect:id=>{const next=Number(id);if(player.current)player.current.playbackRate=next;setRate(next);closeMenu()}}),
     h('a',{className:'odyssey-video-control',href:url+'&download=1',download:video.name??'video.mp4','aria-label':download,title:download},
      icon('M12 3v12m-4-4 4 4 4-4M5 16v3a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-3'))))))
}

function formatVideoGenerationElapsed(elapsedMs){
 const seconds=Math.max(0,Math.floor(elapsedMs/1000))
 return [Math.floor(seconds/60),seconds%60].map(value=>String(value).padStart(2,'0')).join(':')
}

function VideoGenerationProgress({sessionId,callId,en}){
 const [progress,setProgress]=react.useState(null)
 const [now,setNow]=react.useState(Date.now)
 const phases=en?{preparing:'Preparing',submitted:'Submitted',queued:'Queued',running:'Generating',downloading:'Downloading',saving:'Saving'}:
  {preparing:'准备中',submitted:'已提交',queued:'排队中',running:'生成中',downloading:'下载中',saving:'保存中'}
 react.useEffect(()=>{
  if(!sessionId)return
  const controller=new AbortController()
  const query=new URLSearchParams({sessionId,callId})
  let nextPoll
  async function refresh(){
   try{
    const response=await fetch('/sherlock/video-generation/progress?'+query,{signal:controller.signal,mode:'same-origin'})
    if(response.ok){
     const {progress}=await response.json()
     if(!controller.signal.aborted&&Number.isFinite(progress?.startedAt)&&Object.hasOwn(phases,progress.phase)){
      setNow(Date.now())
      setProgress(progress)
     }
    }
   }catch{}
   if(!controller.signal.aborted)nextPoll=setTimeout(refresh,2000)
  }
  void refresh()
  const tick=setInterval(()=>setNow(Date.now()),1000)
  return ()=>{controller.abort();clearTimeout(nextPoll);clearInterval(tick)}
 },[sessionId,callId])
 const elapsed=progress?formatVideoGenerationElapsed(now-progress.startedAt):'--:--'
 const h=react.createElement
 return h('div',{className:'odyssey-video-generation-progress'},
  h('span',{role:'status',key:'phase'},phases[progress?.phase??'preparing']),
  h('span',{'aria-hidden':true,key:'separator'},'·'),
  h('span',{role:'timer',key:'elapsed','aria-label':en?'Elapsed time':'已用时',title:en?'Elapsed time':'已用时'},elapsed))
}

function ImageGenerationCards({calls,loadImage,t,sessionId}){
 if(!calls.length)return null
 const jsx=react_jsx_runtime.jsx,jsxs=react_jsx_runtime.jsxs,en=document.documentElement.dataset.odysseyLocale==='en'
 function completed(call){
  if(call.video){
   const {elapsedMs}=call.video
   return jsxs(react_jsx_runtime.Fragment,{children:[jsx(GeneratedConversationVideo,{video:call.video,en,aspect:ratioFactor(call.ratio)}),
    Number.isSafeInteger(elapsedMs)&&elapsedMs>=0&&jsx('figcaption',{className:'odyssey-video-generation-elapsed',children:
     (en?'Generated in ':'用时 ')+formatVideoGenerationElapsed(elapsedMs)})]})
  }
  const {image}=call
  let caption
  if(Number.isSafeInteger(image.width)&&image.width>0&&Number.isSafeInteger(image.height)&&image.height>0){
   let a=image.width,b=image.height
   while(b){const remainder=a%b;a=b;b=remainder}
   const ratio=image.width/a+':'+image.height/a
   caption=image.width+' × '+image.height+(en?' px':' 像素')+' · '+ratio
  }
  return jsxs(react_jsx_runtime.Fragment,{children:[jsx(GeneratedConversationImage,{image,loadImage,t}),caption&&jsx('figcaption',{children:caption})]})
 }
 const labels=en?{running:'Creating your image',completed:'Image ready',cancelled:'Image generation cancelled',failed:'Image generation failed',interrupted:'Image generation interrupted'}:{running:'正在生成图片',completed:'图片已生成',cancelled:'已取消生成',failed:'图片生成失败',interrupted:'图片生成已中断'}
 const videoLabels=en?{running:'Creating your video',completed:'Video ready',cancelled:'Video generation cancelled',failed:'Video generation failed',interrupted:'Video generation interrupted'}:{running:'正在生成视频',completed:'视频已生成',cancelled:'已取消视频生成',failed:'视频生成失败',interrupted:'视频生成已中断'}
 const labelFor=call=>(call.isVideo?videoLabels:labels)[call.state]
 const quotaFailures={
  '本 5 小时可用额度不足':'5-hour quota is too low for this request.',
  '本周可用额度不足':'Weekly quota is too low for this request.',
  '月度总池可用量不足':'Monthly shared quota is too low for this request.'
 }
 function statusLabel(call){
  if(call.error){
   const message=call.error.replace(/^Error:\s*/,'').replace(/ 请求编号 [a-z\d_-]+$/i,'').trim()
   if(call.isVideo){
    const copy=Object.values(seedanceFailureMessages).find(entry=>message===entry.zh||message.startsWith(entry.zh+'（方舟错误码：'))
    if(copy)return en?copy.en:copy.zh
   }
   if(call.state==='failed'&&Object.hasOwn(quotaFailures,message))return en?quotaFailures[message]:message
  }
  return labelFor(call)
 }
 function ratioFactor(ratio){const [width,height]=ratio.split('/').map(Number);return width/height}
 function stage(call){
  const running=call.state==='running'
  const videoRunning=running&&call.isVideo
  const status=jsxs('div',{className:'odyssey-image-generation-status',role:videoRunning?undefined:'status',children:[
   jsx('svg',{viewBox:'0 0 24 24',fill:'currentColor','aria-hidden':true,children:jsx('path',{d:'M12 2C13.4 8.3 15.7 10.6 22 12C15.7 13.4 13.4 15.7 12 22C10.6 15.7 8.3 13.4 2 12C8.3 10.6 10.6 8.3 12 2Z'})}),statusLabel(call)]})
  return jsxs('div',{className:'odyssey-image-generation-stage','aria-busy':running,children:[
   running&&jsx('canvas',{'data-odyssey-image-flow':'','aria-hidden':true}),
   videoRunning?jsxs('div',{className:'odyssey-video-generation-footer',children:[status,
    jsx(VideoGenerationProgress,{sessionId,callId:call.id,en},sessionId)]}):status]})
 }
 return jsx('div',{className:'odyssey-image-generations',children:calls.map(call=>jsx('figure',{className:'odyssey-image-generation','data-state':call.state,'data-image-call-id':call.id,style:{'--image-ratio':call.ratio,'--image-ratio-factor':ratioFactor(call.ratio)},'aria-label':labelFor(call),children:
  call.state==='completed'?completed(call):stage(call)
 },call.id))})
}

function ImageGenerationOutputs({nodes,running,loadImage,t,mediaRequest,sessionId}){
 return react_jsx_runtime.jsx(ImageGenerationCards,{calls:imageGenerationCalls(nodes,running,mediaRequest),loadImage,t,sessionId})
}

export function patchImageGenerationClient(source){
 const marker='/* ODYSSEY_CONVERSATION_IMAGE_GENERATION_V5 */'
 const replace=(before,after)=>{if(source.split(before).length!==2)throw Error('Image generation client anchor drifted: '+before.slice(0,90));source=source.replace(before,()=>after)}
 const functions=`${marker}
 const generationShape = (() => {
  const commonRatios=new Set(${JSON.stringify([...commonRatios])}),ratios=${JSON.stringify(ratios)},videoRatios=${JSON.stringify(videoRatios)};
  ${validImageOutputSize.toString()}
  ${requestedImageSize.toString()}
  ${readImageFactoryContext.toString()}
  ${authoredInstruction.toString()}
  ${requestedVideoRatio.toString()}
  return ${generationShape.toString()};
 })();
 ${generationTurnText.toString()}
 ${imageGenerationCalls.toString()}
 ${GeneratedConversationImage.toString()}
 ${GeneratedConversationVideo.toString()}
 const seedanceFailureMessages=${JSON.stringify(seedanceFailureMessages)};
 ${formatVideoGenerationElapsed.toString()}
 ${VideoGenerationProgress.toString()}
 ${ImageGenerationCards.toString()}
 ${ImageGenerationOutputs.toString()}
 ${mountImageContextMenu.toString()}
 if(typeof document!=='undefined'&&!document.getElementById('odyssey-image-generation-style')){const style=document.createElement('style');style.id='odyssey-image-generation-style';style.textContent=${JSON.stringify(IMAGE_GENERATION_CSS)};document.head.append(style)}
`
 const requestProp='entry:entry.running?{...entry,mediaRequest:generationTurnText(order,nodeStore,entry.turn)}:entry,'
 if(!source.includes(requestProp)){
  const anchor=/return \(0, react_jsx_runtime\.jsx\)\(ExecutionStatusGroup, \{\s+entry,\s+activityNodes,/.exec(source)?.[0]
  if(!anchor)throw Error('Media generation request anchor drifted')
  replace(anchor,anchor.replace('entry,',requestProp))
 }
 const current=source.search(/\/\* ODYSSEY_CONVERSATION_IMAGE_GENERATION_V[45] \*\//)
 if(current>=0){
  const end=source.indexOf('function ToolImageOutputs(',current)
  if(end<0)throw Error('Image generation boundary drifted')
  return source.slice(0,current)+functions+source.slice(end)
 }
 const registration='ctx.effect(() => ctx.locale.register(NS, {'
 replace(registration,'ctx.effect(() => mountImageContextMenu({jsx:react_jsx_runtime.jsx,Menu:_deepseek_ai_dsh_client_ui_primitives.Menu,createRoot:require("react-dom/client").createRoot,createPortal:react_dom.createPortal}));\n\t\t\t'+registration)
 const previous=source.search(/\/\* ODYSSEY_CONVERSATION_IMAGE_GENERATION_V[123] \*\//)
 if(previous>=0){const end=source.indexOf('function ToolImageOutputs(',previous);if(end<0)throw Error('Image generation legacy boundary drifted');return source.slice(0,previous)+functions+source.slice(end)}
 replace('function ToolImageOutputs(',functions+'function ToolImageOutputs(')
 const call='(0, react_jsx_runtime.jsx)(ToolImageOutputs, { nodes: activityNodes, openFile: seatProps.openFile, loadImage: seatProps.loadImage, t })'
 replace(call,`(0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, {children:[(0, react_jsx_runtime.jsx)(ImageGenerationOutputs, {nodes:activityNodes, running: entry.running, loadImage:seatProps.loadImage, t, sessionId:seatProps.annotationSessionId??seatProps.sessionId}),${call}]})`)
 // Native generated images own the new card. Keep screenshots/read_image in
 // the existing gallery, including code-mode context projections.
 const start=source.indexOf('function toolImageOutputs('),end=source.indexOf(marker,start)
 const segment=source.slice(start,end)
 const before='if (root.kind === "tool-result" && !root.isError) collect(root.content, root.call?.argsRaw);'
 if(segment.split(before).length!==2)throw Error('Image generation output collector anchor drifted')
 source=source.slice(0,start)+segment.replace(before,`if ((root.name ?? root.call?.name) === 'image_generate') { for (const block of root.content ?? []) if(block.type === 'image' && block.attachment) linkedImages.add(block.attachment.attachmentId); }
                else ${before}`)+source.slice(end)
 return source
}
