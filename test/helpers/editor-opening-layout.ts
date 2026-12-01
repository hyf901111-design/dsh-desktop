import {expect} from 'vitest'
import {writeFile} from 'node:fs/promises'
import {join} from 'node:path'

type Size = {width:number;height:number}
type Box = Size & {x:number;y:number}
type Regions = Record<string,Box>
type Page = {
  viewportSize():Size|null
  setViewportSize(size:Size):Promise<void>
  evaluate(callback:()=>Promise<void>):Promise<void>
  screenshot(options:{path:string}):Promise<unknown>
}
type Locator = {boundingBox():Promise<Box|null>}

// Capture the same editor at each width on both sides of its asynchronous read.
export async function editorOpeningLayout(page:Page, mode:string, phase:string, regions:Record<string,Locator>) {
  const original=page.viewportSize(), result:Regions[]=[]
  if(!original)throw Error('A viewport is required for opening layout checks')
  const evidence=process.env.SHERLOCK_EDITOR_LAYOUT_EVIDENCE
  for(const width of [440,780,1140]) {
    await page.setViewportSize({width,height:760})
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))))
    const boxes:Regions={}
    for(const [name,locator] of Object.entries(regions)) {
      const box=await locator.boundingBox()
      if(!box)throw Error('Missing '+mode+' '+phase+' '+name+' at '+width)
      boxes[name]=box
    }
    result.push(boxes)
    if(evidence) {
      await page.screenshot({path:join(evidence,mode+'-'+width+'-'+phase+'.png')})
      await writeFile(join(evidence,mode+'-'+width+'-'+phase+'.json'),JSON.stringify(boxes))
    }
  }
  await page.setViewportSize(original)
  return result
}

export function expectEditorLayout(loading:Regions[],ready:Regions[]) {
  expect(loading.length).toBe(ready.length)
  for(const [index,regions] of loading.entries()) {
    for(const [name,old] of Object.entries(regions)) {
      const box=ready[index]?.[name]
      if(!box)throw Error('Missing ready region '+name)
      for(const property of ['x','y','width','height'] as const)
        expect(Math.abs(old[property]-box[property]),name+' '+property+' at width index '+index).toBeLessThanOrEqual(2)
    }
  }
}
