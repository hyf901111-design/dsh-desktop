import {acceptArtifactOutput} from '../packages/dsh-research-task-runtime/artifact-output.js'
import {buildResearchHtmlPreview} from '../packages/dsh-research-task-runtime/html-artifact.js'
import {componentReadableDocumentTable} from '../packages/dsh-research-task-runtime/component-readable-snapshot.js'
import {deliveryCardsRuntime} from '../scripts/lib/deliverable-cards.mjs'
import {afterAll,beforeAll,expect,it} from 'vitest'
import {readFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import {build} from 'esbuild'
import {componentSourceDefinitions,componentSourceCss,getComponentSourceInfo,componentSourceReferencedFiles} from '../scripts/lib/component-source-info.mjs'
import {componentDataStatusDefinitions,componentDataStatusCss} from '../scripts/lib/component-data-status.mjs'
import {componentDataSettingsCss} from '../scripts/lib/component-data-settings-panel.mjs'
let browser,script
beforeAll(async()=>{
 const definitions=deliveryCardsRuntime()+componentDataStatusDefinitions()
 const entry=`import * as react from 'react';import * as react_dom from 'react-dom';import * as react_jsx_runtime from 'react/jsx-runtime';import {createRoot} from 'react-dom/client';
 const require=()=>({IconChevronDownOutline14:()=>null,writeClipboard:async()=>true}),sherlockShared=()=>false,openComponentData=()=>{};
 window.dshDesktop={researchFilesAvailable:async paths=>paths.map(()=>true),showItemInFolder:async path=>{window.revealed=path},conversationBrowser:{openSource:async value=>{window.networkOpened=value}}};window.calls=[];
 ${definitions}
 const right=createRoot(document.getElementById('right')),main=createRoot(document.getElementById('main'));
 const coordinator={sessions:{list:{getSnapshot:()=>({current:'sources',byId:{sources:{cwd:'/workspace'}}})}},sourceWorkspaces:{openPath:async path=>window.systemOpened=path},service:{openTab:tab=>{window.lastTab=tab;right.render(react_jsx_runtime.jsx(ComponentSourceDetailsTab,{tab,scope:{sessionId:'sources'},coordinator}))},setPanelState:()=>{},openFile:(scope,path)=>window.previewOpened={scope,path}}};
 window.setReceipt=binding=>componentDataStatusStore.publish('sources',binding?[binding]:[]);
 window.show=(node)=>main.render(react_jsx_runtime.jsxs(react.Fragment,{children:[react_jsx_runtime.jsx(ComponentSourceHost,{coordinator}),react_jsx_runtime.jsx('div',{'data-research-node-id':node.id,children:react_jsx_runtime.jsx(ComponentDataStatusBar,{node,sessionId:'sources'})})]}));`
 script=(await build({stdin:{contents:entry,resolveDir:process.cwd()},bundle:true,write:false,format:'iife',platform:'browser',define:{'process.env.NODE_ENV':'"production"'},logLevel:'silent'})).outputFiles[0].text
 const pw=await import(pathToFileURL('/Users/heyafeng/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.js').href)
 browser=await pw.chromium.launch({headless:true,executablePath:'/Users/heyafeng/Library/Caches/ms-playwright/chromium_headless_shell-1223/chrome-headless-shell-mac-arm64/chrome-headless-shell'})
},30000)
afterAll(()=>browser?.close())
async function fixture(){
 const page=await browser.newPage({viewport:{width:1100,height:800}}),errors=[];page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack)})
 await page.route('http://127.0.0.1/sources',route=>route.fulfill({contentType:'text/html',body:`<style>${componentSourceCss+componentDataStatusCss+componentDataSettingsCss}#main{width:680px}#right{position:absolute;left:720px;top:0;width:360px;height:800px}</style><div id="main"></div><div id="right"></div>`}))
 await page.goto('http://127.0.0.1/sources');await page.addScriptTag({content:script});return {page,errors}
}

// The first snapshot and the next successful refresh must be deliveries
// of the same card. Keep its panel open across both renders.
const changes=process.env.EWORK_VERIFY_OPEN_SOURCE
it.runIf(changes)('tracks refreshed readings in an open source panel without repeating structured citations',async()=>{
 const [before,after,other]=JSON.parse(await readFile(changes,'utf8'))
 expect(after.node.id).toBe(before.node.id)
 expect(after.binding.sessionId).toBe(before.binding.sessionId)
 expect(after.binding.status).toBe('success')
 expect(other.node.id).not.toBe(before.node.id)
 const old=getComponentSourceInfo(before.node),fresh=getComponentSourceInfo(after.node)
 expect(fresh.asOf).not.toBe(old.asOf)
 expect(fresh.asOf).toBe(after.binding.dataAsOf)
 expect(fresh.records.length).toBeGreaterThan(1)
 const {page,errors}=await fixture()
 const apply=({node,binding})=>page.evaluate(({node,binding})=>{
  window.setReceipt(binding)
  window.show(node)
 },{node,binding})
 try{
  await apply(before)
  const panel=page.locator('#right .ew-component-source-details')
  await page.getByRole('button',{name:'查看来源信息',exact:true}).click()
  await expect.poll(()=>panel.innerText()).toContain(old.asOf.split(' · ').at(-1))
  await apply(after)
  const issued=panel.locator('dl dd').first()
  const dates=fresh.asOf.split(' · ').at(-1).split('；')
  // A city can keep the earlier release while a second one advances.
  await expect.poll(()=>issued.textContent()).toBe(dates.join('；'))
  expect(await issued.textContent()).not.toBe(old.asOf.split(' · ').at(-1))
  if(dates.length>1){
   expect(await issued.locator('time').allTextContents()).toEqual(dates.map(t=>t.slice(-16)))
   const rows=await issued.locator('time').evaluateAll(ts=>ts.map(t=>t.getBoundingClientRect().y))
   expect(new Set(rows).size).toBe(dates.length)
  }
  expect(await panel.locator('pre').allTextContents()).toEqual(fresh.notes)
  const urls=fresh.records.filter(r=>r.url).map(r=>r.url)
  expect(await panel.locator('a').evaluateAll(a=>a.map(link=>link.href))).toEqual(urls)
  expect(await panel.locator('a').allTextContents()).toEqual(urls.map(url=>new URL(url).host+' ↗'))
  expect(await panel.locator('dd').last().locator('time').count()).toBe(2)
  await panel.getByRole('button',{name:'显示完整网址'}).click()
  expect(await panel.locator('a').allTextContents()).toEqual(urls)
  const cells=await panel.locator('dl dd').allTextContents()
  expect(cells[0]).toBe(fresh.asOf.replace(/^发布（北京时间） · /u,''))
  const model=JSON.parse(after.node.containerSpec.html.match(/<script id="sherlock-template-data"[^>]*>([^<]+)</u)[1]).data
  expect(cells.at(-1)).toContain(model.rows[0][0])
  expect(cells.at(-1)).toContain(model.rows.at(-1)[0])
  for(const width of [216,284,332,412]){
   const defects=await panel.evaluate((root,width)=>{
    root.style.width=width+'px'
    return [root,...root.querySelectorAll('dl,dd,h3,section,h4,a,pre,time')].filter(t=>t.clientWidth&&t.scrollWidth>t.clientWidth+1).map(t=>t.tagName)
   },width)
   expect(defects).toEqual([])
  }
  await apply(other)
  await expect.poll(()=>page.locator('#main [data-research-node-id]').getAttribute('data-research-node-id')).toBe(other.node.id)
  expect(await issued.textContent()).toBe(cells[0])
  expect(await panel.innerText()).not.toContain(other.node.title)
  expect(errors).toEqual([])
 }finally{await page.close()}
})

// Capture the node and its own binding together, including the actual
// provider labels, covered dates and any last successful refresh.
const stampReceipts=process.env.EWORK_VERIFY_SOURCE_FOOTERS
it.runIf(stampReceipts)('keeps the update state, observation time and source actions separate at narrow grid widths',async()=>{
 const evidence=JSON.parse(await readFile(stampReceipts,'utf8'))
 expect(evidence.some(({binding})=>binding?.status==='error')).toBe(true)
 expect(evidence.some(({binding})=>binding?.lastSuccess)).toBe(true)
 expect(evidence.some(({binding})=>!binding)).toBe(true)
 const {page,errors}=await fixture()
 try{
  await page.addStyleTag({content:await readFile(new URL('../scripts/lib/research-grid-workbench.css',import.meta.url),'utf8')})
  for(const {node,binding} of evidence){
   const card=page.locator('#main [data-research-node-id]')
   await page.evaluate(({node,binding})=>{
    document.querySelector('#main').setAttribute('data-ework-grid','')
    window.setReceipt(binding)
    window.show(node)
   },{node,binding})
   await expect.poll(()=>card.getAttribute('data-research-node-id')).toBe(node.id)
   const bar=card.locator('.odyssey-data-stamp')
   await expect.poll(()=>bar.getAttribute('data-component-data-status')).toBe(binding?.status||'unbound')
   expect(await bar.getByRole('button',{name:'查看来源信息',exact:true}).count()).toBe(1)
   expect(await bar.getByRole('button',{name:'设置数据源与刷新频率'}).count()).toBe(Number(!!binding))
   const failures=await card.evaluate(card=>{
    card.setAttribute('data-research-generated-container','')
    card.style.setProperty('transition','none','important')
    const bar=card.querySelector('.odyssey-data-stamp'),state=bar.querySelector('.ew-stamp-mode')
    const row=bar.querySelector('.odyssey-data-frequency'),actions=bar.querySelector('.ew-source-actions')
    const failures=[]
    for(const width of [216,234,256,278,308,332,353,374,432,456,550,760]){
     card.style.width=width+'px'
     const rect=el=>el.getBoundingClientRect()
     if(bar.offsetWidth!==width||bar.scrollWidth>width||bar.offsetHeight!==24||!state.offsetWidth||
        state.offsetWidth>row.clientWidth||rect(state).right>rect(actions).left-3||
        rect(actions).right>rect(bar).right||[...actions.querySelectorAll('button')].some(b=>b.offsetHeight<20||b.offsetWidth<22))
      failures.push([width,bar.offsetWidth,bar.scrollWidth,state.offsetWidth,row.clientWidth])
    }
    return failures
   })
   expect(failures,node.title).toEqual([])
   if(binding?.status==='error'){
    expect(await bar.getByRole('status').getAttribute('aria-label')).toContain('更新失败')
    await card.evaluate(card=>card.style.width='216px')
    const settings=bar.getByRole('button',{name:'设置数据源与刷新频率'})
    await settings.focus()
    await page.keyboard.press('Tab')
    const source=bar.getByRole('button',{name:'查看来源信息',exact:true})
    expect(await source.evaluate(b=>document.activeElement===b)).toBe(true)
    await page.keyboard.press('Enter')
    await expect.poll(()=>page.locator('#right a').count()).toBeGreaterThan(0)
   }
  }
  expect(errors).toEqual([])
 }finally{await page.close()}
},30000)
it('opens the actual chat file card, all ambiguous file matches, preview and system open choices without guessing paths',async()=>{
 const {page,errors}=await fixture()
 try{
  await page.route('**/sidebar/api/fs.search',route=>{const body=route.request().postDataJSON();expect(body).toEqual({sessionId:'sources',cwd:'/workspace',query:'组织资料.docx'});return route.fulfill({json:{ok:true,value:{matches:['/workspace/one/组织资料.docx','/workspace/two/组织资料.docx'],truncated:false}}})})
  await page.evaluate(()=>show({id:'org',title:'完整架构',containerSpec:{version:1,type:'mind-map',source:{title:'组织资料.docx',text:'逐条部门与人员完整原文'},note:'核查说明及页码[P4]',asOf:'2026-11-05'}}))
  await page.getByRole('button',{name:'查看来源文件：组织资料.docx'}).click()
  const dialog=page.getByRole('dialog',{name:'来源文件'});await expect.poll(()=>dialog.locator('.ew-delivery-card').count(),{timeout:5000}).toBe(2)
  const card=dialog.locator('.ew-delivery-card').first(),open=card.locator('.ew-delivery-open'),options=card.locator('.ew-delivery-options')
  const background=()=>card.evaluate(el=>getComputedStyle(el).backgroundColor),idle=await background()
  await open.hover();expect(await background()).not.toBe(idle)
  expect(await open.evaluate(el=>getComputedStyle(el).backgroundColor)).toBe('rgba(0, 0, 0, 0)')
  await options.hover();expect(await background()).not.toBe(idle)
  await page.screenshot({path:'/tmp/ework-live-rail/source-files-popup.png'})
  await dialog.getByRole('button',{name:'打开方式：组织资料.docx'}).first().click()
  await dialog.getByRole('menuitem',{name:'用默认应用打开'}).click();await expect.poll(()=>page.evaluate(()=>window.systemOpened)).toBe('/workspace/one/组织资料.docx')
  await dialog.getByRole('button',{name:'打开方式：组织资料.docx'}).last().click();await dialog.getByRole('menuitem',{name:'在客户端中预览'}).click()
  await expect.poll(()=>page.evaluate(()=>window.previewOpened)).toEqual({scope:{sessionId:'sources',cwd:'/workspace'},path:'/workspace/two/组织资料.docx'})
  await expect.poll(()=>dialog.count()).toBe(0)
  await page.getByRole('button',{name:'查看来源信息',exact:true}).click()
  await expect.poll(()=>page.locator('#right').textContent()).toContain('逐条部门与人员完整原文')
  expect(await page.locator('#right').textContent()).toContain('核查说明及页码[P4]');expect(await page.locator('#right').textContent()).toContain('2026-11-05');expect(errors).toEqual([])
 }catch(e){console.error(await page.locator('body').innerText());throw e}finally{await page.close()}
})
it('opens the saved disclosure once while keeping separate pages and quoted passages',async()=>{
 const {page}=await fixture()
 try{
  const url='https://www.sse.com.cn/disclosure/fund/announcement/c/new/2026-01-22/510310_20260122_JCA4.pdf'
  const label='上交所披露的《易方达沪深300交易型开放式指数发起式证券投资基金2025年第4季度报告》 · 表段 1'
  const data={type:'kpi',sources:[{label:url,url},{label,url},{label:'报告第八页',url:url+'#page=8'},
   {label:'托管行说明',url,text:'该口径采用报告日持仓。'},{label:'托管行说明',url,text:'估值币种为人民币。'}],note:label}
  const html='<script id="sherlock-template-data" type="application/json">'+JSON.stringify({data})+'</script>'+
    '<section class="source-info">'+label+' <a href="'+url+'">'+url+'</a></section>'
  await page.evaluate(html=>show({id:'saved',title:'前五合计净值占比与首两名差值',containerSpec:{type:'html',html}}),html)
  await page.getByRole('button',{name:'查看来源信息',exact:true}).click()
  const panel=page.locator('#right'),links=panel.getByRole('link')
  await expect.poll(()=>links.count()).toBe(4)
  expect(await panel.getByRole('heading',{name:label,exact:true}).count()).toBe(1)
  expect(await panel.getByRole('heading',{name:url,exact:true}).count()).toBe(0)
  expect(await panel.locator('pre').allTextContents()).toEqual(['该口径采用报告日持仓。','估值币种为人民币。'])
  expect(await panel.locator('a').nth(1).getAttribute('href')).toBe(url+'#page=8')
 }finally{await page.close()}
})
it('retains every web citation and long source body in the right panel and opens the original URL',async()=>{
 const {page,errors}=await fixture()
 try{
  const sources=Array.from({length:35},(_,i)=>({label:'原始来源'+i,url:'https://source.example.org/reports/'+i+'?page=2'})),note='完整来源口径。'.repeat(2000)
  await page.evaluate(({sources,note})=>show({id:'web',title:'跨来源研究',containerSpec:{type:'table',sources,asOf:'2026-11-08',note}}),{sources,note})
  await page.getByRole('button',{name:'查看来源信息',exact:true}).click()
  await expect.poll(()=>page.locator('#right a').count()).toBe(35)
  expect(await page.locator('#right pre').textContent()).toBe(note);await page.screenshot({path:'/tmp/ework-live-rail/source-web-details.png'})
  await page.locator('#right a').first().click();await expect.poll(()=>page.evaluate(()=>window.networkOpened)).toEqual({sessionId:'sources',url:sources[0].url})
  expect(errors).toEqual([])
 }catch(e){console.error(await page.locator('body').innerText());throw e}finally{await page.close()}
})
it('does not turn unsafe URLs or an unresolved file name into fabricated provenance',()=>{
 const info=getComponentSourceInfo({containerSpec:{source:{title:'unknown.docx',url:'javascript:alert(1)',text:'真实原文'},sources:[{name:'登录源',url:'https://user:secret@example.com'}]}})
 expect(info.records.map(row=>row.url)).toEqual(['','']);expect(info.records[1]).toMatchObject({filename:'unknown.docx',path:'',text:'真实原文'})
})

it('resolves real user-attached files outside the workspace and rejects assistant-invented paths or other file names',()=>{
 const node=(kind,path,source='user')=>({kind,data:{source:{kind:source},content:[{type:'text',text:'📎 文件：`'+path+'`'}]}})
 const snapshot={chat:{nodes:new Map([['one',node('user','/Downloads/组织资料.docx')],['two',node('assistant','/fake/组织资料.docx')],['three',node('user','/Downloads/other.docx')],['four',node('user','/tool/组织资料.docx','tool')]])}}
 expect(componentSourceReferencedFiles(snapshot,'组织资料.docx')).toEqual(['/Downloads/组织资料.docx'])
 expect(componentSourceReferencedFiles({chat:{nodes:new Map([['one',{kind:'user',data:{source:{kind:'user'},content:[{type:'text',text:'encoded'}]}}]])}},'组织资料.docx',()=>({files:[{path:'/Original/组织资料.docx'}]}))).toEqual(['/Original/组织资料.docx'])
})


it('moves a saved table complete methodology, date and file locators into the right source pane without changing rows',async()=>{
 const {page,errors}=await fixture()
 try{
  const note='部门总数16个，原文见[T7]；†表示现职需复核，—不代表岗位空缺。'.repeat(20)
  const data={version:1,type:'market',variant:'table',title:'部门负责人明细',asOf:'2026-11-05',note,sources:[{label:'组织资料.docx（T8、P24、P30、P36-P38）'}],columns:['部门','负责人'],rows:Array.from({length:20},(_,i)=>['部门'+i,'文档未确认'])}
  const spec=JSON.parse(acceptArtifactOutput(JSON.stringify(data)))
  await page.evaluate(spec=>show({id:'saved',title:spec.title,containerSpec:spec}),spec)
  await page.getByRole('button',{name:'查看来源信息',exact:true}).click()
  await expect.poll(()=>page.locator('#right pre').first().textContent()).toContain(note)
  expect(await page.locator('#right pre').count()).toBe(1)
  expect(await page.locator('#right').textContent()).toContain('T8、P24、P30、P36-P38')
  expect(await page.locator('#right').textContent()).toContain('2026-11-05')
  expect(getComponentSourceInfo({containerSpec:spec}).notes).toContain(note)
  expect(errors).toEqual([])
 }finally{await page.close()}
})

it('collects explicitly labeled legacy HTML source footers without treating unrelated footer content as provenance',async()=>{
 const {page,errors}=await fixture()
 try{
  const html='<main>真实图形内容</main><div class="src">来源：npm registry；获取时间不等于发布日期。<a href="https://registry.npmjs.org/vue/latest">原始元数据</a></div><footer>业务合计99条</footer>'
  await page.evaluate(html=>show({id:'legacy',title:'网络关系图',containerSpec:{type:'html',html}}),html)
  await page.getByRole('button',{name:'查看来源信息',exact:true}).click()
  await expect.poll(()=>page.locator('#right').textContent()).toContain('获取时间不等于发布日期')
  expect(await page.locator('#right').textContent()).not.toContain('业务合计99条')
  expect(await page.locator('#right a').getAttribute('href')).toBe('https://registry.npmjs.org/vue/latest')
  expect(errors).toEqual([])
 }finally{await page.close()}
})

it('recognizes labeled real attachment names while retaining source labels and exact filename matching',()=>{
 for(const prefix of ['整理文档：','来源文件：','来源文件：来源文件：','附件: ']){
  const label=prefix+'组织资料.docx（T8、P24）',info=getComponentSourceInfo({containerSpec:{source:{title:label,text:'真实原文'}}})
  expect(info.records[0]).toMatchObject({label,filename:'组织资料.docx',path:''})
 }
})

it.each(['data-component-source-info="附件 P4；官网原始资料"','class="source-info"','data-component-source-info'])('preserves business DOM and working controls when source metadata annotates its owner: %s',async attribute=>{
 const {page,errors}=await fixture()
 try{
  const html=`<main ${attribute}><svg width="100" height="50"><text y="25">真实关系节点</text></svg><button id="pick">选择节点</button><p id="value">尚未选择</p><aside hidden data-component-source-info>完整口径 P8</aside></main><script>const shared=window.sherlockShared.register({initialState:{selected:false},reduce:(s,a)=>({selected:true}),render:(s,ctx)=>{document.getElementById('value').textContent=s.selected?'真实节点已选择':'尚未选择'}});document.getElementById('pick').onclick=()=>shared.dispatch({type:'pick'})</script>`
  await page.evaluate(html=>show({id:'annotated',title:'来源标注图',containerSpec:{type:'html',html}}),html)
  await page.getByRole('button',{name:'查看来源信息',exact:true}).click()
  await expect.poll(()=>page.locator('#right').textContent()).toContain('完整口径 P8')
  const text=await page.locator('#right').textContent();expect(text).not.toContain('真实关系节点');expect(text).not.toContain('选择节点')
  if(attribute.includes('附件'))expect(text).toContain('附件 P4；官网原始资料')
  await page.locator('#main').evaluate((el,preview)=>{const f=document.createElement('iframe');f.id='preview';f.srcdoc=preview;el.append(f)},buildResearchHtmlPreview(html,'来源标注图','light',{workbench:true,notoFont:'runtime'}))
  const frame=page.frameLocator('#preview').frameLocator('iframe')
  await expect.poll(()=>frame.locator('#pick').isVisible()).toBe(true)
  await page.locator('#preview').evaluate(el=>el.contentWindow.postMessage({type:'sherlock-component-context',shared:false,online:true,readOnly:false,userId:'local'},'*'));await frame.locator('#pick').click();await expect.poll(()=>frame.locator('#value').textContent()).toBe('真实节点已选择')
  expect(await frame.locator('aside').isVisible()).toBe(false);expect(errors).toEqual([])
 }finally{await page.close()}
})

it('keeps fallback table rows compact, expands the exact full body and moves provider methodology into source details',async()=>{
 const {page,errors}=await fixture()
 try{
  const body='真实发布原文。'.repeat(80)+'全文末尾唯一检索词',data={version:1,type:'table',title:'全部记录',columns:['标题','日期','原文'],rows:[['发布一','2026-11-09',body],['发布二','2026-11-08','短正文']],asOf:'2026-11-09',note:'完整统计口径',sources:[{label:'原始官网',url:'https://example.org/original'}]},spec=componentReadableDocumentTable(data)
  await page.locator('#main').evaluate((el,preview)=>{const f=document.createElement('iframe');f.id='preview';f.style.cssText='width:680px;height:760px';f.srcdoc=preview;el.append(f)},buildResearchHtmlPreview(spec.html,spec.title,'dark',{workbench:true,notoFont:'runtime'}))
  const frame=page.frameLocator('#preview').frameLocator('iframe'),row=frame.locator('tbody tr').first(),height=()=>row.evaluate(el=>el.getBoundingClientRect().height)
  await frame.locator('details').waitFor();const before=await height();expect(before).toBeLessThan(140)
  expect(await frame.locator('[data-component-source-info]').isVisible()).toBe(false)
  await page.locator('#preview').evaluate(el=>el.contentWindow.postMessage({type:'sherlock-component-context',shared:false,online:true,readOnly:false,userId:'local'},'*'))
  await frame.locator('summary').click();await expect.poll(()=>frame.locator('[data-readable-expanded]').count()).toBe(1)
  expect(await height()).toBeLessThan(before+10)
  const expanded=frame.locator('[data-readable-expanded] td');expect(await expanded.getAttribute('colspan')).toBe('3')
  const wide=await expanded.boundingBox(),table=await frame.locator('table').boundingBox();expect(wide.width).toBeGreaterThan(table.width*.95)
  expect(await frame.locator('[data-readable-expanded-text]').textContent()).toBe(body)
  await frame.getByRole('textbox',{name:'搜索完整数据'}).fill('发布二');expect(await expanded.isVisible()).toBe(false)
  await frame.getByRole('textbox',{name:'搜索完整数据'}).fill('');expect(await expanded.isVisible()).toBe(true)
  expect(await frame.locator('[data-readable-full]').textContent()).toBe(body)
  await frame.locator('summary').click();await expect.poll(()=>frame.locator('[data-readable-expanded]').count()).toBe(0);await expect.poll(height).toBe(before)
  await frame.getByRole('textbox',{name:'搜索完整数据'}).fill('全文末尾唯一检索词')
  await expect.poll(()=>frame.locator('tbody tr:visible').count()).toBe(1);expect(errors).toEqual([])
 }finally{await page.close()}
})
