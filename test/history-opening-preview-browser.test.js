import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {build} from 'esbuild'
import {PNG} from 'pngjs'
import {afterAll,beforeAll,expect,it} from 'vitest'

const fields={
  research:['.srb-opening-canvas'],
  image:['.if-opening-toolbar','.if-stage','.if-opening-artboard','.if-canvas-status'],
  notes:['.en-body','.en-opening-title i','.en-opening-lines'],
  spreadsheet:['.ew-sheet-opening-ribbon','.ew-sheet-opening-formula','.ew-sheet-opening-grid','.ew-sheet-opening-tabs','.ew-sheet-opening-status'],
  presentation:['.presentation-opening-ribbon','.presentation-opening-info','.presentation-opening-pages','.presentation-opening-stage i','.presentation-opening-notes','.presentation-opening-footer'],
  'app-factory':['.history-app-preview > div','.history-app-preview > section']
}
let browser,frontend,editorCss
beforeAll(async()=>{
  const pw=await import(process.env.PLAYWRIGHT_MODULE_PATH?pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href:'playwright')
  browser=await pw.chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH})
  editorCss=(await Promise.all(['figma-panels','image-factory/style','notes/style','presentation/view','spreadsheet/view'].map(name=>
    readFile('src/preload/'+name+'.css','utf8')))).join('\n')
  const bundle=await build({stdin:{resolveDir:process.cwd(),contents:`
    import {historyOpeningPreview} from './src/preload/history-opening-preview'
    import {installBoardUiStyles} from './src/preload/research-board-dialogs'
    import {installImageHistoryNavigation} from './scripts/lib/image-history-navigation.mjs'
    installBoardUiStyles(document)
    let current='old',seq=0
    const records=new Map(), deferred=new Map(),handles=new Map(),byId={}
    const sessions={list:{getSnapshot:()=>({current,byId})}}
    const preview=historyOpeningPreview(document,()=>current)
    const metadata=async id=>{if(deferred.has(id))await deferred.get(id).promise;return records.get(id)}
    window.dshDesktop={appFactoryConversationLocation:async id=>(await metadata(id))==='app-factory'?{projectId:'test'}:undefined}
    // The native resolver shares these local results with the session switch. No real account or server is used.
    installImageHistoryNavigation({doc:document,win:{CustomEvent,fetch:async(_url,request)=>({ok:true,json:async()=>({mode:await metadata(JSON.parse(request.body).sessionId)})}),dshDesktop:window.dshDesktop},
      sessions,isBoardOnly:()=>false,viewFor:id=>records.get(id),historyTab:id=>({epoch:1,tab:records.get(id)==='image'?{scope:id}:undefined}),
      storage:{read:async()=>({epoch:1,tabs:[]}),hasCanvas:async id=>(await metadata(id))==='image'}})
    const center=document.querySelector('main'),old=document.querySelector('#old'),surface=document.querySelector('#surface')
    function idFor(mode) {
      const base=String(++seq).padStart(12,'0'),uuid='00000000-0000-4000-8000-'+base
      return (mode==='image'?'image-task-':'session-')+uuid
    }
    function prepare(mode,slow=false,legacy=false){
      const id=idFor(legacy?'chat':mode)
      byId[id]={id,blank:mode==='image'}
      records.set(id,mode)
      if(slow){let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});deferred.set(id,{promise,resolve,reject})}
      return id
    }
    function pick(id){
      handles.set(id,preview.begin(id))
      current=id;preview.changed()
    }
    function native(mode,id,loading=false){
      const root=document.createElement('article')
      root.className='wSkVaW_root';root.dataset.eworkTurnSession=id;root.dataset.phase='active'
      const bodySurface={image:'image-factory',notes:'notes','app-factory':'app-factory'}[mode]
      if(bodySurface)document.body.dataset.workspaceSurface=bodySurface
      else delete document.body.dataset.workspaceSurface
      if(mode==='image')surface.innerHTML='<div class="image-factory"><div data-image-canvas-session="'+id+'">'+(loading?'<div class="if-canvas-opening"></div>':'')+'</div></div>'
      if(mode==='notes')surface.innerHTML='<div data-note-editor-session="'+id+'" data-note-editor-active="true"><div class="en-shell"></div></div>'
      if(mode==='app-factory'){document.body.dataset.appFactoryChatSession=id;surface.innerHTML='<div class="od-app-factory" data-app-factory-workspace-session="'+id+'"></div>'}
      if(mode==='research')root.innerHTML='<div data-research-preview-session="'+id+'"></div>'
      if(mode==='spreadsheet')root.innerHTML='<div data-ework-spreadsheet-view="'+id+'"><div class="ew-sheet"></div></div>'
      if(mode==='presentation')root.innerHTML='<div data-ework-presentation-view="'+id+'"><iframe></iframe></div>'
      if(mode==='chat'&&loading)root.dataset.eworkSessionOpening='true'
      if(mode==='error')root.innerHTML='<div data-chat-flow><div class="Md3f7G_openError">无法打开历史</div></div>'
      center.append(root)
    }
    const frame=()=>new Promise(resolve=>requestAnimationFrame(()=>resolve()))
    const state=()=>{const cover=document.querySelector('[data-session-opening-id]');return {id:cover?.dataset.sessionOpeningId,mode:cover?.dataset.sessionOpeningMode}}
    window.testHistory={prepare,pick,native,frame,state,handles,preview,deferred,async first(mode,slow=false){
      const id=prepare(mode,slow);native(mode,'old-same-mode');pick(id);await frame();return {id,...state()}
    }}
  `},bundle:true,write:false,format:'iife',platform:'browser',target:'chrome140'})
  frontend=bundle.outputFiles[0].text
})
afterAll(async()=>{await browser?.close()})
async function fixture(viewport){
  const page=await browser.newPage({viewport,deviceScaleFactor:1})
  const errors=[];page.on('pageerror',error=>errors.push(error.message))
  await page.setContent('<!doctype html><html lang="zh"><style>*{box-sizing:border-box}body{margin:0}main{position:fixed;inset:28px 16px 12px 72px;background:#da15b9}#old{height:100%}main>article{position:absolute;left:8px;top:8px;max-width:8px;height:8px;overflow:hidden}</style><main class="pI_x6G_centerCol"><div id="old">上一会话的文字</div></main><aside id="surface"></aside></html>')
  await page.addStyleTag({content:editorCss})
  await page.addScriptTag({content:frontend})
  expect(errors).toEqual([])
  return page
}
const modes=Object.keys(fields)
for(const viewport of [{width:1140,height:550},{width:500,height:820}]){
  it.each(modes)('paints the target %s layout in the first frame at '+viewport.width+'px and clips all four corners',async mode=>{
    const page=await fixture(viewport)
    try{
      const first=await page.evaluate(mode=>window.testHistory.first(mode),mode)
      expect(first.mode).toBe(mode)
      const layout=await page.locator('[data-session-opening-id]').evaluate((cover,selectors)=>{
        const rect=el=>{const r=el.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}}
        const pane=rect(document.querySelector('main')),box=rect(cover),target=cover.querySelector('.history-opening-body')
        const body=rect(target),parts=selectors.map(selector=>{const node=target.querySelector(selector);return node?rect(node):null})
        const front=cover.contains(document.elementFromPoint(box.x+box.w/2,box.y+box.h/2))
        const shapes=[...target.querySelectorAll('.ew-skeleton-block')].map(el=>{
          const style=getComputedStyle(el)
          return {radius:parseFloat(style.borderTopLeftRadius),motion:style.animationName,outline:style.outlineStyle,attachment:style.backgroundAttachment}
        })
        const patterned=[...target.querySelectorAll('div,section')].some(el=>getComputedStyle(el).backgroundImage!=='none')
        return {pane,box,body,parts,front,shapes,patterned}
      },fields[mode])
      expect(layout.box).toEqual(layout.pane)
      expect(layout.front).toBe(true)
      expect(layout.patterned).toBe(false)
      expect(layout.shapes.length).toBeGreaterThan(2)
      expect(layout.shapes.every(shape=>shape.radius>0&&shape.motion==='none'&&shape.outline==='none'&&shape.attachment==='fixed')).toBe(true)
      expect(layout.body.x).toBe(layout.box.x)
      expect(layout.body.w).toBe(layout.box.w)
      expect(layout.body.y-layout.box.y).toBe(44)
      for(const [index,part] of layout.parts.entries()){
        expect(part,fields[mode][index]).toBeTruthy()
        expect(part.w).toBeGreaterThan(0)
        expect(part.h).toBeGreaterThan(0)
        expect(part.x).toBeGreaterThanOrEqual(layout.box.x)
        expect(part.x+part.w).toBeLessThanOrEqual(layout.box.x+layout.box.w+1)
        expect(part.y+part.h).toBeLessThanOrEqual(layout.box.y+layout.box.h+1)
      }
      const {x,y,w:width,h:height}=layout.box
      const capture=await page.screenshot({clip:{x,y,width,height}})
      const image=PNG.sync.read(capture)
      const pixel=(x,y)=>[...image.data.slice(4*(image.width*y+x),4*(image.width*y+x)+3)]
      const backdrop=[218,21,185]
      for(const [x,y] of [[1,1],[width-2,1],[1,height-2],[width-2,height-2]])expect(pixel(x,y)).toEqual(backdrop)
      expect(pixel(width>>1,3)).not.toEqual(backdrop)
      expect(pixel(width>>1,height-4)).not.toEqual(backdrop)
      if(process.env.SHERLOCK_HISTORY_PREVIEW_EVIDENCE){
        await mkdir(process.env.SHERLOCK_HISTORY_PREVIEW_EVIDENCE,{recursive:true})
        await writeFile(join(process.env.SHERLOCK_HISTORY_PREVIEW_EVIDENCE,mode+'-'+viewport.width+'.png'),capture)
      }
      if(mode==='spreadsheet')expect(layout.parts.map(part=>part.h)).toEqual([42,34,layout.body.h-142,38,28])
      expect(await page.evaluate(()=>window.testHistory.state().mode)).toBe(mode)
      await page.evaluate(([id,mode])=>window.testHistory.native(mode,id),[first.id,mode])
      await page.waitForFunction(()=>!window.testHistory.state().id)
    }finally{await page.close()}
  })
}
it('sweeps one highlight across the thumbnail rail and slide canvas in screen order',async()=>{
  const page=await fixture({width:1140,height:700})
  try{
    await page.evaluate(()=>window.testHistory.first('presentation'))
    const probes=await page.evaluate(()=>['.presentation-opening-thumb','.presentation-opening-stage i'].map(selector=>{
      const box=document.querySelector('.history-opening-preview '+selector).getBoundingClientRect()
      return [Math.round(box.x+box.width/2),Math.round(box.y+box.height/2)]
    }))
    const scope=page.locator('html')
    const sample=async target=>{
      await scope.evaluate((root,x)=>{
        const motions=root.getAnimations().filter(animation=>animation.animationName==='ework-history-sheen')
        if(motions.length!==1)throw Error('Expected one animation on the root')
        const [motion]=motions
        motion.pause()
        motion.currentTime=motion.effect.getTiming().duration*(x/innerWidth+.25)/1.5
      },target)
      const image=PNG.sync.read(await page.screenshot())
      return probes.map(([x,y])=>image.data[(y*image.width+x)*4])
    }
    const atStart=await sample(-1140*.25)
    const atRail=await sample(probes[0][0])
    const atCanvas=await sample(probes[1][0])
    expect(atRail[0]-atStart[0]).toBeGreaterThan(10)
    expect(atRail[1]).toBe(atStart[1])
    expect(atCanvas[0]).toBe(atStart[0])
    expect(atCanvas[1]-atStart[1]).toBeGreaterThan(10)
  }finally{await page.close()}
})
it('keeps the newest target covered when an older lookup, restore or disposer finishes afterward',async()=>{
  const page=await fixture({width:740,height:580})
  try{
    const result=await page.evaluate(async()=>{
      const t=window.testHistory
      const a=t.prepare('app-factory',true),b=t.prepare('notes')
      t.pick(a);await t.frame();const waiting=t.state()
      t.pick(b);await t.frame();const bFirst=t.state()
      t.handles.get(a)();t.native('notes',a);t.deferred.get(a).resolve()
      document.dispatchEvent(new CustomEvent('sherlock:history-opening-settled',{detail:{sessionId:a,mode:'chat'}}))
      await t.frame();const held=t.state()
      t.native('notes',b);await t.frame()
      return {a,b,waiting,bFirst,held,final:t.state()}
    })
    expect(result.waiting.id).toBe(result.a)
    expect(result.bFirst).toEqual({id:result.b,mode:'notes'})
    expect(result.held).toEqual(result.bFirst)
    expect(result.final.id).toBeUndefined()
  }finally{await page.close()}
})
it.each(['open failure','resolver failure','Home','account change'])('returns to the native pane after %s',async reason=>{
  const page=await fixture({width:740,height:580})
  try{
    const status=await page.evaluate(async reason=>{
      const t=window.testHistory,id=t.prepare(reason==='resolver failure'?'app-factory':'research',reason==='resolver failure')
      t.pick(id);await t.frame();const before=t.state()
      if(reason==='open failure')t.native('error',id)
      if(reason==='resolver failure'){t.native('chat',id);t.deferred.get(id).reject(new Error('synthetic lookup failed'))}
      if(reason==='Home'||reason==='account change')document.dispatchEvent(new CustomEvent(reason==='Home'?'sherlock:sidebar-home-opened':'sherlock:knowledge-account-changed'))
      await t.frame();return {before,after:t.state(),hit:document.querySelector('main').contains(document.elementFromPoint(300,220))}
    },reason)
    expect(status.before.id).toBeTruthy()
    expect(status.after.id).toBeUndefined()
    expect(status.hit).toBe(true)
  }finally{await page.close()}
})

it('keeps one nonempty cover through slow metadata and a native canvas that is still loading',async()=>{
  const page=await fixture({width:900,height:650})
  try {
    const observed=await page.evaluate(async()=>{
      const t=window.testHistory,id=t.prepare('image',true,true)
      let restored=false
      document.addEventListener('sherlock:image-factory-restore-history',()=>{
        restored=true
        t.native('image',id,true)
      },{once:true})
      t.pick(id)
      document.dispatchEvent(new CustomEvent('sherlock:history-session-selected',{detail:{sessionId:id}}))
      await t.frame()
      const before=t.state()
      const cover=document.querySelector('[data-session-opening-id]')
      const content=cover.querySelector('.history-opening-body').firstElementChild
      const blocks=cover.querySelectorAll('.ew-history-placeholder i').length
      t.deferred.get(id).resolve()
      for(let i=0;!restored&&i<20;i++)await t.frame()
      await t.frame()
      const held=t.state()
      const unchanged=content===cover.querySelector('.history-opening-body').firstElementChild
      document.querySelector('#surface .if-canvas-opening').remove()
      await t.frame()
      return {before,held,blocks,restored,unchanged,final:t.state()}
    })
    expect(observed.restored).toBe(true)
    expect(observed.blocks).toBeGreaterThan(6)
    expect(observed.held).toEqual(observed.before)
    expect(observed.unchanged).toBe(true)
    expect(observed.final.id).toBeUndefined()
  } finally { await page.close() }
})

it('waits for the selected chat to finish loading after an external workspace lookup falls back',async()=>{
  const page=await fixture({width:850,height:610})
  try{
    const result=await page.evaluate(async()=>{
      const t=window.testHistory,id=t.prepare('app-factory',true)
      t.pick(id)
      t.native('chat',id,true)
      await t.frame()
      const initial=t.state()
      t.deferred.get(id).reject(Error('lookup unavailable'))
      document.dispatchEvent(new CustomEvent('sherlock:history-opening-settled',{detail:{sessionId:id,mode:'chat'}}))
      await t.frame()
      const loading=t.state()
      const center=document.querySelector('main')
      center.replaceWith(center.cloneNode(true))
      await t.frame()
      const remounted=t.state()
      document.querySelector('[data-ework-session-opening]').removeAttribute('data-ework-session-opening')
      await t.frame()
      return {initial,loading,remounted,finished:t.state()}
    })
    expect(result.initial.id).toBeTruthy()
    expect(result.loading).toEqual(result.initial)
    expect(result.remounted).toEqual(result.initial)
    expect(result.finished.id).toBeUndefined()
  }finally{await page.close()}
})
