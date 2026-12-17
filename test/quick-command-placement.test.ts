import { expect, it } from 'vitest'
import { commandBounds, overCommand } from '../src/main/quick-command/placement'

it.each([
  [0,0,3440,1600], [3440,0,2560,4600], [-2560,0,2560,-1400], [0,-1440,2560,1160]
])('centers on the host display at %s,%s in screen coordinates', (x,y,width,left)=>{
  const bounds={x,y,width,height:1440}
  const workArea={x:x+80,y:y+31,width:width-80,height:1409}
  expect(commandBounds({bounds,workArea})).toEqual({x:left,y:y+45,width:240})
})

it('shows on the bar and stays visible through the protruding close button only while hovered',()=>{
  const rect={x:4600,y:45,width:240,height:36}
  expect(overCommand(rect,{x:4597,y:43},false)).toBe(false)
  expect(overCommand(rect,{x:4620,y:53},false)).toBe(true)
  expect(overCommand(rect,{x:4597,y:43},true)).toBe(true)
  expect(overCommand(rect,{x:4594,y:44},true)).toBe(false)
  expect(overCommand(rect,{x:4620,y:82},true)).toBe(false)
  expect(overCommand({...rect,height:134},{x:4620,y:82},false)).toBe(true)
})
