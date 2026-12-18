import { Window } from 'happy-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { WorkspaceSurfaceHost } from '../src/preload/workspace-surface-host';
import { IntegrationView } from '../src/preload/integrations/view';
import type { IntegrationReply } from '../src/preload/integrations/bridge';
const windows: Window[] = [];
afterEach(() => { windows.splice(0).forEach(w => w.happyDOM.abort()); });
it('preserves the browser through settings and returns to the workspace on explicit session navigation', async () => {
    const w=new Window();windows.push(w);const doc=w.document as unknown as Document;
    doc.body.innerHTML='<main class="pI_x6G_centerCol"></main><button class="VOzbGW_trigger">设置</button><aside data-dsh-sidebar-root><div role="treeitem" class="YDXeBa_sessionRow"><span class="YDXeBa_rowActions"><button><span>更多</span></button></span></div><button role="row">当前会话</button></aside>';
    const host=new WorkspaceSurfaceHost(doc),browser=doc.createElement('section');browser.innerHTML='<input value="尚未提交的网址">';host.register('browser',browser);host.open('browser');
    doc.querySelector<HTMLElement>('.YDXeBa_rowActions button span')!.click();expect(host.current()?.surface).toBe('browser');
    doc.querySelector<HTMLButtonElement>('.VOzbGW_trigger')!.click();expect(host.current()?.surface).toBe('browser');
    const overlay=doc.createElement('div');overlay.className='VOzbGW_overlay';doc.body.append(overlay);await new Promise(resolve=>setTimeout(resolve,20));expect(host.current()?.surface).toBe('browser');
    overlay.remove();doc.querySelector<HTMLButtonElement>('[role=row]')!.click();expect(browser.hidden).toBe(true);expect(browser.querySelector('input')!.value).toBe('尚未提交的网址');host.dispose();
});
it('switches applications in place and returns directly to the original research workspace', () => {
    const w = new Window();
    windows.push(w);
    const doc = w.document as unknown as Document;
    doc.body.innerHTML = '<main class="pI_x6G_centerCol"><div data-odyssey-page="research"><textarea>研究草稿</textarea></div></main>';
    const host = new WorkspaceSurfaceHost(doc);
    const appNames = ['browser', 'image-factory', 'integrations', 'scheduled', 'knowledge'] as const;
    const apps = appNames.map(name => {
        const app = doc.createElement('section');
        app.innerHTML = '<textarea>应用草稿</textarea>';
        host.register(name, app);
        return app;
    });
    for (const [index, name] of appNames.entries()) {
        host.open(name);
        expect(apps.filter(app => !app.hidden)).toEqual([apps[index]]);
    }
    host.back();
    expect(host.current()).toBeUndefined();
    expect(apps.every(app => app.hidden)).toBe(true);
    expect(doc.querySelector<HTMLTextAreaElement>('[data-odyssey-page="research"] textarea')!.value).toBe('研究草稿');
    expect(doc.querySelector<HTMLElement>('.pI_x6G_centerCol')!.inert).toBe(false);
    host.open('browser');
    expect(apps[0]!.querySelector('textarea')!.value).toBe('应用草稿');
    host.dispose();
});
it('reveals the selected native tab after opening a saved note from the app welcome page', () => {
    const w = new Window(); windows.push(w);
    const doc = w.document as unknown as Document;
    doc.body.innerHTML = '<main class="pI_x6G_centerCol"><div data-odyssey-page="spreadsheet"></div></main>';
    const host = new WorkspaceSurfaceHost(doc);
    const welcome = doc.createElement('section');
    host.register('app-welcome', welcome);
    host.register('notes', doc.createElement('section'));
    host.open('app-welcome', 'note');
    host.open('notes');
    host.close('notes');
    expect(host.current()).toBeUndefined();
    expect(welcome.hidden).toBe(true);
    expect(doc.querySelector('main')!.hasAttribute('data-workspace-surface-hidden')).toBe(false);
    host.dispose();
});
it('retains the native notes view under application switches and closes it on direct Home navigation', () => {
    const w = new Window(); windows.push(w);
    const doc = w.document as unknown as Document;
    doc.body.innerHTML = '<main class="pI_x6G_centerCol"></main><aside data-dsh-sidebar-root><button class="hHd-Xa_newSession" data-sidebar-home>主页</button></aside>';
    const host = new WorkspaceSurfaceHost(doc);
    for (const name of ['notes', 'image-factory', 'knowledge'] as const) host.register(name, doc.createElement('section'));
    host.open('notes'); host.open('image-factory'); host.open('knowledge');
    host.back();
    expect(host.current()?.surface).toBe('notes');
    host.open('image-factory');
    doc.querySelector<HTMLButtonElement>('[data-sidebar-home]')!.addEventListener('click', () => {
        expect(host.current()?.surface).toBe('image-factory');
        doc.querySelector('main')!.innerHTML = '<div data-odyssey-page="home">对话首页</div>';
        doc.dispatchEvent(new w.CustomEvent('sherlock:sidebar-home-opened') as unknown as Event);
    });
    doc.querySelector<HTMLButtonElement>('[data-sidebar-home]')!.click();
    expect(host.current()).toBeUndefined();
    expect(doc.querySelector('main')?.textContent).toBe('对话首页');
    host.dispose();
});
it('preserves surface through search overlay and panel toggle; only an opened session closes it', () => {
    const w = new Window();
    windows.push(w);
    const doc = w.document as unknown as Document;
    const host = new WorkspaceSurfaceHost(doc);
    const surface = doc.createElement('section');
    surface.innerHTML = '<input value="未保存地址">';
    host.register('integrations', surface);
    host.open('integrations');
    doc.dispatchEvent(new w.CustomEvent('sherlock:search-open') as unknown as Event);
    host.setRightPaneExpanded(false);
    host.setRightPaneExpanded(true);
    expect(surface.hidden).toBe(false);
    expect(surface.querySelector('input')!.value).toBe('未保存地址');
    doc.dispatchEvent(new w.CustomEvent('sherlock:search-session-opened') as unknown as Event);
    expect(surface.hidden).toBe(true);
    host.dispose();
});
it('reveals the conversation from nested management pages while retaining their drafts', () => {
    const w = new Window(); windows.push(w);
    const doc = w.document as unknown as Document;
    doc.body.innerHTML = '<main class="pI_x6G_centerCol"><textarea>会话草稿</textarea></main>';
    const host = new WorkspaceSurfaceHost(doc);
    const scheduled = doc.createElement('section'), integrations = doc.createElement('section');
    scheduled.innerHTML = '<textarea>未提交的定时任务</textarea>';
    host.register('scheduled', scheduled); host.register('integrations', integrations);
    host.open('scheduled'); host.open('integrations');
    host.revealConversation();
    expect(host.current()).toBeUndefined();
    expect(scheduled.hidden).toBe(true); expect(integrations.hidden).toBe(true);
    expect(doc.querySelector<HTMLElement>('.pI_x6G_centerCol')!.inert).toBe(false);
    host.open('scheduled');
    expect(scheduled.querySelector('textarea')!.value).toBe('未提交的定时任务');
    expect(doc.querySelector('textarea')!.value).toBe('会话草稿');
    host.dispose();
});
it('clears the knowledge history as the sidebar Home button opens the conversation homepage', () => {
    const w = new Window(); windows.push(w);
    const doc = w.document as unknown as Document;
    doc.body.innerHTML = '<aside data-dsh-sidebar-root><button class="hHd-Xa_newSession" data-sidebar-home><span>主页</span></button></aside><main class="pI_x6G_centerCol"></main>';
    const host = new WorkspaceSurfaceHost(doc);
    const knowledge = doc.createElement('section'), notes = doc.createElement('section');
    host.register('knowledge', knowledge);
    host.register('notes', notes);
    host.open('knowledge');
    host.open('notes');
    host.close('notes');
    expect(knowledge.hidden).toBe(false);
    host.open('notes');

    const home = doc.querySelector<HTMLButtonElement>('[data-sidebar-home]')!;
    const openHome = vi.fn(() => {
        expect(host.current()?.surface).toBe('notes');
        doc.querySelector('main')!.innerHTML = '<div data-odyssey-page="home">对话首页</div>';
        doc.dispatchEvent(new w.CustomEvent('sherlock:sidebar-home-opened') as unknown as Event);
    });
    home.addEventListener('click', openHome);
    home.querySelector<HTMLElement>('span')!.click();

    expect(openHome).toHaveBeenCalledOnce();
    expect(host.current()).toBeUndefined();
    expect(knowledge.hidden).toBe(true);
    expect(notes.hidden).toBe(true);
    expect(doc.querySelector('main')!.hasAttribute('data-workspace-surface-hidden')).toBe(false);
    host.dispose();
});
it('updates existing surfaces when the native body theme changes',async()=>{
 const w=new Window();windows.push(w);const doc=w.document as unknown as Document;const host=new WorkspaceSurfaceHost(doc);const surface=doc.createElement('section');host.register('integrations',surface);host.open('integrations');expect(surface.dataset.dark).toBe('false');doc.body.setAttribute('data-ds-dark-theme','');await w.happyDOM.whenAsyncComplete();expect(surface.dataset.dark).toBe('true');doc.body.removeAttribute('data-ds-dark-theme');await w.happyDOM.whenAsyncComplete();expect(surface.dataset.dark).toBe('false');host.dispose()
})

it('waits for native pane confirmation and ignores late acknowledgements after leaving', () => {
    const w = new Window(); windows.push(w);
    const doc = w.document as unknown as Document;
    const host = new WorkspaceSurfaceHost(doc), surface = doc.createElement('section');
    host.register('integrations', surface); host.open('integrations');
    host.setRightPaneExpanded(true);
    expect(host.isRightPaneExpanded()).toBe(false);
    expect(doc.body.dataset.workspaceRightExpanded).not.toBe('true');
    w.dispatchEvent(new w.CustomEvent('sherlock:workspace-panel-state', {detail:{surface:'integrations',open:true}}));
    expect(host.isRightPaneExpanded()).toBe(true);
    expect(doc.body.dataset.workspaceRightExpanded).toBe('true');
    host.close('integrations');
    w.dispatchEvent(new w.CustomEvent('sherlock:workspace-panel-state', {detail:{surface:'integrations',open:false}}));
    expect(doc.body.hasAttribute('data-workspace-right-expanded')).toBe(false);
    host.dispose();
});

it('leaves all workspace surfaces before native settings opens and never restores them when settings closes',()=>{
 const w=new Window();windows.push(w);const doc=w.document as unknown as Document;
 doc.body.innerHTML='<aside data-dsh-sidebar-root><button class="sherlock-account-button">头像</button><button class="VOzbGW_trigger">设置</button></aside><main class="pI_x6G_centerCol"><textarea>对话草稿</textarea></main>';
 const host=new WorkspaceSurfaceHost(doc),scheduled=doc.createElement('section'),integrations=doc.createElement('section');host.register('scheduled',scheduled);host.register('integrations',integrations);host.open('scheduled');host.open('integrations');
 doc.querySelector<HTMLButtonElement>('.sherlock-account-button')!.click();expect(host.current()?.surface).toBe('integrations');
 doc.querySelector('.VOzbGW_trigger')!.addEventListener('click',()=>{expect(host.current()).toBeUndefined();expect(doc.querySelector<HTMLElement>('.pI_x6G_centerCol')!.inert).toBe(false);doc.body.insertAdjacentHTML('beforeend','<div class="VOzbGW_overlay"><div class="VOzbGW_panel">账户设置</div></div>')});
 doc.querySelector<HTMLButtonElement>('.VOzbGW_trigger')!.click();expect(scheduled.hidden).toBe(true);expect(integrations.hidden).toBe(true);expect(doc.body.hasAttribute('data-workspace-surface')).toBe(false);expect(doc.querySelector('.pI_x6G_centerCol')!.hasAttribute('data-workspace-surface-hidden')).toBe(false);
 host.open('integrations');expect(host.current()).toBeUndefined();expect(integrations.hidden).toBe(true);doc.querySelector('.VOzbGW_overlay')!.remove();host.back();expect(host.current()).toBeUndefined();expect(integrations.hidden).toBe(true);expect(doc.querySelector('textarea')!.value).toBe('对话草稿');host.dispose();
});
it('observes settings opened without a click and retains the previous native inert state',async()=>{
 const w=new Window();windows.push(w);const doc=w.document as unknown as Document;doc.body.innerHTML='<main class="pI_x6G_centerCol"></main>';const center=doc.querySelector<HTMLElement>('main')!;center.inert=true;
 const host=new WorkspaceSurfaceHost(doc),surface=doc.createElement('section');host.register('integrations',surface);host.open('integrations');doc.body.insertAdjacentHTML('beforeend','<div class="VOzbGW_overlay"><div class="VOzbGW_panel">通用设置</div></div>');await w.happyDOM.whenAsyncComplete();expect(host.current()).toBeUndefined();expect(surface.hidden).toBe(true);expect(center.inert).toBe(true);expect(center.hasAttribute('data-workspace-surface-hidden')).toBe(false);doc.querySelector('.VOzbGW_overlay')!.remove();await w.happyDOM.whenAsyncComplete();expect(surface.hidden).toBe(true);host.dispose();
});

it('cancels skill detail work when entering settings and ignores late reads or composer failures',async()=>{
 for(const mode of ['read','use'] as const){
  const w=new Window();windows.push(w);const doc=w.document as unknown as Document;doc.body.innerHTML='<aside data-dsh-sidebar-root><button class="VOzbGW_trigger">设置</button></aside><main class="pI_x6G_centerCol"><textarea>会话草稿</textarea></main>';
  let resolveRead!:(reply:IntegrationReply)=>void,rejectUse!:(error:Error)=>void,signal:AbortSignal|undefined;
  const host=new WorkspaceSurfaceHost(doc),view=new IntegrationView(doc,{request:async command=>command.type==='snapshot'?{type:'snapshot',snapshot:{revision:1,rows:[{id:'s',kind:'skill',tab:'skills',name:'个人技能',description:'',enabled:true,status:'已启用',source:'个人',revision:1}]}}:mode==='read'?new Promise(resolve=>{resolveRead=resolve}):{type:'skill-detail',id:'s',revision:1,enabled:true,content:'# 当前正文',invocationName:'skill'},useSkill:async input=>{signal=input.signal;await new Promise<void>((_,reject)=>{rejectUse=reject})}},host);
  const settle=async()=>{for(let i=0;i<8;i++)await Promise.resolve()};await view.open('integrations/skills');doc.querySelector<HTMLButtonElement>('[data-detail=s]')!.click();await settle();if(mode==='use'){doc.querySelector<HTMLButtonElement>('[data-action=use-skill]')!.click();expect(signal?.aborted).toBe(false)}
  doc.querySelector('.VOzbGW_trigger')!.addEventListener('click',()=>doc.body.insertAdjacentHTML('beforeend','<div class="VOzbGW_overlay"><div class="VOzbGW_panel">账户信息</div></div>'));
  doc.querySelector<HTMLButtonElement>('.VOzbGW_trigger')!.click();expect(host.current()).toBeUndefined();expect(doc.querySelector<HTMLElement>('.ig-root')!.hidden).toBe(true);expect(doc.querySelector<HTMLElement>('.pI_x6G_centerCol')!.inert).toBe(false);
  if(mode==='read')resolveRead({type:'skill-detail',id:'s',revision:1,enabled:true,content:'# 过期私有正文',invocationName:'skill'});else{expect(signal?.aborted).toBe(true);rejectUse(Error('过期使用错误'))}await settle();expect(doc.body.textContent).not.toContain('过期');doc.querySelector('.VOzbGW_overlay')!.remove();await w.happyDOM.whenAsyncComplete();host.back();expect(doc.querySelector<HTMLElement>('.ig-root')!.hidden).toBe(true);view.dispose();host.dispose();
 }
});

it('keeps the native notes header interactive and positions content below it without moving chrome', () => {
 const w = new Window(); windows.push(w); const doc = w.document as unknown as Document;
 Object.defineProperty(w,'innerWidth',{value:1380});Object.defineProperty(w,'innerHeight',{value:900});
 doc.body.innerHTML='<main class="pI_x6G_centerCol"><header data-ework-notes-session="session" data-srb-tabs><button data-conversation-view-id="chat">对话</button><button data-conversation-view-id="notes">笔记</button></header><textarea>原对话草稿</textarea></main><button id="right-toggle">展开右栏</button>';
 const center=doc.querySelector<HTMLElement>('main')!,header=doc.querySelector<HTMLElement>('header')!,toggle=doc.getElementById('right-toggle')!;
 center.getBoundingClientRect=()=>({left:88,right:1370,top:10,bottom:890} as DOMRect);header.getBoundingClientRect=()=>({left:88,right:1370,top:10,bottom:56} as DOMRect);
 const host=new WorkspaceSurfaceHost(doc),notes=doc.createElement('section'),other=doc.createElement('section');host.register('notes',notes);host.register('integrations',other);host.open('notes');
 expect(center.inert).toBe(false);expect(doc.querySelector('header')).toBe(header);expect(doc.getElementById('right-toggle')).toBe(toggle);
 expect(notes.style.top).toBe('56px');expect(notes.style.left).toBe('88px');expect(notes.style.right).toBe('10px');
 header.querySelector<HTMLButtonElement>('[data-conversation-view-id=chat]')!.click();expect(host.current()).toBeUndefined();expect(doc.querySelector('textarea')!.value).toBe('原对话草稿');
 host.open('integrations');expect(center.inert).toBe(true);host.close('integrations');expect(center.inert).toBe(false);host.dispose();
});

it('does not overwrite the browser position with the rail or minimum content width during a drag', () => {
 const w=new Window();windows.push(w);const doc=w.document as unknown as Document;
 doc.body.innerHTML='<aside data-dsh-sidebar-root></aside><main class="pI_x6G_centerCol"></main>';
 let resized!:()=>void
 Object.defineProperty(w,'ResizeObserver',{value:class {constructor(callback:()=>void){resized=callback}observe(){}disconnect(){}}})
 const host=new WorkspaceSurfaceHost(doc),browser=doc.createElement('section')
 host.register('browser',browser)
 host.open('browser')
 try {
  for(const [center,content] of [[205,80],[81,240],[188,240],[280,280]] as const){
   doc.querySelector('aside')!.getBoundingClientRect=()=>({right:content} as DOMRect)
   browser.style.left=center+'px'
   browser.style.width=(1030-center)+'px'
   resized()
   expect(browser.style.left).toBe(center+'px')
   expect(browser.style.width).toBe((1030-center)+'px')
  }
 } finally {host.dispose()}
})

it('observes notes geometry when the native sidebar and center mount after the host', async () => {
 const w=new Window();windows.push(w);const doc=w.document as unknown as Document;Object.defineProperty(w,'innerWidth',{value:1380});Object.defineProperty(w,'innerHeight',{value:900});
 let resized!:()=>void;const observed=new Set<Element>();Object.defineProperty(w,'ResizeObserver',{value:class {constructor(callback:()=>void){resized=callback}observe(element:Element){observed.add(element)}disconnect(){}}});
 const host=new WorkspaceSurfaceHost(doc),notes=doc.createElement('section');host.register('notes',notes);
 doc.body.insertAdjacentHTML('afterbegin','<aside data-dsh-sidebar-root></aside><main class="pI_x6G_centerCol"><header data-ework-notes-session="session"></header></main>');
 const center=doc.querySelector<HTMLElement>('main')!,header=doc.querySelector<HTMLElement>('header')!;let right=1370;
 center.getBoundingClientRect=()=>({left:88,right,top:10,bottom:890} as DOMRect);header.getBoundingClientRect=()=>({bottom:54} as DOMRect);
 host.open('notes');await w.happyDOM.whenAsyncComplete();expect(observed.has(center)).toBe(true);expect(observed.has(header)).toBe(true);expect(observed.has(doc.querySelector('aside')!)).toBe(true);
 right=1030;resized();await w.happyDOM.whenAsyncComplete();expect(notes.style.right).toBe('350px');host.dispose();
});

it('does not measure hidden surfaces during ordinary tab and streaming mutations',async()=>{
 const w=new Window();windows.push(w);const doc=w.document as unknown as Document;
 doc.body.innerHTML='<aside data-dsh-sidebar-root></aside><main class="pI_x6G_centerCol"><header data-ework-notes-session="session"></header></main>';
 const host=new WorkspaceSurfaceHost(doc),notes=doc.createElement('section');host.register('notes',notes);
 const measure=vi.spyOn(doc.querySelector('aside')!,'getBoundingClientRect');
 for(let i=0;i<5;i++){doc.querySelector('main')!.className='pI_x6G_centerCol view-'+i;await w.happyDOM.whenAsyncComplete()}
 expect(measure).not.toHaveBeenCalled();
 host.open('notes');expect(measure).toHaveBeenCalledTimes(1);
 host.close('notes');measure.mockClear();doc.querySelector('main')!.append(doc.createElement('p'));await w.happyDOM.whenAsyncComplete();expect(measure).not.toHaveBeenCalled();host.dispose();
});

it('keeps a native notes view visible when reopening its current session or ordinary settings', async () => {
 const w=new Window();windows.push(w);const doc=w.document as unknown as Document;
 doc.body.innerHTML='<aside data-dsh-sidebar-root><div role="row">当前会话</div><button class="VOzbGW_trigger">设置</button></aside><main class="pI_x6G_centerCol"><header data-ework-notes-session="session"></header><div data-ework-note-view="session"></div></main>';
 const host=new WorkspaceSurfaceHost(doc),notes=doc.createElement('section');host.register('notes',notes);host.open('notes');
 doc.querySelector<HTMLElement>('[role=row]')!.click();doc.dispatchEvent(new w.CustomEvent('sherlock:search-session-opened') as unknown as Event);expect(host.current()?.surface).toBe('notes');expect(notes.hidden).toBe(false);
 doc.querySelector<HTMLButtonElement>('.VOzbGW_trigger')!.click();doc.body.insertAdjacentHTML('beforeend','<div class="VOzbGW_overlay"></div>');await w.happyDOM.whenAsyncComplete();expect(host.current()?.surface).toBe('notes');doc.querySelector('.VOzbGW_overlay')!.remove();await w.happyDOM.whenAsyncComplete();expect(notes.hidden).toBe(false);host.close('notes');expect(notes.hidden).toBe(true);host.dispose();
});

it('keeps the image canvas mounted until a directory or board selection is ready to open', () => {
    const w = new Window();
    windows.push(w);
    const doc = w.document as unknown as Document;
    doc.body.innerHTML = `<main class="pI_x6G_centerCol"></main><aside data-dsh-sidebar-root>
        <div data-srb-workspace-list><div class="YDXeBa_sessionRow" role="treeitem" aria-selected="false"><span>Note</span></div></div>
        <div class="YDXeBa_sessionRow"><button class="srb-board-title">Research</button></div>
    </aside>`;
    const host = new WorkspaceSurfaceHost(doc);
    host.register('image-factory', doc.createElement('section'));
    try {
        for (const row of doc.querySelectorAll<HTMLElement>('aside span, aside button')) {
            host.open('image-factory');
            row.click();
            expect(host.current()?.surface).toBe('image-factory');
            doc.dispatchEvent(new w.CustomEvent('sherlock:sidebar-document-will-open', {
                detail: { history: true, sessionId: 'next' }
            }) as unknown as Event);
            expect(host.current()).toBeUndefined();
        }
    } finally { host.dispose(); }
});
