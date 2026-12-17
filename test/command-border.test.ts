import { expect, it, vi } from 'vitest'
import { commandEdge, createCommandBorder } from '../src/preload/command-border'

it.each([36,134])('traces the whole %i-high capsule clockwise with no jumps at the corners', height=>{
  const edge=commandEdge(240,height)
  const {at,origin,length}=edge
  expect(at(origin).x).toBeCloseTo(1.1,0)
  expect(at(origin+length/4).y).toBeCloseTo(1.1,0)
  expect(at(origin+length/2).x).toBeCloseTo(238.9,0)
  expect(at(origin+length*.75).y).toBeCloseTo(height-1.1,0)
  for(let i=0;i<length;i++){
    const a=at(i), b=at(i+1)
    expect(Math.hypot(a.x-b.x,a.y-b.y)).toBeLessThan(1.6)
  }
})

function fixture(reduced=false){
  let now=0, id=0
  const queue=new Map<number,FrameRequestCallback>()
  const win={innerWidth:240,innerHeight:36,devicePixelRatio:2,performance:{now:()=>now},
    requestAnimationFrame:(fn:FrameRequestCallback)=>{queue.set(++id,fn);return id},
    cancelAnimationFrame:(key:number)=>queue.delete(key),matchMedia:()=>({matches:reduced})}
  const heads=vi.fn((..._args:number[])=>({addColorStop:vi.fn()}))
  const ctx = new Proxy({createRadialGradient:heads},{get:(target,k)=>Reflect.get(target,k)??(()=>{})})
  const canvas={ownerDocument:{defaultView:win},isConnected:true,hidden:true,getContext:()=>ctx}
  const border=createCommandBorder(canvas as unknown as HTMLCanvasElement)
  const tick=(ms:number)=>{
    const fns=Array.from(queue.values())
    queue.clear()
    now+=ms
    heads.mockClear()
    fns.forEach(fn=>fn(now))
  }
  return {border,tick,canvas,heads,queue}
}

it('splits the entry flash in opposite directions, fades once, and only loops for speech',()=>{
  const {border,tick,canvas,heads,queue}=fixture()
  border.appear()
  tick(220)
  expect(heads).toHaveBeenCalledTimes(2)
  const [top,bottom]=heads.mock.calls
  expect(top![1]).toBeLessThan(2)
  expect(bottom![1]).toBeGreaterThan(34)
  tick(820)
  expect(canvas.hidden).toBe(true)
  expect(queue.size).toBe(0)
  border.voice(true)
  for(let i=0;i<64;i++){
    tick(50)
    expect(heads).toHaveBeenCalledOnce()
    expect(queue.size).toBe(1)
  }
  border.voice(false)
  tick(200)
  expect(queue.size).toBe(0)
  expect(canvas.hidden).toBe(true)
})

it('transitions directly from entry to listening, respects reduced motion and cleans up',()=>{
  const f=fixture()
  f.border.appear()
  f.tick(80)
  f.border.voice(true)
  f.tick(20)
  expect(f.heads).toHaveBeenCalledOnce()
  f.border.dispose()
  expect(f.queue.size).toBe(0)
  const still=fixture(true)
  still.border.appear()
  still.border.voice(true)
  expect(still.queue.size).toBe(0)
})
