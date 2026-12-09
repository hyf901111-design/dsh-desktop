export function EworkImageLightbox({src,alt,labels,onClose,index=0,total=1,onPrevious,onNext,onDownload,downloadName,children,runtime}) {
 const {react,portal}=runtime,h=react.createElement,root=react.useRef(null),close=react.useRef(null),actions=react.useRef(null)
 const viewport=react.useRef(null),drag=react.useRef(null)
 const fittedGeometry={scale:1,x:0,y:0,limitX:0,limitY:0,fitPercent:null,canDownload:false,index,src}
 const [zoom,setZoom]=react.useState('fit'),[measuredGeometry,setGeometry]=react.useState(fittedGeometry)
 const geometry=measuredGeometry.index===index&&measuredGeometry.src===src?measuredGeometry:fittedGeometry
 const [dragging,setDragging]=react.useState(false)
 actions.current={onClose,onPrevious,onNext,index,total}
 const english=document.documentElement.dataset.odysseyLocale==='en'||document.documentElement.lang?.startsWith('en')
 const loadedImage=()=>viewport.current?.querySelector('[data-image-preview-image]')
 const downloadableUrl=image=>{
  if(!image?.naturalWidth)return null
  const source=image.currentSrc||image.src
  if(/^(?:blob:|data:image\/)/iu.test(source))return source
  const url=new URL(source,document.baseURI)
  return url.origin===window.location.origin&&['https:','http:'].includes(url.protocol)?url.href:null
 }
 const measure=(ratio,previous)=>{
  const stage=viewport.current,image=loadedImage()
  if(!image?.naturalWidth||!image.offsetWidth)return fittedGeometry
  const imageStyle=getComputedStyle(image)
  const width=parseFloat(imageStyle.width),height=parseFloat(imageStyle.height)
  const fitPercent=100*width/image.naturalWidth,canDownload=Boolean(downloadableUrl(image))
  if(ratio==='fit')return {...fittedGeometry,fitPercent,canDownload}
  const scale=Number(ratio)/fitPercent
  const limitX=Math.max(0,(width*scale-stage.clientWidth)/2)
  const limitY=Math.max(0,(height*scale-stage.clientHeight)/2)
  return {...fittedGeometry,scale,limitX,limitY,fitPercent,canDownload,x:Math.max(-limitX,Math.min(limitX,previous.x)),y:Math.max(-limitY,Math.min(limitY,previous.y))}
 }
 react.useEffect(()=>{
  drag.current=null;setDragging(false);setZoom('fit');setGeometry(measure('fit',{x:0,y:0}))
 },[index,src])
 react.useEffect(()=>{
  const stage=viewport.current
  if(!stage||typeof ResizeObserver==='undefined')return
  const observer=new ResizeObserver(()=>setGeometry(previous=>measure(zoom,previous)))
  observer.observe(stage)
  return()=>observer.disconnect()
 },[zoom])
 react.useEffect(()=>{
  const opener=document.activeElement
  close.current?.focus({preventScroll:true})
  const keydown=event=>{
   const a=actions.current
   if(event.ctrlKey||event.metaKey||event.altKey)return
   if(event.key==='Escape'){event.preventDefault();event.stopImmediatePropagation();a.onClose()}
   else if(a.total>1&&event.target?.tagName!=='SELECT'&&(event.key==='ArrowLeft'||event.key==='ArrowRight')){
    event.preventDefault();event.stopImmediatePropagation()
    if(event.key==='ArrowLeft'&&a.index>0)a.onPrevious?.()
    if(event.key==='ArrowRight'&&a.index<a.total-1)a.onNext?.()
   }else if(event.key==='Tab'){
    const buttons=[...root.current.querySelectorAll('button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), video[controls]')]
    // A navigation button can become disabled (or a retry button disappear)
    // while focused. Recover to an enabled control instead of tabbing behind the modal.
    const current=buttons.indexOf(document.activeElement)
    const next=event.shiftKey?(current<=0?buttons.length-1:current-1):(current+1)%buttons.length
    event.preventDefault();buttons[next]?.focus()
   }
  }
  window.addEventListener('keydown',keydown,true)
  return()=>{window.removeEventListener('keydown',keydown,true);if(opener instanceof HTMLElement&&opener.isConnected)opener.focus({preventScroll:true})}
 },[])
 const icon=path=>h('svg',{width:20,height:20,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',strokeWidth:1.5,strokeLinecap:'round',strokeLinejoin:'round','aria-hidden':true},h('path',{d:path}))
 const button=(direction,label,disabled,action,path)=>h('button',{type:'button','data-image-preview-control':direction,'aria-label':label,title:label,disabled,onClick:action},icon(path))
 const zoomLevels=[25,50,75,100,150,200,300,400]
 const currentPercent=zoom==='fit'?geometry.fitPercent:Number(zoom)
 // CSS layout can round a fitted image by a fraction of a pixel.
 const zoomOut=currentPercent==null?undefined:zoomLevels.findLast(level=>level<currentPercent-.01)
 const zoomIn=currentPercent==null?undefined:zoomLevels.find(level=>level>currentPercent+.01)
 const percentage=currentPercent==null?'—':currentPercent<1?'<1%':Math.round(currentPercent)+'%'
 const fitLabel=english?'Fit to window':'适应窗口'
 const zoomLabel=english?'Current zoom '+percentage:'当前缩放 '+percentage
 const changeZoom=ratio=>{
  drag.current=null;setDragging(false);setZoom(ratio);setGeometry(measure(ratio,{x:0,y:0}))
 }
 const download=()=>{
  if(onDownload)return onDownload()
  const image=loadedImage()
  const url=downloadableUrl(image)
  if(!url)return
  const name=(downloadName||image.alt).split(/[\\/]/u).pop()?.replace(/[\p{Cc}<>:"|?*]/gu,'_').trim()
  const link=document.createElement('a')
  link.href=url;link.download=name||'image'
  document.body.append(link)
  try{link.click()}finally{link.remove()}
 }
 const canPan=geometry.limitX>0||geometry.limitY>0
 const endDrag=event=>{if(drag.current?.id===event.pointerId){drag.current=null;setDragging(false)}}
 return portal(h('div',{ref:root,'data-image-preview-dialog':'',role:'dialog','aria-modal':true,'aria-label':labels.dialog},
  h('style',null,runtime.css),
  h('div',{'data-image-preview-mask':'','aria-hidden':true,onMouseDown:onClose}),
  h('div',{'data-image-preview-toolbar':''},
   h('div',{'data-image-preview-zoom-controls':''},
    button('zoom-out',english?'Zoom out':'缩小',zoomOut===undefined,()=>changeZoom(String(zoomOut)),'M5 12h14'),
    h('button',{type:'button','data-image-preview-zoom':'',disabled:zoom==='fit',
     'aria-label':zoom==='fit'?zoomLabel:fitLabel,'aria-description':zoom==='fit'?undefined:zoomLabel,title:zoom==='fit'?undefined:fitLabel,
     onClick:()=>changeZoom('fit')},percentage),
    button('zoom-in',english?'Zoom in':'放大',zoomIn===undefined,()=>changeZoom(String(zoomIn)),'M5 12h14M12 5v14')),
   total>1&&h('div',{'data-image-preview-counter':'',role:'status','aria-live':'polite','aria-atomic':true},(index+1)+' / '+total)),
  h('div',{'data-image-preview-frame':''},
   h('div',{ref:viewport,'data-image-preview-viewport':'','data-can-pan':canPan,'data-dragging':dragging,
    style:{'--preview-scale':geometry.scale,'--preview-x':geometry.x+'px','--preview-y':geometry.y+'px'},
    onLoadCapture:()=>setGeometry(previous=>measure(zoom,previous)),onDragStart:event=>event.preventDefault(),
    onPointerDown:event=>{
     if(!canPan||event.button!==0||!event.target.matches('[data-image-preview-image]'))return
     event.preventDefault();event.currentTarget.setPointerCapture(event.pointerId)
     drag.current={id:event.pointerId,clientX:event.clientX,clientY:event.clientY,x:geometry.x,y:geometry.y}
     setDragging(true)
    },onPointerMove:event=>{
     const start=drag.current
     if(start?.id!==event.pointerId)return
     const x=start.x+event.clientX-start.clientX,y=start.y+event.clientY-start.clientY
     setGeometry(previous=>({...previous,x:Math.max(-previous.limitX,Math.min(previous.limitX,x)),y:Math.max(-previous.limitY,Math.min(previous.limitY,y))}))
    },onPointerUp:endDrag,onPointerCancel:endDrag,onLostPointerCapture:endDrag},
    children??h('img',{'data-image-preview-image':'',src,alt})),
   total>1&&h(react.Fragment,null,
    button('previous',english?'Previous image':'上一张图片',index<=0,onPrevious,'m14 6-6 6 6 6'),
    button('next',english?'Next image':'下一张图片',index>=total-1,onNext,'m10 6 6 6-6 6'))),
  h('div',{'data-image-preview-actions':''},
   button('download',english?'Download original image':'下载原图',!onDownload&&!geometry.canDownload,download,'M12 4v11m-4-4 4 4 4-4M5 16v4h14v-4'),
   h('button',{ref:close,type:'button','data-image-preview-control':'close','aria-label':labels.close,title:labels.close,onClick:onClose},icon('M6 6l12 12M18 6 6 18')))
 ),document.body)
}

export function EworkGalleryImage({attachment,load,release,initialSrc,labels,runtime}) {
 const {react}=runtime,h=react.createElement,[src,setSrc]=react.useState(initialSrc??null),[error,setError]=react.useState(false),[attempt,setAttempt]=react.useState(0)
 react.useEffect(()=>{
  let live=true,loadedUrl
  setError(false);setSrc(attempt===0?initialSrc??null:null)
  if(attempt===0&&initialSrc)return
  Promise.resolve().then(()=>load(attachment)).then(url=>{
   if(!live){release?.(url);return}
   loadedUrl=url
   setSrc(url)
  }).catch(()=>{if(live)setError(true)})
  return()=>{live=false;if(loadedUrl)release?.(loadedUrl)}
 },[attachment,load,release,initialSrc,attempt])
 if(error)return h('button',{type:'button','data-image-preview-retry':'',onClick:()=>{setSrc(null);setAttempt(n=>n+1)}},labels.loadFailed)
 return src?h('img',{'data-image-preview-image':'',src,alt:attachment.name??labels.image,onError:()=>setError(true)}):h('div',{'data-image-preview-loading':'',role:'status'},labels.loading)
}

export const IMAGE_PREVIEW_CSS=`[data-image-preview-dialog]{position:fixed;inset:0;z-index:2147483500;display:flex;align-items:center;justify-content:center;padding:64px 80px;box-sizing:border-box;color:#fff;isolation:isolate}
[data-image-preview-mask]{position:absolute;inset:0;z-index:-1;background:rgba(0,0,0,.68);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px)}
[data-image-preview-frame]{position:relative;display:flex;align-items:center;justify-content:center;width:100%;height:calc(100vh - 128px);max-width:1440px;pointer-events:none}
[data-image-preview-frame]>*{pointer-events:auto}
[data-image-preview-frame]>[data-image-preview-viewport]{position:absolute;inset:0;overflow:hidden;display:flex;align-items:center;justify-content:center;pointer-events:none}
[data-image-preview-viewport]>*{pointer-events:auto}
[data-image-preview-image]{display:block;max-width:calc(100% - 112px);max-height:100%;object-fit:contain;border-radius:10px;transform:translate(var(--preview-x,0px),var(--preview-y,0px)) scale(var(--preview-scale,1));user-select:none}
[data-image-preview-viewport][data-can-pan=true] [data-image-preview-image]{cursor:grab;touch-action:none}
[data-image-preview-viewport][data-dragging=true] [data-image-preview-image]{cursor:grabbing}
[data-image-preview-control]{position:absolute;z-index:1;display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;width:40px;height:40px;min-width:40px;padding:0;line-height:1;border:1px solid rgba(255,255,255,.1);border-radius:50%;background:rgba(60,60,62,.75);color:#fff;cursor:pointer;transition:background .15s,opacity .15s;backdrop-filter:blur(12px)}
[data-image-preview-control]>svg{display:block;flex:none;width:20px;height:20px;pointer-events:none}
[data-image-preview-control]:hover:not(:disabled){background:rgba(100,100,104,.85)}[data-image-preview-control]:disabled{opacity:.3;cursor:default}[data-image-preview-control]:focus-visible,[data-image-preview-retry]:focus-visible{outline:2px solid #72baff;outline-offset:3px}
[data-image-preview-control=previous]{left:0;top:calc(50% - 20px)}[data-image-preview-control=next]{right:0;top:calc(50% - 20px)}
[data-image-preview-actions]{position:absolute;z-index:1;top:20px;right:20px;display:flex;align-items:center;gap:8px}
[data-image-preview-actions] [data-image-preview-control]{position:static;width:44px;height:44px;min-width:44px}
[data-image-preview-toolbar]{position:absolute;z-index:1;bottom:16px;left:50%;transform:translateX(-50%);color:#fff}
[data-image-preview-zoom-controls]{display:flex;align-items:center;gap:4px;padding:4px;border-radius:999px;background:rgba(35,35,38,.9);backdrop-filter:blur(12px)}
[data-image-preview-zoom-controls] [data-image-preview-control]{position:static;border:0;background:rgba(255,255,255,.12);backdrop-filter:none}
[data-image-preview-zoom-controls] [data-image-preview-control]:hover:not(:disabled){background:rgba(255,255,255,.23)}
[data-image-preview-zoom-controls] [data-image-preview-control]:focus-visible{outline-offset:2px}
[data-image-preview-counter]{position:absolute;top:50%;left:calc(100% + 8px);transform:translateY(-50%);font:400 13px/24px system-ui;padding:0 8px;border-radius:999px;background:rgba(35,35,38,.86);font-variant-numeric:tabular-nums;white-space:nowrap}
[data-image-preview-zoom]{box-sizing:border-box;height:40px;min-width:57px;padding:0 5px;border:0;border-radius:999px;background:transparent;color:#fff;font:500 14px system-ui;font-variant-numeric:tabular-nums;cursor:pointer}
[data-image-preview-zoom]:hover:not(:disabled){background:rgba(255,255,255,.1)}
[data-image-preview-zoom]:disabled{opacity:1;cursor:default}
[data-image-preview-zoom]:focus-visible{outline:2px solid #72baff;outline-offset:2px}
[data-image-preview-retry],[data-image-preview-loading]{font:400 14px/24px system-ui;color:#fff;background:rgba(35,35,38,.8);border:0;border-radius:8px;padding:12px 20px}
@media(max-width:600px){[data-image-preview-dialog]{padding:64px 16px}[data-image-preview-image]{max-width:calc(100% - 96px)}[data-image-preview-actions]{top:12px;right:12px}}
@media(prefers-reduced-motion:reduce){[data-image-preview-control]{transition:none}}`
