import { it, afterEach, expect, vi } from 'vitest'
import { speechChunks, OfficeVoice } from '../src/preload/app-factory/digital-office-voice'
import { theaterNarration } from '../src/preload/app-factory/theater-narration'
import { officeFixture } from './digital-office-fixture'
import { readVoice } from '../packages/digital-efund/tools/appearance.mjs'
import { setTwinSpeechPlayer, resolvedTwinVoice, hostedTwinPlayer, playTwinSpeech } from '../src/preload/twin-speech'
import { savedVoice, saveVoice, sampleStart, twinGreeting, twinVoiceOptions } from '../src/preload/twin-voice'

const female='female-gentle'
const male='male-clear'
const actor={id:'self',name:'演练用户的数字分身',mine:true,appearance:{gender:1}}
const peer={id:'peer',name:'同事的数字分身',mine:false}
const job={id:'task',target:'*',mode:'same',intent:'broadcast',parts:[{agent:peer,status:'waiting',id:'answer'}]}
const state={agents:[actor,peer],jobs:[job]}
const receipt={id:'task',event:'task',text:'大家好'}
function setup(available=true){
  vi.useFakeTimers()
  const lines=[],spoken=[],saved=new Map(),cancel=vi.fn()
  const button={setAttribute(){},remove(){},addEventListener(type,op){ this.click=op }}
  const events=new Map()
  const doc={
    defaultView:{
      dispatchEvent:()=>true,
      setTimeout,clearTimeout,localStorage:{setItem:(k,v)=>saved.set(k,v),getItem:k=>saved.get(k)},
    },
    dispatchEvent:event=>events.get(event.type)?.(event),
    createElement:()=>button, addEventListener:(key,fn)=>events.set(key,fn),
    removeEventListener:(key)=>events.delete(key),
  }
  setTwinSpeechPlayer(available ? (request,signal,done)=>{
    signal.addEventListener('abort', cancel, { once:true })
    spoken.push({...request,onend:()=>done(),onerror:()=>done('unavailable')})
  } : undefined)
  const voice=new OfficeVoice(doc,{append(){}},()=>true, line=>lines.push(line))
  voice.bind(actor.id)
  return {voice,spoken,lines,button,cancel,doc,events}
}
afterEach(()=>{ setTwinSpeechPlayer(); vi.useRealTimers(); vi.unstubAllGlobals() })
it('uses only the signed-in main twin for the lectern, independent of automatic chat speech',()=>{
  const {voice,doc,button}=setup()
  expect(voice.speaker([peer])).toBeUndefined()
  expect(voice.speaker([{...peer,mine:true}])).toBeUndefined()
  expect(voice.speaker(state.agents)).toEqual({owner:actor.id,voice:female})
  saveVoice(actor.id,'female-light',doc.defaultView)
  button.click()
  expect(voice.speaker(state.agents)).toEqual({owner:actor.id,voice:'female-light'})
  voice.bind('')
  expect(voice.speaker(state.agents)).toBeUndefined()
})
it('requires a host, a signed-in twin and an actual script before synthesizing any theater audio',async()=>{
  const {voice,doc}=setup()
  const changed=vi.fn(), speaking=vi.fn(), send=vi.fn()
  const synthesize=vi.fn(async()=>({error:'limit'}))
  setTwinSpeechPlayer(hostedTwinPlayer(synthesize,vi.fn()))
  const start={op:'narrate',book:'deck',index:0,run:1,action:'start'}
  let allowed=false
  const reader=theaterNarration(doc,{active:()=>allowed,speaker:()=>voice.speaker(state.agents),changed,speaking,send})
  expect(()=>reader.request(start,'本页备注')).toThrow('讲台')
  allowed=true
  expect(()=>reader.request(start)).toThrow('讲稿')
  expect(()=>reader.request({...start,draft:''},'已手动清空')).toThrow('讲稿')
  voice.bind('')
  expect(()=>reader.request(start,'本页备注')).toThrow('登录')
  expect(synthesize).not.toHaveBeenCalled()
  voice.bind(actor.id)
  reader.request(start,'本页备注')
  await vi.advanceTimersByTimeAsync(0)
  expect(changed).toHaveBeenLastCalledWith(expect.objectContaining({state:'idle',error:expect.stringContaining('上限')}))
  expect(speaking).toHaveBeenLastCalledWith(false)
  expect(send).not.toHaveBeenCalled()
  reader.dispose()
})
it('cancels pending synthesis on a handoff and discards queued sentences and late audio',async()=>{
  const {voice,doc}=setup()
  const changed=vi.fn(), cancel=vi.fn(), send=vi.fn()
  let resolve
  const synthesize=vi.fn(()=>new Promise(done=>{resolve=done}))
  setTwinSpeechPlayer(hostedTwinPlayer(synthesize,cancel))
  const reader=theaterNarration(doc,{
    active:()=>true,speaker:()=>voice.speaker(state.agents),changed,speaking:vi.fn(),send,
  })
  reader.request({op:'narrate',book:'one',index:0,run:1,action:'start'},'欢迎大家。我们开始。')
  await vi.advanceTimersByTimeAsync(0)
  expect(synthesize).toHaveBeenCalledTimes(1)
  reader.release('unrelated')
  expect(cancel).not.toHaveBeenCalled()
  reader.release('one')
  expect(cancel).toHaveBeenCalledWith(synthesize.mock.calls[0][0])
  resolve({audio:new Uint8Array([1,2])})
  await vi.advanceTimersByTimeAsync(0)
  expect(synthesize).toHaveBeenCalledTimes(1)
  expect(changed.mock.calls.map(([update])=>update.state)).toEqual(['loading','idle'])
  expect(send).not.toHaveBeenCalled()
  reader.dispose()
})
it('rejects unconnected speech and resolves the speaker without using a system voice',()=>{
  const done=vi.fn()
  playTwinSpeech({owner:'self',text:'你好',voice:male,preview:true},new AbortController().signal,done)
  expect(done).toHaveBeenCalledWith('login')
  expect(resolvedTwinVoice('auto',true)).toBe(female)
  expect(resolvedTwinVoice('auto',false)).toBe(male)
  expect(resolvedTwinVoice('male-calm',true)).toBe('male-calm')
  expect(resolvedTwinVoice('invalid',false)).toBe(male)
})
it('releases the audio and drops late synthesis on cancel and sign-out', async()=>{
  const request={owner:'self',voice:male,text:'你好',preview:false}
  const cancelled=vi.fn(), done=vi.fn(), pause=vi.fn(), play=vi.fn()
  const synthesize=vi.fn().mockResolvedValue({audio:new Uint8Array([1,2,3])})
  vi.stubGlobal('Audio',class { play=play; pause=pause; removeAttribute() {} })
  setTwinSpeechPlayer(hostedTwinPlayer(synthesize,cancelled))
  const first=new AbortController()
  playTwinSpeech(request,first.signal,done)
  first.abort()
  await Promise.resolve()
  expect(cancelled).toHaveBeenCalledOnce()
  expect(play).not.toHaveBeenCalled()
  const {voice,doc}=setup()
  setTwinSpeechPlayer(hostedTwinPlayer(synthesize,cancelled))
  voice.update(state,receipt)
  await Promise.resolve()
  expect(play).toHaveBeenCalledOnce()
  doc.dispatchEvent(new Event('sherlock:knowledge-account-changed'))
  expect(pause).toHaveBeenCalledOnce()
  expect(done).not.toHaveBeenCalled()
  expect(cancelled).toHaveBeenCalledOnce()
  voice.dispose()
})
it('chunks long speech losslessly and sends short text in a single request',()=>{
  expect(speechChunks('先说一句。'.repeat(70))).toHaveLength(1)
  const text='你好！有空一起讨论吗？ 🌿\n'.repeat(300)
  const chunks=speechChunks(text)
  expect(chunks.join('')).toBe(text)
  expect(chunks.every(t=>t.length<=600 && !/[\ud800-\udbff]$/.test(t))).toBe(true)
})
it('reads the committed line and one new answer, never replays a receipt or a history snapshot',()=>{
  const {voice,lines,spoken}=setup()
  voice.update(state)
  expect(spoken).toHaveLength(0)
  voice.update(state,receipt)
  const next={...state,jobs:[{...job,parts:[{...job.parts[0],answer:'早上好',status:'answered'}]}]}
  voice.update(next)
  voice.update(next)
  voice.update(next,receipt)
  expect(spoken.map(u=>u.text)).toEqual(['大家好'])
  expect(spoken[0].voice).toEqual(female)
  expect(lines).toHaveLength(1)
  spoken[0].onend()
  vi.advanceTimersByTime(6000)
  expect(lines.filter(Boolean).map(l=>l.words)).toEqual(['大家好','早上好'])
  expect(spoken.map(u=>u.text)).toEqual(['大家好','早上好'])
  spoken[1].onend()
  vi.advanceTimersByTime(6000)
  expect(spoken).toHaveLength(2)
  voice.dispose()
})
const other = {...peer,id:'other',name:'伙伴的数字分身',voice:'female-light',appearance:{gender:0}}
const colleague = {...peer,voice:'male-calm',appearance:{gender:1}}
const agents = [actor,colleague,other]
const answer = (agent,id,text,arrival) => ({id,agent,status:'answered',answer:text,arrival})
const finish = u => { u.onend(); vi.advanceTimersByTime(2000) }
it('pronounces addressed people naturally without changing the message, bubble or email addresses',()=>{
  const {voice,lines,spoken}=setup()
  const one={...colleague,owner:'小岚',name:'小岚的数字分身'}
  const two={...other,owner:'翎风',name:'翎风的数字分身'}
  const roster=[actor,one,two]
  const text='@翎风的数字分身 ＠小岚的数字分身 请分别介绍自己，发到 qa@example.com。'
  const pending={...job,intent:'mention',parts:[one,two].map((agent,i)=>({id:String(i),agent,status:'waiting'}))}
  voice.update({agents:roster,jobs:[pending]},{...receipt,text})
  expect(lines[0].words).toBe(text)
  expect(spoken[0].text).toBe('翎风、小岚，请分别介绍自己，发到 qa@example.com。')
  const replies=[answer(one,'0','请@翎风的数字分身帮忙。',2),answer(two,'1','你好，@小岚！',1)]
  voice.update({agents:roster,jobs:[{...pending,parts:replies}]})
  finish(spoken[0])
  expect(spoken[1]).toMatchObject({text:'你好，小岚！',voice:'female-light'})
  finish(spoken[1])
  expect(spoken[2]).toMatchObject({text:'请翎风帮忙。',voice:'male-calm'})
  expect(lines.filter(Boolean).map(l=>l.words)).toEqual([text,replies[1].answer,replies[0].answer])
  finish(spoken[2])
  expect(spoken).toHaveLength(3)
  voice.dispose()
})
it('serializes meeting discussion and handoffs in arrival order, with a stable per-speaker voice for all chunks',()=>{
  const {voice,lines,spoken,doc,cancel}=setup()
  saveVoice(actor.id,'male-clear',doc.defaultView)
  const task={...job,mode:'meeting',round:'discussion'}
  const long='正在核对这次的讨论内容。'.repeat(70)
  const parts=[answer(peer,'b','第二个回答',2),answer(other,'a',long,1)]
  voice.update({agents,jobs:[task]},receipt)
  const work={...task,round:'work',discussion:parts,parts:[answer(other,'c','第三次发言',3)]}
  voice.update({agents,jobs:[work]})
  voice.update({agents,jobs:[work]})
  expect(spoken.map(u=>u.text)).toEqual(['大家好'])
  expect(spoken[0].voice).toBe(male)
  finish(spoken[0])
  expect(lines.filter(Boolean).map(l=>l.turn)).toEqual(['task','a'])
  const pieces=speechChunks(long)
  for (const [i,piece] of pieces.entries()) {
    expect(spoken).toHaveLength(i+2)
    expect(spoken.at(-1)).toMatchObject({text:piece,voice:'female-light'})
    finish(spoken.at(-1))
  }
  expect(spoken.at(-1)).toMatchObject({text:'第二个回答',voice:'male-calm'})
  finish(spoken.at(-1))
  expect(spoken.at(-1)).toMatchObject({text:'第三次发言',voice:'female-light'})
  finish(spoken.at(-1))
  expect(lines.filter(Boolean).map(l=>l.turn)).toEqual(['task','a','b','c'])
  expect(lines.at(-1)).toBeNull()
  expect(cancel).not.toHaveBeenCalled()
  voice.dispose()
})
it('reads real direct replies, never a human reply, draft, old round, recalled or stopped message',()=>{
  const {voice,spoken,lines,cancel}=setup()
  const direct={...job,target:peer.id,parts:[{...answer(colleague,'p','单聊回答',1),ownerReply:'真人补充'}]}
  voice.update({agents,jobs:[direct]})
  expect(spoken).toEqual([])
  voice.update({agents,jobs:[direct]},receipt)
  finish(spoken[0])
  expect(spoken.at(-1)).toMatchObject({text:'单聊回答',voice:'male-calm'})
  expect(lines.at(-1)).toMatchObject({id:'peer',peer:'peer',turn:'p'})
  const stale=spoken.at(-1).onend
  voice.update({agents,jobs:[{...direct,parts:[{...direct.parts[0],status:'recalled',answer:''}]}]})
  expect(cancel).toHaveBeenCalledOnce()
  stale()
  const meeting={...job,id:'m',mode:'meeting',past:[direct],parts:[answer(other,'new','新的答复',2)]}
  voice.update({agents,jobs:[meeting]},{id:'m',event:'change',text:'新的要求'})
  voice.update({agents,jobs:[{...meeting,stopped:true}]})
  vi.advanceTimersByTime(60000)
  expect(spoken.map(u=>u.text)).toEqual(['大家好','单聊回答','新的要求'])
  voice.dispose()
})
it('does not play private instructions or human text, but speaks the approved helper’s reply once',()=>{
  const {voice,spoken}=setup()
  const task={...job,intent:'delegate',parts:[answer(actor,'own','我来处理',1),
    {...answer(colleague,'help','协作结果',2),ownerReply:'同事本人',consultation:'获准的问题'}]}
  voice.update({agents,jobs:[task]},{...receipt,text:'私密原指令'})
  vi.advanceTimersByTime(7000)
  expect(spoken.map(u=>u.text)).toEqual(['协作结果'])
  expect(spoken[0].voice).toBe('male-calm')
  voice.dispose()
})
it('keeps the cursor through mute, skips the muted backlog and plays only the next new turn',()=>{
  const {voice,spoken,button}=setup()
  const first=answer(colleague,'p','静音时收到的回答',1)
  voice.update({agents,jobs:[job]},receipt)
  button.click()
  voice.update({agents,jobs:[{...job,parts:[first]}]})
  button.click()
  voice.update({agents,jobs:[{...job,parts:[first,answer(other,'q','恢复后收到的回答',2)]}]})
  expect(spoken.map(u=>u.text)).toEqual(['大家好','恢复后收到的回答'])
  expect(spoken[1].voice).toBe('female-light')
  voice.dispose()
})
it('resumes or retries without playing old answers, including after a long-running job and a session switch',()=>{
  const {voice,spoken,cancel}=setup()
  const old=answer(colleague,'prior','以前的讨论',1)
  const last={...job,mode:'meeting',discussion:[old],parts:[{...job.parts[0],status:'overdue'}]}
  const resumed={...last,parts:[{...job.parts[0],status:'waiting'}]}
  voice.update({agents,jobs:[last]})
  voice.update({agents,jobs:[resumed]},undefined,{continued:last})
  vi.advanceTimersByTime(240000)
  expect(spoken).toHaveLength(0)
  const delivered={...last,parts:[answer(colleague,'answer','新的交付',2),answer(other,'q','随后完成',3)]}
  voice.update({agents,jobs:[delivered]})
  expect(spoken.map(u=>u.text)).toEqual(['新的交付'])
  voice.clear()
  spoken[0].onend()
  voice.update({agents,jobs:[delivered]})
  vi.advanceTimersByTime(240000)
  expect(cancel).toHaveBeenCalledOnce()
  expect(spoken).toHaveLength(1)
  voice.dispose()
})
it('skips a retracted reply while queued and never uses the listener’s choice to substitute a missing peer preset',()=>{
  const {voice,spoken,doc}=setup()
  saveVoice(actor.id,'female-light',doc.defaultView)
  const auto={...colleague,appearance:{gender:0},voice:'unknown-preset'}
  const first=answer(other,'one','稍后撤回',1)
  const second=answer(auto,'two','跟随形象',2)
  const state={agents:[actor,auto,other],jobs:[{...job,parts:[first,second]}]}
  voice.update(state,receipt)
  voice.update({...state,jobs:[{...job,parts:[{...first,answer:'',status:'recalled'},second]}]})
  finish(spoken[0])
  expect(spoken[1]).toMatchObject({text:'跟随形象',voice:male})
  finish(spoken[1])
  expect(spoken).toHaveLength(2)
  voice.dispose()
})
it('reattaches silently while work is pending and reads only the answer that arrives afterwards',()=>{
  const {voice,spoken}=setup()
  const old=answer(colleague,'prior','离开期间收到',2)
  const waiting={...job,parts:[old,{agent:other,id:'wait',status:'waiting'}]}
  voice.update({agents,jobs:[waiting]},undefined,{attached:true})
  expect(spoken).toHaveLength(0)
  const updated={agents,jobs:[{...waiting,parts:[old,answer(other,'wait','回到会话后收到',3)]}]}
  voice.update(updated)
  finish(spoken[0])
  voice.clear()
  voice.update(updated,undefined,{attached:true})
  expect(spoken.map(u=>u.text)).toEqual(['回到会话后收到'])
  voice.dispose()
})
it('skips cancelled replies, separates two jobs and proceeds after a failed voice without stale callbacks',()=>{
  const {voice,spoken,button,cancel}=setup()
  const second={...job,id:'two'}
  voice.update({agents,jobs:[job]},receipt)
  voice.update({agents,jobs:[job,second]},{id:'two',event:'second',text:'再问一下'})
  const snapshot={agents,jobs:[{...job,parts:[answer(colleague,'a','先问后到',2)]},
    {...second,parts:[answer(other,'b','后问先到',1)]}]}
  voice.update(snapshot)
  finish(spoken[0])
  const late=spoken[1].onend
  spoken[1].onerror()
  vi.advanceTimersByTime(7000)
  late()
  expect(spoken.map(u=>u.text)).toEqual(['大家好','再问一下','后问先到'])
  expect(spoken[2].voice).toBe('female-light')
  expect(cancel).toHaveBeenCalledOnce()
  button.click()
  expect(cancel).toHaveBeenCalledTimes(2)
  button.click()
  voice.update(snapshot)
  vi.advanceTimersByTime(35000)
  expect(spoken).toHaveLength(3)
  voice.dispose()
})
it('keeps private directives silent, handles signed-out players, and never reads a hidden window',()=>{
  const {voice,doc,events,lines,spoken,button}=setup(false)
  voice.update({...state,jobs:[{...job,intent:'delegate',parts:[{agent:actor,answer:'我来处理',id:'p',status:'answered'}]}]},
    {...receipt,text:'@自己 私下指令'})
  expect(lines.filter(Boolean).map(l=>l.words)).toEqual(['我来处理'])
  voice.clear()
  voice.update(state,receipt)
  vi.advanceTimersByTime(2500)
  expect(button.title).toMatch(/登录/)
  expect(spoken).toEqual([])
  doc.hidden=true
  events.get('visibilitychange')()
  const count=lines.length
  voice.update(state,receipt)
  expect(lines).toHaveLength(count)
  voice.dispose()
})
it('serializes overlapping sends, cancels on switch, ignores stale callbacks and remembers mute per account',()=>{
  const {voice,spoken,button,cancel}=setup()
  voice.update(state,receipt)
  voice.update(state,{...receipt,event:'two',text:'第二条'})
  expect(spoken).toHaveLength(1)
  voice.clear()
  expect(cancel).toHaveBeenCalledOnce()
  spoken[0].onend()
  vi.advanceTimersByTime(10000)
  expect(spoken).toHaveLength(1)
  button.click()
  voice.bind('other')
  expect(button.title).toBe('关闭分身朗读')
  voice.bind(actor.id)
  expect(button.title).toBe('开启分身朗读')
  voice.update(state,receipt)
  expect(spoken).toHaveLength(1)
  voice.dispose()
})
it('issues a single speech receipt even if a send is confirmed twice, never on reattach or status',async()=>{
  const f=officeFixture()
  try {
    const version=(await f.request({action:'attach'})).body.version
    const draft=await f.request({action:'plan',target:'*',version,source:'broadcast',text:'大家好'})
    expect(draft.body.posted).toBeUndefined()
    const send=()=>f.request({action:'send',id:draft.body.plan.id})
    const first=await send()
    expect(first.body.posted.text).toBe('大家好')
    expect((await send()).body.posted).toBeUndefined()
    expect((await f.request({action:'attach'})).body.posted).toBeUndefined()
    expect((await f.request({action:'status'})).body.posted).toBeUndefined()
  } finally { f.service.dispose() }
})

it('keeps all six stored presets distinct across settings and the authenticated roster',()=>{
  for (const {value} of twinVoiceOptions) expect(readVoice(value)).toBe(value)
  expect(readVoice('constructor')).toBeUndefined()
  expect(twinVoiceOptions.slice(1).map(({value})=>resolvedTwinVoice(value,false))).toEqual([
    'male-clear','male-calm','male-bright','female-gentle','female-light','female-steady'
  ])
  expect(twinGreeting(' 林知夏的数字分身 ')).toBe('你好，我是林知夏的数字分身，很高兴认识你。')
})
it('uses the saved preference for directed speech, interrupts for previews, and scopes it by owner',()=>{
  const {voice,doc,spoken,cancel}=setup()
  const win=doc.defaultView
  saveVoice(actor.id,'male-clear',win)
  expect(savedVoice('other',win)).toBe('auto')
  expect(savedVoice(actor.id,win)).toBe('male-clear')
  voice.update({...state,jobs:[{...job,intent:'mention'}]},receipt)
  expect(spoken[0].voice).toBe(male)
  doc.dispatchEvent(new Event(sampleStart))
  expect(cancel).toHaveBeenCalledOnce()
  spoken[0].onend()
  vi.advanceTimersByTime(20000)
  expect(spoken).toHaveLength(1)
  voice.dispose()
})
it('lets a badge greeting finish before the next speakers, even when one preview replaces another',async()=>{
  const {voice,doc,spoken,cancel}=setup()
  voice.update({agents,jobs:[job]},receipt)
  const sample=new AbortController(), next=new AbortController()
  doc.dispatchEvent(new CustomEvent(sampleStart,{detail:sample.signal}))
  expect(cancel).toHaveBeenCalledOnce()
  const delivered={...job,parts:[answer(colleague,'first','第一位',1),answer(other,'second','第二位',2)]}
  voice.update({agents,jobs:[delivered]})
  spoken[0].onend()
  doc.dispatchEvent(new CustomEvent(sampleStart,{detail:next.signal}))
  sample.abort()
  await Promise.resolve()
  expect(spoken).toHaveLength(1)
  next.abort()
  await Promise.resolve()
  expect(spoken[1]).toMatchObject({text:'第一位',voice:'male-calm'})
  finish(spoken[1])
  expect(spoken[2]).toMatchObject({text:'第二位',voice:'female-light'})
  voice.dispose()
})
it('returns from a hidden window without reading the backlog or losing future contributions',()=>{
  const {voice,doc,events,spoken,cancel}=setup()
  voice.update({agents,jobs:[job]},receipt)
  doc.hidden=true
  events.get('visibilitychange')()
  const old={...answer(colleague,'old','切到后台后收到',1),answeredAt:Date.now()}
  vi.advanceTimersByTime(10000)
  doc.hidden=false
  events.get('visibilitychange')()
  const current={...answer(other,'new','回来后收到',2),answeredAt:Date.now()}
  voice.update({agents,jobs:[{...job,parts:[old,current]}]})
  expect(cancel).toHaveBeenCalledOnce()
  expect(spoken.map(u=>u.text)).toEqual(['大家好','回来后收到'])
  voice.dispose()
})
it('leaves a draft selected on storage failure and ignores corrupt values',()=>{
  const win={localStorage:{getItem:()=> 'constructor',setItem:()=>{throw Error('denied')}}}
  expect(savedVoice('owner',win)).toBe('auto')
  expect(()=>saveVoice('owner','female-gentle',win)).toThrow('无法保存音色')
  expect(savedVoice('owner',win)).toBe('auto')
})
