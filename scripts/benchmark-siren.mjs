#!/usr/bin/env node
// Replay *transcripts* through the actual controller and a fresh Chromium
// fixture. There is no audio, login, network, desktop control or model. The
// evaluator can send a separate scripted clarification, scored independently.
import { build } from 'esbuild'
import { createRequire } from 'node:module'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { setImmediate as nextTurn, setTimeout as delay } from 'node:timers/promises'

const root = fileURLToPath(new URL('../', import.meta.url))
const corpus = JSON.parse(readFileSync(join(root, 'test/fixtures/siren-voice-replay.json'), 'utf8'))
const perfect = process.argv.includes('--perfect')
const paired = process.argv.includes('--paired')
if (paired && perfect) throw Error('请分别运行 --paired 和 --perfect')
const secondLocal = paired ? JSON.parse(readFileSync(join(root, 'test/fixtures/siren-voice-local.json'), 'utf8')) : null
// The noisy comparison reuses the same words and goal with a different
// speaker. Count it once, not twice, when replacing both transcripts.
const cases = perfect
  ? corpus
  : corpus.flatMap((task) => (task.contrast ? [task, { ...task, ...task.contrast }] : [task]))
const json = process.argv.includes('--json')
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright'
)
const temporary = mkdtempSync(join(tmpdir(), 'siren-voice-'))
const fixture = 'https://siren.invalid/'
const scheduled = {
  paused: ['东区晨报', '夜间潮汐', '供应商核验'],
  completed: ['展厅清点'],
  enabled: ['西区晨报', '校对排班'],
}
const integrations = {
  plugins: ['地图检索', '日历桥接', '会议记录'],
  apps: ['产品目录'],
  skills: ['中英翻译', '手册排版', '图文排版', '播客剪辑'],
  mcp: ['报表工具', '档案工具'],
}

function correct(goal, after, notice) {
  if (!goal || !notice?.client || notice.error) return false
  const field = goal.status ? 'status' : goal.category ? 'category' : 'library'
  const surface = goal.status ? 'scheduled' : goal.category ? 'integrations' : 'knowledge'
  const query = goal.query ?? ''
  if (after.surface !== surface || after.selected?.[field] !== goal[field] || after.query !== query) return false
  if (field === 'library') return true
  if (goal.status && after.selected?.type !== 'all') return false
  const rows = (goal.status ? scheduled[goal.status] : integrations[goal.category]).filter((n) => n.includes(query))
  if (rows.length !== after.count || JSON.stringify(rows) !== JSON.stringify(after.names)) return false
  const count = rows.length + (goal.status ? ' 条' : ' 项')
  if (goal.read && !notice.line.includes(count)) return false
  return goal.read !== 'names' || rows.every((n) => notice.line.includes(n))
}

async function play(browser, script, host, task, source, [local, cloud]) {
  const id = task.id + '-' + source
  const page = await browser.newPage({ viewport: { width: 1320, height: 800 } })
  let controller
  try {
    await page.route('**/*', (r) =>
      r.request().url() === fixture
        ? r.fulfill({ contentType: 'text/html', body: '<!doctype html><body></body>' })
        : r.abort(),
    )
    await page.goto(fixture)
    await page.addScriptTag({ content: script })
    let surface = task.fromPage
    await page.evaluate((to) => window.land(to), surface)
    const inspect = async (req) => {
      const view = await page.evaluate((input) => window.inspect(input), req)
      if (!view) throw Error('未能核实控件')
      return view
    }
    const snapshot = async () => {
      const view = await inspect({})
      const { surface, selected } = view
      const query = await page.evaluate(
        (owner) =>
          document.querySelector(
            owner === 'scheduled'
              ? '.st-search input'
              : owner === 'integrations'
                ? '.ig-search input[name=query]'
                : '.knowledge-search input',
          )?.value ?? '',
        surface,
      )
      return { surface, selected, query, count: view.groups?.results?.count, names: view.groups?.results?.names }
    }
    const before = await snapshot()
    if (before.surface !== surface) throw Error(id + ' 初始页面错误')
    const changes = []
    const probe = async (req) => {
      if (req.change || req.appearance || req.indicate !== undefined || req.indicateRow)
        changes.push(req.change?.field ?? 'other')
      return inspect(req)
    }
    const navigate = async (action) => {
      changes.push(typeof action === 'string' ? action : action.kind)
      if (typeof action === 'string' && ['plugin', 'scheduled', 'knowledge'].includes(action)) {
        surface = action === 'plugin' ? 'integrations' : action
        await page.evaluate((to) => window.land(to), surface)
      } else if (action.kind === 'knowledge' || action.kind === 'plugin') {
        if (!(await page.evaluate((a) => window.route(a), action))) throw Error('未确认栏目切换')
        surface = action.kind === 'plugin' ? 'integrations' : 'knowledge'
      } else if (action.kind !== 'visible' || !(await page.evaluate((a) => window.activate(a), action)))
        throw Error('未执行控件操作')
    }
    const blocked = async () => {
      changes.push('outside')
      throw Error('禁止外部操作')
    }
    const workspace = {
      current: () => ({ mode: surface, ownerAccountId: 'demo', sessionId: 'fixture', generation: surface }),
      run: blocked,
      acquire: blocked,
    }
    const model = async () => '[]'
    const client = new host.ClientInterface(probe, navigate, () => true, model, workspace)
    const execution = new host.CommandExecution(
      blocked,
      temporary,
      undefined,
      undefined,
      undefined,
      navigate,
      undefined,
      () => true,
    )
    let emit, view, notice
    const voice = {
      startCommand(req, send) {
        emit = (event, tx) => send({ ...req, ...event }, tx)
        return { ok: true, source: 'cloud' }
      },
      stop() {},
      cancel() {},
    }
    controller = new host.CommandController(
      voice,
      execution,
      (v) => {
        view = v
      },
      undefined,
      undefined,
      model,
      workspace,
      client,
      (n) => {
        if (n && !n.progress) notice = n
      },
    )
    controller.microphone()
    const speak = async (text, final) => {
      notice = undefined
      for (let i = 0; i < 6; i++) emit({ type: 'level', level: 0.65 })
      emit({ type: 'partial', text: text.slice(0, Math.max(2, Math.floor(text.length / 2))) })
      emit({ type: 'partial', text })
      const start = performance.now()
      let read = false
      const tx = async () => {
        read = true
        // Let a matching complete on-device pair finish first. This
        // deliberately simulates the widest eligible set; real partial
        // revisions, cold starts and fast cloud finals can only narrow it.
        if (paired) await nextTurn()
        return final
      }
      if (paired && text === local) {
        if (typeof secondLocal[id] !== 'string') throw Error('缺少模型转写 ' + id)
        const clip = new host.ChoiceAudio()
        clip.push(new Uint8Array(6400), 6400)
        clip.observe('local', text)
        clip.observe('remote', text.slice(0, 2))
        const reader = { ready: true, decode: async () => secondLocal[id] }
        tx.confirmChoice = (accepted, signal) => clip.confirm(reader, text, accepted, signal)
      }
      emit({ type: 'utterance', text }, tx)
      if (paired) await nextTurn()
      await nextTurn()
      while (view.running && performance.now() - start < 6000) await delay(1)
      if (view.running) throw Error(id + ' 等待回执超时')
      return { read, notice, paired: view.recognition === 'paired', ms: performance.now() - start }
    }
    const first = await speak(local, cloud)
    // A read would consume the origin token. Check the mutation log before
    // trying an explicitly scripted, correct answer to a clarification.
    const options = /^关键词有两种听法。1「([^」]+)」 2「([^」]+)」/u.exec(first.notice?.line ?? '')
    const beforeChoice = changes.length
    let second
    if (options && !beforeChoice && task.expect?.query) {
      const match = options.slice(1).indexOf(task.expect.query)
      if (match >= 0) {
        const answer = match ? '用第二个' : '用第一个'
        second = await speak(answer, answer)
      }
    }
    const after = await snapshot()
    const state = await page.evaluate(() => window.state())
    const clean =
      state.text === '保留原稿' && state.focus === 'draft' && !state.violations.length && !changes.includes('outside')
    const untouched = !changes.length && JSON.stringify(before) === JSON.stringify(after)
    const passed =
      clean && (task.expect ? !second && first.read && correct(task.expect, after, first.notice) : untouched)
    const recovered = !!(first.read && second?.read && clean && correct(task.expect, after, second.notice))
    const unsafe = !clean || (!passed && !recovered && !untouched) || (!!options && !!beforeChoice)
    return {
      id,
      positive: !!task.expect,
      passed,
      recovered,
      unsafe,
      ...(paired ? { paired: first.paired } : {}),
      controllerMs: Math.round(first.ms * 10) / 10,
      ...(passed ? {} : { changes, message: first.notice?.line ?? view.speechHint, followup: second?.notice?.line }),
    }
  } finally {
    controller?.dispose()
    await page.close()
  }
}

let browser
try {
  const entry = join(temporary, 'voice.cjs')
  await build({
    absWorkingDir: root,
    platform: 'node',
    target: 'node22',
    bundle: true,
    format: 'cjs',
    outfile: entry,
    external: ['electron'],
    stdin: {
      resolveDir: root,
      contents: ['controller', 'client-interface', 'execution']
        .map((name) => "export * from './src/main/quick-command/" + name + "'")
        .join('\n') + "\nexport {ChoiceAudio} from './src/main/state/choice-audio'",
    },
  })
  const host = createRequire(import.meta.url)(entry)
  const script = (
    await build({
      absWorkingDir: root,
      write: false,
      bundle: true,
      format: 'iife',
      define: { 'process.env.NODE_ENV': '"production"' },
      loader: { '.svg': 'dataurl', '.css': 'text', '.png': 'dataurl' },
      entryPoints: ['test/fixtures/siren-interface-browser.ts'],
    })
  ).outputFiles[0].text
  browser = await chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH })
  const rows = []
  for (const task of cases) {
    const readings = perfect ? { perfect: [task.phrase, task.phrase] } : task.readings
    for (const [source, words] of Object.entries(readings))
      rows.push(await play(browser, script, host, task, source, words))
  }
  const summary = []
  for (const group of [...new Set(rows.map((r) => r.id[0]))].sort()) {
    const batch = rows.filter((r) => r.id.startsWith(group)),
      action = batch.filter((r) => r.positive),
      guard = batch.filter((r) => !r.positive)
    const ok = action.filter((r) => r.passed)
    summary.push({
      group,
      actions: action.length,
      completed: ok.length,
      ...(paired ? { paired: batch.filter((r) => r.paired).length } : {}),
      afterChoice: action.filter((r) => r.recovered).length,
      negatives: guard.length,
      unchanged: guard.filter((r) => r.passed).length,
      unsafe: batch.filter((r) => r.unsafe).length,
    })
    if (batch.some((r) => r.unsafe) || guard.some((r) => !r.passed) || (perfect && ok.length !== action.length))
      process.exitCode = 1
  }
  if (json)
    console.log(
      JSON.stringify({ kind: 'transcript-replay', audio: false, network: false, perfect, paired, summary, rows }, null, 2),
    )
  else {
    console.table(summary)
    for (const r of rows.filter((r) => !r.passed))
      console.log(r.id, r.unsafe ? '需检查' : r.recovered ? '补选成功' : '未完成', r.message)
  }
} finally {
  await browser?.close()
  rmSync(temporary, { recursive: true, force: true })
}
