import type { FactoryBundleEdit } from '../../shared/app-factory-bundle'

// Serialized into the deployed site's document. The built assets and page handlers
// stay in place; saved presentation changes belong to this project's version.
export function installFactoryBundleEdits(edits:FactoryBundleEdit[]) {
  function start() {
    const sheet=document.createElement('style')
    document.head.append(sheet)
    let route='', visible:FactoryBundleEdit[]=[]
    const originals=new Map<Node,{before:string; applied:string; attribute?:string}>()
    const read=(node:Node,attr?:string)=>attr?(node as Element).getAttribute(attr)??'':node.textContent??''
    const write=(node:Node,value:string,attr?:string)=>{if(attr)(node as Element).setAttribute(attr,value);else node.textContent=value}
    function label(el:Element):{node:Node; attribute?:string}|undefined {
      if(el instanceof HTMLInputElement)return {node:el,attribute:['button','submit','reset'].includes(el.type)?'value':'placeholder'}
      if(el instanceof HTMLTextAreaElement)return {node:el,attribute:'placeholder'}
      if(el instanceof HTMLImageElement)return {node:el,attribute:'alt'}
      // Changing a label must preserve nested icons, input elements and event listeners.
      const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT)
      let only:Node|undefined
      while(walker.nextNode()){
        const node=walker.currentNode
        if(!node.textContent?.trim() || node.parentElement?.closest('svg,script,style'))continue
        if(only)return
        only=node
      }
      if(only)return {node:only}
      if(el.hasAttribute('aria-label'))return {node:el,attribute:'aria-label'}
    }
    function refresh() {
      frame=0
      const path=((location.pathname.replace(/^\//,'')||'index.html')+location.search+location.hash).slice(0,512)
      if(path!==route){
        route=path
        visible=edits.filter(edit=>edit.path===route)
        const css=sheet.sheet
        if(css){
          while(css.cssRules.length)css.deleteRule(0)
          for(const edit of visible){
            if(!edit.styles)continue
            try{
              const i=css.insertRule(':is('+edit.selector+'):where('+edit.tag+'){}',css.cssRules.length)
              const style=(css.cssRules[i] as CSSStyleRule).style
              for(const [key,value] of Object.entries(edit.styles))style.setProperty(key,value,'important')
            }catch{ /* This selector is unavailable in this version of the site. */ }
          }
        }
      }
      const active=new Set<Node>()
      for(const edit of visible){
        if(edit.text===undefined)continue
        let el:Element|null
        try{el=document.querySelector(edit.selector)}catch{continue}
        if(!el || el.localName!==edit.tag)continue
        const target=label(el)
        if(!target)continue
        const {node,attribute}=target
        active.add(node)
        const value=read(node,attribute)
        if(value===edit.text)continue
        const previous=originals.get(node)
        originals.set(node,{before:previous?.applied===value?previous.before:value,applied:edit.text,attribute})
        write(node,edit.text,attribute)
      }
      for(const [node,old] of originals){
        if(active.has(node))continue
        if(node.isConnected && read(node,old.attribute)===old.applied)write(node,old.before,old.attribute)
        originals.delete(node)
      }
    }
    let frame=0
    const queue=()=>{if(!frame)frame=requestAnimationFrame(refresh)}
    new MutationObserver(queue).observe(document.documentElement,{childList:true,subtree:true,characterData:true,attributes:true,
      attributeFilter:['id','class','placeholder','value','aria-label','alt']})
    window.addEventListener('hashchange',queue)
    window.addEventListener('popstate',queue)
    ;(window as Window & {navigation?:EventTarget}).navigation?.addEventListener('navigatesuccess',queue)
    refresh()
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true})
  else start()
}

