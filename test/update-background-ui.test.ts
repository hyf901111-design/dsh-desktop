import {Window} from 'happy-dom'
import {afterEach,expect,it,vi} from 'vitest'
import {SidebarUpdateControl} from '../src/preload/sidebar-update-control'
import type {UpdateStatus} from '../src/shared/contracts'
const windows:Window[]=[]
afterEach(()=>windows.splice(0).forEach(w=>w.happyDOM.abort()))
const base={currentVersion:'1.3.2',availableVersion:'1.3.3',manual:false}
function fixture(locale:'en'|'zh'='en'){
 const w=new Window({url:'https://ework.local'});windows.push(w);w.document.body.innerHTML='<aside data-dsh-sidebar-root><footer data-dsh-sidebar-footer></footer></aside>'
 const doc=w.document as unknown as Document,callbacks={download:vi.fn(),install:vi.fn(),retry:vi.fn()},control=new SidebarUpdateControl(doc,locale,callbacks)
 return {w,doc,callbacks,control,panel:()=>doc.querySelector<HTMLElement>('#sherlock-sidebar-update-panel')!,button:()=>doc.querySelector<HTMLButtonElement>('#sherlock-sidebar-update-button')!}
}
it('shows one actionable reminder after automatic preparation and never restarts on its own',()=>{
 const f=fixture()
 for(const phase of ['available','downloading','preparing'] as const){f.control.render({...base,phase,percent:45});expect(f.panel().hidden).toBe(true);expect(f.button().hidden).toBe(phase==='available')}
 f.control.render({...base,phase:'downloaded'});expect(f.panel().hidden).toBe(false)
 f.button().click();expect(f.panel().hidden).toBe(false);expect(f.callbacks.install).not.toHaveBeenCalled()
 const install=f.panel().querySelector<HTMLButtonElement>('[data-update-install]')!
 expect(install?.textContent).toBe('Restart and update');expect(install.disabled).toBe(false);expect(f.panel().textContent).not.toContain('automatically')
 install.click();install.click();expect(f.callbacks.install).toHaveBeenCalledOnce();expect(f.callbacks.download).not.toHaveBeenCalled()
})
it.each(['downloading','preparing','downloaded'] as const)('keeps manual %s inside About and restores its sidebar state only after leaving settings',phase=>{
 const f=fixture('zh'),status:UpdateStatus={...base,phase,percent:62,manual:true}
 f.control.render(status);if(phase!=='downloaded')f.button().click();const about=f.doc.createElement('div');about.className='sherlock-about';f.doc.body.append(about);f.control.mount()
 expect(f.panel().hidden).toBe(true);expect(f.button().hidden).toBe(true)
 f.control.render({...status,percent:76});expect(f.panel().hidden).toBe(true)
 about.remove();f.control.mount();expect(f.panel().hidden).toBe(false)
 if(phase==='downloading')expect(f.panel().textContent).toContain('76%')
 if(phase==='preparing')expect(f.panel().textContent).toContain('正在校验并解压更新文件')
 if(phase==='downloaded')expect(f.panel().querySelector('[data-update-install]')?.textContent).toBe('重启更新')
})
it('hides an already open body notice when the full settings page removes the sidebar footer',()=>{
 const f=fixture();f.control.render({...base,phase:'downloaded'});f.button().click();f.doc.querySelector('aside[data-dsh-sidebar-root]')!.remove();f.control.mount()
 expect(f.panel().hidden).toBe(true)
 f.control.render({...base,phase:'downloaded'});expect(f.panel().hidden).toBe(true)
 f.doc.body.insertAdjacentHTML('beforeend','<aside data-dsh-sidebar-root><footer data-dsh-sidebar-footer></footer></aside>');f.control.mount()
 expect(f.panel().hidden).toBe(false);expect(f.panel().querySelector('[data-update-install]')).not.toBeNull()
})
it('restores a ready reminder after the user explicitly checks About even when that version was previously dismissed',async()=>{
 const f=fixture(),ready:UpdateStatus={...base,phase:'downloaded',manual:true};f.control.render(ready)
 f.button().focus();f.button().dispatchEvent(new f.doc.defaultView!.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));await vi.waitFor(()=>expect(f.panel().hidden).toBe(true))
 const about=f.doc.createElement('div');about.className='sherlock-about';f.doc.body.append(about)
 await f.control.checkFromAbout(async()=>ready);expect(f.panel().hidden).toBe(true)
 about.remove();f.control.mount();expect(f.panel().hidden).toBe(false)
})
it('updates the ready action when the application language changes',async()=>{
 const f=fixture('zh');f.control.render({...base,phase:'downloaded'})
 expect(f.panel().querySelector('[data-update-install]')?.textContent).toBe('重启更新')
 f.doc.documentElement.dataset.odysseyLocale='en'
 await vi.waitFor(()=>expect(f.panel().querySelector('[data-update-install]')?.textContent).toBe('Restart and update'))
})

it('announces ready after leaving settings, survives blur and remembers dismissal through a failed recheck',async()=>{
 const f=fixture('zh')
 const about=f.doc.createElement('div');about.className='sherlock-about';f.doc.body.append(about)
 const ready:UpdateStatus={...base,phase:'downloaded'}
 f.control.render(ready)
 expect(f.doc.querySelector('#sherlock-sidebar-update-panel')).toBeNull()
 about.remove();f.control.mount()
 expect(f.panel().hidden).toBe(false)
 f.w.dispatchEvent(new f.w.Event('blur'))
 expect(f.panel().hasAttribute('data-closing')).toBe(false)
 f.doc.body.dispatchEvent(new f.doc.defaultView!.KeyboardEvent('keydown',{key:'Escape',bubbles:true}))
 await vi.waitFor(()=>expect(f.panel().hidden).toBe(true))
 f.control.render({...ready,phase:'error',errorStage:'check'})
 f.control.render({currentVersion:base.currentVersion,manual:false,phase:'checking'})
 f.control.render(ready)
 expect(f.panel().hidden).toBe(true)
 expect(f.button().hidden).toBe(false)
 f.control.render({...ready,availableVersion:'1.3.4'})
 expect(f.panel().hidden).toBe(false)
 expect(f.panel().textContent).toContain('1.3.4')
 expect(f.callbacks.install).not.toHaveBeenCalled()
})

it('keeps Debian manual packages actionable without starting a phantom background transfer',async()=>{
 const f=fixture('zh')
 const deb:UpdateStatus={...base,phase:'available',manualPackage:'deb'}
 f.control.render(deb)
 expect(f.button().hidden).toBe(false)
 expect(f.panel().hidden).toBe(false)
 expect(f.panel().textContent).toContain('.deb')
 expect(f.callbacks.download).not.toHaveBeenCalled()
 f.panel().querySelector<HTMLButtonElement>('[data-update-download]')!.click()
 await vi.waitFor(()=>expect(f.callbacks.download).toHaveBeenCalledOnce())
 expect(f.panel().dataset.phase).toBe('available')
 expect(f.callbacks.install).not.toHaveBeenCalled()
})

it('keeps a retry entry for a failed automatic transfer and never treats a retry as restart consent', async()=>{
 const f=fixture()
 f.control.render({currentVersion:base.currentVersion,phase:'error',errorStage:'check',manual:false})
 expect(f.button().hidden).toBe(true)
 f.control.render({...base,phase:'error',errorStage:'download'})
 expect(f.panel().hidden).toBe(true)
 expect(f.button().hidden).toBe(false)
 f.button().click()
 expect(f.panel().hidden).toBe(false)
 expect(f.callbacks.retry).not.toHaveBeenCalled()
 f.callbacks.retry.mockImplementation(()=>f.control.render({...base,phase:'downloaded',manual:true}))
 f.panel().querySelector<HTMLButtonElement>('.ework-notice-primary')!.click()
 await vi.waitFor(()=>expect(f.callbacks.retry).toHaveBeenCalledOnce())
 expect(f.panel().querySelector('[data-update-install]')).not.toBeNull()
 expect(f.callbacks.install).not.toHaveBeenCalled()
})
