import { it, afterEach, expect, vi } from 'vitest'
import { chineseVoice, speechChunks, OfficeVoice } from '../src/preload/app-factory/digital-office-voice'
import { officeFixture } from './digital-office-fixture'
import { localSpeech, savedVoice, saveVoice, sampleStart, twinGreeting, twinVoiceOptions } from '../src/preload/twin-voice'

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
it('uses available local Chinese voices and losslessly chunks long speech',()=>{
  expect(chineseVoice([remote,female,male],true)).toBe(female)
  expect(chineseVoice([remote,female,male],false)).toBe(male)
  expect(chineseVoice([remote],true)).toBeUndefined()
  const text='你好！有空一起讨论吗？ 🌿\n'.repeat(300)
  const chunks=speechChunks(text)
  expect(chunks.join('')).toBe(text)
  expect(chunks.every(t=>t.length<=169 && !/[\ud800-\udbff]$/.test(t))).toBe(true)
})
it('plays only a committed outbound line, then shows one reply bubble silently, never reads snapshots',()=>{
  const {voice,lines,spoken}=setup()
  voice.update(state)
  expect(spoken).toHaveLength(0)
  voice.update(state,receipt)
  const next={...state,jobs:[{...job,parts:[{...job.parts[0],answer:'早上好',status:'answered'}]}]}
  voice.update(next)
  voice.update(next)
  expect(spoken.map(u=>u.text)).toEqual(['大家好'])
  expect(spoken[0].voice).toEqual(female)
  expect(lines).toHaveLength(1)
  spoken[0].onend()
  vi.advanceTimersByTime(6000)
  expect(lines.filter(Boolean).map(l=>l.words)).toEqual(['大家好','早上好'])
  expect(spoken).toHaveLength(1)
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
it('leaves a draft selected on storage failure and ignores corrupt values',()=>{
  const win={localStorage:{getItem:()=> 'constructor',setItem:()=>{throw Error('denied')}}}
  expect(savedVoice('owner',win)).toBe('auto')
  expect(()=>saveVoice('owner','female-gentle',win)).toThrow('无法保存音色')
  expect(savedVoice('owner',win)).toBe('auto')
})
