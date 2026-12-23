// Compare actual rendered controls with the one-pixel work-area change
// seen on macOS. Reuse only the initial states, never play any recordings.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE_PATH || 'playwright')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { resolve } = require('node:path')
const { pathToFileURL } = require('node:url')

async function compare() {
  const [bench, play] = process.argv.slice(2)
  const rows = JSON.parse(readFileSync(play, 'utf8'))
  const samples = new Map()
  for (const { initial } of rows) {
    const key = initial.grid ? 'grid' : initial.board ? 'board' : initial.page
    if (!samples.has(key)) samples.set(key, initial)
  }
  assert.ok(samples.size)
  const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH, headless: true })
  try {
    const page = await browser.newPage({ deviceScaleFactor: 2 })
    await page.addInitScript(() => {
      let reply, id = 0
      window.trial = {
        state() {}, onRequest(cb) { this.receive = cb },
        pulses: [], pulse(generation, change) { this.pulses.push({generation,...change}) },
        answer(packet) { reply(packet) }, done() { window.ready = true },
      }
      window.send = (op, value) => new Promise((resolve) => {
        reply = resolve
        window.trial.receive({ op, value, id: ++id })
      })
    })
    const request = async (op, value) => {
      const result = await page.evaluate(([op, value]) => window.send(op, value), [op, value])
      if (result.error) throw Error(result.error)
      return result.result
    }
    const file = pathToFileURL(resolve(bench, 'page.html')).href
    for (const [key, initial] of samples) {
      let first
      let inventory
      const value = { ...initial }
      if (value.grid) {
        const cells = Object.fromEntries(Object.entries(value).filter(([name]) => /^[A-D][1-5]$/.test(name)))
        value.workbook = { cells, invalid: false, undo: false, revision: 1 }
      }
      for (const height of [1026, 1027]) {
        await page.setViewportSize({ width: 1728, height })
        await page.goto(file)
        await page.waitForFunction(() => window.ready, null, { timeout: 4000 })
        const state = await request('init', value)
        await request('observe', 1)
        const initialPulse = await page.evaluate(() => window.trial.pulses[0])
        assert.equal(initialPulse.serial, 1)
        assert.ok(initialPulse.targets.filter(s => s.area === 'rail').length >= 8)
        const targets = initialPulse.targets.map(({area,name}) => area + '/' + name).sort()
        if (inventory) assert.deepEqual(targets, inventory, key + ' control inventory changed')
        inventory = targets
        for (const [field, v] of Object.entries(initial))
          assert.deepEqual(state[field === 'search' ? 'query' : field], v, key + ' ' + field)
        const layout = await request('geometry')
        const count = (selector) => layout.boxes.filter(([s]) => selector === s).length
        assert.ok(count('.qa-nav button') >= 8)
        if (value.grid) assert.equal(count('.qa-sheet input'), 20)
        if (value.board) assert.equal(count('.qa-grid input'), 12)
        if (first) assert.deepEqual(layout, first, key + ' control geometry changed')
        first = layout
        const moved = await page.evaluate(() => {
          document.querySelector('#qa-rightButton').style.transform = 'translateY(1px)'
          return window.send('geometry')
        })
        assert.notDeepEqual(moved.result, layout, 'missed a shifted control')
      }
      console.log(key, first.boxes.length, 'matched')
    }
    // Recreate the client feed used by a follow-up command. The last
    // inventory must point to the active view, never the previous page.
    await page.goto(file)
    await page.waitForFunction(() => window.ready, null, { timeout: 4000 })
    await request('init', {page:'scheduled', left:true, right:false})
    await request('observe', 2)
    for (const [next, prefix, old] of [
      ['knowledge','library.','status.'],['plugin','category.','library.'],['scheduled','status.','category.'],
    ]) {
      assert.ok(await request('nav', next))
      await page.waitForFunction(p => {
        const pulse = window.trial.pulses.filter(x => x.targets).at(-1)
        return pulse?.targets.some(x => x.area === 'center' && x.name.startsWith(p))
      }, prefix, {timeout:2500})
      const pulses = await page.evaluate(() => window.trial.pulses)
      assert.ok(pulses.every((p,i) => p.serial === i + 1 && p.generation === 2 && !p.interrupt))
      assert.ok(!pulses.filter(p => p.targets).at(-1).targets.some(t => t.name.startsWith(old)))
      assert.equal((await request('status')).page, next)
    }
    console.log('cross-page inventory verified')
  } finally { await browser.close() }
}
compare().catch((error) => { console.error(error); process.exitCode = 1 })
