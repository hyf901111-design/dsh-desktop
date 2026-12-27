import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, vi } from 'vitest'
import { Window } from 'happy-dom'
import { registerNavigationShortcutPreferences } from '../src/main/navigation-shortcut-preferences'
import type { TrustedWindowEvent } from '../src/main/ipc-trust'
import { getFactoryApp, getFactoryAppListing, listFactoryApps, publishFactoryRelease, removeFactoryAppListing, saveFactoryAppListing,
  setFactoryCatalogStorage, setFactoryProfile, unpublishFactoryApp } from '../src/preload/app-factory/catalog'
import { mountHomeAppShortcuts } from '../src/preload/home-app-shortcuts'
import { mountNavigationShortcuts } from '../src/preload/navigation-shortcuts'
import { sessionWorkspaceViews } from '../src/preload/workspace-view-shortcuts'
import { normalizeNavigationShortcuts } from '../src/shared/navigation-shortcuts'
import { digitalEfundAppId } from '../src/shared/builtin-workspace-apps'

it('atomically stores release metadata and shelf status with both pins, across failures, restarts and accounts', async () => {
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
  const register = () => registerNavigationShortcutPreferences({on:(name,handler)=>listeners.set(name,handler)},()=>trusted,directory,()=>account,()=>2)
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
  const edited = { ...published, name: '我的排班表', description: '团队排班', icon: icon.replace('M1', 'M2') }
  const catalogDir=join(directory,'app-factory-catalog'), shortcutsDir=join(directory,'navigation-shortcuts')
  const morePins = ['note','spreadsheet','browser','research','plugin','scheduled','knowledge']
  const legacyPins=normalizeNavigationShortcuts({side:[other,id,...morePins],messagingIndex:3,top:[id,'note',other]})
  const afterUpgrade=['note',digitalEfundAppId,...morePins.slice(1)]
  const pins=normalizeNavigationShortcuts({...legacyPins,side:[other,id,...afterUpgrade]})
  const cleanPins=normalizeNavigationShortcuts({side:[other,...afterUpgrade],messagingIndex:2,top:['note',other]})
  // Both the earliest separate files and the v2 combined file stored only listed apps.
  for(const dir of [catalogDir,shortcutsDir])mkdirSync(dir)
  const oldApps = [published, { ...published, id: other, name: '保留应用' }]
  writeFileSync(join(catalogDir,alpha+'.json'), JSON.stringify(oldApps))
  writeFileSync(join(shortcutsDir,alpha+'.json'), JSON.stringify(legacyPins))
  writeFileSync(join(catalogDir,beta+'.json'), JSON.stringify({ version: 2, apps: oldApps, shortcuts: legacyPins }))
  const config=()=> (request('navigation-shortcuts:get') as {config:typeof pins}).config
  setFactoryCatalogStorage({
    read:key=>request('app-factory:catalog-read',{key}),
    write:(key,app)=>request('app-factory:catalog-write',{key,app})===true,
    publishRelease:(key,app,expected)=>{
      const result = request('app-factory:catalog-publish-release', { key, app, expected })
      return result === 'changed' ? result : result === true
    },
    saveListing: (key,app,expected) => {
      const result = request('app-factory:catalog-save-listing', { key, app, expected })
      return result === 'changed' ? result : result === true
    },
    unpublish:(key,id)=>request('app-factory:catalog-unpublish',{key,id})===true,
    remove:(key,id)=>request('app-factory:catalog-remove',{key,id})===true
  })
  setFactoryProfile(alpha,owner)
  const nav=mountNavigationShortcuts(doc,{read:config,save:next=>request('navigation-shortcuts:set',{key:key(account),config:next})===true,open() {}})
  const home=mountHomeAppShortcuts(doc,()=>{})
  const hasHome=()=>!!doc.querySelector(`[data-home-app="${id}"]`)
  const hasSide=()=>!!doc.querySelector(`[data-navigation-app="${id}"]`)
  const hasTop=()=>sessionWorkspaceViews(doc).some(([view])=>view===id)
  try {
    // The launcher lays out its pages on the first animation frame.
    await vi.waitFor(() => expect(hasHome()).toBe(true))
    expect([hasHome(),hasSide(),hasTop()]).toEqual([true,true,true])
    const original = getFactoryAppListing(id)
    expect(original).toEqual({ ...published, listed: true })
    expect(request('app-factory:catalog-unpublish',{key:alpha,id},{})).toBe(false)
    const change = { key:alpha, app:{ ...edited, listed:true }, expected:original }
    expect(request('app-factory:catalog-save-listing', change, {})).toBe(false)
    expect(request('app-factory:catalog-publish-release', change, {})).toBe(false)
    expect(()=>unpublishFactoryApp(id,beta)).toThrow('账户已切换')
    account='beta'
    expect(request('app-factory:catalog-save-listing', change)).toBe(false)
    expect(request('app-factory:catalog-publish-release', change)).toBe(false)
    expect(()=>unpublishFactoryApp(id,alpha)).toThrow()
    expect(config()).toEqual(pins)
    account='alpha'
    const tmp=join(catalogDir,alpha+'.json.tmp')
    mkdirSync(tmp)
    expect(() => saveFactoryAppListing(edited, false, original, alpha)).toThrow()
    expect(()=>unpublishFactoryApp(id,alpha)).toThrow()
    expect(getFactoryAppListing(id)).toEqual(original)
    expect(config()).toEqual(pins)
    expect([hasHome(),hasSide(),hasTop()]).toEqual([true,true,true])
    rmSync(tmp,{recursive:true})
    saveFactoryAppListing(edited, true, original, alpha)
    expect(getFactoryApp(id)).toEqual(edited)
    expect(doc.querySelector(`[data-home-app="${id}"]`)?.getAttribute('aria-label')).toBe(edited.name)
    expect(doc.querySelector(`[data-navigation-app="${id}"]`)?.getAttribute('aria-label')).toBe(edited.name)
    expect(config()).toEqual(pins)
    expect(() => saveFactoryAppListing(published, false, original, alpha)).toThrow('已更新')
    expect(getFactoryAppListing(id)).toEqual({ ...edited, listed:true })
    const listed = getFactoryAppListing(id)
    saveFactoryAppListing(edited, false, listed, alpha)
    expect(() => saveFactoryAppListing(edited, true, listed, alpha)).toThrow('已更新')
    unpublishFactoryApp(id,alpha)
    expect([hasHome(),hasSide(),hasTop()]).toEqual([false,false,false])
    expect(config()).toEqual(cleanPins)
    expect(listFactoryApps().map(app=>app.id)).toEqual([other])
    expect(getFactoryApp(id)).toBeUndefined()
    const down = getFactoryAppListing(id)
    expect(down).toEqual({ ...edited, listed: false })
    const next = { ...published, releaseId:'21111111-1234-4567-89ab-123456789abc' }
    expect(() => saveFactoryAppListing(next, true, down, alpha)).toThrow('已更新')
    expect(() => publishFactoryRelease(next, true, listed, alpha)).toThrow('已更新')
    publishFactoryRelease(next, true, down, alpha)
    expect(getFactoryAppListing(id)).toEqual({ ...edited, releaseId:next.releaseId, listed:false })
    const hidden = { ...edited, releaseId:next.releaseId, name: '已调整的排班表' }
    saveFactoryAppListing(hidden, false, getFactoryAppListing(id), alpha)
    expect([hasHome(),hasSide(),hasTop()]).toEqual([false,false,false])
    expect(config()).toEqual(cleanPins)
    // An older settings palette cannot restore the just-removed entry.
    nav.pinSidebar(id)
    expect(request('navigation-shortcuts:set',{key:alpha,config:pins})).toBe(true)
    expect(config()).toEqual(cleanPins)
    register()
    expect(config()).toEqual(cleanPins)
    account='beta'
    setFactoryProfile(beta,owner); nav.reload()
    expect(getFactoryAppListing(id)).toEqual(original)
    expect([hasHome(),hasSide(),hasTop()]).toEqual([true,true,true])
    expect(config()).toEqual(pins)
    account='alpha'
    setFactoryProfile(alpha,owner); nav.reload()
    expect(getFactoryAppListing(id)).toEqual({ ...hidden, listed: false })
    saveFactoryAppListing(hidden, true, getFactoryAppListing(id), alpha)
    expect([hasHome(),hasSide(),hasTop()]).toEqual([true,false,false])
    expect(getFactoryApp(id)).toMatchObject(hidden)
    expect(listFactoryApps().filter(app=>app.id===id)).toHaveLength(1)
    expect(config()).toEqual(cleanPins)
    saveFactoryAppListing({...hidden,rightPanel:true},true,getFactoryAppListing(id),alpha)
    setFactoryProfile(null,owner)
    setFactoryProfile(alpha,owner)
    expect(getFactoryApp(id)?.rightPanel).toBe(true)
    const priorRelease = getFactoryAppListing(id)
    const newer = { ...published, name: '发布第二版', releaseId: '22222222-1234-4567-89ab-123456789abc' }
    publishFactoryRelease(newer, true, priorRelease, alpha)
    expect(getFactoryAppListing(id)).toEqual({ ...hidden, releaseId:newer.releaseId, listed:true, rightPanel:true })
    expect(() => saveFactoryAppListing(hidden, false, priorRelease, alpha)).toThrow('已更新')
    expect(getFactoryApp(id)?.releaseId).toBe(newer.releaseId)
    const latest = getFactoryAppListing(id)
    removeFactoryAppListing(id,alpha)
    expect(getFactoryAppListing(id)).toBeUndefined()
    expect(() => saveFactoryAppListing(newer, true, latest, alpha)).toThrow('已更新')
    expect(getFactoryApp(other)?.name).toBe('保留应用')

    // Relisting a release omitted by the older catalog must not revive old shortcut slots.
    account = 'legacy'
    const legacy = key(account)
    writeFileSync(join(catalogDir,legacy+'.json'), JSON.stringify({ version:2, apps:[oldApps[1]], shortcuts:pins }))
    setFactoryProfile(legacy,owner); nav.reload()
    expect(getFactoryAppListing(id)).toBeUndefined()
    publishFactoryRelease(edited, true, undefined, legacy)
    expect(getFactoryAppListing(id)).toEqual({ ...edited, listed:false })
    expect(getFactoryApp(id)).toBeUndefined()
    saveFactoryAppListing(edited, true, getFactoryAppListing(id), legacy)
    expect(getFactoryAppListing(id)).toEqual({ ...edited, listed:true })
    expect(config()).toEqual(cleanPins)
  } finally {
    nav.dispose();home();setFactoryProfile(null,owner);setFactoryCatalogStorage(undefined)
    await win.happyDOM.abort()
    rmSync(directory,{recursive:true,force:true})
  }
})

it('recovers a legacy unlisted release from its snapshot and keeps browser fallback edits after reload', async () => {
  const win = new Window({ url:'https://odyssey.test/' })
  const owner = (win.document as unknown as Document).defaultView!
  const alpha = 'alpha', beta = 'beta'
  const id = 'factory-app-12345678-1234-4567-89ab-123456789abc'
  const other = 'factory-app-abcd1234-5678-4999-8888-111111111111'
  const icon = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg"><circle cx="8" cy="8" r="6"/></svg>')
  const snapshot = { id, releaseId:'1e345678-1234-4567-89ab-123456789abc', name:'旧发布', icon, description:'来自发布快照' }
  const otherApp = { ...snapshot, id:other, name:'其他应用' }
  const key = 'odyssey.app-factory.catalog.v1.' + alpha
  owner.localStorage.setItem(key, JSON.stringify([otherApp]))
  setFactoryCatalogStorage(undefined)
  setFactoryProfile(alpha, owner)
  try {
    expect(getFactoryAppListing(id)).toBeUndefined()
    expect(getFactoryApp(other)?.name).toBe(otherApp.name)
    const hidden = { ...snapshot, name:'更名后的旧应用' }
    saveFactoryAppListing(hidden, false, undefined, alpha)
    expect(listFactoryApps().map(app => app.id)).toEqual([other])
    setFactoryProfile(beta, owner)
    expect(getFactoryAppListing(id)).toBeUndefined()
    expect(() => saveFactoryAppListing(hidden, true, undefined, alpha)).toThrow('账户已切换')
    setFactoryProfile(alpha, owner)
    const previous = getFactoryAppListing(id)
    expect(previous).toEqual({ ...hidden, listed:false })
    // Another window edited the same release before this dialog submitted.
    const external = { ...hidden, description:'另一个窗口的说明', listed:false }
    owner.localStorage.setItem(key, JSON.stringify([otherApp, external]))
    expect(() => saveFactoryAppListing(hidden, true, previous, alpha)).toThrow('已更新')
    expect(getFactoryAppListing(id)).toEqual(external)
    saveFactoryAppListing(external, true, getFactoryAppListing(id), alpha)
    expect(getFactoryApp(id)?.releaseId).toBe(snapshot.releaseId)
    unpublishFactoryApp(id, alpha)
    expect(getFactoryAppListing(id)).toEqual(external)
    removeFactoryAppListing(id, alpha)
    setFactoryProfile(beta, owner)
    setFactoryProfile(alpha, owner)
    expect(getFactoryAppListing(id)).toBeUndefined()
    expect(listFactoryApps().map(app => app.id)).toEqual([other])
  } finally {
    setFactoryProfile(null, owner)
    await win.happyDOM.abort()
  }
})
