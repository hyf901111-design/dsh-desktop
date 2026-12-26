import { it, afterEach, expect, vi } from 'vitest'
import { chineseVoice, speechChunks, OfficeVoice } from '../src/preload/app-factory/digital-office-voice'
import { officeFixture } from './digital-office-fixture'
import { readVoice } from '../packages/digital-efund/tools/appearance.mjs'
import { configureSpeech, localSpeech, savedVoice, saveVoice, sampleStart, twinGreeting, twinVoiceOptions } from '../src/preload/twin-voice'

const remote={lang:'zh-CN',name:'Cloud',localService:false}
const female={lang:'zh-CN',name:'婷婷',localService:true}
const male={lang:'zh-CN',name:'瀚（高音质）',localService:true}
const actor={id:'self',name:'演练用户的数字分身',mine:true,appearance:{gender:1}}
const peer={id:'peer',name:'同事的数字分身',mine:false}
const job={id:'task',target:'*',mode:'same',intent:'broadcast',parts:[{agent:peer,status:'waiting',id:'answer'}]}
const state={agents:[actor,peer],jobs:[job]}
const receipt={id:'task',event:'task',text:'大家好'}
function setup(voices=[remote,female,male]){
  vi.useFakeTimers()
  const lines=[],spoken=[],saved=new Map(),cancel=vi.fn()
  const button={setAttribute(){},remove(){},addEventListener(type,op){ this.click=op }}
  const events=new Map()
  const doc={
    defaultView:{
      dispatchEvent:()=>true,
      setTimeout,clearTimeout,localStorage:{setItem:(k,v)=>saved.set(k,v),getItem:k=>saved.get(k)},
      speechSynthesis:{getVoices:()=>voices,cancel,speak:u=>spoken.push(u)},
      SpeechSynthesisUtterance:class { constructor(text){this.text=text} },
    },
    dispatchEvent:event=>events.get(event.type)?.(event),
    createElement:()=>button, addEventListener:(key,fn)=>events.set(key,fn),
    removeEventListener:(key)=>events.delete(key),
  }
  const voice=new OfficeVoice(doc,{append(){}},()=>true, line=>lines.push(line))
  voice.bind(actor.id)
  return {voice,spoken,lines,button,cancel,doc,events}
}
afterEach(()=>vi.useRealTimers())
it('leaves headroom for louder local voices in both previews and conversations',()=>{
  for (const [name,level] of [['瀚（高音质）',.72],['Han (Premium)',.72],['婷婷',.83],
    ['Tingting',.83],['Tingting (中文（中国大陆）)',.83],['Reed',1],['Han',1],['Microsoft Xiaoxiao',1]]) {
    const available={...male,name}
    const preview={volume:1}
    configureSpeech(preview,localSpeech([available],'auto',true))
    expect(preview.voice).toBe(available)
    expect(preview.volume).toBeCloseTo(level)
    const muted={volume:0}
    configureSpeech(muted,localSpeech([available],'auto',true))
    expect(muted.volume).toBe(0)
    const {voice,spoken}=setup([available])
    voice.update(state,receipt)
    expect(spoken[0].voice).toBe(available)
    expect(spoken[0].volume ?? 1).toBeCloseTo(level)
    voice.dispose()
  }
})
it('uses available local Chinese voices and losslessly chunks long speech',()=>{
  expect(chineseVoice([remote,female,male],true)).toBe(female)
  expect(chineseVoice([remote,female,male],false)).toBe(male)
  expect(chineseVoice([remote],true)).toBeUndefined()
  const text='你好！有空一起讨论吗？ 🌿\n'.repeat(300)
  const chunks=speechChunks(text)
  expect(chunks.join('')).toBe(text)
  expect(chunks.every(t=>t.length<=169 && !/[\ud800-\udbff]$/.test(t))).toBe(true)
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
const presets = [male,female,{...male,name:'Reed'},{...female,name:'Sandy'}]
const agents = [actor,colleague,other]
const answer = (agent,id,text,arrival) => ({id,agent,status:'answered',answer:text,arrival})
const finish = u => { u.onend(); vi.advanceTimersByTime(2000) }
it('pronounces addressed people naturally without changing the message, bubble or email addresses',()=>{
  const {voice,lines,spoken}=setup(presets)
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
  expect(spoken[1]).toMatchObject({text:'你好，小岚！',voice:{name:'Sandy'}})
  finish(spoken[1])
  expect(spoken[2]).toMatchObject({text:'请翎风帮忙。',voice:{name:'Reed'}})
  expect(lines.filter(Boolean).map(l=>l.words)).toEqual([text,replies[1].answer,replies[0].answer])
  finish(spoken[2])
  expect(spoken).toHaveLength(3)
  voice.dispose()
})
it('serializes meeting discussion and handoffs in arrival order, with a stable per-speaker voice for all chunks',()=>{
  const {voice,lines,spoken,doc,cancel}=setup(presets)
  saveVoice(actor.id,'male-clear',doc.defaultView)
  const task={...job,mode:'meeting',round:'discussion'}
  const long='正在核对这次的讨论内容。'.repeat(12)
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
    expect(spoken.at(-1)).toMatchObject({text:piece,voice:{name:'Sandy'}})
    finish(spoken.at(-1))
  }
  expect(spoken.at(-1)).toMatchObject({text:'第二个回答',voice:{name:'Reed'}})
  finish(spoken.at(-1))
  expect(spoken.at(-1)).toMatchObject({text:'第三次发言',voice:{name:'Sandy'}})
  finish(spoken.at(-1))
  expect(lines.filter(Boolean).map(l=>l.turn)).toEqual(['task','a','b','c'])
  expect(lines.at(-1)).toBeNull()
  expect(cancel).not.toHaveBeenCalled()
  voice.dispose()
})
it('reads real direct replies, never a human reply, draft, old round, recalled or stopped message',()=>{
  const {voice,spoken,lines,cancel}=setup(presets)
  const direct={...job,target:peer.id,parts:[{...answer(colleague,'p','单聊回答',1),ownerReply:'真人补充'}]}
  voice.update({agents,jobs:[direct]})
  expect(spoken).toEqual([])
  voice.update({agents,jobs:[direct]},receipt)
  finish(spoken[0])
  expect(spoken.at(-1)).toMatchObject({text:'单聊回答',voice:{name:'Reed'}})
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
  const {voice,spoken}=setup(presets)
  const task={...job,intent:'delegate',parts:[answer(actor,'own','我来处理',1),
    {...answer(colleague,'help','协作结果',2),ownerReply:'同事本人',consultation:'获准的问题'}]}
  voice.update({agents,jobs:[task]},{...receipt,text:'私密原指令'})
  vi.advanceTimersByTime(7000)
  expect(spoken.map(u=>u.text)).toEqual(['协作结果'])
  expect(spoken[0].voice.name).toBe('Reed')
  voice.dispose()
})
it('keeps the cursor through mute, skips the muted backlog and plays only the next new turn',()=>{
  const {voice,spoken,button}=setup(presets)
  const first=answer(colleague,'p','静音时收到的回答',1)
  voice.update({agents,jobs:[job]},receipt)
  button.click()
  voice.update({agents,jobs:[{...job,parts:[first]}]})
  button.click()
  voice.update({agents,jobs:[{...job,parts:[first,answer(other,'q','恢复后收到的回答',2)]}]})
  expect(spoken.map(u=>u.text)).toEqual(['大家好','恢复后收到的回答'])
  expect(spoken[1].voice.name).toBe('Sandy')
  voice.dispose()
})
it('resumes or retries without playing old answers, including after a long-running job and a session switch',()=>{
  const {voice,spoken,cancel}=setup(presets)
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
  const {voice,spoken,doc}=setup(presets)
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
  const {voice,spoken}=setup(presets)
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
  const {voice,spoken,button,cancel}=setup(presets)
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
  expect(spoken[2].voice.name).toBe('Sandy')
  expect(cancel).toHaveBeenCalledOnce()
  button.click()
  expect(cancel).toHaveBeenCalledTimes(2)
  button.click()
  voice.update(snapshot)
  vi.advanceTimersByTime(35000)
  expect(spoken).toHaveLength(3)
  voice.dispose()
})
it('keeps private directives silent, handles missing voices locally, and never reads a hidden window',()=>{
  const {voice,doc,events,lines,spoken,button}=setup([remote])
  voice.update({...state,jobs:[{...job,intent:'delegate',parts:[{agent:actor,answer:'我来处理',id:'p',status:'answered'}]}]},
    {...receipt,text:'@自己 私下指令'})
  expect(lines.filter(Boolean).map(l=>l.words)).toEqual(['我来处理'])
  voice.clear()
  voice.update(state,receipt)
  vi.advanceTimersByTime(2500)
  expect(button.title).toMatch(/暂不可用/)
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

it('keeps six local presets distinct, falls back safely and never sends voice text online',()=>{
  const names=['瀚（高音质）','Reed','Eddy','婷婷','Sandy','Shelley']
  const voices=names.map(name=>({...male,name}))
  for (const {value} of twinVoiceOptions) expect(readVoice(value)).toBe(value)
  expect(readVoice('constructor')).toBeUndefined()
  expect(twinVoiceOptions.slice(1).map(({value})=>localSpeech(voices,value,false).voice.name)).toEqual(names)
  expect(localSpeech([remote,{...female,lang:'en-US'}],'female-light',true)).toBeUndefined()
  expect(localSpeech([remote,female,male],'male-bright',true).voice).toBe(male)
  expect(localSpeech([remote,female],'male-bright',false).voice).toBe(female)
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
  const {voice,doc,spoken,cancel}=setup(presets)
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
  expect(spoken[1]).toMatchObject({text:'第一位',voice:{name:'Reed'}})
  finish(spoken[1])
  expect(spoken[2]).toMatchObject({text:'第二位',voice:{name:'Sandy'}})
  voice.dispose()
})
it('returns from a hidden window without reading the backlog or losing future contributions',()=>{
  const {voice,doc,events,spoken,cancel}=setup(presets)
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
