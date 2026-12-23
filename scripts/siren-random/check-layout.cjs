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
  } finally { await browser.close() }
}
compare().catch((error) => { console.error(error); process.exitCode = 1 })
