import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { beforeAll, afterAll, it, expect } from 'vitest'
import { createRequire } from 'node:module'
const { patchResearchBoardCardLoading } = createRequire(import.meta.url)(
  '../scripts/lib/research-board-card-loading.mjs'
)

let browser, setup, source
const cardCount = 9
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
  const output = await build({
    stdin: {
      resolveDir: resolve('.'),
      contents: `
    import * as React from 'react';import * as jsx from 'react/jsx-runtime';import * as dom from 'react-dom';import {createRoot} from 'react-dom/client';
    import {boardOpeningPreview,savedBoardHasNodes} from './src/preload/research-board-opening';
    import {installBoardUiStyles} from './src/preload/research-board-dialogs';
    window.__ModuleLoader__={load:value=>{window.boardPlugin=value}};
    window.dshDesktop={};
    window.startBoardFixture=(count)=>{
      installBoardUiStyles(document);
      const noop=new Proxy(function(){},{get:()=>noop,apply:()=>noop,construct:()=>({})});
      const primitives=new Proxy({Tooltip:({children})=>children,MarkdownText:({text})=>React.createElement('p',null,text)},{get:(o,k)=>o[k]??(()=>null)});
      const api=window.boardPlugin.factory(id=>id==='react'?React:id==='react/jsx-runtime'?jsx:id==='react-dom'?dom:id==='@deepseek-ai/dsh-client-ui-primitives'?primitives:noop);
      const seed=new api.ResearchWorkspaceRegistry(localStorage);
      for(const name of ['A','B']){
        const w=seed.for(name),panels=Array.from({length:count},(_,i)=>({nodeId:name+'-'+i,title:'Synthetic '+name+' '+i,prompt:'Synthetic table',pending:true,width:330,height:240,x:(i%3)*350+165,y:Math.floor(i/3)*260+120}));
        if(!w.applyWorkbench({id:name,panels}))throw Error('fixture plan failed');
        w.setArtifacts(w.getSnapshot().artifacts.map((node,i)=>({...node,generationStatus:'completed',containerSpec:{version:1,type:'table',title:panels[i].title,columns:['Metric','Value','Change'],rows:Array.from({length:28},(_,row)=>['Revenue '+row,100+row,3+row])}})));
        w.persist();
      }
      const registry=new api.ResearchWorkspaceRegistry(localStorage),el=document.querySelector('#root'),root=createRoot(el),preview=boardOpeningPreview(document);
      let intent=0,selected;
      const actions={setResearchRightTab(){}};
      window.openBoard=async(id,cover)=>{
        const token=++intent;
        preview.cancel();
        const occupied=cover&&savedBoardHasNodes(id,registry.sessions.get(id)?.getSnapshot(),false,window);
        const opening=occupied?preview.begin(id,selected):undefined;
        if(opening){await opening.painted;if(token!==intent){opening.stop();return}}
        selected=id;preview.selectionChanged(id);
        root.render(React.createElement(api.ResearchCanvas,{sessionId:id,t:s=>s,researchWorkspaces:registry,actions}));
        opening?.opened();
      };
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
async function fixture(baseline = false) {
  const context = await browser.newContext(),
    page = await context.newPage(),
    errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.route('https://board.test/**', (r) =>
    r.fulfill({
      contentType: 'text/html',
      body: '<html><body style="margin:0"><main class="pI_x6G_centerCol" style="width:1100px;height:720px"><div id="root" style="height:100%;position:relative"></div></main></body></html>'
    })
  )
  await page.goto('https://board.test/')
  await page.addScriptTag({ content: setup })
  const candidate = patchResearchBoardCardLoading(source)
  await page.addScriptTag({
    content: baseline ? patchResearchBoardCardLoading(candidate, true) : candidate
  })
  await page.evaluate((n) => window.startBoardFixture(n), cardCount)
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
      expect(seen.some((s) => s.session === id && s.cards.length > 0 && s.skeletons.length > 0)).toBe(
        true
      )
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
