export function ConversationActivityTicker({prefix,detail,kind,inline=false,streamKey}) {
 const viewport=react.useRef(null),track=react.useRef(null),outgoing=react.useRef(null),copy=react.useRef(null)
 const previous=react.useRef(null)
 const text=typeof detail==='string' && detail.trim() ? detail : ''
 react.useLayoutEffect(()=>()=>{previous.current?.animation?.cancel();previous.current=null},[])
 react.useLayoutEffect(()=>{
  const frame=viewport.current,strip=track.current,prior=outgoing.current,current=copy.current
  if(!frame){previous.current?.animation?.cancel();previous.current=null;return}
  const motion=window.matchMedia('(prefers-reduced-motion: reduce)')
  const translate=x=>'translateX('+x+'px)'
  const measure=()=>{
   const bounds=frame.getBoundingClientRect(),content=current.getBoundingClientRect()
   if(!bounds.width)return
   const last=previous.current, sameFrame=last?.frame===frame
   if(sameFrame && last.text===text && last.streamKey===streamKey && last.width===content.width && last.viewportWidth===bounds.width && last.reduced===motion.matches)return
   let start=sameFrame ? content.left-bounds.left : 0
   const target=Math.min(0,bounds.width-content.width)
   const replacement=sameFrame && (streamKey!==last.streamKey || streamKey==null && !text.startsWith(last.text))
   last?.animation?.cancel()
   const state={frame,text,streamKey,width:content.width,viewportWidth:bounds.width,reduced:motion.matches}
   previous.current=state
   const settle=()=>{
    if(previous.current!==state)return
    prior.hidden=true
    prior.firstChild.textContent=''
    strip.style.transform=translate(target)
    frame.toggleAttribute('data-fade-start',target < -0.5)
    frame.removeAttribute('data-fade-end')
    state.animation=null
   }
   frame.toggleAttribute('data-overflow',target < -0.5)
   if(motion.matches){settle();return}
   // Keep the outgoing fragment exactly where it was painted. A faster update
   // can replace an incoming entry in flight without restarting the transition.
   if(replacement && (prior.hidden || start<=0)){
    const visibleEnd=Math.min(bounds.width,Math.max(0,start+last.width))
    prior.hidden=false
    prior.style.width=visibleEnd+'px'
    prior.firstChild.textContent=last.text
    prior.firstChild.style.transform=translate(start)
    start=current.getBoundingClientRect().left-strip.getBoundingClientRect().left
   }
   if(start<=target+0.5){settle();return}
   const leading=current.getBoundingClientRect().left-strip.getBoundingClientRect().left
   const enterMs=Math.max(0,start)/Math.max(0.25,bounds.width/420)
   const scrollMs=Math.min(6000,(Math.min(start,0)-target)/0.075)
   const duration=enterMs+scrollMs
   const frames=[{transform:translate(start-leading)}]
   if(enterMs>0 && scrollMs>0)frames.push({transform:translate(-leading),offset:enterMs/duration})
   frames.push({transform:translate(target-leading)})
   // Retarget from the displayed position, including when a token arrives
   // mid-animation. One finite pass leaves the newest characters in view.
   strip.style.transform=translate(target-leading)
   frame.toggleAttribute('data-fade-start',!prior.hidden || target < -0.5)
   frame.toggleAttribute('data-fade-end',start+content.width>bounds.width+0.5)
   state.animation=strip.animate(frames,{duration,easing:'linear'})
   // Start on this frame. Waiting for the implicit start can postpone every
   // animation when a model delivers a fresh token on each animation frame.
   if(document.timeline.currentTime!=null)state.animation.startTime=document.timeline.currentTime
   state.animation.onfinish=settle
  }
  measure()
  const observer=new ResizeObserver(measure)
  observer.observe(frame);observer.observe(current)
  motion.addEventListener('change',measure)
  return ()=>{observer.disconnect();motion.removeEventListener('change',measure)}
 },[text,streamKey])
 return react.createElement(inline?'span':'div',{'data-activity-line':'',...inline?{}:{'data-conversation-live-activity':kind,role:'status','aria-live':'polite','aria-atomic':true}},
  react.createElement('span',{'data-activity-prefix':''},prefix),
  text && react.createElement('span',{ref:viewport,'data-activity-viewport':'',title:text},
   react.createElement('span',{ref:track,'data-activity-track':''},
    react.createElement('span',{ref:outgoing,'data-activity-outgoing':'','aria-hidden':true,hidden:true},react.createElement('span')),
    react.createElement('span',{ref:copy,'data-activity-copy':''},text))))
}

export function ConversationOwnerActivityText({children,detail,streamKey,prefix,kind,...props}) {
 const english=document.documentElement.dataset.odysseyLocale==='en'||document.documentElement.lang?.startsWith('en')
 return react.createElement('span',props,react.createElement(ConversationActivityTicker,{inline:true,prefix:prefix??(english?'Working…':'处理中…'),detail,streamKey,kind}))
}

export const activityTickerCss=String.raw`
[data-activity-line]{display:flex;align-items:baseline;gap:8px;min-width:0;max-width:100%;line-height:20px;text-align:start}
[data-activity-prefix]{flex:none;white-space:nowrap}
[data-activity-viewport]{display:block;flex:1 1 0;min-width:0;overflow:hidden;white-space:nowrap;color:var(--dsw-alias-label-secondary,#626870);--activity-left:0px;--activity-right:0px}
[data-activity-viewport][data-fade-start]{--activity-left:min(16px,12%)}
[data-activity-viewport][data-fade-end]{--activity-right:min(16px,12%)}
[data-activity-viewport]:is([data-fade-start],[data-fade-end]){mask-image:linear-gradient(to right,transparent,#000 var(--activity-left),#000 calc(100% - var(--activity-right)),transparent)}
[data-activity-track]{display:flex;align-items:baseline;width:max-content;direction:ltr}
[data-activity-copy],[data-activity-outgoing]>span{display:block;flex:none;width:max-content}
[data-activity-outgoing]{display:block;flex:none;overflow:hidden;margin-right:12px}
[data-activity-outgoing][hidden]{display:none}
`
