import {isFactoryAppId, type FactoryAppId} from '../../shared/navigation-shortcuts'
import {factoryCatalogChanged, getFactoryApp, getFactoryProfile, listFactoryApps} from './catalog'
import {factoryProjects as projects} from './projects'
import {appFactoryOpening, mountAppFactoryPreview} from './runtime'
import {openFactoryBundle, readFactoryPreviewLibrary} from './deployment'
import {readCompareKnowledgeFile} from './document-compare/knowledge'
import {completeFactoryAppAi} from './ai'

// The panel renderer only knows menu labels and IDs. It never receives source,
// credentials, a storage object or a way to pick a different release.
export function factoryPanelTabs() {
  return getFactoryProfile()===null ? undefined : listFactoryApps()
    .filter(app=>app.rightPanel && app.releaseId).map(({id,name})=>({id,name}))
}
export function factoryPanelIcon(id:string) {
  const app=isFactoryAppId(id) && getFactoryApp(id)
  return app && app.rightPanel ? app.icon : undefined
}

function bindPanel(host:HTMLElement,id:FactoryAppId) {
  const doc=host.ownerDocument, win=doc.defaultView!
  let preview:ReturnType<typeof mountAppFactoryPreview>|undefined
  let generation=0, displayed='', writes=Promise.resolve()
  const refresh=()=>{
    const owner=getFactoryProfile(), listing=getFactoryApp(id)
    const releaseId=listing?.rightPanel && listing.releaseId
    const key=owner && releaseId ? owner+':'+releaseId : ''
    if(key===displayed)return
    const token=++generation
    displayed=key
    preview?.dispose()
    preview=undefined
    host.replaceChildren()
    if(!owner||!releaseId)return
    const current=()=>host.isConnected && token===generation && owner===getFactoryProfile()
    const check=()=>{if(!current())throw Error('当前应用已切换。')}
    const report=()=>{
      if(!current())return
      const error=doc.createElement('p')
      error.setAttribute('role','alert')
      error.textContent=doc.documentElement.dataset.odysseyLocale==='en'?'Could not load or save the app. Reopen this tab.':'应用加载或保存失败，请重新打开此标签页。'
      if(!preview)host.replaceChildren(error)
      else if(!host.querySelector('[role=alert]'))host.prepend(error)
    }
    host.append(appFactoryOpening(doc))
    void writes.then(async()=>{
      if(!current())return
      const [version,initial]=await Promise.all([projects.version(owner,id,releaseId),projects.readData(owner,id,'published')])
      if(!current())return
      if(!version?.releaseNumber || version.versionId!==releaseId || !version.html)throw Error('未找到已发布版本。')
      preview=mountAppFactoryPreview(host,version.html,{initial,apply(change) {
        if(!current())return
        const write=writes.then(()=>projects.updateData(owner,id,'published',change))
        writes=write.catch(report)
        return write
      }},{owner,projectId:id,scope:'published',open:openFactoryBundle},async assetId=>{
        check()
        const asset=await projects.readAsset(owner,id,assetId,releaseId)
        check()
        return asset
      },readFactoryPreviewLibrary,true,{readCompareKnowledgeFile,completeAi(prompt,signal) {
        check()
        return completeFactoryAppAi({owner,projectId:id,releaseId},prompt,signal)
      }})
    }).catch(report)
  }
  win.addEventListener(factoryCatalogChanged,refresh)
  refresh()
  return ()=>{
    generation++
    win.removeEventListener(factoryCatalogChanged,refresh)
    preview?.dispose()
    host.replaceChildren()
  }
}

export function mountFactoryPanelApps(doc:Document) {
  const active=new Map<HTMLElement,()=>void>()
  const mount=(event:Event)=>{
    const host=event.target
    if(!(host instanceof doc.defaultView!.HTMLElement)||!host.isConnected||active.has(host))return
    const id=host.dataset.factoryPanelApp
    if(!isFactoryAppId(id)||!getFactoryApp(id)?.rightPanel)return
    const dispose=bindPanel(host,id)
    const close=()=>{
      dispose()
      active.delete(host)
      host.removeEventListener('odyssey:factory-panel-dispose',close)
    }
    active.set(host,close)
    host.addEventListener('odyssey:factory-panel-dispose',close)
  }
  doc.addEventListener('odyssey:factory-panel-mount',mount)
  return ()=>{
    doc.removeEventListener('odyssey:factory-panel-mount',mount)
    for(const dispose of active.values())dispose()
  }
}
