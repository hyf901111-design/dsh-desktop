import { build } from 'esbuild'
import { pathToFileURL } from 'node:url'
import { afterAll, beforeAll, expect, it } from 'vitest'
import type { ScenePulse } from '../src/shared/command-live'

let browser: any
let bundle: string
beforeAll(async () => {
  const pw = await import(
    process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright'
  )
  bundle = (
    await build({
      bundle: true,
      write: false,
      format: 'iife',
      loader: { '.css': 'text', '.svg': 'text', '.png': 'dataurl' },
      stdin: {
        resolveDir: process.cwd(),
        contents: outlook(),
      },
    })
  ).outputFiles[0]!.text
  browser = await pw.chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH, headless: true })
}, 20000)
afterAll(async () => browser?.close())

function outlook() {
  return String.raw`
    import { watchCommandScene } from './src/preload/command-live'
    import { commandInterface } from './src/preload/command-interface'
    import { watchCommandInput, pointAtCommand } from './src/preload/command-pointer'
    const $ = (selector)=>document.querySelector(selector)
    const log=window.log={frames:[],blocked:0,takeovers:0,clicks:0}
    const host={current:()=>undefined,currentElement:()=>$('.st-root')}
    const ui=commandInterface(document,host)
    const input=watchCommandInput(document,()=>{log.takeovers++;ui.invalidate()},()=>window.armed)
    const scene=window.scene=watchCommandScene(document,host,p=>log.frames.push(p),()=>{log.blocked++;ui.invalidate()},ui.targets,ui.references)
    window.inspect=async req=>{scene.flush();return ui.inspect(req,new AbortController().signal)}
    window.point=()=>pointAtCommand($('#go'),true)
    $('#go').onclick=()=>log.clicks++
    $('#draft').focus()
    $('#draft').setSelectionRange(3,3)
  `
}
async function run(test: (page: any) => Promise<void>) {
  const page = await browser.newPage({ viewport: { width: 950, height: 560 } })
  const errors: string[] = []
  page.on('pageerror', (error: Error) => errors.push(error.message))
  try {
    await page.route('https://siren.invalid/**', (route: any) =>
      route.fulfill({ contentType: 'text/html', body: '<body></body>' }),
    )
    await page.goto('https://siren.invalid/')
    await page.setContent(
      '<body data-workspace-surface=scheduled><textarea id=draft>不该被采集的草稿</textarea><button id=go>QA</button><aside id=other></aside><main class=st-root data-workspace-surface=scheduled><section class=st-center><div class=st-search><input type=search value=不该被采集的查询></div><div class=st-list><div class=st-row data-state=paused data-task-type=global><div class=st-task-title><strong>不该被采集的名称</strong></div></div></div></section></main></body>',
    )
    await page.addScriptTag({ content: bundle })
    await test(page)
    expect(errors).toEqual([])
  } finally {
    await page.close()
  }
}

it('invalidates the old token even if a dialog opens and closes again between consecutive reads', async () =>
  run(async (page) => {
    const result = await page.evaluate(async () => {
      const s = window as any
      const view = await s.inspect({})
      const notice = document.createElement('dialog')
      document.body.append(notice)
      notice.showModal()
      notice.close()
      notice.remove()
      const ret = await s.inspect({ token: view.token, change: { field: 'search', value: '危险写入' } })
      return { allowed: !!ret, fields: view.fields, query: document.querySelector('input')!.value, log: s.log }
    })
    expect(result.fields).toHaveProperty('search')
    expect(result.allowed).toBe(false)
    expect(result.query).toContain('不该被采集')
    expect(result.log.frames.at(-1).interrupt).toBe('obscured')
    expect(result.log.blocked).toBe(1)
  }))

it('reports structural deltas only, coalesces redraws and stops when listening ends', async () =>
  run(async (page) => {
    const frames: ScenePulse[] = await page.evaluate(async () => {
      const s = window as any
      const original = document.querySelector('.st-task-title strong')!
      const tick = () => new Promise((resolve) => setTimeout(resolve, 65))
      for (let i = 0; i < 250; i++) {
        original.textContent = '敏感词' + i
        document.getElementById('other')!.textContent = '草稿' + i
      }
      await tick()
      s.scene.dispose()
      original.textContent = '已结束'
      await tick()
      return s.log.frames
    })
    expect(frames).toEqual([
      { serial: 1, changed: ['page'], targets:[{name:'query',area:'center'}] },
      { serial: 2, changed: ['results', 'controls'] },
    ])
  }))

it('allows a requested transition but catches a different layer arriving in the middle of it', async () =>
  run(async (page) => {
    const log = await page.evaluate(() => {
      const s = window as any
      const done = s.scene.navigation({ kind: 'explore', page: 'usage' })
      const dialog = document.createElement('dialog')
      dialog.dataset.exploreMenu = ''
      document.body.append(dialog)
      dialog.showModal()
      done()
      const end = s.scene.navigation('scheduled')
      const other = document.createElement('dialog')
      document.body.append(other)
      other.showModal()
      other.close()
      other.remove()
      end()
      return s.log
    })
    expect(log.blocked).toBe(1)
    expect(log.frames.map((f: ScenePulse) => f.interrupt ?? '-')).toEqual(['-', '-', 'obscured'])
  }))

it('reports transient route changes without treating a purposeful page switch as a manual takeover', async () =>
  run(async (page) => {
    const frames = await page.evaluate(() => {
      const s = window as any
      const done = s.scene.navigation('plugin')
      document.body.dataset.workspaceSurface = 'integrations'
      done()
      document.body.dataset.workspaceSurface = 'notes'
      document.body.dataset.workspaceSurface = 'integrations'
      s.scene.flush()
      return s.log.frames
    })
    expect(frames[1]).toEqual({ serial: 2, changed: ['page'] })
    expect(frames[2].interrupt).toBe('moved')
  }))

it('only a physical displacement during a command triggers takeover, never the synthetic pointer or ordinary passive motion', async () =>
  run(async (page) => {
    await page.mouse.move(124, 114)
    const before = await page.evaluate(async () => {
      const s = window as any
      s.armed = true
      document.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, movementX: 7 }))
      s.point()
      s.scene.flush()
      return s.log
    })
    expect(before).toMatchObject({ clicks: 1, blocked: 0, takeovers: 0 })
    await page.mouse.move(225, 126)
    await page.waitForFunction(() => (window as any).log.takeovers > 0)
    expect(
      await page.evaluate(() => {
        const draft = document.getElementById('draft') as HTMLTextAreaElement
        return [
          draft === document.activeElement,
          draft.value,
          draft.selectionStart,
          !!document.querySelector('[data-siren-pointer]'),
        ]
      }),
    ).toEqual([true, '不该被采集的草稿', 3, false])
  }))

it('locates a live anchor without clicks, query data, focus changes or capturing the cursor', async () =>
  run(async (page) => {
    const result = await page.evaluate(async () => {
      const s = window as any
      const read = await s.inspect({ readTargets: true })
      const target = await s.inspect({ token: read.token, indicate: 0 })
      const guide = document.querySelector('[data-siren-guide]')
      const node = document.querySelector('input')!
      const rect = node.getBoundingClientRect()
      const hit = document.elementFromPoint(rect.left + 8, rect.top + 4) === node
      const first = guide?.firstElementChild?.getBoundingClientRect()
      node.style.marginLeft = '120px'
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
      const shift = (guide?.firstElementChild?.getBoundingClientRect().left ?? 0) - (first?.left ?? 0)
      const result = {
        read,
        role: target?.indicated,
        guide: guide?.textContent,
        hit,
        focus: document.activeElement?.id,
        selection: (document.activeElement as HTMLInputElement)?.selectionStart,
        clicks: s.log.clicks,
        shift,
      }
      node.replaceWith(node.cloneNode(true))
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
      return { ...result, stillThere: guide?.isConnected }
    })
    expect(JSON.stringify(result)).not.toContain('不该被采集')
    expect(result).toMatchObject({
      hit: true,
      focus: 'draft',
      selection: 3,
      clicks: 0,
      role: { area: 'center', name: 'query' },
      stillThere: false,
    })
    expect(result.guide).toContain('搜索框')
    expect(result.shift).toBeGreaterThan(100)
  }))

it('rejects a guide token for writes, a new duplicate node and an occluded control', async () =>
  run(async (page) => {
    const result = await page.evaluate(async () => {
      const s = window as any
      const inspect = s.inspect
      const node = document.querySelector('input')!
      const first = await inspect({ readTargets: true })
      const write = await inspect({ token: first.token, change: { field: 'search', value: 'unintended' } })
      const read = await inspect({ readTargets: true })
      const replacement = node.cloneNode(true) as HTMLInputElement
      node.replaceWith(replacement)
      const mark = await inspect({ token: read.token, indicate: 0 })
      replacement.insertAdjacentHTML('afterend', '<div style="position:fixed;inset:0;background:blue;z-index:9"></div>')
      const view = await inspect({ readTargets: true })
      return { written: !!write, value: replacement.value, marked: !!mark, visible: view?.targets }
    })
    expect(result).toEqual({ written: false, value: '不该被采集的查询', marked: false, visible: [] })
  }))

it('places the guide in free space and uses only the ring if all sides are interactive', async () =>
  run(async (page) => {
    const out = await page.evaluate(async () => {
      const s = window as any
      const node = document.querySelector('input')!
      node.style.cssText = 'position:fixed;left:320px;top:200px;width:160px;height:32px'
      const block = (x: number, y: number, w: number, h: number) => {
        const b = document.createElement('button')
        b.style.cssText = 'position:fixed;left:' + x + 'px;top:' + y + 'px;width:' + w + 'px;height:' + h + 'px'
        document.body.append(b)
      }
      block(300, 240, 220, 55)
      const view = await s.inspect({ readTargets: true })
      await s.inspect({ token: view.token, indicate: 0 })
      const guide = document.querySelector('[data-siren-guide]')!
      const tag = guide.lastElementChild!
      const above =
        tag.getBoundingClientRect().bottom < node.getBoundingClientRect().top &&
        getComputedStyle(tag).visibility === 'visible'
      block(300, 143, 220, 52)
      block(192, 191, 120, 54)
      block(492, 191, 120, 54)
      await new Promise((r) => setTimeout(r, 310))
      return {
        above,
        hidden: getComputedStyle(tag).visibility,
        halo: guide.firstElementChild!.getBoundingClientRect().width,
        focus: document.activeElement?.id,
        clicks: s.log.clicks,
      }
    })
    expect(out).toMatchObject({ above: true, hidden: 'hidden', focus: 'draft', clicks: 0 })
    expect(out.halo).toBeGreaterThan(160)
  }))

it('can explain the pointed control and the previous highlight with no text or movement data leaving the page', async () =>
  run(async (page) => {
    const ask = (kind: string) =>
      page.evaluate((kind: string) => (window as any).inspect({ readTargets: true, reference: { kind } }), kind)
    const show = (view: any) =>
      page.evaluate((v: any) => (window as any).inspect({ token: v.token, indicate: v.referent }), view)
    expect((await ask('highlight')).referent).toBeUndefined()
    await page.locator('input').hover()
    const hovered = await ask('hover')
    expect(hovered.referent).toBe(0)
    expect(hovered.targets[0]).toMatchObject({ name: 'query' })
    expect(JSON.stringify(hovered)).not.toMatch(/不该|坐标|pointerX|rect|鼠标/)
    expect((await show(hovered)).indicated).toMatchObject({ name: 'query' })
    await page.locator('#go').hover()
    expect((await ask('hover')).referent).toBeUndefined()
    expect((await show(await ask('highlight'))).indicated).toMatchObject({ name: 'query' })
    expect(await page.evaluate(() => [document.activeElement?.id, (window as any).log.clicks])).toEqual(['draft', 0])
    await page.evaluate(() => {
      const field = document.querySelector('input')!
      field.replaceWith(field.cloneNode(true))
    })
    expect((await ask('highlight')).referent).toBeUndefined()
  }))
it('rejects pointer drift even if the user returns to the same element before the final transcript', async () =>
  run(async (page) => {
    const ask = (at?: number) =>
      page.evaluate(
        (heardAt?: number) => (window as any).inspect({ readTargets: true, reference: { kind: 'hover', heardAt } }),
        at,
      )
    await page.locator('input').hover()
    const start = await page.evaluate(() => Date.now())
    const view = await ask(start)
    expect(view.referent).toBe(0)
    await page.locator('#go').hover()
    await page.locator('input').hover()
    expect(
      await page.evaluate((token: string) => (window as any).inspect({ token, indicate: 0 }), view.token),
    ).toBeUndefined()
    const stale = await ask(start)
    expect(stale.referent).toBeUndefined()
    expect(
      await page.evaluate((token: string) => (window as any).inspect({ token, indicate: 0 }), stale.token),
    ).toBeUndefined()
    expect((await ask()).referent).toBe(0)
    await page.evaluate(() => (window as any).scene.dispose())
    expect((await ask()).referent).toBeUndefined()
    expect(await page.locator('[data-siren-guide]').count()).toBe(0)
  }))

it('reacquires a bounded control for a separate spoken choice and refuses stale or mismatched references', async () =>
  run(async (page) => {
    await page.evaluate(() => {
      const parent = document.querySelector('.st-center')!
      const box = document.createElement('div')
      box.className = 'st-type-filter'
      box.innerHTML =
        '<select><option value="all">All</option><option value="global">Global</option><option value="component">Component</option></select>'
      parent.prepend(box)
    })
    const pick = page.locator('select')
    const probe = (request: any) => page.evaluate((req: any) => (window as any).inspect(req), request)
    const choice = { field: 'type', value: 'component' }
    const mark = async () => {
      const inventory = await probe({ readTargets: true })
      const index = inventory.targets.findIndex((s: any) => s.name === 'type')
      const receipt = await probe({ token: inventory.token, indicate: index })
      expect(receipt.control).toEqual({ field: 'type', selected: 'all', options: ['all', 'global', 'component'] })
      expect(JSON.stringify(receipt)).not.toContain('不该')
      return { kind: 'highlight', heardAt: await page.evaluate(() => Date.now()) }
    }
    const ref = await mark()
    const inventory = await probe({ readTargets: true, reference: ref })
    expect(await probe({ token: inventory.token, requirePoint: ref, change: choice })).toBeUndefined()
    expect(
      await probe({ token: (await probe({})).token, requirePoint: ref, change: { field: 'search', value: 'bad' } }),
    ).toBeUndefined()
    await pick.evaluate((s: HTMLSelectElement) => (s.value = 'global'))
    expect(await probe({ token: (await probe({})).token, requirePoint: ref, change: choice })).toBeUndefined()
    await pick.evaluate((s: HTMLSelectElement) => (s.value = 'all'))
    const stale = await mark()
    await pick.evaluate((s: HTMLSelectElement) => s.replaceWith(s.cloneNode(true)))
    expect(await probe({ token: (await probe({})).token, requirePoint: stale, change: choice })).toBeUndefined()
    const oldMark = await mark()
    await pick.hover()
    const before = { kind: 'hover', heardAt: await page.evaluate(() => Date.now()) }
    await pick.evaluate((s: HTMLSelectElement) => {
      for (const value of ['global', 'all']) {
        s.value = value
        s.dispatchEvent(new Event('change', { bubbles: true }))
      }
    })
    expect((await probe({ readTargets: true, reference: before })).referent).toBeUndefined()
    expect((await probe({ readTargets: true, reference: oldMark })).referent).toBeUndefined()
    const valid = await mark()
    const result = await probe({ token: (await probe({})).token, requirePoint: valid, change: choice })
    const hovering=await probe({readTargets:true,reference:{kind:'hover',heardAt:await page.evaluate(()=>Date.now())}})
    expect(hovering.targets[hovering.referent].name).toBe('type')
    expect(result?.selected.type).toBe('component')
    expect(await pick.inputValue()).toBe('component')
    expect(await page.locator('.st-search input').inputValue()).toBe('不该被采集的查询')
    expect(await page.evaluate(() => document.activeElement?.id)).toBe('draft')
  }))

it('limits toolbar hints to visible first-party controls including the active category', async () =>
  run(async (page) => {
    const observation = await page.evaluate(async () => {
      const w = window as any
      const box = document.createElement('section')
      box.style.cssText = 'position:fixed;z-index:70;bottom:80px;left:40px'
      box.innerHTML =
        '<div class="st-center"><button class="st-new">New</button></div>' +
        '<div class="ig-root"><div class="ig-heading"><button class="ig-add-trigger" data-action="add">Add</button><button data-action="market">Store</button></div>' +
        '<div class="ig-tabs"><button data-tab="skills" aria-selected="true" role="tab">Skills</button></div>' +
        '<div class="ig-list"><button data-action="add" class="ig-add-trigger">Same, untrusted</button></div></div>' +
        '<div class="knowledge-workspace"><section class="knowledge-file-list"><div class="knowledge-toolbar"><button class="knowledge-filter-trigger">Filter</button></div></section></div>'
      document.body.appendChild(box)
      const read = await w.inspect({ readTargets: true })
      const names = read.targets.map((t: any) => t.name)
      const original = document.activeElement
      await w.inspect({ token: read.token, indicate: names.indexOf('integrations.add') })
      return {
        names,
        guide: document.querySelector('[data-siren-guide]')?.textContent,
        clicks: w.log.clicks,
        same: document.activeElement === original,
      }
    })
    expect(observation.names).toEqual(
      expect.arrayContaining([
        'scheduled.create',
        'integrations.add',
        'integrations.market.skills',
        'knowledge.filter',
      ]),
    )
    expect(observation.names).not.toContain('integrations.market.apps')
    expect(observation.names.filter((n: string) => n === 'integrations.add')).toHaveLength(1)
    expect(observation).toMatchObject({ guide: expect.stringContaining('添加菜单'), same: true, clicks: 0 })
  }))
