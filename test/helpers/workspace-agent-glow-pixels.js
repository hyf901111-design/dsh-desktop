import { PNG } from 'pngjs'
import { expect } from 'vitest'

// Compare the compositor output before and after activating the same panel.
// Corners are sampled against their own idle pixels (including the surface behind them).
export async function expectWorkspaceGlow(page, panel, toggle) {
  await page.emulateMedia({ reducedMotion:'reduce' })
  const box = await panel.boundingBox()
  const clip = { x:Math.ceil(box.x), y:Math.ceil(box.y), width:Math.floor(box.width), height:Math.floor(box.height) }
  const radius = await panel.evaluate(el => {
    const style = getComputedStyle(el)
    return [style.borderTopLeftRadius, style.borderTopRightRadius, style.borderBottomRightRadius, style.borderBottomLeftRadius].map(parseFloat)
  })
  const capture = async () => PNG.sync.read(await page.screenshot({ clip, scale:'css' })).data
  const idle = await capture()
  await toggle(true)
  const activeRadii = await panel.evaluate(el => {
    const candidates = new Set([el, el.closest('[data-workspace-surface]'), el.querySelector('.wSkVaW_root')])
    return [...candidates].filter(Boolean).map(owner=>getComputedStyle(owner,'::after'))
      .filter(style=>style.boxShadow.includes('inset')).map(style=>
        [style.borderTopLeftRadius,style.borderTopRightRadius,style.borderBottomRightRadius,style.borderBottomLeftRadius].map(parseFloat))
  })
  const active = await capture()
  await toggle(false)
  const pixel = (x,y) => {
    const offset = 4 * (Math.floor(y) * clip.width + Math.floor(x))
    return [0,1,2].map(channel => active[offset+channel] - idle[offset+channel])
  }
  const tint = (x,y) => { const [r,,b] = pixel(x,y); return b-r }
  const corners = [ [1,1], [clip.width-2,1], [clip.width-2,clip.height-2], [1,clip.height-2] ]
  const outside = []
  for (const [i,[x,y]] of corners.entries()) {
    if (radius[i] >= 10) {
      outside.push(pixel(x,y))
      // Immediately inside the rounded arc, the edge must still be lit.
      const offset = Math.ceil(radius[i] * (1 - Math.SQRT1_2)) + 1
      expect(tint(x===1?offset:clip.width-1-offset,y===1?offset:clip.height-1-offset),
        'glow inside rounded corner '+i).toBeGreaterThan(4)
    } else expect(tint(x,y), 'glow at square corner '+i).toBeGreaterThan(4)
  }
  expect(outside,'glow outside rounded corners').toEqual(outside.map(()=>[0,0,0]))
  expect(activeRadii,'painted glow should follow the radius of its visible panel').toEqual([radius])
  for (const [x,y] of [[clip.width/2,2], [clip.width-3,clip.height/2], [clip.width/2,clip.height-3], [2,clip.height/2]]) {
    expect(tint(x,y), 'glow inside straight edge at '+x+','+y).toBeGreaterThan(4)
  }
}
