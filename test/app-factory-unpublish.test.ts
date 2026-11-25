import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { Window } from 'happy-dom'
import { registerNavigationShortcutPreferences } from '../src/main/navigation-shortcut-preferences'
import type { TrustedWindowEvent } from '../src/main/ipc-trust'
import { listFactoryApps, setFactoryCatalogStorage, setFactoryProfile, unpublishFactoryApp, writeFactoryApp } from '../src/preload/app-factory/catalog'
import { mountHomeAppShortcuts } from '../src/preload/home-app-shortcuts'
import { mountNavigationShortcuts } from '../src/preload/navigation-shortcuts'
import { sessionWorkspaceViews } from '../src/preload/workspace-view-shortcuts'
import { normalizeNavigationShortcuts } from '../src/shared/navigation-shortcuts'

it('atomically removes publication and both pins, preserving other apps and profiles through failures and republication', async () => {
  const directory = mkdtempSync(join(tmpdir(),'factory-unpublish-'))
  const win = new Window({url:'https://odyssey.test/'})
  const doc = win.document as unknown as Document
  const owner = doc.defaultView!
  doc.body.innerHTML = `<aside data-dsh-sidebar-root data-dsh-sidebar-wide="false"><div class="hHd-Xa_newSessionGroup"></div></aside>
    <main class="pI_x6G_centerCol"><div class="wSkVaW_root" data-odyssey-page="home">
    <div class="wSkVaW_composerHero"><div class="uV2eYG_card"></div></div></div></main>`
  const frame={processId:5,routingId:4}, webContents={mainFrame:frame}, trusted={webContents,isDestroyed:()=>false}
  type Request = TrustedWindowEvent & {returnValue:unknown}
  const listeners = new Map<string,(event:Request,value?:unknown)=>void>()
  let account = 'alpha'
  const register = () => registerNavigationShortcutPreferences({on:(name,handler)=>listeners.set(name,handler)},()=>trusted,directory,()=>account)
  const request = (name:string,input?:unknown,sender:unknown=webContents) => {
    const event:Request={sender,senderFrame:frame,returnValue:null}
    listeners.get(name)!(event,input)
    return event.returnValue
  }
  register()
  const key=(id:string)=>createHash('sha256').update(id).digest('hex')
  const alpha=key('alpha'), beta=key('beta')
  const id='factory-app-abcd1234-5678-4999-8888-111111111111'
  const other='factory-app-dcba4321-5678-4999-8888-111111111111'
  const icon='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><path d="M1 1h14v14H1z"/></svg>')
  const published={id,name:'我的清单',description:'工作计划',icon,releaseId:'12345678-1234-4567-89ab-123456789abc'}
  const catalogDir=join(directory,'app-factory-catalog'), shortcutsDir=join(directory,'navigation-shortcuts')
  const pins=normalizeNavigationShortcuts({side:[other,id,'note'],top:[id,'note',other]})
  const cleanPins=normalizeNavigationShortcuts({side:[other,'note'],top:['note',other]})
  // Legacy production layout used separate catalog/slot files for each profile.
  for(const dir of [catalogDir,shortcutsDir])mkdirSync(dir)
  for(const profile of [alpha,beta]){
    writeFileSync(join(catalogDir,profile+'.json'),JSON.stringify([published,{...published,id:other,name:'保留应用'}]))
    writeFileSync(join(shortcutsDir,profile+'.json'),JSON.stringify(pins))
  }
  const config=()=> (request('navigation-shortcuts:get') as {config:typeof pins}).config
  setFactoryCatalogStorage({
    read:key=>request('app-factory:catalog-read',{key}),
    write:(key,app)=>request('app-factory:catalog-write',{key,app})===true,
    unpublish:(key,id)=>request('app-factory:catalog-unpublish',{key,id})===true
  })
  setFactoryProfile(alpha,owner)
  const nav=mountNavigationShortcuts(doc,{read:config,save:next=>request('navigation-shortcuts:set',{key:key(account),config:next})===true,open() {}})
  const home=mountHomeAppShortcuts(doc,()=>{})
  const hasHome=()=>!!doc.querySelector(`[data-home-app="${id}"]`)
  const hasSide=()=>!!doc.querySelector(`[data-navigation-app="${id}"]`)
  const hasTop=()=>sessionWorkspaceViews(doc).some(([view])=>view===id)
  try {
    expect([hasHome(),hasSide(),hasTop()]).toEqual([true,true,true])
    expect(request('app-factory:catalog-unpublish',{key:alpha,id},{})).toBe(false)
    expect(()=>unpublishFactoryApp(id,beta)).toThrow('账户已切换')
    account='beta'
    expect(()=>unpublishFactoryApp(id,alpha)).toThrow()
    expect(config()).toEqual(pins)
    account='alpha'
    const tmp=join(catalogDir,alpha+'.json.tmp')
    mkdirSync(tmp)
    expect(()=>unpublishFactoryApp(id,alpha)).toThrow()
    expect(listFactoryApps().map(app=>app.id)).toContain(id)
    expect(config()).toEqual(pins)
    expect([hasHome(),hasSide(),hasTop()]).toEqual([true,true,true])
    rmSync(tmp,{recursive:true})
    unpublishFactoryApp(id,alpha)
    unpublishFactoryApp(id,alpha)
    expect([hasHome(),hasSide(),hasTop()]).toEqual([false,false,false])
    expect(config()).toEqual(cleanPins)
    expect(listFactoryApps().map(app=>app.id)).toEqual([other])
    // An older settings palette cannot restore the just-removed entry.
    nav.pinSidebar(id)
    expect(request('navigation-shortcuts:set',{key:alpha,config:pins})).toBe(true)
    expect(config()).toEqual(cleanPins)
    register()
    expect(config()).toEqual(cleanPins)
    account='beta'
    setFactoryProfile(beta,owner); nav.reload()
    expect([hasHome(),hasSide(),hasTop()]).toEqual([true,true,true])
    expect(config()).toEqual(pins)
    account='alpha'
    setFactoryProfile(alpha,owner); nav.reload()
    writeFactoryApp({...published,name:'重新发布'})
    expect([hasHome(),hasSide(),hasTop()]).toEqual([true,false,false])
    expect(listFactoryApps().filter(app=>app.id===id)).toHaveLength(1)
    expect(config()).toEqual(cleanPins)
  } finally {
    nav.dispose();home();setFactoryProfile(null,owner);setFactoryCatalogStorage(undefined)
    await win.happyDOM.abort()
    rmSync(directory,{recursive:true,force:true})
  }
})
