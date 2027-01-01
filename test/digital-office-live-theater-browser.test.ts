import { expect, it } from 'vitest'
import { EventEmitter } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import WebSocket from 'ws'
import { podiumPoint } from './digital-office-theater-point'
import { officePages } from '../packages/digital-efund/tools/bundle.mjs'
import { venuePlans, type VenueId } from '../packages/digital-efund/tools/seating.mjs'
import { theaterFixture } from '../scripts/lib/theater-fixture.mjs'
import { FactoryProjectStore } from '../src/main/app-factory-projects'
import { digitalEfundAppId } from '../src/shared/builtin-workspace-apps'
import { relayTheater } from '../src/main/theater-relay'
import { officeFixture } from './digital-office-fixture'

const html = `<!doctype html><html data-odyssey-theme="dark"><head><style>
body{margin:0;background:#222;color:#eee;font:15px system-ui}
header{display:flex;height:42px;align-items:center;color-scheme:dark;--af-muted:#d0d0d0}
main{width:calc(100vw - 180px);height:722px;display:flex}
aside{width:160px;position:fixed;right:0;top:48px;height:500px}
.knowledge-panel-name{display:flex;padding:12px;border:0;border-radius:10px;background:#333;color:#ddd;font:inherit}
.knowledge-pointer-drag-preview{position:fixed;left:0;top:0;pointer-events:none;z-index:2692}
</style></head>
<body><header></header><main></main><aside id="odyssey-right-workspace-panel">
<section data-research-conversation-panel data-research-active="false" hidden></section>
<section data-knowledge-panel-host><h3>知识库</h3>
<div id="material" data-knowledge-file-id="e002215c-c038-4d08-9089-a319e1dd9074" draggable="true">
<button class="knowledge-panel-name"><span title="新材料.pdf">新材料.pdf</span></button></div></section></aside></body></html>`

// Exercise the two actual sandbox documents and preload. Only the IPC edges,
// directory and materials are synthetic. The Worker, SQL grants, native relay,
// projector, role decisions and scene are the same ones used in the client.
const boot = `
import { mountDigitalOffice } from './src/preload/app-factory/digital-office'
import { theaterCommands } from './src/preload/app-factory/agent-theater'
import { mountKnowledgePointerDrag } from './src/preload/knowledge/pointer-drag'
import { hostedTwinPlayer, setTwinSpeechPlayer } from './src/preload/twin-speech'
import { setTwinVoiceStorage } from './src/preload/twin-voice'
// Replace only the remote synthesizer. The real voice selector, segmented
// reader, browser decoder and stage audio relay run in each isolated client.
window.voices = []
setTwinVoiceStorage(() => ({voice:'female-steady',readAloud:false}))
let speaking = false
setTwinSpeechPlayer(hostedTwinPlayer(async (id,request) => {
  // The authenticated desktop channel permits one in-flight request.
  if(speaking) return {error:'unavailable'}
  speaking=true
  window.voices.push(request)
  await new Promise(resolve => setTimeout(resolve,60))
  speaking=false
  const count=38400, audio=new Uint8Array(44+count*2), v=new DataView(audio.buffer)
  const text=(i,s)=>audio.set(new TextEncoder().encode(s),i)
  text(0,'RIFF');v.setUint32(4,36+count*2,true);text(8,'WAVEfmt ')
  v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true)
  v.setUint32(24,24000,true);v.setUint32(28,48000,true);v.setUint16(32,2,true);v.setUint16(34,16,true)
  text(36,'data');v.setUint32(40,count*2,true)
  for(let i=0;i<count;i++)v.setInt16(44+i*2,Math.sin(i/9)*960,true)
  return {audio}
},()=>{}))
mountKnowledgePointerDrag(document)
const row = document.getElementById('material')
row.ondragstart=e=>e.dataTransfer.setData('application/x-ework-knowledge-file',JSON.stringify({id:row.dataset.knowledgeFileId,label:'新材料.pdf'}))
window.reads = []
window.attach = ({pages,id,agent})=>{
if(agent){
  window.receipts = []
  const issue = theaterCommands(()=> 'fixture',async()=>{throw Error('already mounted')},r=>window.receipts.push(r))
  window.issue = command=>void issue({profile:'fixture',org:'hall',...command})
}
document.body.dataset.appFactoryChatSession=id
document.querySelector('[data-knowledge-panel-host]').dataset.knowledgePanelSession=id
const collection={
  async list(){return {items:[{id:'slides',title:'沿途的风景',kind:'presentation',group:'演示',updatedAt:1}]}},
  async read({id}){
    window.reads.push(id)
    return agent ? {kind:'pdf',name:'沿途的风景',bytes:new Uint8Array(),version:'saved-1',notes:['第一页的讲稿','第二页的讲稿']} : {}
  }
}
const open=async()=>({count:2,close(){},cue:index=>index?'第二页的讲稿':'第一页的讲稿',
  async render(index) {
    const page=document.createElement('canvas')
    page.width=1440;page.height=810
    const g=page.getContext('2d')
    g.fillStyle=index?'#542644':'#073852'
    g.fillRect(0,0,1440,810)
    g.fillStyle=index?'#ffbb69':'#d6f6d6'
    g.beginPath(); g.arc(1020,320,169,0,2*Math.PI); g.fill()
    for(let i=0;i<4;i++) {
      g.fillStyle=(index?['#e38a64','#bd5361','#7a354e','#462039']:['#80c7b9','#4d9296','#225c70','#0c3449'])[i]
      g.beginPath();g.moveTo(0,810)
      for(let x=0;x<=1440;x+=5) g.lineTo(x,460+i*98+Math.sin(x/183+i)*70+Math.sin(x/79+i)*12)
      g.lineTo(1440,810);g.fill()
    }
    g.fillStyle='#fff';g.font='600 88px sans-serif'
    g.fillText(index?'日落时分':'山间晨雾',115,277)
    g.font='34px sans-serif'; g.fillText('沿途的风景    /    0'+(index+1),119,360)
    return new Promise(resolve=>page.toBlob(resolve))
  }
})
const connect=(session)=>{
  const {port1,port2}=new MessageChannel()
  const key=crypto.randomUUID()
  window.fromMain=(target,value)=>{
    if (key!==target) return
    port2.postMessage(typeof value==='string'?Uint8Array.from(atob(value),x=>x.charCodeAt(0)).buffer:value)
  }
  port2.onmessage=({data})=>{
    if(data instanceof ArrayBuffer) {
      let s=''
      for(let i=0;i<data.byteLength;i+=8192)
        s+=String.fromCharCode(...new Uint8Array(data,i,Math.min(8192,data.byteLength-i)))
      window.toMain(key,btoa(s))
    } else window.toMain(key,data)
  }
  port2.onclose=()=>window.disconnected(key)
  window.connect(session,key)
  return {postMessage(packet,transfer){
    // Native Electron cannot decode transferred (detached) buffers.
    port1.postMessage(transfer?.length ? null : packet)
  },set onmessage(handler){port1.onmessage=handler},close(){port1.close()}}
}
window.app=mountDigitalOffice(document.querySelector('main'),pages,()=>true,window.officeRequest,undefined,{
 topbar:document.querySelector('header'),mount:()=>({theme(){},dispose(){}})
},{collection:()=>collection,open,connect,profile:agent?'fixture':undefined})
}
`

const users = [
  { id: 'u0', name: '小岚' },
  { id: 'u1', name: '翎风' },
] as const
function profile(user: (typeof users)[number]) {
  const dir = mkdtempSync(resolve(tmpdir(), 'stage-test-'))
  const db = new FactoryProjectStore(dir)
  const session = 'session-' + randomUUID()
  db.request('bindConversation', 'fixture', digitalEfundAppId, { sessionId: session, scope: 'published' })
  const f = officeFixture([], undefined, () => db.office)
  f.account.accountId = user.id
  const request = f.account.messagingRequest.bind(f.account)
  const bookings: { action: string; title: string; startsAt: number; endsAt: number; recipients: string[] }[] = []
  f.account.messagingRequest = async (path, init) => {
    if (path === '/digital-office/homes' || path === '/digital-office/homes?org=hall') {
      const organization = { id: 'hall', name: '易方达' }
      return Response.json({
        organization,
        organizations: [organization],
        homes: users.map(({ id, name }, i) => ({ id, owner: name, lot: i + 1, character: i ? 'zeus' : 'helen' })),
      })
    }
    if (path === '/digital-office/notices?screen=1') return Response.json({ id: null })
    if (path === '/digital-office/notices') return Response.json({ items: [], after: null })
    if (path === '/digital-office/talks/members')
      return Response.json({ members: users.filter((u) => u.id !== user.id) })
    if (path === '/digital-office/talks') {
      expect(new Headers(init.headers).get('x-ework-organization')).toBe('hall')
      if (init.method === 'POST') {
        bookings.push(JSON.parse(String(init.body)))
        return Response.json({ ok: true })
      }
      const items = bookings.map(({ title, startsAt, endsAt }, i) => ({
        id: i + 1, title, startsAt, endsAt, mine: true, revision: 1, speaker: user.name,
      }))
      return Response.json({ items, now: Math.floor(Date.now() / 1000), after: null })
    }
    const result = await request(path, init)
    if (path !== '/directory') return result
    const venue = (new Headers(init.headers).get('x-ework-digital-venue') ?? 'office') as VenueId
    const plan = venuePlans[venue]
    return Response.json({
      ...(await result.json()),
      self: user,
      organizations: [{ id: 'hall', name: '易方达' }],
      contacts: users.map((p) => ({ ...p, organizationIds: ['hall'] })),
      digitalOffice: {
        id: 'main',
        name: '主办公区',
        organizationId: 'hall',
        layout: plan.layout,
        presence: { venue: 'theater', allowed: ['theater'], revision: 1 },
        seats:
          venue === 'theater' ? users.map((u, i) => ({ userId: u.id, floor: 1, deskId: plan.automaticDesks[i] })) : [],
      },
    })
  }
  return {
    f,
    bookings,
    session,
    close() {
      f.service.dispose()
      db.close()
      rmSync(dir, { recursive: true, force: true })
    },
  }
}

// An in-memory test pattern and test tone. No microphone, network or file access.
async function videoPattern() {
  const c = document.createElement('canvas')
  c.width = 424
  c.height = 240
  const pen = c.getContext('2d')!
  const audio = new AudioContext()
  await audio.resume()
  const tone = audio.createOscillator(),
    gain = audio.createGain(),
    out = audio.createMediaStreamDestination()
  gain.gain.value = 0.04
  tone.connect(gain).connect(out)
  tone.start()
  const stream = c.captureStream(15)
  stream.addTrack(out.stream.getAudioTracks()[0]!)
  const recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp8,opus' })
  const chunks: Blob[] = []
  recorder.ondataavailable = (e) => chunks.push(e.data)
  const stopped = new Promise<void>((resolve) => (recorder.onstop = () => resolve()))
  recorder.start()
  for (let i = 0; i < 60; i++) {
    pen.fillStyle = i < 30 ? '#289f65' : '#ec9435'
    pen.fillRect(0, 0, 424, 240)
    pen.fillStyle = '#fff'
    pen.fillRect(12 + i * 6, 44, 32, 152)
    await new Promise((r) => setTimeout(r, 82))
  }
  recorder.stop()
  await stopped
  for (const track of stream.getTracks()) track.stop()
  tone.stop()
  await audio.close()
  return Array.from(new Uint8Array(await new Blob(chunks).arrayBuffer()))
}

async function picture(src: string) {
  const photo = new Image()
  photo.src = src
  await photo.decode()
  const { width, height } = photo
  const c = document.createElement('canvas')
  c.width = width
  c.height = height
  const ink = c.getContext('2d')!
  ink.drawImage(photo, 0, 0)
  const { data } = ink.getImageData(0, 0, width, height)
  let cyan = 0,
    pink = 0,
    green = 0,
    orange = 0
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i]!,
      g = data[i + 1]!,
      b = data[i + 2]!
    if (r < 52 && g > 40 && b - r > 56 && b - g > 10) cyan++
    if (r > 60 && r - g > 35 && b > g + 18 && b < r) pink++
    if (g > 120 && g - r > 70 && g - b > 28) green++
    if (r > 175 && r - g > 60 && g - b > 60) orange++
  }
  return { cyan, pink, green, orange, width, height }
}
it('shares only the screen with late arrivals and hands off the live lectern by consent', () => runTheater('projection'), 180000)
it('syncs audience seats both ways through the real stage without moving a previewing speaker', () => runTheater('seating'), 180000)

it('runs a scheduled talk across the real office and scene ports, then releases the live stage', () => runTheater('agent'), 120000)

async function runTheater(scenario: 'projection' | 'seating' | 'agent') {
  const pw = await import(
    process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright'
  )
  const client = await build({
    stdin: { contents: boot, resolveDir: process.cwd() },
    loader: { '.css': 'text' },
    bundle: true,
    write: false,
    format: 'iife',
    minify: true,
    target: 'chrome120',
  })
  const pages = await officePages(resolve('packages/digital-efund'), resolve('node_modules/three/LICENSE'))
  const browser = await pw.chromium.launch({
    executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH,
    args: ['--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'],
  })
  const local = await theaterFixture()
  const cleanup: (() => void)[] = []
  const capture = process.env.OFFICE_LIVE_VIDEO
  const recordings: (() => Promise<void>)[] = []
  const viewport = { width: 1120, height: capture ? 880 : 764 }
  const began = Date.now()
  const mark = (name: string) => {
    if (capture) console.log('capture', name, Date.now() - began)
  }
  const errors: string[] = []
  async function start(user: (typeof users)[number]) {
    const { f, session, close, bookings } = profile(user)
    cleanup.push(close)
    const tab = await browser.newPage({
      viewport,
      reducedMotion: 'reduce',
      ...(capture && { recordVideo: { dir: capture, size: viewport } }),
    })
    mark('boot-' + user.id)
    if (capture)
      recordings.push(async () => {
        const video = tab.video()
        await tab.context().close()
        await video.saveAs(resolve(capture, user.id + '.webm'))
      })
    const scene = tab.frameLocator('[data-digital-office="scene"]')
    tab.setDefaultTimeout(15000)
    tab.on('pageerror', (err: Error) => errors.push(err.message))
    tab.on('console', (m: any) => {
      if (m.type() === 'error') errors.push(m.text().slice(0, 170))
    })
    await tab.route('**/*', (r: any) =>
      r.request().url() === 'http://localhost/'
        ? r.fulfill({ contentType: 'text/html; charset=utf-8', body: html })
        : r.abort(),
    )
    const links = new Map<string, EventEmitter>()
    let connection: WebSocket | undefined
    const stats = { still: 0, movie: 0, sound: 0, peak: 0, controls: [] as string[] }
    await tab.exposeFunction('officeRequest', async (data: object) => {
      const result = await f.request(data)
      if (result.status !== 200) errors.push((data as { action?: string }).action + ' ' + result.status + ' ' + result.body.error)
      return result
    })
    await tab.exposeFunction('connect', (id: string, key: string) => {
      expect(id).toBe(session)
      const port = Object.assign(new EventEmitter(), {
        close: () => links.delete(key),
        start() {},
        postMessage(packet: any) {
          if (!links.has(key)) return
          const value = packet instanceof ArrayBuffer ? Buffer.from(packet).toString('base64') : packet
          void tab.evaluate(([k, v]: [string, any]) => (window as any).fromMain(k, v), [key, value]).catch(() => {})
        },
      })
      links.set(key, port)
      const scope = () => f.service.theaterScope('fixture', id)
      expect(scope()).toEqual({ org: 'hall', area: 'main', generation: 3 })
      expect(f.service.theaterScope('fixture', 'missing')).toBeUndefined()
      expect(f.service.theaterScope('other', id)).toBeUndefined()
      const stop = relayTheater(
        port as any,
        scope,
        ({ org, area }) => {
          connection = new WebSocket(local.endpoint, { headers: local.headers(user.id, org, area) })
          return connection
        },
        (listener) => f.account.subscribeSessionChanged(listener),
      )
      cleanup.push(stop)
    })
    await tab.exposeFunction('disconnected', (key: string) => links.get(key)?.emit('close'))
    await tab.exposeFunction('toMain', (key: string, packet: any) => {
      let data = packet
      if (typeof packet === 'string') {
        const bytes = Buffer.from(packet, 'base64')
        if (bytes[0] === 1) stats.still++
        if (bytes[0] === 2) stats.movie++
        if (bytes[0] === 3) {
          stats.sound++
          for (let i = 5; i + 1 < bytes.length; i += 2)
            stats.peak = Math.max(stats.peak, Math.abs(bytes.readInt16LE(i)))
        }
        data = Uint8Array.from(bytes).buffer
      } else stats.controls.push(packet.op)
      links.get(key)?.emit('message', { data })
    })
    await tab.goto('http://localhost/')
    if (capture)
      await tab.evaluate((name: string) => {
        const text = document.createElement('span')
        text.style.cssText = 'padding:0 22px 0 18px;color:#eee;font:550 16px system-ui'
        text.textContent = name + '的视角'
        document.querySelector('header')!.append(text)
      }, user.name)
    if (scenario !== 'agent') await tab.evaluate(() => localStorage.setItem('ework.digital-efund.venue', 'theater'))
    await tab.addScriptTag({ content: client.outputFiles[0]!.text })
    await tab.evaluate((o: object) => (window as any).attach(o), { pages, id: session, agent: scenario === 'agent' })
    if (scenario === 'agent') {
      // Begin on the office map. Entering the theater changes the host
      // revision before this request can receive its venue-ready receipt.
      await tab.evaluate(() => (window as any).issue({id:'enter',action:'enter'}))
      await tab.waitForFunction(() => (window as any).receipts.length, undefined, {timeout: 40000})
      expect(await tab.evaluate(() => (window as any).receipts)).toMatchObject([{id:'enter',ok:true,sessionId:session}])
    } else {
      await scene.locator('#view[data-ready]').waitFor({ timeout: 40000 })
      await scene.locator('#community-map button[data-venue=theater]').click()
    }
    await scene.locator('#cinema[data-live]').waitFor()
    const shot = async (name?: string) => {
      if (name) mark(name)
      const bytes = await tab.screenshot({
        clip: { x: 0, y: 42, width: 940, height: 722 },
        ...(name && process.env.OFFICE_SHOTS
          ? { path: resolve(process.env.OFFICE_SHOTS, user.id + '-' + name + '.png') }
          : {}),
      })
      return tab.evaluate(picture, 'data:image/png;base64,' + bytes.toString('base64'))
    }
    const role = (name: string) => scene.locator('#cinema[data-live=' + name + ']').waitFor()
    const page = (index: number) => scene.locator('#cinema[data-page="' + index + '"]').waitFor()
    const deck = () => scene.locator('.projection-item').filter({ hasText: '沿途的风景' }).first().click()
    const media = scene.locator('#present-media')
    const pick = async () => {
      await deck()
      await page(1)
    }
    const back = () => scene.getByRole('button', { name: '返回小镇' }).click()
    const reads = () => tab.evaluate(() => (window as any).reads)
    return { f, role, page, tab, scene, media, shot, pick, back, reads, stats, bookings, session,
      interrupt: () => connection!.terminate() }
  }
  try {
    const a = await start(users[0])
    await a.role('ready')
    expect(await a.scene.locator('#on-air-name').innerText()).toBe('已联机')
    expect(await a.media.innerText()).toBe('上台主持')
    if (scenario === 'agent') {
      // A real, socket-only audience member enables projection and speech
      // traffic. Only the authenticated synthesis and slide source are fake.
      const peer = new WebSocket(local.endpoint, { headers: local.headers('u1') })
      cleanup.push(() => peer.terminate())
      await new Promise<void>((resolve, reject) => {
        peer.once('open', resolve)
        peer.once('error', reject)
      })
      const receipts = () => a.tab.evaluate(() => (window as any).receipts)
      const present = (id: string, version: string) => a.tab.evaluate(([id,version]: string[]) => {
        (window as any).issue({id,action:'present',deck:{sessionId:'slides',title:'沿途的风景',version,pages:2}})
      }, [id, version])
      await present('changed', 'before-edit')
      await expect.poll(async () => (await receipts())[1], {timeout: 25000}).toMatchObject({
        id:'changed', ok:false, error:expect.stringContaining('已变化'),
      })
      expect(await a.tab.evaluate(() => (window as any).voices)).toEqual([])
      await a.role('ready')
      await present('present', 'saved-1')
      await a.role('host')
      await a.page(1)
      await a.page(2)
      expect(await receipts()).toHaveLength(2)
      await expect.poll(async () => (await receipts())[2], {timeout: 25000}).toMatchObject({
        id:'present', ok:true, pages:2, sessionId:a.session,
      })
      await a.role('ready')
      expect(await a.reads()).toEqual(['slides','slides'])
      expect(await a.tab.evaluate(() => (window as any).voices)).toEqual(
        ['第一页的讲稿','第二页的讲稿'].map(text=>({owner:'u0',voice:'female-steady',preview:false,text})))
      expect(a.stats.controls.filter(op=>op==='take'||op==='release')).toEqual(['take','release','take','release'])
      expect(a.stats.still).toBeGreaterThan(0)
      expect(a.stats.sound).toBeGreaterThan(0)
      expect(errors).toEqual([])
      return
    }
    if (scenario === 'seating') {
      // One WebGL world and a socket-only participant exercise the actual
      // relay in both directions, including a late join and an open seat map.
      const scene = a.scene
      const button = (id: string) => scene.locator('button[data-seat="' + id + '"]')
      const chairs = scene.locator('#chairs')
      const seated = (id: string) => scene.locator('#view[data-seat="' + id + '"]:not([data-walking])')
        .waitFor({ timeout: 45000 })
      await seated('cinema-2-6')
      await chairs.click()
      expect(await button('cinema-1-3').isDisabled()).toBe(true)
      await button('cinema-2-4').click()
      await scene.locator('#view[data-walking]').waitFor()
      const peer = new WebSocket(local.endpoint, { headers: local.headers('u1') })
      cleanup.push(() => peer.terminate())
      let epoch = 0
      let positions: { id: string; seat: string; moving: boolean }[] = []
      peer.on('message', (data, binary) => {
        if (binary) return
        const msg = JSON.parse(data.toString())
        if (msg.type === 'stage') epoch = msg.epoch
        if (msg.seating) positions = msg.seating
      })
      const send = (op: string, seat?: string) => peer.send(JSON.stringify({ op, seat, epoch }))
      const pulse = setInterval(() => { if (peer.readyState === WebSocket.OPEN) send('ping') }, 5000)
      cleanup.push(() => clearInterval(pulse))
      const owner = () => positions.find(p => p.id === 'u0')
      await expect.poll(() => owner()?.seat).toBe('cinema-2-4')
      await seated('cinema-2-4')
      await expect.poll(() => owner()?.moving).toBe(false)
      await chairs.click()
      send('seat', 'cinema-5-8')
      await expect.poll(() => button('cinema-5-8').isDisabled()).toBe(true)
      expect(await button('cinema-1-3').isDisabled()).toBe(false)
      send('seated', 'cinema-5-8')
      send('seat', 'cinema-4-7')
      await expect.poll(() => button('cinema-4-7').isDisabled()).toBe(true)
      expect(await button('cinema-5-8').isDisabled()).toBe(false)
      send('seated', 'cinema-4-7')
      await a.shot('seats-together')
      await button('cinema-2-3').click()
      await seated('cinema-2-3')
      await expect.poll(owner).toEqual({ id: 'u0', seat: 'cinema-2-3', moving: false })
      a.interrupt()
      await expect.poll(owner).toBeUndefined()
      await expect.poll(owner, { timeout: 15000 }).toEqual({ id: 'u0', seat: 'cinema-2-3', moving: false })
      await seated('cinema-2-3')
      await a.media.click()
      await a.role('host')
      await scene.locator('#view[data-presenter]').waitFor()
      const claims = () => a.stats.controls.filter(c => c === 'seat').length
      const before = claims()
      await scene.locator('#speaker-seat').click()
      await scene.locator('#view[data-projection=inside][data-seat^=cinema-]').waitFor()
      expect(claims()).toBe(before)
      expect(owner()).toBeUndefined()
      await scene.locator('#leave-lectern').click()
      await a.role('ready')
      await seated('cinema-2-3')
      await expect.poll(owner).toEqual({ id: 'u0', seat: 'cinema-2-3', moving: false })
      await chairs.click()
      expect(await button('cinema-4-7').isDisabled()).toBe(true)
      await chairs.click()
      await scene.locator('#watch').click()
      await scene.locator('#view[data-projection=overview]').waitFor()
      await a.shot('shared-overview')
      await chairs.click()
      peer.close()
      await expect.poll(() => button('cinema-4-7').isDisabled()).toBe(false)
      expect(await button('cinema-1-3').isDisabled()).toBe(true)
      await a.shot('seats-return')
      expect(errors).toEqual([])
      return
    }
    await a.shot('ready')
    // The screen is in the sandbox. A physical submission crosses the preload
    // exactly once and never acquires the live lectern or creates a chat.
    const marquee = a.scene.locator('#talk-display')
    const press = (name: string) => marquee.getByRole('button', { name, exact: true }).click()
    await a.scene.locator('.talk-access').press('Enter')
    await marquee.getByText('暂无排期', { exact: true }).waitFor()
    await press('预约演讲')
    await marquee.getByLabel('演讲主题', { exact: true }).fill('风景摄影')
    await press('提醒成员')
    await press('翎风')
    await press('完成')
    await press('提交预约')
    await marquee.getByText('已预约', { exact: true }).waitFor()
    expect(a.bookings).toMatchObject([{ action: 'reserve', title: '风景摄影', recipients: ['u1'] }])
    const booking = marquee.getByRole('button', { name: '风景摄影', exact: true })
    expect(await booking.innerText()).toContain('我的')
    expect(await booking.getAttribute('aria-description')).toContain(users[0].name)
    await booking.click()
    await marquee.getByText('演讲详情', { exact: true }).waitFor()
    await press('返回')
    await press('返回剧院全景')
    await a.role('ready')
    await a.scene.locator('#on-air-name').hover()
    await a.scene.locator('#on-air-help').filter({ hasText: '自动看到银幕' }).waitFor()
    await a.shot('how')
    await a.tab.emulateMedia({ reducedMotion: 'no-preference' })
    await a.media.click()
    await a.role('host')
    await a.scene.locator('#view[data-walking][data-projection=overview]').waitFor()
    await a.shot('depart')
    await a.scene.locator('#view[data-projection=moving]').waitFor()
    await a.scene.locator('#view[data-presenter][data-projection=inside]').waitFor()
    await a.scene.locator('#speaker-seat').click()
    await a.scene.locator('#view[data-seat^=cinema-][data-projection=inside]').waitFor()
    await a.role('host')
    expect(await a.media.innerText()).toBe('回讲台')
    await a.media.click()
    await a.scene.locator('#film-list').waitFor()
    await a.role('host')
    await a.pick()
    await a.shot('host')
    const badgeLabel = a.scene.locator('#on-air-name')
    const audience = a.scene.locator('#live-audience')
    expect(await badgeLabel.innerText()).toBe('当前 0 位观众正在观看')
    await badgeLabel.click()
    expect(await audience.innerText()).toBe('暂无观众')
    expect(await badgeLabel.getAttribute('aria-expanded')).toBe('true')
    expect(await audience.evaluate((el:HTMLElement) => getComputedStyle(el).backdropFilter)).toContain('blur(')
    await a.shot('viewers-empty')
    expect(a.stats.still).toBe(0)
    const b = await start(users[1])
    await b.role('audience')
    await expect.poll(() => a.stats.still, { timeout: 10000 }).toBeGreaterThan(0)
    await expect.poll(async () => (await b.shot()).cyan, { timeout: 12000 }).toBeGreaterThan(3500)
    const first = await b.shot('late')
    expect(await b.scene.locator('#on-air-name').textContent()).toContain('小岚')
    expect(await b.media.innerText()).toBe('申请上台')
    expect(await badgeLabel.innerText()).toBe('当前 1 位观众正在观看')
    expect(await audience.locator('li').allTextContents()).toEqual(['翎风'])
    await a.shot('viewers')
    await a.tab.keyboard.press('Escape')
    expect(await audience.isVisible()).toBe(false)
    expect(await a.scene.locator('#view[data-presenter]').count()).toBe(1)
    await badgeLabel.press('Enter')
    expect(await audience.isVisible()).toBe(true)
    await badgeLabel.click()
    expect(await audience.isVisible()).toBe(false)
    const reading = a.scene.locator('#cue-narrate')
    const voices = (tab:any) => tab.evaluate(() => (window as any).voices)
    expect(await voices(a.tab)).toEqual([])
    const scriptIcon = await reading.locator('svg').innerHTML()
    expect(await reading.innerText()).toBe('自动朗读')
    expect(await reading.getAttribute('aria-label')).toBe('自动朗读')
    expect(scriptIcon).not.toBe(await a.scene.locator('#cue-play svg').innerHTML())
    await reading.click()
    await a.scene.locator('#cue-narrate[data-state=playing]').waitFor()
    await b.scene.locator('#live-volume').waitFor()
    await expect.poll(() => a.stats.peak).toBeGreaterThan(100)
    await reading.click()
    await a.scene.locator('#cue-narrate[data-state=paused]').waitFor()
    await a.shot('paused')
    expect(await reading.innerText()).toBe('继续朗读')
    expect(await reading.locator('svg').innerHTML()).toBe(scriptIcon)
    await a.scene.locator('#speaker-seat').click()
    await a.scene.locator('#view[data-seat^=cinema-][data-projection=inside]').waitFor()
    await a.page(1)
    expect(await a.scene.locator('#page-deck #cue-narrate').innerText()).toBe('继续朗读')
    expect(await reading.locator('svg').isVisible()).toBe(true)
    await a.shot('paused-seat')
    await a.media.click()
    await a.scene.locator('#view[data-presenter][data-projection=inside]').waitFor()
    expect(await reading.innerText()).toBe('继续朗读')
    await a.shot('paused-back')
    expect(await voices(a.tab)).toEqual([{owner:'u0',voice:'female-steady',preview:false,text:'第一页的讲稿'}])
    await a.page(1)
    await reading.click()
    await a.page(2)
    await a.scene.locator('#cue-narrate[data-state=playing]').waitFor()
    expect(await reading.innerText()).toBe('暂停朗读')
    expect(await reading.locator('svg').innerHTML()).toBe(scriptIcon)
    await a.shot('speaking')
    await a.scene.locator('#cue-narrate[data-state=idle]').waitFor()
    expect(await voices(a.tab)).toEqual(['第一页的讲稿','第二页的讲稿'].map(text=>({owner:'u0',voice:'female-steady',preview:false,text})))
    expect(await voices(b.tab)).toEqual([])
    await expect.poll(async () => (await b.shot()).pink, { timeout: 12000 }).toBeGreaterThan(first.pink + 3500)
    await b.shot('second')
    await a.scene.locator('#speaker-seat').click()
    await a.scene.locator('#view[data-seat^=cinema-][data-projection=inside]').waitFor()
    await a.page(2)
    expect(await a.media.innerText()).toBe('回讲台')
    await a.shot('preview')
    await a.media.click()
    await a.scene.locator('#view[data-presenter][data-projection=inside]').waitFor()
    await a.page(2)
    expect(await a.scene.locator('#film-list').isVisible()).toBe(false)
    expect(a.stats.controls.filter((v) => v === 'take')).toHaveLength(1)
    expect(a.stats.controls).not.toContain('release')
    await b.role('audience')
    await a.shot('back')
    for (const width of [604, 340]) {
      await a.tab.setViewportSize({ width: width + 180, height: viewport.height })
      const badge = await a.scene.locator('#on-air').boundingBox()
      const bar = await a.scene.locator('#cinema-bar').boundingBox()
      expect(bar.x).toBeGreaterThanOrEqual(0)
      expect(bar.x + bar.width).toBeLessThanOrEqual(width)
      expect(badge.x + badge.width < bar.x || badge.y > bar.y + bar.height).toBe(true)
      expect(await a.scene.locator('#on-air-name').evaluate((el: HTMLElement) => el.scrollWidth <= el.clientWidth)).toBe(true)
      expect(await reading.locator('svg').isVisible()).toBe(true)
      expect(await reading.locator('span').innerText()).toBe('自动朗读')
      await expect.poll(() => reading.evaluate((el: HTMLElement) => {
        const rect = el.getBoundingClientRect()
        const header = el.closest('header')!.getBoundingClientRect()
        return el.scrollWidth <= el.clientWidth && rect.right <= header.right + 1
      })).toBe(true)
      await a.shot('narrow-' + width)
    }
    await a.tab.setViewportSize(viewport)
    expect(await b.reads()).toEqual([])
    expect(await b.scene.locator('#cue-text').inputValue()).toBe('')
    expect(await b.scene.locator('#transport').isVisible()).toBe(false)
    expect(await b.scene.locator('#cue-narrate').isVisible()).toBe(false)
    // Clearing an authored note is intentional. Do not read the original
    // note (or page text) as a fallback on the next automatic page turn.
    const script = a.scene.locator('#cue-text')
    await script.fill('')
    expect(await reading.isDisabled()).toBe(true)
    await a.scene.locator('#page-prev').click()
    await a.page(1)
    await script.fill('请大家入座。我们现在开始。')
    await reading.click()
    await a.scene.locator('#cue-narrate[data-state=playing]').waitFor()
    await a.page(2)
    await a.scene.locator('#cue-narrate[data-state=idle]').waitFor()
    expect(await script.inputValue()).toBe('')
    expect(await reading.isDisabled()).toBe(true)
    expect((await voices(a.tab)).map((v:any) => v.text)).toEqual([
      '第一页的讲稿', '第二页的讲稿', '请大家入座。', '我们现在开始。',
    ])
    expect(await voices(b.tab)).toEqual([])
    await a.shot('blank-notes')
    // Editing the script cancels a reading and cannot cause a later page turn.
    await script.fill('暂停后修改本页讲稿。')
    await reading.click()
    await a.scene.locator('#cue-narrate[data-state=playing]').waitFor()
    await script.fill('修改完成。')
    await a.scene.locator('#cue-narrate[data-state=idle]').waitFor()
    await a.page(2)
    await expect.poll(async () => (await b.shot()).pink).toBeGreaterThan(first.pink + 3500)

    const box = await b.tab.locator('#material').boundingBox()
    await b.tab.mouse.move(box.x + 45, box.y + 17)
    await b.tab.mouse.down()
    await b.tab.mouse.move(box.x + 16, box.y + 25, { steps: 5 })
    const target = await b.tab.locator('[data-theater-drop] span').boundingBox()
    expect(await b.tab.locator('[data-theater-drop] span').textContent()).toBe('请先申请上台')
    await b.tab.mouse.move(target.x + target.width / 2, target.y + target.height / 2, { steps: 10 })
    await b.tab.mouse.up()
    await b.scene.locator('#cinema-status').filter({ hasText: '申请上台' }).waitFor()
    expect(await b.reads()).toEqual([])
    expect(await b.scene.locator('#view[data-presenter]').count()).toBe(0)
    expect((await b.shot('blocked')).pink).toBeGreaterThan(first.pink + 3500)
    // Exercise the actual ray-target on the stand, including the host avatar
    // behind it. No control button or synthetic event may substitute for it.
    const view = b.scene.locator('#view')
    await view.press('0')
    const podium = { position: podiumPoint(await view.boundingBox()) }
    await view.hover(podium)
    await b.scene.locator('#cinema-hint').filter({ hasText: '申请上台' }).waitFor()
    await view.click(podium)
    await b.scene.locator('#request-lectern[open]').waitFor()
    await b.shot('request')
    await b.scene.locator('#ask-lectern').click()
    await a.scene.locator('#lectern-offer').waitFor()
    await a.shot('offer')
    await a.scene.locator('#decline-lectern').click()
    await b.scene.locator('#cinema-status').filter({ hasText: '暂时没有交接' }).waitFor()
    await b.role('audience')
    expect(await b.scene.locator('#view[data-presenter]').count()).toBe(0)
    await b.scene.locator('#watch').click()
    await b.scene
      .locator('#view[data-projection=inside][data-seat^=cinema-]:not([data-walking])')
      .waitFor({ timeout: 45000 })
    const seated = await b.shot('seat')
    expect(seated.pink).toBeGreaterThan(first.pink + 3500)
    await b.scene.locator('#view').click()
    expect(await b.scene.locator('#film-list').isVisible()).toBe(false)
    await b.scene.locator('#watch').click()
    await b.scene.locator('#view[data-projection=overview]').waitFor()
    const narrationPackets = a.stats.sound
    const clip = await a.tab.evaluate(videoPattern)
    await a.scene
      .locator('#film-input')
      .setInputFiles({ name: '测试图案.webm', mimeType: 'video/webm', buffer: Buffer.from(clip) })
    await a.scene.locator('#cinema[data-playing][data-loaded]').waitFor()
    await b.scene.locator('#live-volume').waitFor()
    const film = await b.shot('film')
    expect(film.orange + film.green).toBeGreaterThan(9000)
    await b.scene.locator('#live-volume').click()
    expect(await b.scene.locator('#live-volume').getAttribute('aria-label')).toBe('打开放映声音')
    await expect.poll(() => a.stats.movie, { timeout: 8000 }).toBeGreaterThan(3)
    await expect.poll(() => a.stats.sound, { timeout: 8000 }).toBeGreaterThan(narrationPackets)
    expect(a.stats.peak).toBeGreaterThan(0)
    expect(b.stats.controls.filter((x) => x === 'ack').length).toBeGreaterThan(0)
    if (await a.scene.locator('#cinema[data-playing]').count()) await a.scene.locator('#film-play').click()
    await a.scene.locator('#film-seek').focus()
    await a.tab.keyboard.press('Home')
    await expect.poll(async () => (await b.shot()).green, { timeout: 10000 }).toBeGreaterThan(9000)
    await a.tab.keyboard.press('End')
    await expect.poll(async () => (await b.shot()).orange, { timeout: 10000 }).toBeGreaterThan(9000)
    await b.shot('seek')
    await a.scene.locator('#film-end').click()
    await b.scene.locator('#live-volume').waitFor({ state: 'hidden' })
    await b.scene.locator('#view').focus()
    await b.tab.keyboard.press('p')
    await b.scene.locator('#ask-lectern').click()
    await a.scene.locator('#grant-lectern').click()
    await a.role('audience')
    await b.role('host')
    expect(await badgeLabel.getAttribute('aria-expanded')).toBeNull()
    expect(await audience.locator('li').count()).toBe(0)
    await b.scene.locator('#on-air-name').click()
    expect(await b.scene.locator('#live-audience li').allTextContents()).toEqual(['小岚'])
    await b.scene.locator('#on-air-name').click()
    await b.pick()
    await expect.poll(async () => (await a.shot()).cyan, { timeout: 12000 }).toBeGreaterThan(3500)
    await a.shot('transferred')
    await b.shot('new-host')
    expect(await a.scene.locator('#cue-text').inputValue()).toBe('')
    expect(await a.scene.locator('#view[data-presenter]').count()).toBe(0)
    expect(await a.scene.locator('#on-air-name').textContent()).toContain('翎风')
    await a.media.click()
    await a.scene.locator('#cancel-lectern').click()
    await b.role('host')
    const backToChair = b.scene.getByRole('button', {name:'下台回座'})
    await backToChair.click()
    await a.role('ready')
    await b.role('ready')
    await b.scene.locator('#view[data-seat^=cinema-][data-projection=inside]:not([data-walking])').waitFor()
    expect(await b.scene.locator('#leave-lectern').isVisible()).toBe(false)
    expect(await b.media.innerText()).toBe('上台主持')
    expect(b.stats.controls.filter(x => x === 'release')).toHaveLength(1)
    await b.shot('back-to-seat')
    await expect.poll(async () => (await a.shot()).cyan, { timeout: 12000 }).toBeLessThan(3500)
    await a.media.click()
    await a.role('host')
    mark('exit')
    await a.back()
    await b.role('ready')
    await b.back()

    // Re-enter with the scene still available, but with a stale membership or an expired
    // login at the live service. Neither response may start a private presentation.
    const area = {
      id: 'main',
      name: '主办公区',
      mode: 'all',
      members: [],
      seats: [],
      scenes: { theater: { mode: 'selected', members: [], seats: [] } },
    }
    await local.run("INSERT INTO digital_office_settings VALUES('hall',1,'main',?,unixepoch())", JSON.stringify([area]))
    // Empty seat plans leave both clients online and the lectern usable.
    for (const client of [a, b]) {
      await client.scene.locator('#community-map button[data-venue=theater]').click()
      await client.role('ready')
    }
    await a.media.click()
    await a.role('host')
    await b.role('audience')
    await a.back()
    await b.role('ready')
    await b.back()
    await local.run("UPDATE digital_office_presence SET venue='office' WHERE user_id='u0'")
    await local.run("UPDATE sessions SET expires_at=unixepoch()-1 WHERE user_id='u1'")
    for (const [client, label, hint] of [
      [a, '联机已断开', '确认当前组织'],
      [b, '登录已失效', '重新登录'],
    ] as const) {
      await client.scene.locator('#community-map button[data-venue=theater]').click()
      await client.role('blocked')
      expect(await client.scene.locator('#on-air-name').innerText()).toBe(label)
      await client.scene.locator('#on-air-name').hover()
      await client.scene.locator('#on-air-help').filter({ hasText: hint }).waitFor()
      await client.media.click()
      await client.scene.locator('#cinema-status').filter({ hasText: hint }).waitFor()
      expect(await client.scene.locator('#view[data-presenter]').count()).toBe(0)
      await client.shot('blocked-entry')
      await client.back()
    }
    await local.run("UPDATE digital_office_presence SET venue='theater' WHERE user_id='u0'")
    area.scenes.theater.mode = 'inherit'
    await local.run(
      "UPDATE digital_office_settings SET revision=2, areas=? WHERE organization_id='hall'",
      JSON.stringify([area]),
    )
    await a.scene.locator('#community-map button[data-venue=theater]').click()
    await a.role('ready')
    expect(await a.scene.locator('#on-air-name').innerText()).toBe('已联机')
    expect(a.f.delivered).toEqual([])
    expect(b.f.delivered).toEqual([])
    expect(errors).toEqual([])
    console.log('Two isolated clients', JSON.stringify([a.stats, b.stats].map(({ controls, ...stats }) => stats)))
  } catch (err) {
    console.log('Browser diagnostics', errors.slice(-5))
    const tabs = browser.contexts().flatMap((ctx: any) => ctx.pages())
    for (const [i, tab] of tabs.entries()) {
      const scene = tab.frameLocator('[data-digital-office="scene"]')
      console.log(
        i,
        await scene
          .locator('#cinema')
          .evaluate((el: HTMLElement) => [el.dataset, el.innerText.slice(0, 130)])
          .catch(() => null),
      )
      if (process.env.OFFICE_SHOTS)
        await tab.screenshot({ path: resolve(process.env.OFFICE_SHOTS, 'error-' + i + '.png') }).catch(() => {})
    }
    throw err
  } finally {
    cleanup.reverse().forEach((fn) => fn())
    await Promise.all(recordings.map((save) => save()))
    await browser.close()
    await local.close()
  }
}
