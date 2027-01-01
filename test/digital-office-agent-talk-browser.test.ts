import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { expect, it } from 'vitest'
import { officePages } from '../packages/digital-efund/tools/bundle.mjs'

// The real 3D scene, walk to the lectern, projection desk and automatic
// page turns. Only the host, the live room and speech completions are local.
const host = `
const emit = (type,detail) => window.dispatchEvent(new CustomEvent('odyssey:'+type,{detail}))
const owner = {id:'owner',name:'小溪的分身',owner:'小溪',mine:true,character:'athena'}
let epoch = 0, serial = 0, active, enterCount=0
const events = [], results = []
const stage = id => emit('theater-live',{type:'stage',epoch:++epoch,host:id?{id,name:id}:null,
  mine:id===owner.id,viewers:0,waiting:false,requests:[]})
const page = async () => {
  const canvas = document.createElement('canvas')
  canvas.width = 320; canvas.height = 180
  return new Promise(resolve => canvas.toBlob(resolve))
}
const item = {key:'selected',title:'年度回顾',group:'演示',updatedAt:1}
const talk = (action, id, extra={}) => emit('agent-talk',{action,id,org:'b',...extra})
window.test = {events,results,stage,talk,item,emit,
  finish:()=>emit('lectern-reading',{...active,state:'finished'}),
  present:(id,key=item.key)=>talk('present',id,{item:{...item,key}}),
}
window.addEventListener('odyssey:agent-talk-result', e=>results.push(e.detail))
window.addEventListener('odyssey:agent-talk-ready', () => {
  events.push('bound')
  talk('enter','ambiguous',{org:undefined})
}, {once:true})
window.addEventListener('odyssey:venue-ready', e=>events.push('ready:'+e.detail))
window.digitalOffice = {
  showPane(){},
  request:async ({action,venue='office',theaterOrg})=>{
    if(action==='enter-venue'){
      events.push('enter:'+venue+':'+theaterOrg)
      enterCount++
      // Test an early stage notification before the new camera mounts.
      if(venue==='theater')stage()
    }
    if(!['attach','enter-venue','sync','refresh','status'].includes(action))return {status:403,body:{}}
    return {status:200,body:{session:'test',venue,agents:[owner],me:'小溪',version:'v'+enterCount,
      organization:'组织',changed:1,jobs:[],theaterOrg:venue==='theater'&&!window.test.single?'b':undefined,
      presence:{venue,allowed:['office','theater'],revision:1,theaters:window.test.single?undefined:[{org:'a',name:'甲'},{org:'b',name:'乙'}]}}}
  },
  projection:{
    screen(){},
    sendStage({op}){
      if(op==='take'||op==='release'){
        events.push(op)
        setTimeout(()=>stage(op==='take'?owner.id:undefined),10)
      }
    },
    async project(c){
      events.push(c.op==='narrate'?c.action+':'+c.index:c.op)
      if (c.op==='open') {
        if(c.key!=='selected')throw Error('演示文稿未授权')
        if(window.test.delay)await new Promise(resolve=>{window.test.unblock=resolve})
        return {kind:'book',id:'book-'+(++serial),title:item.title,count:2,cue:'第一页',page:await page()}
      }
      if (c.op==='page') return {kind:'page',cue:window.test.missing?'':'第二页',page:await page()}
      if (c.op==='narrate') {
        if(c.draft!==undefined)throw Error('自动演讲不得发送草稿')
        if(c.action==='start'){active=c;emit('lectern-reading',{...c,state:'playing'})}
        return {kind:'narration'}
      }
      if (c.op==='close')return {kind:'closed'}
      throw Error('不应在场景中查询目录')
    },
  },
}
`

it('enters the chosen theater, reads each authorized slide and releases only its own live lectern', async () => {
  const pw = await import(process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
  const { html } = await officePages(resolve('packages/digital-efund'), resolve('node_modules/three/LICENSE'), false)
  const browser = await pw.chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH, args: ['--enable-unsafe-swiftshader'] })
  const tab = await browser.newPage({ offline: true, reducedMotion: 'reduce', viewport: { width: 1050, height: 720 } })
  const errors: string[] = []
  tab.on('pageerror', (error: Error) => errors.push(error.message))
  tab.setDefaultTimeout(15000)
  const run = (script: string) => tab.evaluate('window.test.' + script)
  const result = async (id: string) => {
    await tab.waitForFunction((id: string) => (window as any).test.results.some((r: any) => r.id === id), id)
    return run('results.find(r=>r.id==="' + id + '")')
  }
  const onPage = (page: number) => tab.locator('#cinema[data-page="' + page + '"] #cue-narrate[data-state="playing"]').waitFor({state:'attached'})
  try {
    await tab.setContent(html.replace('<head>', () => '<head><script>' + host + '</script>'))
    await tab.locator('#view[data-ready]').waitFor({ state: 'attached', timeout: 40000 })
    expect(await result('ambiguous')).toMatchObject({ok:false,error:expect.stringContaining('组织')})
    await run("talk('enter','enter')")
    expect(await result('enter')).toMatchObject({ok:true})
    expect(await run('events')).toEqual(['bound', 'enter:theater:b', 'ready:theater'])
    await run("talk('present','absent')")
    expect(await result('absent')).toMatchObject({ok:false})
    await run("stage('another')")
    await run("present('occupied')")
    expect(await result('occupied')).toMatchObject({ok:false,error:expect.stringContaining('占用')})
    expect(await run('events')).not.toContain('take')
    await run('stage()')
    await run("present('full')")
    await onPage(1)
    await run("talk('stop','wrong')")
    await run("talk('enter','busy')")
    expect(await result('busy')).toMatchObject({ok:false,error:expect.stringContaining('正在进行')})
    await run('finish()')
    await onPage(2)
    expect(await run('results.some(r=>r.id==="full")')).toBe(false)
    await run('finish()')
    expect(await result('full')).toMatchObject({ok:true,pages:2})
    expect(await run('events')).toEqual(['bound','enter:theater:b','ready:theater','take','open','start:0','page','start:1','stop:1','close','release'])
    await run("present('forged','not-registered')")
    expect(await result('forged')).toMatchObject({ok:false,error:expect.stringContaining('未授权')})
    expect(await run('events.filter(e=>e.startsWith("start:"))')).toEqual(['start:0','start:1'])
    await run("present('cancel')")
    await onPage(1)
    await run("talk('stop','cancel')")
    expect(await result('cancel')).toMatchObject({ok:false,error:expect.stringContaining('取消')})
    await run('missing=true')
    await run("present('missing')")
    await onPage(1)
    await run('finish()')
    expect(await result('missing')).toMatchObject({ok:false,error:expect.stringContaining('备注')})
    await run('missing=false')
    await run("present('manual')")
    await onPage(1)
    await tab.locator('#page-next').evaluate((el: HTMLButtonElement) => el.click())
    expect(await result('manual')).toMatchObject({ok:false,error:expect.stringContaining('中断')})
    await run('delay=true')
    await run("present('loading')")
    await tab.waitForFunction(() => !!(window as any).test.unblock)
    await run("talk('stop','loading')")
    expect(await result('loading')).toMatchObject({ok:false,error:expect.stringContaining('取消')})
    await run('unblock()')
    await run('delay=false')
    await run("present('handoff')")
    await onPage(1)
    await run("stage('replacement')")
    expect(await result('handoff')).toMatchObject({ok:false})
    await run("talk('enter','conflict')")
    expect(await result('conflict')).toMatchObject({ok:false})
    await run('stage()')
    await run("talk('enter','again')")
    expect(await result('again')).toMatchObject({ok:true})
    // A single organization has no choice list and rejects theaterOrg in
    // enter-venue. The host independently verifies the resulting scope.
    await run('single=true')
    await tab.locator('#town-back').click()
    await tab.locator('#venue-home button[data-venue="office"]').click()
    await tab.locator('html[data-odyssey-venue="office"]:not([data-venue-home])').waitFor({state:'attached'})
    await tab.emulateMedia({reducedMotion:'no-preference'})
    await run("talk('enter','fromOffice')")
    expect(await result('fromOffice')).toMatchObject({ok:true})
    expect(await run('events.slice(-2)')).toEqual(['enter:theater:undefined','ready:theater'])
    await run("emit('theater-live',{type:'personal'})")
    await run("present('offline')")
    expect(await result('offline')).toMatchObject({ok:false,error:expect.stringContaining('直播')})
    expect(await run('events.filter(e=>e==="release").length')).toBe(6)
    expect(errors).toEqual([])
    const flat = await browser.newPage({ offline: true })
    const noWebGL = `const context = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (id, ...args) {
        return id === 'webgl2' ? null : context.call(this, id, ...args)
      }`
    await flat.setContent(html.replace('<head>', () => '<head><script>' + host + noWebGL + '</script>'))
    await flat.waitForFunction(() => (window as any).test.results.length > 0, undefined, {timeout: 8000})
    expect(await flat.evaluate(() => (window as any).test.results[0])).toMatchObject({ok:false,error:expect.stringContaining('二维')})
  } catch (error) {
    console.log(await run('events'),await run('results'),errors)
    throw error
  } finally { await browser.close() }
}, 100000)
