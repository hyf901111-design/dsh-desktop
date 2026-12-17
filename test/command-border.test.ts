import { expect, it, vi } from 'vitest'
import { commandEdge, createCommandBorder } from '../src/preload/command-border'

it.each([36,134])('traces the whole %i-high capsule clockwise with no jumps at the corners', height=>{
  const edge=commandEdge(240,height)
  const {at,length}=edge
  expect(at(0)).toEqual({x:120,y:1.1})
  expect(at(length/4).x).toBeCloseTo(238.9)
  expect(at(length/2)).toEqual({x:120,y:height-1.1})
  expect(at(-length/4).x).toBeCloseTo(1.1)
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
  const gradients=vi.fn(()=>({addColorStop:vi.fn()}))
  const stroke=vi.fn()
  const ctx = new Proxy({createRadialGradient:heads,createConicGradient:gradients,stroke},{get:(target,k)=>Reflect.get(target,k)??(()=>{})})
  const canvas={ownerDocument:{defaultView:win},isConnected:true,hidden:true,getContext:()=>ctx}
  const border=createCommandBorder(canvas as unknown as HTMLCanvasElement)
  const tick=(ms:number)=>{
    const fns=Array.from(queue.values())
    queue.clear()
    now+=ms
    heads.mockClear()
    fns.forEach(fn=>fn(now))
  }
  return {border,tick,canvas,heads,queue,gradients,stroke}
}

it('splits at the top center, rejoins at the bottom center and fades once',()=>{
  const {border,tick,canvas,heads,queue}=fixture()
  border.appear()
  tick(0)
  for(const head of heads.mock.calls) expect(head.slice(0,2)).toEqual([120,1.1])
  for(let i=0;i<16;i++){
    tick(50)
    expect(heads).toHaveBeenCalledTimes(2)
    const [right,left]=heads.mock.calls
    expect(right![0]).toBeGreaterThanOrEqual(120)
    expect(right![0]!+left![0]!).toBeCloseTo(240)
    expect(right![1]).toBeCloseTo(left![1]!)
  }
  for(const head of heads.mock.calls) expect(head.slice(0,2)).toEqual([120,34.9])
  tick(220)
  expect(canvas.hidden).toBe(true)
  expect(queue.size).toBe(0)
})

it('immediately clears the entry effect on early speech and respects reduced motion',()=>{
  const f=fixture()
  f.border.appear()
  f.tick(80)
  expect(f.canvas.hidden).toBe(false)
  f.border.stop()
  expect(f.canvas.hidden).toBe(true)
  expect(f.queue.size).toBe(0)
  const still=fixture(true)
  still.border.appear()
  expect(still.queue.size).toBe(0)
})

it('draws each light trail as a continuous gradient without overlapping line segments',()=>{
  const {border,tick,gradients,stroke}=fixture()
  border.appear()
  tick(440)
  expect(gradients).toHaveBeenCalledTimes(2)
  expect(stroke).toHaveBeenCalledTimes(6) // three widths per trail
  for(const {value} of gradients.mock.results){
    const stops=value.addColorStop.mock.calls
    expect(stops[0][1]).toMatch(/ff$/)
    expect(stops.at(-1)[1]).toMatch(/00$/)
    const offsets=stops.map(([offset]:[number])=>offset)
    const direction=Math.sign(offsets[1]-offsets[0])
    expect(direction).not.toBe(0)
    for(let i=1;i<offsets.length;i++) expect(direction*(offsets[i]-offsets[i-1])).toBeGreaterThan(0)
  }
})
