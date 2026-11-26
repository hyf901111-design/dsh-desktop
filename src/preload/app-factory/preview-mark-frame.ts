import type { FactoryPreviewMarkRegion as Region, FactoryPreviewMarkTarget as Target } from '../../shared/app-factory-preview-marks'

export type MarkLayoutChange = 'viewport'|'content'
export type MarkPlacement = Pick<Target,'kind'|'path'|'region'|'viewport'|'anchor'>
type LocatedMark = {id:string; target:MarkPlacement}
export type MarkFrameCommand =
  | {op:'watch'; enabled:boolean}
  | {op:'locate'; kind:Target['kind']; region:Region}
  | {op:'positions'; marks:LocatedMark[]}
  | {op:'reveal'; target:MarkPlacement}
  | {op:'scroll'; x:number; y:number; dx:number; dy:number}

/** Serialized into both kinds of sandboxed preview; it has access only to this document. */
export function installPreviewMarkInspection(changed:(reason:MarkLayoutChange)=>void) {
  const route=()=>((location.protocol==='about:'?'index.html':location.pathname.replace(/^\//,'') || 'index.html')+location.search+location.hash).slice(0,512)
  const viewport=()=>({width:innerWidth,height:innerHeight,scrollX,scrollY})
  const round=(n:number)=>Math.round(n*1e6)/1e6
  function selector(element:Element) {
    const parts:string[]=[]
    let current:Element|null=element
    while(current && current!==document.documentElement) {
      if(current.id && current.id.length<=100 && document.getElementById(current.id)===current) {
        parts.unshift('#'+CSS.escape(current.id));break
      }
      let part=CSS.escape(current.localName)
      const parent:Element|null=current.parentElement
      if(parent) {
        const siblings=[...parent.children].filter(s=>s.localName===current!.localName)
        const cls=[...current.classList].find(name=>name.length<=48 && siblings.every(s=>s===current || !s.classList.contains(name)))
        if(cls)part+='.'+CSS.escape(cls)
        else if(siblings.length>1)part+=`:nth-of-type(${siblings.indexOf(current)+1})`
      }
      parts.unshift(part);current=parent
    }
    const value=parts.join(' > ')
    return value.length<=512?value:''
  }
  function hit(x:number,y:number) {
    const el=document.elementFromPoint(x,y)
    if(!el || el===document.documentElement || el===document.body)return null
    return el.closest('button,a[href],input,textarea,select,[role="button"]') || el.closest('canvas,img,svg') || el
  }
  function describe(el:Element) {
    const named=el.getAttribute('aria-label') || ('labels' in el && (el as HTMLInputElement).labels?.[0]?.innerText) || el.getAttribute('alt') || el.getAttribute('title') || el.getAttribute('placeholder')
    const own=[...el.childNodes].flatMap(n=>n.nodeType===Node.TEXT_NODE?[n.textContent]:[]).join(' ')
    const label=named || (el.matches('button,a,[role="button"],h1,h2,h3,h4,h5,h6,label,p') ? (el as HTMLElement).innerText : own)
    return {tag:el.localName.slice(0,40),selector:selector(el),text:(label||'').replace(/\s+/g,' ').trim().slice(0,180)}
  }
  function locate(kind:Target['kind'],region:Region):Target {
    const left=region.x*innerWidth,top=region.y*innerHeight,width=(region.width||0)*innerWidth,height=(region.height||0)*innerHeight
    const found:Element[]=[]
    const add=(el:Element|null)=>{if(el && !found.includes(el))found.push(el)}
    add(hit(left+width/2,top+height/2))
    if(kind==='rect') {
      // Sample the actually painted elements. A covered or hidden label is never a target.
      for(const fy of [.03,.25,.5,.75,.97])for(const fx of [.03,.25,.5,.75,.97])add(hit(left+width*fx,top+height*fy))
    }
    let anchor=found[0]
    while(anchor && found.some(el=>!anchor!.contains(el)))anchor=anchor.parentElement??undefined
    if(kind==='rect' && document.body) {
      // A small caption between sample points can still be inside the selected area.
      const walker=document.createTreeWalker(anchor??document.body,NodeFilter.SHOW_TEXT),range=document.createRange()
      for(let i=0;i<600 && found.length<40;i++) {
        const text=walker.nextNode(),el=text?.parentElement
        if(!text)break
        if(!el || !text.textContent?.trim() || el.closest('script,style') || found.includes(el))continue
        range.selectNodeContents(text)
        for(const box of range.getClientRects()) {
          const l=Math.max(left,box.left),t=Math.max(top,box.top),r=Math.min(left+width,box.right),b=Math.min(top+height,box.bottom)
          if(l>=r || t>=b)continue
          const painted=document.elementFromPoint((l+r)/2,(t+b)/2)
          if(painted && el.contains(painted) && el.checkVisibility({checkOpacity:true,checkVisibilityCSS:true}))add(hit((l+r)/2,(t+b)/2)??el)
          break
        }
      }
    }
    const described=found.map(describe),elements=[...described.filter(e=>e.text),...described.filter(e=>!e.text)].slice(0,12)
    const target:Target={kind,region,path:route(),viewport:viewport(),elements}
    if(anchor && anchor!==document.body && anchor!==document.documentElement) {
      const box=anchor.getBoundingClientRect(),css=selector(anchor)
      if(css && box.width>0 && box.height>0 && left>=box.left-1 && top>=box.top-1 && left+width<=box.right+1 && top+height<=box.bottom+1) {
        target.anchor={selector:css,region:{x:round((left-box.left)/box.width),y:round((top-box.top)/box.height),
          ...(kind==='rect'?{width:round(width/box.width),height:round(height/box.height)}:{})}}
      }
    }
    return target
  }
  function anchorElement(target:MarkPlacement) {
    if(!target.anchor?.selector)return null
    try{return document.querySelector(target.anchor.selector)}catch{return null}
  }
  function position(target:MarkPlacement):Region|null {
    if(target.path!==route() || !innerWidth || !innerHeight)return null
    let {x,y,width=0,height=0}=target.region
    let left=0,top=0,right=innerWidth,bottom=innerHeight
    if(target.anchor) {
      const element=anchorElement(target)
      if(!element || !element.checkVisibility({checkVisibilityCSS:true}))return null
      const box=element.getBoundingClientRect(),r=target.anchor.region
      if(!box.width || !box.height)return null
      x=box.x+r.x*box.width;y=box.y+r.y*box.height;width=(r.width||0)*box.width;height=(r.height||0)*box.height
      for(let parent=element.parentElement;parent && parent!==document.documentElement && parent!==document.body;parent=parent.parentElement) {
        const style=getComputedStyle(parent),bounds=parent.getBoundingClientRect()
        if(style.overflowX!=='visible'){left=Math.max(left,bounds.left);right=Math.min(right,bounds.right)}
        if(style.overflowY!=='visible'){top=Math.max(top,bounds.top);bottom=Math.min(bottom,bounds.bottom)}
      }
    } else {
      // For document whitespace or a region spanning unrelated elements use the captured document coordinates.
      x=x*target.viewport.width+target.viewport.scrollX-scrollX;y=y*target.viewport.height+target.viewport.scrollY-scrollY
      width*=target.viewport.width;height*=target.viewport.height
    }
    if(x+width<left || x>right || y+height<top || y>bottom || right<left || bottom<top)return null
    const endX=Math.min(right,x+width),endY=Math.min(bottom,y+height)
    x=Math.max(left,x);y=Math.max(top,y)
    return {x:x/innerWidth,y:y/innerHeight,...(target.kind==='rect'?{width:(endX-x)/innerWidth,height:(endY-y)/innerHeight}:{})}
  }
  function scroll(command:Extract<MarkFrameCommand,{op:'scroll'}>) {
    let x=command.dx,y=command.dy
    for(let el=hit(command.x*innerWidth,command.y*innerHeight);el && el!==document.body && el!==document.documentElement;el=el.parentElement) {
      const style=getComputedStyle(el),beforeX=el.scrollLeft,beforeY=el.scrollTop
      if(/auto|scroll/.test(style.overflowX))el.scrollLeft+=x
      if(/auto|scroll/.test(style.overflowY))el.scrollTop+=y
      x-=el.scrollLeft-beforeX;y-=el.scrollTop-beforeY
      if(!x && !y)return
    }
    window.scrollBy({left:x,top:y,behavior:'instant'})
  }
  let stopWatching:(()=>void)|undefined
  function watch(enabled:boolean) {
    if(!enabled){stopWatching?.();stopWatching=undefined;return}
    if(stopWatching)return
    let frame=0,reason:MarkLayoutChange='content'
    const notify=(next:MarkLayoutChange)=>{
      if(next==='viewport')reason=next
      if(!frame)frame=requestAnimationFrame(()=>{frame=0;changed(reason);reason='content'})
    }
    const moved=()=>notify('viewport'),observer=new MutationObserver(()=>notify('content'))
    const events=new AbortController(),opts={capture:true,passive:true,signal:events.signal}
    document.addEventListener('scroll',moved,opts)
    for(const name of ['resize','hashchange','popstate'])window.addEventListener(name,moved,opts)
    observer.observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['class','style','hidden']})
    stopWatching=()=>{events.abort();observer.disconnect();cancelAnimationFrame(frame)}
  }
  return (command:MarkFrameCommand)=>{
    switch(command.op) {
      case 'watch':return watch(command.enabled)
      case 'locate':return locate(command.kind,command.region)
      case 'positions':return command.marks.map(mark=>({id:mark.id,region:position(mark.target)}))
      case 'scroll':return scroll(command)
      case 'reveal':{
        const target=command.target
        if(target.path!==route() || position(target))return
        const element=anchorElement(target)
        if(element)element.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'})
        else if(!target.anchor)window.scrollTo({left:target.viewport.scrollX,top:target.viewport.scrollY,behavior:'instant'})
        return
      }
    }
  }
}
