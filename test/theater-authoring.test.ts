import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { AthenaService, type AthenaNavigation } from '../src/main/messaging/athena'
import { theaterBrief, theaterWritingGuide, wantsTheaterDeck } from '../src/main/messaging/theater-authoring'
import { theaterDirection, theaterTimes } from '../src/main/messaging/theater-direction'
import { composeTheaterDeck } from '../src/main/presentation/theater-deck'
import { presentationSpeakerNotes, PresentationStore, type Deck } from '../src/main/presentation/store'
const now = Date.parse('2027-01-02T02:00:00Z')
const ordinary = '请在客户端新建一份题为《让会议更高效》的 3 页 PPT，自行设计内容和版式，每页写一段 35 到 55 字、可以直接朗读的演讲者备注。再到方达剧院预约今天 11:04 到 11:09 的同名演讲。到点你自己进场上台，播放这份 PPT，配合 TTS 逐页朗读备注，讲完下台，在私聊告诉我结果。'
const title = '让会议更高效'
const times = { startsAt:'2027-01-02T11:04', endsAt:'2027-01-02T11:09' }
const notes = [
  '大家好，今天我们来聊一个小问题，大家已经准备充分，会议为什么还是开得很慢？',
  '请在开会前一天，把需要决定的事项和参考材料发给参与者，请每个人带着一个结论参会。',
  '散会之前，请明确每个任务的负责人、完成时间和交付物。下次会议检查实际的进展。',
]
const input = { action: 'compose', title, slides: notes.map((note, i) => ({
  heading: [title,'议程写清要决定的事','当场敲定下一步'][i], text: ['先决定会议要解决的问题','会前发材料\n明确决策人','谁来做？什么时候完成？'][i], notes: note,
})) }
const cleanups: (() => void)[] = []
beforeEach(() => { vi.useFakeTimers({ toFake:['Date'] }); vi.setSystemTime(now) })
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); cleanups.splice(0).forEach(f=>f()) })

it.each([
  ordinary,
  '帮我做一份《让会议更高效》的三页PPT，逐页配备注，今天11:04-11:09预约方达剧院，到点用TTS自动上台讲完',
  '预约今天11:04到11:09在方达剧院演讲《让会议更高效》，帮我制作带演讲备注的幻灯片，开场后你来讲',
  '请生成3页PPT《让会议更高效》，方达剧院安排今天 11:04 开始，5分钟，你去讲。',
])('resolves one human request without a model-authored clock or identifier %s', t => {
  expect(theaterBrief(t)).toMatchObject({ ...times, title, pages: 3 })
})
it('separates a short spoken script from the calendar slot and strips title instructions from intent checks', () => {
  const text = '做一份4页PPT《如何用10分钟复盘》，到方达剧院预约今天11:04到11:09，自动讲一分钟'
  expect(theaterBrief(text)).toMatchObject({ ...times, title:'如何用10分钟复盘', pages:4, targetSeconds:60 })
  expect(theaterTimes(text,now)).toEqual(times)
  expect(theaterDirection('帮我写份PPT《帮我到剧院预约一个TTS演讲》')).toBeUndefined()
  expect(theaterDirection('如何预约方达剧院的《演讲》')).toBeUndefined()
  expect(wantsTheaterDeck('请别帮我制作PPT《题目》并预约剧院代讲')).toBe(false)
  expect(wantsTheaterDeck('帮我到方达剧院预约演讲，使用现有同名PPT做TTS代讲')).toBe(false)
})
it('understands a duration before the noun and separate calendar and narration constraints', () => {
  const text = '预约今天11:04到11:09的方达剧院演讲，做三页PPT，主题是“如何组织讨论”，配备注，上台做一分钟的分享'
  expect(theaterBrief(text)).toMatchObject({ ...times, title:'如何组织讨论',pages:3,targetSeconds:60 })
  expect(theaterBrief('帮我做个三页PPT，题目是写好交接单，逐页配演讲者备注，去方达剧院预约今天11:04开始的5分钟演讲，到点自己上台配合PPT用TTS讲完。'))
    .toMatchObject({...times,pages:3,targetSeconds:264})
  expect(theaterBrief('帮我做个三页PPT《写好交接单》，去方达剧院预约今天11:04开始的5分钟时段，到点用TTS讲完。')?.targetSeconds).toBeUndefined()
  expect(theaterDirection('帮我做份PPT，题目是“预约剧院上台讲完”，别预约')).toBeUndefined()
})
it('validates length and renders editable headings, bodies, native notes and a contrasting cover', () => {
  const brief=theaterBrief(ordinary)!
  expect(brief.noteRange).toEqual([35,55])
  expect(theaterWritingGuide(brief)).toContain('35 到 55')
  const {deck,seconds}=composeTheaterDeck(brief,ordinary,input)
  expect(seconds).toBeGreaterThan(20)
  expect(seconds).toBeLessThan(30)
  expect(deck.slides).toHaveLength(3)
  expect(presentationSpeakerNotes(deck)).toEqual(notes)
  for(const s of deck.slides) {
    expect(s.elements.filter(e=>!e.odysseyMaster)).toHaveLength(2)
    expect(s.elements.some(e=>e.odysseyMaster)).toBe(true)
    expect(s.elements.every(e=>e.left>=0 && e.top>=0 && e.left+e.width<=1000 && e.top+e.height<=563)).toBe(true)
  }
  expect(deck.slides[0]?.background).not.toEqual(deck.slides[1]?.background)
  expect(()=>composeTheaterDeck(brief,ordinary,{slides:[]})).toThrow('完整')
  expect(()=>composeTheaterDeck({...brief,targetSeconds:90},ordinary,input)).toThrow('目标')
  expect(()=>composeTheaterDeck(brief,ordinary,{...input,slides:input.slides.map(s=>({...s,notes:'我想用三分钟讲这件事。'+s.notes}))})).toThrow('时长')
  const amended = input.slides.map((s,i)=>i===0?{...s,notes:'会前用三分钟列议题。'+s.notes}:s)
  expect(()=>composeTheaterDeck(brief,ordinary,{...input,slides:amended})).not.toThrow()
})

it('keeps short projected statements on one line and balances longer headings without editing the text', () => {
  const heading = '从明天起，坚持做三件事'
  const body = ['每次开会先写一句话议题和负责人。', '会后当天发出一页结论和待办清单。', '下次会第一句先问上次待办完成情况。']
  const slides = input.slides.map((s,i) => i===2 ? {...s,heading,text:body.join('\n')} : s)
  const {deck} = composeTheaterDeck(theaterBrief(ordinary)!,ordinary,{...input,slides})
  const [titleBox,bodyBox] = deck.slides[2]!.elements
  const font = (html:string) => Number(/font-size:(\d+)px/.exec(html)?.[1])
  expect(titleBox!.content).toContain(heading)
  expect(titleBox!.width / font(titleBox!.content!)).toBeLessThan(heading.length - 2)
  for (const line of body) {
    expect(bodyBox!.content).toContain(line)
    expect(font(bodyBox!.content!) * line.length).toBeLessThan(bodyBox!.width)
  }
  expect(font(bodyBox!.content!)).toBeGreaterThanOrEqual(22)
  expect(presentationSpeakerNotes(deck)).toEqual(notes)
})
it('keeps a Chinese comma with its preceding character when balancing a two-line projected heading', () => {
  const heading = '下一场会开始，只留三件事'
  const slides = input.slides.map((s,i) => i===2 ? {...s, heading} : s)
  const {deck} = composeTheaterDeck(theaterBrief(ordinary)!,ordinary,{...input,slides})
  const box = deck.slides[2]!.elements[0]!
  const size = Number(/font-size:(\d+)px/.exec(box.content!)?.[1])
  expect(box.width).toBeGreaterThanOrEqual((heading.indexOf('，') + 1) * size)
  expect(box.content).toContain(heading)
})

function fixture(){
  const root = mkdtempSync(join(tmpdir(),'authored-theater-'))
  const store = new PresentationStore(join(root,'real'))
  cleanups.push(()=>{store.close();rmSync(root,{recursive:true,force:true})})
  const key = {sessionId:'writer', owner:'me'}
  const ctrl=new AbortController()
  const theater=vi.fn(async (_owner:string, _operation:string, args:Record<string,unknown>)=>{
    expect(presentationSpeakerNotes(store.read(key).deck!)).toEqual(notes)
    return {...args, status:'scheduled'}
  })
  const navigate=vi.fn(async (nav:AthenaNavigation,signal:AbortSignal,authored?:Deck)=>{
    expect(nav).toEqual({operation:'create',app:'presentation',title})
    signal.throwIfAborted()
    store.save(key,0,authored!,true)
    return {app:nav.app,sessionId:key.sessionId,generation:'1'}
  })
  const service=new AthenaService({root,runtime:()=> 'http://127.0.0.1',token:'mock',theater,navigate,retrieve:vi.fn(),
    isWorkspaceCurrent:()=>true,workspace:vi.fn(),insertImage:vi.fn()})
  const turn={id:'single',sessionId:'owner',owner:'me',primary:true,theater:'present' as const,text:ordinary,signal:ctrl.signal,
    files:[],isVisible:()=>true,isCurrent:()=>true,messages:vi.fn(),searchHistory:vi.fn(),images:vi.fn(),image:vi.fn()}
  const submit=(args:unknown,operation='theater')=>service.action({turnId:turn.id,operation,arguments:args},ctrl.signal)
  function runtime(fn:(body:Record<string,unknown>)=>Promise<void>,text='已经预约好了并且讲完了'){
    vi.stubGlobal('fetch',async (_url:string,init:RequestInit)=>{
      await fn(JSON.parse(String(init.body)))
      return Response.json({text})
    })
  }
  return {service,turn,submit,ctrl,runtime,navigate,theater,read:()=>store.read(key)}
}
it('blocks parallel navigation and books once only after a complete draft was saved and read back',async()=>{
  const f=fixture()
  f.runtime(async body=>{
    expect(body.theaterWriting).toContain('35 到 55')
    await expect(f.submit({},'create')).rejects.toThrow('客户端')
    expect(await f.submit({action:'list'})).toMatchObject({status:'revise'})
    expect(await f.submit({action:'reserve'})).toMatchObject({status:'revise'})
    expect(f.navigate).not.toHaveBeenCalled()
    const forged={...input,title:'错误',startsAt:'2000-01-01T00:00',org:'other',sessionId:'wrong'}
    const done=await Promise.all([f.submit(forged),f.submit(forged)])
    expect(done).toEqual([{status:'ready',pages:3},{status:'ready',pages:3}])
    expect(f.read().deck).toBeNull()
    expect(f.theater).not.toHaveBeenCalled()
  })
  const reply=await f.service.run(f.turn)
  expect(f.navigate).toHaveBeenCalledTimes(1)
  expect(f.theater).toHaveBeenCalledTimes(1)
  expect(f.theater.mock.calls[0]?.[2]).toEqual({action:'reserve',title,deckTitle:title,...times})
  expect(f.read().revision).toBe(1)
  expect(reply.text).toContain('已安排自动演讲')
  expect(reply.text).toContain('预计朗读')
  expect(reply.text).not.toContain('讲完了')
})
it('reports a missing page without leaving a blank project or claiming a booking',async()=>{
  const f=fixture()
  f.runtime(async()=>{expect(await f.submit({...input,slides:input.slides.slice(0,2)})).toMatchObject({status:'revise'})})
  expect((await f.service.run(f.turn)).text).toContain('尚未预约')
  expect(f.navigate).not.toHaveBeenCalled()
  expect(f.theater).not.toHaveBeenCalled()
})
it('does not reuse a same-title file when the owner asks to prepare one', async()=>{
  const f=fixture()
  f.runtime(async()=>{expect(await f.submit(input)).toMatchObject({status:'ready'})})
  const text = '预约今天11:04到11:09在方达剧院的演讲《让会议更高效》，准备一份同名PPT，备注写全，上台用TTS讲完'
  const reply=await f.service.run({...f.turn,text})
  expect(f.navigate).toHaveBeenCalledOnce()
  expect(f.theater).toHaveBeenCalledOnce()
  expect(reply.text).toContain('已保存')
})
it('accepts a corrected draft but never acts after leaving the owner conversation',async()=>{
  const f=fixture()
  f.runtime(async()=>{
    expect(await f.submit({...input,slides:input.slides.map(s=>({...s,notes:''}))})).toMatchObject({status:'revise'})
    expect(await f.submit(input)).toMatchObject({status:'ready'})
    f.turn.isVisible=()=>false
  })
  expect((await f.service.run(f.turn)).text).toContain('私聊')
  expect(f.navigate).not.toHaveBeenCalled()
  expect(f.theater).not.toHaveBeenCalled()
})
it('keeps the authored deck when the slot is occupied and reports the specific step',async()=>{
  const f=fixture()
  f.runtime(async()=>{},JSON.stringify(input))
  f.theater.mockRejectedValueOnce(Error('该时段已被占用。'))
  const reply=await f.service.run(f.turn)
  expect(reply.text).toMatch(/已保存.*占用/u)
  expect(reply.text).not.toContain('已预约')
  expect(f.read().deck?.slides.length).toBe(3)
})
