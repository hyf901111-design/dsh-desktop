import { mountImageContextMenu } from './image-context-menu.mjs'

/** Project native tool lifecycle, including nested code-mode calls, into one image card. */
export function imageGenerationCalls(nodes,running){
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
   const requestedRatio=video?.ratio??args.ratio
   const ratio=isVideo?(/^(?:16:9|9:16|1:1|4:3|3:4|21:9)$/.test(requestedRatio??'')?requestedRatio.replace(':',' / '):'16 / 9'):
    state==='completed'&&image.width>0&&image.height>0?`${image.width} / ${image.height}`:state==='running'?'2 / 3':args.size==='1536x1024'?'3 / 2':args.size==='1024x1536'?'2 / 3':'1 / 1'
   calls.set(root.callId,{id:root.callId,state,ratio,...(isVideo&&{isVideo:true}),...(root.isError && errorText && {error:errorText.slice(0,240)}),...state==='completed'?(video?{video}:{image,...receipt.factory&&{factory:receipt.factory}}):{}})
  }
  for(const child of root.subCalls??[])visit(child)
 }
 for(const node of nodes??[])if(node.kind==='tool-call')visit(node.data?.root)
 return [...calls.values()]
}

export const IMAGE_GENERATION_CSS=`
.odyssey-image-generations{display:flex;flex-direction:column;align-items:flex-start;gap:16px;margin:12px 0 4px;max-width:100%}
.odyssey-image-generation{width:min(220px,100%);margin:0;color:var(--dsw-alias-label-primary,#25272d)}
.odyssey-image-generation[data-state=completed]{width:min(440px,100%)}
.odyssey-image-generation-stage{position:relative;aspect-ratio:var(--image-ratio,1);overflow:hidden;border-radius:14px;isolation:isolate;background:#ececec;display:grid;place-items:center;border:1px solid color-mix(in srgb,currentColor 7%,transparent)}
.odyssey-image-generation-stage canvas{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
.odyssey-image-generation[data-state=running] .odyssey-image-generation-stage::after{content:'';position:absolute;inset:45% 0 0;background:linear-gradient(to bottom,transparent,#ecececaa);pointer-events:none}
.odyssey-image-generation-status{display:flex;align-items:center;gap:7px;position:absolute;left:14px;bottom:12px;max-width:calc(100% - 28px);color:#424242;font:500 13px/20px var(--odyssey-font-ui,system-ui,sans-serif);text-shadow:0 1px 8px #ffffff66}
.odyssey-image-generation-status svg{width:16px;height:16px;flex:none;transform-origin:center}
.odyssey-image-generation[data-state=running] .odyssey-image-generation-status{z-index:1}
.odyssey-image-generation[data-state=running] .odyssey-image-generation-status svg{animation:odyssey-image-breathe 3s ease-in-out infinite}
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
.odyssey-video-viewer{height:100%;min-height:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px}
.odyssey-video-viewer video{display:block;width:min(100%,1080px);max-height:calc(100% - 48px);object-fit:contain;border-radius:12px;background:#141414}
.odyssey-video-viewer a{color:#fff;border-radius:8px;padding:7px 14px;background:#353537;text-decoration:none;font:500 13px system-ui,sans-serif}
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

function GeneratedConversationVideo({video,en}){
 const h=react.createElement
 const [open,setOpen]=react.useState(false)
 const params=new URLSearchParams({sessionId:video.sessionId,path:video.path})
 const url='/sidebar/file?'+params.toString()
 const label=en?'Preview video':'预览视频'
 return h(react.Fragment,null,
  h('button',{type:'button',className:'odyssey-video-open','aria-label':label,onClick:()=>setOpen(true)},
   h('video',{src:url,preload:'metadata',muted:true,playsInline:true,'aria-hidden':true}),
   h('span',{'aria-hidden':true},h('svg',{viewBox:'0 0 24 24',fill:'currentColor'},h('path',{d:'M8 5.5v13L19 12Z'})))),
  open&&h(_deepseek_ai_dsh_client_ui_attachment.ImageLightbox,{onClose:()=>setOpen(false),
   labels:{dialog:label,close:en?'Close preview':'关闭预览'}},
   h('div',{className:'odyssey-video-viewer'},
    h('video',{src:url,preload:'metadata',controls:true,playsInline:true,'aria-label':label}),
    h('a',{href:url+'&download=1',download:video.name??'video.mp4'},en?'Download video':'下载视频'))))
}

function ImageGenerationCards({calls,loadImage,t}){
 if(!calls.length)return null
 const jsx=react_jsx_runtime.jsx,jsxs=react_jsx_runtime.jsxs,en=document.documentElement.dataset.odysseyLocale==='en'
 function completed(call){
  if(call.video)return jsx(GeneratedConversationVideo,{video:call.video,en})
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
  if(call.state==='failed'&&call.error){
   const message=call.error.replace(/^Error:\s*/,'').replace(/ 请求编号 [a-z\d_-]+$/i,'').trim()
   if(Object.hasOwn(quotaFailures,message))return en?quotaFailures[message]:message
  }
  return labelFor(call)
 }
 return jsx('div',{className:'odyssey-image-generations',children:calls.map(call=>jsx('figure',{className:'odyssey-image-generation','data-state':call.state,'data-image-call-id':call.id,style:{'--image-ratio':call.ratio},'aria-label':labelFor(call),children:
  call.state==='completed'?completed(call):jsxs('div',{className:'odyssey-image-generation-stage','aria-busy':call.state==='running',children:[call.state==='running'&&jsx('canvas',{'data-odyssey-image-flow':'','aria-hidden':true}),jsxs('div',{className:'odyssey-image-generation-status',role:'status','aria-live':'polite',children:[jsx('svg',{viewBox:'0 0 24 24',fill:'currentColor','aria-hidden':true,children:jsx('path',{d:'M12 2C13.4 8.3 15.7 10.6 22 12C15.7 13.4 13.4 15.7 12 22C10.6 15.7 8.3 13.4 2 12C8.3 10.6 10.6 8.3 12 2Z'})}),statusLabel(call)]})]})
 },call.id))})
}

function ImageGenerationOutputs({nodes,running,loadImage,t}){
 return react_jsx_runtime.jsx(ImageGenerationCards,{calls:imageGenerationCalls(nodes,running),loadImage,t})
}

export function patchImageGenerationClient(source){
 const marker='/* ODYSSEY_CONVERSATION_IMAGE_GENERATION_V4 */'
 const replace=(before,after)=>{if(source.split(before).length!==2)throw Error('Image generation client anchor drifted: '+before.slice(0,90));source=source.replace(before,()=>after)}
 const functions=`${marker}\n${imageGenerationCalls.toString()}\n${GeneratedConversationImage.toString()}\n${GeneratedConversationVideo.toString()}\n${ImageGenerationCards.toString()}\n${ImageGenerationOutputs.toString()}\n${mountImageContextMenu.toString()}\nif(typeof document!=='undefined'&&!document.getElementById('odyssey-image-generation-style')){const style=document.createElement('style');style.id='odyssey-image-generation-style';style.textContent=${JSON.stringify(IMAGE_GENERATION_CSS)};document.head.append(style)}\n`
 const current=source.indexOf(marker)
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
 replace(call,`(0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, {children:[(0, react_jsx_runtime.jsx)(ImageGenerationOutputs, {nodes:activityNodes, running: entry.running, loadImage:seatProps.loadImage, t}),${call}]})`)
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
