import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { beforeAll, afterAll, it, expect } from 'vitest'
import { createRequire } from 'node:module'
const { patchResearchBoardCardLoading } = createRequire(import.meta.url)(
  '../scripts/lib/research-board-card-loading.mjs'
)

let browser, setup, source, skeletonStyles, workbenchStyles
const cardCount = 15
beforeAll(async () => {
  const { chromium } = await import(
    /* @vite-ignore */ pathToFileURL(
      process.env.SHERLOCK_TEST_PLAYWRIGHT ||
        '/Users/heyafeng/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.js'
    ).href
  )
  browser = await chromium.launch({
    executablePath:
      process.env.SHERLOCK_TEST_CHROMIUM ||
      '/Users/heyafeng/Library/Caches/ms-playwright/chromium_headless_shell-1223/chrome-headless-shell-mac-arm64/chrome-headless-shell',
    headless: true
  })
  source = await readFile('node_modules/@deepseek-ai/dsh-client-ui-conversation/lib/client.js', 'utf8')
  skeletonStyles = await readFile('src/preload/figma-panels.css', 'utf8')
  workbenchStyles = await readFile('scripts/lib/research-grid-workbench.css', 'utf8')
  const output = await build({
    stdin: {
      resolveDir: resolve('.'),
      contents: `
    import * as React from 'react';import * as jsx from 'react/jsx-runtime';import * as dom from 'react-dom';import {createRoot} from 'react-dom/client';
    import {boardOpeningPreview,savedBoardHasNodes} from './src/preload/research-board-opening';
    import {installBoardUiStyles} from './src/preload/research-board-dialogs';
    window.__ModuleLoader__={load:value=>{window.boardPlugin=value}};
    window.dshDesktop={};
    window.startBoardFixture=(count,style,tabbed)=>{
      installBoardUiStyles(document);
      const noop=new Proxy(function(){},{get:()=>noop,apply:()=>noop,construct:()=>({})});
      const primitives=new Proxy({Tooltip:({children})=>children,MarkdownText:({text})=>React.createElement('p',null,text)},{get:(o,k)=>o[k]??(()=>null)});
      const api=window.boardPlugin.factory(id=>id==='react'?React:id==='react/jsx-runtime'?jsx:id==='react-dom'?dom:id==='@deepseek-ai/dsh-client-ui-primitives'?primitives:noop);
      const seed=new api.ResearchWorkspaceRegistry(localStorage);
      for(const name of ['A','B']){
        const w=seed.for(name),panels=Array.from({length:count},(_,i)=>({nodeId:name+'-'+i,title:'Synthetic '+name+' '+i,prompt:'Synthetic table',pending:true,width:330,height:240,x:(i%3)*350+165,y:Math.floor(i/3)*260+120}));
        if(!w.applyWorkbench({id:name,panels}))throw Error('fixture plan failed');
        w.setArtifacts(w.getSnapshot().artifacts.map((node,i)=>({...node,generationStatus:'completed',containerSpec:{version:1,type:'table',title:panels[i].title,columns:['Metric','Value','Change'],rows:Array.from({length:28},(_,row)=>['Revenue '+row,100+row,3+row])}})));
        if(style)w.setWorkbenchStyle(style,{scope:"board"});
        w.setWorkbenchResponsiveArrange(false);
        w.consumeWorkbenchArrange([name]);
        w.setCanvasSize({width:1141,height:676,availableWidth:1141,visibleHeight:676});
        w.setWorkbenchWidth(1141);
        w.applyWorkbenchCells(panels.map((p,i)=>({id:p.nodeId,x:(i%3)*13,y:Math.floor(i/3)*12,w:i%3===2?14:13,h:12})),true);
        if(tabbed){
          const nav=w.createBoardTabs()
          if(!w.moveToBoardTab(panels.slice(5).map(panel=>panel.nodeId),nav.containerSpec.tabs[1].id)) throw Error('fixture tab move failed');
        }
        w.persist();
      }
      const registry=new api.ResearchWorkspaceRegistry(localStorage),el=document.querySelector('#root'),root=createRoot(el),preview=boardOpeningPreview(document);
      let intent=0,selected;
      const actions={setResearchRightTab(){},setView(){}};
      const views={subscribe:()=>()=>{},version:()=>1,list:()=>[{id:'chat',label:'对话'},{id:'research',label:'看板'}]};
      const header=id=>React.createElement(api.GeometryHeader,{
        sessionId:id, useSession:select=>select({blank:false,composerPhase:'ready'}),
        useSessions:select=>select({byId:{[id]:{id,displayTitle:'季度经营研究',title:'季度经营研究',origin:'root'}}}),
        useStore:select=>select({view:'research'}),actions,renderSlot:()=>null,views,open(){},t:key=>key});

      window.openBoard=async(id,cover)=>{
        const token=++intent;
        preview.cancel();
        const occupied=cover&&savedBoardHasNodes(id,registry.sessions.get(id)?.getSnapshot(),false,window);
        const opening=occupied?preview.begin(id,selected,registry.openingStyle?.(id)):undefined;
        if(opening){await opening.painted;await window.layoutGate;if(token!==intent){opening.stop();return}}
        selected=id;preview.selectionChanged(id);
        root.render(React.createElement(React.Fragment,null,header(id),React.createElement(api.ResearchCanvas,{sessionId:id,t:s=>s,researchWorkspaces:registry,actions})));
        opening?.opened();
      };
      window.fixtureWorkspace=id=>registry.for(id);
      window.addLiveNode=id=>registry.for(id).applyWorkbench({id:'new',panels:[{nodeId:'live',title:'New item',prompt:'New prompt',pending:true,width:220,height:140,x:90,y:90}]});
      window.sampleBoard=()=>({session:document.querySelector('[data-research-canvas]')?.dataset.researchPreviewSession,
        cover:document.elementFromPoint(180,135)?.closest('[data-research-opening-session]')?.dataset.researchOpeningSession,
        skeletons:[...document.querySelectorAll('[data-research-card-placeholder]')].map(e=>e.dataset.researchCardPlaceholder),
        cards:[...document.querySelectorAll('[data-research-node-id]')].map(e=>e.dataset.researchNodeId)});
    }`
    },
    bundle: true,
    write: false,
    platform: 'browser',
    define: { 'process.env.NODE_ENV': '"production"' }
  })
  setup = output.outputFiles[0].text
}, 30000)
afterAll(() => browser?.close())
async function fixture(baseline = false, width = 1100, style, tabbed = false) {
  const context = await browser.newContext({ viewport: { width: width + 80, height: 800 } }),
    page = await context.newPage(),
    errors = []
  page.on('pageerror', (error) => {
    errors.push(error.message)
    if (process.env.SHERLOCK_BOARD_OPEN_METRICS) console.error(error.stack)
  })
  await page.route('https://board.test/**', (r) =>
    r.fulfill({
      contentType: 'text/html',
      body:
        '<html><body style="margin:0"><main class="pI_x6G_centerCol" style="position:relative;margin:14px 0 0 32px;width:' +
        width +
        'px;height:720px"><div id="root" class="wSkVaW_root" data-odyssey-page="research" style="height:100%;position:relative"></div></main></body></html>'
    })
  )
  await page.goto('https://board.test/')
  await page.addStyleTag({ content: skeletonStyles })
  if (tabbed) await page.addStyleTag({ content: workbenchStyles })
  await page.addScriptTag({ content: setup })
  const candidate = patchResearchBoardCardLoading(source).replace(
    'exports.ResearchCanvas = ResearchCanvas;',
    'exports.GeometryHeader=ConversationSessionHeader;exports.ResearchCanvas = ResearchCanvas;'
  )
  await page.addScriptTag({
    content: baseline ? patchResearchBoardCardLoading(candidate, true) : candidate
  })
  await page.evaluate(({ count, style, tabbed }) => window.startBoardFixture(count, style, tabbed), {
    count: cardCount,
    style,
    tabbed
  })
  return { page, errors, close: () => context.close() }
}
async function frames(page, id, cover = true) {
  return page.evaluate(
    async ({ id, cover, cardCount }) => {
      const start = performance.now(),
        frames = []
      void window.openBoard(id, cover)
      for (let i = 0; i < 150; i++) {
        await new Promise((r) => requestAnimationFrame(r))
        const sample = window.sampleBoard()
        frames.push({ ...sample, t: performance.now() - start })
        if (
          sample.session === id &&
          sample.cards.length >= cardCount &&
          !sample.skeletons.length &&
          !sample.cover
        )
          return frames
      }
      throw Error('Incomplete board: ' + JSON.stringify(frames.at(-1)))
    },
    { id, cover, cardCount }
  )
}
it('paints the target before mounting saved native tables and completes cold and warm switches', async () => {
  const f = await fixture()
  try {
    for (const id of ['A', 'B', 'A']) {
      const seen = await frames(f.page, id)
      expect(seen.some((s) => s.cover === id)).toBe(true)
      expect(seen.some((s) => s.session === id && s.skeletons.length > 0)).toBe(true)
      expect(seen.some((s) => s.session === id && s.cards.length > 0 && s.skeletons.length > 0)).toBe(true)
      expect(new Set(seen.at(-1).cards).size).toBe(cardCount)
      expect(
        seen
          .filter((s) => s.session === id && !s.cover)
          .flatMap((s) => s.cards)
          .every((v) => v.startsWith(id + '-'))
      ).toBe(true)
      if (process.env.SHERLOCK_BOARD_OPEN_METRICS)
        console.log(
          'BOARD_TIMING ' +
            JSON.stringify({
              id,
              firstFeedback: seen.find((s) => s.cover || s.skeletons.length).t,
              nextFrame: seen[1]?.t,
              firstCard: seen.find((s) => s.session === id && s.cards.length)?.t,
              complete: seen.at(-1).t
            })
        )
    }
    expect(f.errors).toEqual([])
  } finally {
    await f.close()
  }
}, 20000)
it('discards an older navigation, keeps empty boards empty and mounts newly created cards immediately', async () => {
  const f = await fixture()
  try {
    await f.page.evaluate(() => {
      void window.openBoard('A', true)
    })
    await f.page.waitForFunction(() => window.sampleBoard().skeletons.length > 0)
    await f.page.evaluate(() => {
      void window.openBoard('B', true)
    })
    await f.page.waitForFunction(
      () => window.sampleBoard().session === 'B' && window.sampleBoard().skeletons.length > 0
    )
    await f.page.evaluate(() => {
      void window.openBoard('A', true)
      void window.openBoard('empty', true)
    })
    await f.page.waitForFunction(() => window.sampleBoard().session === 'empty')
    expect(await f.page.evaluate(() => window.sampleBoard())).toMatchObject({
      session: 'empty',
      cards: [],
      skeletons: []
    })
    await f.page.evaluate(() => window.addLiveNode('empty'))
    await f.page.waitForFunction(() => window.sampleBoard().cards.includes('live'))
    expect(
      await f.page.locator('[data-research-card-placeholder],[data-research-opening-session]').count()
    ).toBe(0)
    expect(f.errors).toEqual([])
  } finally {
    await f.close()
  }
}, 15000)
it('only paints opaque placeholders from the active board tab, even when switching before cards mount', async () => {
  const f = await fixture(false, 832, 'dark', true)
  try {
    await f.page.evaluate(() => {
      window.requestAnimationFrame = () => 1
      void window.openBoard('A', false)
    })
    const sample = () => f.page.evaluate(() => window.sampleBoard())
    await f.page.locator('[data-research-card-placeholder="A-0"]').waitFor()
    expect((await sample()).skeletons).toEqual(['A-0', 'A-1', 'A-2', 'A-3', 'A-4'])
    const opacity = await f.page.locator('[data-research-card-placeholder="A-0"]').evaluate(el => {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 1
      const paint = canvas.getContext('2d')
      paint.fillStyle = getComputedStyle(el).backgroundColor
      paint.fillRect(0, 0, 1, 1)
      return paint.getImageData(0, 0, 1, 1).data[3]
    })
    expect(opacity).toBe(255)
    await f.page.locator('[data-board-tab]').nth(1).evaluate(el => el.click())
    await f.page.locator('[data-research-card-placeholder="A-5"]').waitFor()
    expect((await sample()).skeletons).toEqual(Array.from({ length: 10 }, (_, i) => 'A-' + (i + 5)))
    expect(f.errors).toEqual([])
  } finally {
    await f.close()
  }
}, 15000)

it('loads a newly generated HTML card on its first tab visit and keeps its frame on return', async () => {
  const f = await fixture(false, 1100, 'dark', true)
  try {
    const { page } = f
    await page.evaluate(() => window.openBoard('C', false))
    await page.waitForFunction(() => window.sampleBoard().session === 'C')
    const id = await page.evaluate(() => {
      const w = window.fixtureWorkspace('C')
      const nav = w.createBoardTabs()
      const item = w.createContainerDraft()
      if (!w.moveToBoardTab([item.id], nav.containerSpec.tabs[1].id)) throw Error('tab move failed')
      w.setArtifacts(w.getSnapshot().artifacts.map(n => n.id !== item.id ? n : {
        ...n, generationStatus: 'completed',
        containerSpec: { version: 1, type: 'html', title: 'Quarterly result', html: '<main>Q1</main>' }
      }))
      return item.id
    })
    const frame = page.locator(`[data-research-node-id="${id}"] iframe[data-research-html-artifact]`)
    await page.locator(`[data-research-node-id="${id}"][data-board-tab-hidden]`).waitFor({ state: 'attached', timeout: 3000 })
    expect(await frame.count()).toBe(0)
    const tabs = page.locator('[data-board-tab]')
    await tabs.nth(1).evaluate(el => el.click())
    await frame.waitFor({ state: 'visible', timeout: 4000 })
    const first = await frame.elementHandle()
    await tabs.nth(0).evaluate(el => el.click())
    await frame.waitFor({ state: 'hidden', timeout: 4000 })
    expect(await first.evaluate(el => el.isConnected)).toBe(true)
    await tabs.nth(1).evaluate(el => el.click())
    await frame.waitFor({ state: 'visible', timeout: 4000 })
    expect(await frame.evaluate((el, old) => el === old, first)).toBe(true)
    expect(f.errors).toEqual([])
  } finally {
    await f.close()
  }
}, 15000)

it.runIf(process.env.SHERLOCK_BOARD_OPEN_METRICS)(
  'measures the native baseline on the same synthetic tables',
  async () => {
    const f = await fixture(true)
    try {
      for (const id of ['A', 'B', 'A']) {
        const seen = await frames(f.page, id, false)
        const first = seen.find((s) => s.session === id && s.cards.length)
        console.log(
          'BOARD_BASELINE ' + JSON.stringify({ id, firstFeedback: first.t, complete: seen.at(-1).t })
        )
      }
    } finally {
      await f.close()
    }
  },
  20000
)
it('compares fifteen native cards and their placeholders at three canvas widths', async () => {
  for (const [width, style] of [
    [1152],
    [832],
    [416],
    [832, 'dark'],
    [832, 'enterprise'],
    [832, 'openterminal']
  ]) {
    const f = await fixture(false, width, style)
    try {
      await f.page.evaluate(() => {
        window.layoutGate = new Promise((resolve) => {
          window.resumeOpening = resolve
        })
        void window.openBoard('A', true)
      })
      const evidence = process.env.SHERLOCK_BOARD_LAYOUT_EVIDENCE
      const capture = async (stage) => {
        const sample = await f.page.evaluate(() => {
          const rect = (el) => {
            if (!el) return null
            const r = el.getBoundingClientRect(),
              style = getComputedStyle(el)
            return {
              x: r.x,
              y: r.y,
              w: r.width,
              h: r.height,
              radius: style.borderTopLeftRadius,
              bg: style.backgroundColor
            }
          }
          const cards = (selector) =>
            Array.from(document.querySelectorAll(selector), (el) => ({
              id: el.dataset.researchCardPlaceholder ?? el.dataset.researchNodeId,
              box: rect(el),
              children: el.childElementCount,
              gradient: getComputedStyle(el).backgroundImage
            }))
          return {
            cover: rect(document.querySelector('[data-research-opening-session]')),
            hintHeader: rect(document.querySelector('.srb-opening-heading')),
            hintCanvas: rect(document.querySelector('.srb-opening-canvas')),
            heading: rect(document.querySelector('[data-srb-session-header]')),
            root: rect(document.querySelector('[data-research-canvas]')),
            content: rect(document.querySelector('[data-research-content-layer]')),
            placeholders: cards('[data-research-card-placeholder]'),
            cards: cards('[data-research-node-id]')
          }
        })
        if (evidence) {
          await writeFile(
            resolve(evidence, [width, style, stage].filter(Boolean).join('-') + '.json'),
            JSON.stringify(sample, null, 2)
          )
          await f.page.screenshot({
            path: resolve(evidence, [width, style, stage].filter(Boolean).join('-') + '.png')
          })
        }
        return sample
      }
      const opening = await capture('opening')
      // Stop only the rendering frames after the true opening overlay has painted.
      // React can commit the whole placeholder grid; advance the native queue
      // explicitly so screenshots never race its three-card batches.
      await f.page.evaluate(async () => {
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
        const frames = new Map()
        let id = 0
        window.requestAnimationFrame = (callback) => {
          frames.set(++id, callback)
          return id
        }
        window.cancelAnimationFrame = (id) => frames.delete(id)
        window.advance = () => {
          const next = [...frames.values()]
          frames.clear()
          for (const callback of next) callback(performance.now())
        }
        window.resumeOpening()
      })
      await f.page.locator('[data-research-card-placeholder]').first().waitFor({ state: 'attached' })
      const during = await capture('cards')
      for (let i = 0; i < 30 && (await f.page.locator('[data-research-card-placeholder]').count()); i++) {
        await f.page.evaluate(() => window.advance())
      }
      await f.page.waitForFunction(
        () => document.querySelectorAll('[data-research-node-id]').length === 15,
        {},
        { polling: 20 }
      )
      const done = await capture('ready')
      expect(during.placeholders.length).toBe(15)
      expect(done.cards.length).toBe(15)
      expect(during.content.x + 12).toBeCloseTo(during.placeholders[0].box.x, 1)
      expect(during.content.y + 12).toBeCloseTo(during.placeholders[0].box.y, 1)
      expect(opening.hintHeader.h).toBe(done.heading.h)
      expect(opening.hintCanvas.y).toBe(done.root.y)
      expect(opening.hintCanvas.w).toBe(done.root.w)
      expect(opening.hintCanvas.bg).toBe(done.root.bg)
      for (const placeholder of during.placeholders) {
        const card = done.cards.find((value) => value.id === placeholder.id)
        for (const key of ['x', 'y', 'w', 'h']) {
          expect(Math.abs(placeholder.box[key] - card.box[key])).toBeLessThan(0.1)
        }
        expect(placeholder.children).toBe(0)
        expect(parseFloat(placeholder.box.radius)).toBeGreaterThan(0)
        expect(placeholder.gradient).toContain('radial-gradient')
        expect(placeholder.box.x).toBeGreaterThanOrEqual(done.content.x)
        expect(placeholder.box.x + placeholder.box.w).toBeLessThanOrEqual(done.content.x + done.content.w)
      }
      expect(f.errors).toEqual([])
    } finally {
      await f.close()
    }
  }
}, 60000)
