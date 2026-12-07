export function EworkImageLightbox({src,alt,labels,onClose,index=0,total=1,onPrevious,onNext,children,runtime}) {
 const {react,portal}=runtime,h=react.createElement,root=react.useRef(null),close=react.useRef(null),actions=react.useRef(null)
 actions.current={onClose,onPrevious,onNext,index,total}
 const english=document.documentElement.dataset.odysseyLocale==='en'||document.documentElement.lang?.startsWith('en')
 react.useEffect(()=>{
  const opener=document.activeElement
  close.current?.focus({preventScroll:true})
  const keydown=event=>{
   const a=actions.current
   if(event.ctrlKey||event.metaKey||event.altKey)return
   if(event.key==='Escape'){event.preventDefault();event.stopImmediatePropagation();a.onClose()}
   else if(a.total>1&&(event.key==='ArrowLeft'||event.key==='ArrowRight')){
    event.preventDefault();event.stopImmediatePropagation()
    if(event.key==='ArrowLeft'&&a.index>0)a.onPrevious?.()
    if(event.key==='ArrowRight'&&a.index<a.total-1)a.onNext?.()
   }else if(event.key==='Tab'){
    const buttons=[...root.current.querySelectorAll('button:not(:disabled), a[href], input:not(:disabled), video[controls]')]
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
 const button=(direction,label,disabled,action,path)=>h('button',{type:'button','data-image-preview-control':direction,'aria-label':label,disabled,onClick:action},icon(path))
 return portal(h('div',{ref:root,'data-image-preview-dialog':'',role:'dialog','aria-modal':true,'aria-label':labels.dialog},
  h('style',null,runtime.css),
  h('div',{'data-image-preview-mask':'','aria-hidden':true,onMouseDown:onClose}),
  h('div',{'data-image-preview-frame':''},
   children??h('img',{'data-image-preview-image':'',src,alt}),
   total>1&&h(react.Fragment,null,
    button('previous',english?'Previous image':'上一张图片',index<=0,onPrevious,'m14 6-6 6 6 6'),
    button('next',english?'Next image':'下一张图片',index>=total-1,onNext,'m10 6 6 6-6 6'))),
  h('button',{ref:close,type:'button','data-image-preview-control':'close','aria-label':labels.close,onClick:onClose},icon('M6 6l12 12M18 6 6 18')),
  total>1&&h('div',{'data-image-preview-counter':'',role:'status','aria-live':'polite','aria-atomic':true},(index+1)+' / '+total)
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
[data-image-preview-image]{display:block;max-width:calc(100% - 112px);max-height:100%;object-fit:contain;border-radius:10px}
[data-image-preview-control]{position:absolute;display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;width:40px;height:40px;min-width:40px;padding:0;line-height:1;border:1px solid rgba(255,255,255,.1);border-radius:50%;background:rgba(60,60,62,.75);color:#fff;cursor:pointer;transition:background .15s,opacity .15s;backdrop-filter:blur(12px)}
[data-image-preview-control]>svg{display:block;flex:none;width:20px;height:20px;pointer-events:none}
[data-image-preview-control]:hover:not(:disabled){background:rgba(100,100,104,.85)}[data-image-preview-control]:disabled{opacity:.3;cursor:default}[data-image-preview-control]:focus-visible,[data-image-preview-retry]:focus-visible{outline:2px solid #72baff;outline-offset:3px}
[data-image-preview-control=close]{top:20px;right:20px}[data-image-preview-control=previous]{left:0;top:calc(50% - 20px)}[data-image-preview-control=next]{right:0;top:calc(50% - 20px)}
[data-image-preview-counter]{position:absolute;bottom:20px;left:50%;transform:translateX(-50%);font:400 13px/24px system-ui;padding:2px 12px;border-radius:14px;background:rgba(35,35,38,.75);color:#fff;font-variant-numeric:tabular-nums}
[data-image-preview-retry],[data-image-preview-loading]{font:400 14px/24px system-ui;color:#fff;background:rgba(35,35,38,.8);border:0;border-radius:8px;padding:12px 20px}
@media(max-width:600px){[data-image-preview-dialog]{padding:64px 16px}[data-image-preview-image]{max-width:calc(100% - 96px)}[data-image-preview-control=close]{top:12px;right:12px}}
@media(prefers-reduced-motion:reduce){[data-image-preview-control]{transition:none}}`
