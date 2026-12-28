import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { expect, it } from 'vitest'

it('edits the primary office model in four steps, saves the portable look and keeps children mythological', async () => {
  const pw = await import(process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
  const bundle = await build({ stdin: { resolveDir: process.cwd(), loader: 'tsx', contents: `
    import React from 'react'
    import {createRoot} from 'react-dom/client'
    import {AssistantSettings} from './src/preload/messaging/assistant-settings'
    import {Avatar,ContactAssistantButton,PersonRow} from './src/preload/messaging/components'
    import {messagingRoomAssistantPeople, MESSAGING_ATHENA} from './src/shared/messaging'
    import {appearanceFor,look} from './packages/digital-efund/src/identity'
    import {renderThumbnail} from './packages/digital-efund/src/figure'
    import css from './src/preload/messaging/workspace.css'
    document.head.appendChild(document.createElement('style')).textContent=css
    const root=createRoot(document.querySelector('main'))
    window.saves=[]
    window.portraitStrip = hair => {
      const person = {id:'tester',character:'athena'}
      return renderThumbnail({...person, appearance:{...appearanceFor(person),hair}}, 'loop')
    }
    const other='athena:11111111-1111-4111-8111-111111111111'
    let main={name:'林知夏的数字分身',character:'athena',persona:'先给结论'}
    const child={name:'光明',character:'apollo',persona:''}
    const request=async r=>{
      if(r.action==='athena-profile')return r.assistantId===MESSAGING_ATHENA?main:child
      if(r.action==='save-athena-profile'){
        if(window.fail){window.fail=false;throw new Error('保存失败，请重试')}
        window.saves.push(r)
        main=r.profile
        return
      }
      return []
    }
    function show(id){
      const model={...main,id:'tester'}
      window.style=look(model)
      const seats=messagingRoomAssistantPeople({assistants:[{...main,profileId:MESSAGING_ATHENA,ownerId:'tester',
          id:'assistant-22222222-2222-4222-8222-222222222222'},
        {...child,profileId:other,ownerId:'tester',id:'assistant-33333333-3333-4333-8333-333333333333'}]})
      root.render(<>
        <button id="main" onClick={()=>show(MESSAGING_ATHENA)}>主智能体</button>
        <button id="child" onClick={()=>show(other)}>子智能体</button>
        <div id="roster" className="im-contacts">
          <Avatar athena name={main.name} character={main.character} appearance={main.appearance} assistantOwnerId="tester"/>
          <ContactAssistantButton identity={{...main,ownerId:'tester'}} contactName="练习账号" open={()=>{}}/>
          {seats.map(person=><PersonRow key={person.id} person={person} onClick={()=>{}} />)}
        </div>
        {id&&<AssistantSettings key={id} accountId="tester" assistantId={id} request={request}
          cloudKnowledgeAvailable={true} primaryAssistantName={main.name} saved={()=>show()} dismiss={()=>show()}/>}
      </>)
    }
    show()
  ` }, bundle: true, format: 'iife', write: false, loader: { '.png': 'dataurl', '.webp': 'dataurl', '.css': 'text', '.svg': 'dataurl' } })
  const browser = await pw.chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH,
    args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] })
  try {
    const page = await browser.newPage({ viewport: { width: 1152, height: 790 }, reducedMotion: 'reduce' })
    const errors: string[] = []
    page.on('pageerror', (error: Error) => errors.push(error.message))
    page.setDefaultTimeout(12000)
    await page.setContent('<!doctype html><style>body{background:#dedede}#roster{display:flex;gap:15px}</style><main class="im-workspace"></main>')
    await page.addScriptTag({ content: bundle.outputFiles[0]!.text })
    const roster = page.locator('#roster')
    const image = roster.locator('.im-digital-avatar [data-render="model"] img')
    await expect.poll(() => image.count(), { timeout: 15000 }).toBe(3)
    const before = await image.first().getAttribute('src')
    const unframed = async () => roster.locator('.im-digital-avatar').evaluateAll((nodes: HTMLElement[]) =>
      nodes.every(node => {
        const css = getComputedStyle(node)
        return css.backgroundColor === 'rgba(0, 0, 0, 0)' && css.boxShadow === 'none' &&
          css.borderRadius === '0px' && css.overflow === 'visible'
      }))
    expect(await unframed()).toBe(true)
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await expect.poll(() => image.first().evaluate((el: HTMLElement) => getComputedStyle(el).animationName))
      .toBe('im-figure-look')
    await page.emulateMedia({ reducedMotion: 'reduce' })
    expect(await image.first().evaluate(async (el: HTMLImageElement) => {
      await el.decode()
      const c = document.createElement('canvas')
      c.width = el.naturalWidth
      c.height = el.naturalHeight
      const ctx = c.getContext('2d')!
      ctx.drawImage(el, 0, 0)
      for (let x = 0; x < c.width; x += c.height) {
        const tile = ctx.getImageData(x, 0, c.height, c.height).data
        if (tile[3] !== 0 || tile[tile.length - 1] !== 0 || !tile.some((a, i) => i % 4 === 3 && a > 230)) return false
      }
      return true
    })).toBe(true)
    // Compare the visible head, not its fixed-size DOM slot. Include
    // asymmetric hair, the back ponytail and the tallest half-up style.
    const sizes = await page.evaluate(async () => {
      const canvas = document.createElement('canvas')
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!
      const areas: number[] = []
      for (let hair = 0; hair < 20; hair++) {
        const image = new Image()
        image.src = (window as any).portraitStrip(hair)
        await image.decode()
        const edge = image.naturalHeight
        canvas.width = edge * 6
        canvas.height = edge
        ctx.drawImage(image, 0, 0)
        let opaque = 0
        const pixels = ctx.getImageData(0, 0, canvas.width, edge).data
        for (let i = 0; i < pixels.length / 4; i++) {
          if (pixels[i * 4 + 3]! < 128) continue
          const x = i % edge, y = Math.floor(i / canvas.width)
          if (x === 0 || y === 0 || x === edge - 1 || y === edge - 1) throw Error('Clipped haircut ' + hair)
          opaque++
        }
        areas.push(opaque / (6 * edge * edge))
      }
      return areas
    })
    expect(Math.min(...sizes)).toBeGreaterThan(.46)
    expect(Math.max(...sizes) / Math.min(...sizes)).toBeLessThan(1.16)
    expect(await roster.locator('.im-athena-avatar[data-character=apollo]').count()).toBe(1)
    const settings = page.getByRole('dialog', { name: '助手设置' })
    const editor = page.getByRole('dialog', { name: '编辑数字形象' })
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    const pick = (name: string, label: string) => editor.getByRole('group', { name, exact: true })
      .getByRole('button', { name: label, exact: true })
    const shot = async (name: string) => {
      await expect.poll(() => editor.locator('.im-figure-image[data-render=vector]').count(), { timeout: 12000 }).toBe(0)
      if (process.env.FIGURE_SCREEN_DIR) await editor.screenshot({ path: process.env.FIGURE_SCREEN_DIR + '/' + name + '.png' })
    }
    await button('主智能体').click()
    const stage = settings.locator('.im-figure-stage')
    await stage.locator('canvas').waitFor()
    const panelShot = async (name: string) => {
      if (process.env.FIGURE_SCREEN_DIR) await settings.screenshot({ path: process.env.FIGURE_SCREEN_DIR + '/' + name + '.png' })
    }
    const controls = stage.getByRole('group', {name:'预览视角'})
    const opacity = () => controls.evaluate((el: HTMLElement) => getComputedStyle(el).opacity)
    expect(await stage.locator('.im-figure-sample').count()).toBe(0)
    await page.mouse.move(2,2)
    await expect.poll(opacity).toBe('0')
    await panelShot('settings')
    const rect = async (node: any) => node.evaluate((el: HTMLElement) => {
      const { x, y, width, height } = el.getBoundingClientRect()
      return [x, y, width, height, getComputedStyle(el).transform]
    })
    const stable = async (option: any) => {
      const initial = await rect(option)
      await option.hover()
      expect(await rect(option)).toEqual(initial)
    }
    const background = async (option: any) =>
      option.evaluate((el: HTMLElement) => getComputedStyle(el).backgroundColor)
    const mode = button('标准模式')
    const activeMode = await background(mode)
    await stable(mode)
    expect(await background(mode)).toBe(activeMode)
    const scope = button('设置使用范围')
    const row = scope.locator('..')
    const baseColor = await background(row)
    await row.hover({ position: { x: 12, y: 16 } })
    const rowColor = await background(row)
    expect(rowColor).not.toBe(baseColor)
    await stable(scope)
    expect(await background(row)).toBe(rowColor)
    await row.click({ position: { x: 12, y: 16 } })
    await expect.poll(() => scope.getAttribute('aria-expanded')).toBe('true')
    await panelShot('permissions')
    await page.keyboard.press('Escape')
    await expect.poll(() => scope.getAttribute('aria-expanded')).toBe('false')
    const voice = stage.getByRole('group', {name:'分身音色'})
    const tray = await rect(voice)
    const model = stage.locator('canvas')
    await model.hover()
    await expect.poll(opacity).toBe('1')
    expect(await rect(voice)).toEqual(tray)
    await panelShot('hover')
    const beforeDrag = await model.screenshot()
    const bounds = await model.boundingBox()
    await page.mouse.down()
    await page.mouse.move(bounds.x + bounds.width * .79, bounds.y + bounds.height * .5, { steps: 6 })
    await page.mouse.up()
    await expect.poll(async () => beforeDrag.equals(await model.screenshot())).toBe(false)
    await model.dblclick()
    await page.mouse.wheel(0,-200)
    await expect.poll(async()=>Number(await stage.getAttribute('data-zoom'))).toBeGreaterThan(0)
    await button('放大形象').click()
    await button('向右旋转').click()
    await panelShot('zoom')
    const preview = await stage.locator('canvas').elementHandle()
    await button('编辑群聊记忆').click()
    const notes = page.getByRole('textbox', { name: '群聊记忆内容' })
    await notes.waitFor()
    expect(await notes.evaluate((el: HTMLElement) =>
      el === document.activeElement && el.getBoundingClientRect().bottom <= window.innerHeight)).toBe(true)
    await button('会议纪要').click()
    await button('数据引用').click()
    expect(await notes.inputValue()).toMatch(/会议纪要.*\n.*引用数据/)
    await page.keyboard.press('Escape')
    await button('继续编辑').click()
    expect(await notes.inputValue()).toContain('会议纪要')
    await button('取消').click()
    expect(await stage.locator('canvas').evaluate((el: HTMLElement, before: HTMLElement) => el === before, preview)).toBe(true)
    expect(Number(await stage.getAttribute('data-zoom'))).toBeGreaterThan(0)
    await stage.locator('canvas').hover()
    await button('重置预览').click()
    expect(await stage.getAttribute('data-zoom')).toBe('0')
    for (const [width, height, label] of [[510,580,'mobile'],[560,580,'compact'],[390,662,'phone']] as const) {
      await page.setViewportSize({width,height})
      await panelShot('settings-' + label)
      expect(await stage.evaluate((node: HTMLElement) => {
        const bounds = node.getBoundingClientRect()
        const rect = (selector: string) => node.querySelector(selector)!.getBoundingClientRect()
        const camera = rect('.im-figure-rotate'), voice = rect('.im-twin-voice')
        const edit = rect('.im-edit-figure'), play = rect('.im-twin-play'), pick = rect('[role=combobox]')
        const separate = (a: DOMRect, b: DOMRect) => a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top
        return [camera, voice, edit, play, pick].every(r =>
          r.left >= bounds.left - 1 && r.right <= bounds.right + 1 && r.width >= 26 && r.top >= bounds.top && r.bottom <= bounds.bottom + 1)
          && separate(play, pick) && separate(camera, voice) && separate(edit, voice)
      })).toBe(true)
    }
    await page.setViewportSize({width:1152,height:790})
    await page.mouse.move(2,2)
    await button('编辑形象').focus()
    await page.keyboard.press('Tab')
    await expect.poll(opacity).toBe('1')
    await stage.locator('canvas').press('ArrowLeft')
    await stage.locator('canvas').press('+')
    expect(Number(await stage.getAttribute('data-zoom'))).toBeGreaterThan(0)
    await stage.locator('canvas').press('Home')
    expect(await stage.getAttribute('data-zoom')).toBe('0')
    expect(await settings.getByRole('button', { name: '更换头像' }).count()).toBe(0)
    await button('编辑形象').click()
    await editor.locator('canvas').waitFor()
    await button('中性').click()
    await button('琥珀').click()
    await button('高挑').click()
    await button('健壮').click()
    await shot('body')
    await button('下一步').click()
    const tiles = (field: string) => editor.locator('[data-field="' + field + '"] .im-figure-grid button')
    expect(await tiles('hair').count()).toBe(20)
    await button('丸子头').click()
    const hairColor = await background(button('丸子头'))
    await stable(button('波浪长发'))
    expect(await editor.locator('[data-field=hair] small').innerText()).toBe('波浪长发')
    expect(await button('丸子头').getAttribute('aria-pressed')).toBe('true')
    expect(await background(button('波浪长发'))).not.toBe(hairColor)
    await stable(button('丸子头'))
    expect(await background(button('丸子头'))).toBe(hairColor)
    await button('丸子头').press('ArrowRight')
    expect(await button('马尾').evaluate((el: Element) => document.activeElement === el)).toBe(true)
    expect(await button('丸子头').getAttribute('aria-pressed')).toBe('true')
    await button('枫红').click()
    const swatch = button('枫红').locator('span')
    const selectedColor = await rect(swatch)
    await stable(button('金色'))
    await stable(button('枫红'))
    expect(await rect(swatch)).toEqual(selectedColor)
    await shot('hair')
    expect(await tiles('hair').locator('[data-render=model]').count()).toBe(20)
    const variations = await tiles('hair').locator('img').evaluateAll((images: HTMLImageElement[]) =>
      new Set(images.map(node => node.src)).size)
    expect(variations).toBe(20)
    await stable(button('侧马尾'))
    await shot('hair-hover')
    await button('下一步').click()
    for (const name of ['圆框', '露齿笑', '浓眉', '圆眼', '方脸']) await button(name).click()
    const freckles = button('雀斑')
    if (await freckles.getAttribute('aria-pressed') !== 'true') await freckles.click()
    for (const field of ['face', 'eyes', 'brows', 'smile', 'glasses']) {
      expect(await tiles(field).locator('svg').count()).toBe(6)
      expect(await editor.locator('[data-field="' + field + '"] button[aria-pressed=true]').count()).toBe(1)
    }
    await shot('face')
    await button('向左旋转').click()
    await editor.locator('canvas').press('ArrowRight')
    await button('下一步').click()
    await button('针织衫').click()
    await pick('上装颜色', '松石').click()
    await pick('下装颜色', '米白').click()
    for (const swatch of [pick('下装颜色', '藏蓝'), pick('上装颜色', '松石')]) {
      await swatch.hover()
      await page.waitForTimeout(230)
      const shell = await swatch.evaluate((el: HTMLElement) => {
        const style = getComputedStyle(el)
        return [style.backgroundColor, style.boxShadow, style.outlineStyle, getComputedStyle(el.querySelector('span')!).borderRadius]
      })
      expect(shell).toEqual(['rgba(0, 0, 0, 0)', 'none', 'none', '50%'])
    }
    await pick('下装颜色', '藏蓝').hover()
    await shot('swatch-hover')
    await shot('clothes')
    expect(await tiles('outfit').locator('[data-render=model]').count()).toBe(10)
    const looks = ['Polo 衫', '棒球服', '菱格背心', '短风衣']
    for (const [i, name] of looks.entries()) {
      await button(name).click()
      expect(await button(name).getAttribute('aria-pressed')).toBe('true')
      await shot('look-' + i)
    }
    await button('针织衫').click()
    await button('还原').click()
    await button('撤销').click()
    expect(await pick('上装颜色','松石').getAttribute('aria-pressed')).toBe('true')
    await page.evaluate(() => { document.querySelector('main')!.dataset.dark='true'; (window as any).fail=true })
    await page.setViewportSize({width:536,height:580})
    await shot('narrow')
    expect(await editor.evaluate((el: HTMLElement) => el.scrollWidth <= el.clientWidth)).toBe(true)
    await page.setViewportSize({width:1100,height:800})
    await shot('night')
    await button('保存形象').click()
    await editor.getByRole('alert').waitFor()
    expect(await page.evaluate(() => (window as any).saves.length)).toBe(0)
    await button('保存形象').click()
    await editor.waitFor({state:'detached'})
    const { saved, style } = await page.evaluate(() => ({ saved:(window as any).saves, style:(window as any).style }))
    expect(saved).toHaveLength(1)
    expect(saved[0]).toMatchObject({ accountId:'tester', assistantId:'athena:personal', profile: {
      character:'athena', name:'林知夏的数字分身', persona:'先给结论', appearance:{v:1,gender:2,build:3,height:4,skin:4,hair:5,hairColor:18,
        glasses:2,smile:1,eyes:1,brows:2,face:2,freckles:true,outfit:2,jacket:1,trousers:6}
    }})
    expect(style).toMatchObject({gender:2,style:1,long:true,glasses:2,smile:1,freckles:true,outfit:2,jacket:0x32887d,pants:0xe4ddc9})
    await expect.poll(() => image.count()).toBe(3)
    expect(await unframed()).toBe(true)
    const heads = await image.evaluateAll((nodes: HTMLImageElement[]) => nodes.map(img=>img.src))
    expect(new Set(heads).size).toBe(1)
    expect(heads[0] !== before).toBe(true)
    expect(await image.first().evaluate((node: HTMLImageElement) => node.naturalWidth/node.naturalHeight)).toBe(6)
    await button('主智能体').click()
    await panelShot('settings-night')
    expect(await settings.getByLabel('助手名称').isEditable()).toBe(false)
    await settings.getByLabel('角色设定').fill('按日期整理')
    await button('编辑形象').click()
    await button('下一步').click()
    expect(await button('丸子头').getAttribute('aria-pressed')).toBe('true')
    await button('马尾').click()
    await page.keyboard.press('Escape')
    expect(await settings.getByLabel('角色设定').inputValue()).toBe('按日期整理')
    await button('编辑形象').click()
    await button('下一步').click()
    expect(await button('丸子头').getAttribute('aria-pressed')).toBe('true')
    await button('双丸子头').click()
    await button('茶棕').click()
    await shot('hair-night')
    await button('五官').click()
    for (const name of ['菱形脸', '笑眼', '弯眉', '梨涡笑', '金丝框']) await button(name).click()
    await shot('face-night')
    await page.setViewportSize({width: 390, height: 770})
    await shot('small-face')
    await button('穿搭').click()
    await button('连帽衫').click()
    await shot('small-outfit')
    expect(await editor.evaluate((el: HTMLElement) => el.scrollWidth <= el.clientWidth)).toBe(true)
    await page.setViewportSize({ width:1152, height:790 })
    await button('应用到设置').click()
    await button('保存').click()
    await settings.waitFor({state:'detached'})
    expect(await page.evaluate(() => (window as any).saves[1].profile)).toMatchObject({name:'林知夏的数字分身',persona:'按日期整理',
      appearance:{hair:14,hairColor:9,face:5,eyes:3,brows:4,smile:5,glasses:3,outfit:4}})
    await button('子智能体').click()
    await button('更换头像').click()
    await settings.getByRole('group',{name:'角色头像'}).waitFor()
    expect(await button('编辑形象').count()).toBe(0)
    expect(await settings.locator('[data-character=apollo]').count()).toBeGreaterThan(0)
    expect(errors).toEqual([])
  } finally { await browser.close() }
}, 120000)
