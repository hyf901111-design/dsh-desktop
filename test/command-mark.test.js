import {it,expect,vi} from 'vitest'
import {readFileSync} from 'node:fs'
import {JSDOM} from 'jsdom'
import {createCommandMarkMotion} from '../src/preload/command-mark'

function fixture(reduced=false) {
  const svg=readFileSync(new URL('../src/shared/command-mark.svg',import.meta.url),'utf8')
  const {window}=new JSDOM('<button>'+svg+'</button>')
  const host=window.document.querySelector('button')
  let now=10
  const queue=new Map()
  let id=0
  window.matchMedia=()=>({matches:reduced})
  vi.spyOn(window.performance,'now').mockImplementation(()=>now)
  window.requestAnimationFrame=fn=>{queue.set(++id,fn);return id}
  window.cancelAnimationFrame=key=>queue.delete(key)
  const motion=createCommandMarkMotion(host)
  const paths=()=>Array.from(host.querySelectorAll('path'),path=>path.getAttribute('d'))
  const initial=paths()
  function tick(frames=1){
    for(let i=0;i<frames;i++){
      const batch=[...queue.values()]
      queue.clear()
      now+=16
      batch.forEach(fn=>fn(now))
    }
  }
  return {motion,initial,paths,tick,queue,window,host}
}

it('weaves both strokes on click, then restores the exact icon and stops scheduling',()=>{
  const f=fixture()
  f.motion.pulse()
  f.tick(20)
  expect(f.paths()[0]).not.toBe(f.initial[0])
  expect(f.paths()[1]).not.toBe(f.initial[1])
  f.tick(28)
  expect(f.paths()).toEqual(f.initial)
  expect(f.queue.size).toBe(0)
  f.window.close()
})

it('varies both waves with the live meter, keeps a single loop during transcription and settles on stop',()=>{
  const quiet=fixture(),loud=fixture()
  for(const f of [quiet,loud]){
    for(let i=0;i<30;i++){
      f.motion.update('listening', f===quiet?0:.92)
      f.tick()
    }
  }
  const amplitude=f=>Math.max(...f.paths()[0].split('Q').slice(1).map(segment=>Math.abs(Number(segment.split(' ').at(-1))-16)))
  expect(amplitude(loud)).toBeGreaterThan(amplitude(quiet)+3)
  for(const f of [quiet,loud]){
    f.motion.update('transcribing',0)
    const prev=f.paths()
    f.tick(50)
    expect(f.paths()).not.toEqual(prev)
    expect(f.queue.size).toBe(1)
    f.motion.update(undefined,0)
    f.tick(16)
    expect(f.paths()).toEqual(f.initial)
    expect(f.queue.size).toBe(0)
    f.motion.update('listening',1)
    f.motion.dispose()
    expect(f.queue.size).toBe(0)
    f.window.close()
  }
})

it('uses contrast only with reduced motion',()=>{
  const f=fixture(true)
  f.motion.pulse()
  f.motion.update('listening',.92)
  expect(f.queue.size).toBe(0)
  expect(f.paths()).toEqual(f.initial)
  expect(f.host.querySelector('path').style.opacity).not.toBe('')
  f.motion.update(undefined,0)
  expect(f.host.querySelector('path').style.opacity).toBe('')
  f.window.close()
})
