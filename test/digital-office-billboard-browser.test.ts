import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { expect, it } from 'vitest'
import { officePages } from '../packages/digital-efund/tools/bundle.mjs'

it('keeps the town film playing through approach, respects private playlists and releases the decoder on exit', async () => {
  const pw = await import(
    process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright'
  )
  const { html } = await officePages(resolve('packages/digital-efund'), resolve('node_modules/three/LICENSE'), false)
  const browser = await pw.chromium.launch({
    executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH,
    args: ['--enable-unsafe-swiftshader'],
  })
  try {
    const page = await browser.newPage({ offline: true, viewport: { width: 1032, height: 738 } })
    page.setDefaultTimeout(14000)
    const errors: string[] = []
    page.on('pageerror', (error: Error) => errors.push(error.message))
    const fixture = `
      document.documentElement.dataset.odysseyTheme='dark'
      const create=URL.createObjectURL.bind(URL)
      const revoke=URL.revokeObjectURL.bind(URL)
      window.released=[]
      window.hits=[]
      URL.createObjectURL=blob=>{
        if (blob.type==='video/webm') window.clip=blob
        return create(blob)
      }
      URL.revokeObjectURL=url=>{released.push(url);revoke(url)}
      window.playlist=null
      window.digitalOffice={
        showPane(){},
        async request({action,id,index,revision}) {
          if(action==='notice-screen')return {status:200,body:structuredClone(playlist) || {id:null}}
          if(action==='notices')return {status:200,body:{items:playlist?[structuredClone(playlist)]:[],before:null}}
          if(action==='notice-media'){
            hits.push([id,revision,index])
            if(revision===5) return {status:404,body:{}}
            const file=index===1?clip:await new Promise(resolve=>document.createElement('canvas').toBlob(resolve))
            return {status:200,body:{type:file.type,bytes:await file.arrayBuffer()}}
          }
          return {status:200,body:{venue:'office',session:'lab',agents:[],organization:'演练',version:'a',jobs:[],changed:1}}
        }
      }
    `
    const csp =
      "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src blob:"
    await page.setContent(
      html.replace(
        '<head>',
        () => '<head><meta http-equiv="Content-Security-Policy" content="' + csp + '"><script>' + fixture + '</script>',
      ),
    )
    const board = page.locator('#town-board')
    const reader = page.locator('#town-reader[open][data-ready]')
    const close = async () => {
      await reader.getByRole('button', { name: '返回小镇' }).click()
      await page.locator('#town-reader').waitFor({ state: 'hidden' })
    }
    await page.waitForSelector('#view[data-ready]', { state: 'attached' })
    await page.waitForFunction(
      () => (document.querySelector('#town-board video') as HTMLVideoElement)?.currentTime > 0.1,
    )
    const src = await board.locator('video').evaluate((v: HTMLVideoElement) => {
      if (!v.loop || !v.muted || v.paused) throw Error('not a muted loop')
      ;(window as any).original = v
      return v.src
    })
    expect(src).toMatch(/^blob:/)
    await board.click()
    await reader.waitFor()
    expect(
      await reader
        .locator('video')
        .evaluate((v: HTMLVideoElement) => v === (window as any).original && !v.paused && v.currentTime > 0),
    ).toBe(true)
    expect(await reader.getByRole('button').count()).toBe(1)
    await page.evaluate(() => {
      ;(window as any).playlist = {
        id: 9,
        title: '展演预告',
        body: '周五见',
        organization: '演练',
        publishedAt: 1700000000,
        updatedAt: 1700000000,
        media: { revision: 4, seconds: 2, types: ['image/png', 'video/webm'] },
      }
    })
    await close()
    await board.locator('.town-screen[data-published] img').waitFor()
    expect(await page.evaluate(() => (window as any).released)).toContain(src)
    await board.click()
    await reader.waitFor()
    await reader.locator('video').waitFor()
    await reader.getByRole('button', { name: '查看正文' }).click()
    expect(await reader.locator('article').innerText()).toContain('周五见')
    expect(await reader.locator('video').evaluate((v: HTMLVideoElement) => v.paused)).toBe(true)
    await reader.getByRole('button', { name: '看轮播' }).click()
    await reader.locator('video').evaluate((v: HTMLVideoElement) => {
      v.currentTime = v.duration - 0.15
    })
    await reader.locator('.town-screen img').waitFor()
    expect(await page.evaluate(() => (window as any).hits)).toEqual([
      [9, 4, 0],
      [9, 4, 1],
    ])
    await page.evaluate(() => {
      ;(window as any).playlist.media.revision = 5
    })
    await close()
    await page.waitForFunction(() => (document.querySelector('#town-board video') as HTMLVideoElement)?.loop)
    expect(await page.evaluate(() => (window as any).hits)).toEqual([
      [9, 4, 0],
      [9, 4, 1],
      [9, 5, 0],
      [9, 5, 1],
    ])
    await board.click()
    await reader.waitFor()
    await reader.locator('article').waitFor()
    expect(await reader.locator('article').innerText()).toContain('周五见')
    await close()
    await page.locator('#community-map [data-venue="office"]').click()
    await page.locator('#venue-home').waitFor({ state: 'hidden' })
    expect(await page.locator('#town-board video').count()).toBe(0)
    expect(errors).toEqual([])
  } finally {
    await browser.close()
  }
}, 75000)
