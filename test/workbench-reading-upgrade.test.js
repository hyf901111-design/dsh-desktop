import { webcrypto } from 'node:crypto'
import { createRequire } from 'node:module'
import { expect, it } from 'vitest'
import { restoredWorkbenchTable } from '../scripts/lib/board-tabs-workspace.mjs'

// Load the exact renderer used by the task runtime, including its serialized functions.
const require = createRequire(import.meta.url)
const { ResearchTaskRuntime } = require('../packages/dsh-research-task-runtime/index.js')
const { archivedTableReadings } = require('../packages/dsh-research-task-runtime/workbench.js')
const { acceptArtifactOutput } = require('../packages/dsh-research-task-runtime/artifact-output.js')
const { composeOutput } = require('../packages/dsh-research-task-runtime/workbench-composition.js')
const reading = { rows: ['lead | gap', 'rank: name value bar'], first: 'composed' }
const title = '每日完成量'
const plan = { id:'board', parentSessionId:'session', panels:[{ nodeId:'card', taskId:'task' }] }

function chart(value) {
  return JSON.parse(acceptArtifactOutput(JSON.stringify({
    version:1,type:'chart',variant:'horizontal',title,body:'统计范围为两天的工单。',
    labels:['周一','周二'],unit:'单',series:[{name:'完成量',values:[6,value]}]
  })))
}

function oldChart(value) {
  const spec = chart(value)
  return { ...spec, html:'<!-- previous renderer -->' + spec.html }
}

function saved(spec) {
  const hostContext = {
    reading, sourceRequirement:title,
    sourcePolicy:{ pluginRequired:false, pluginProhibited:false, preferenceRequest:title },
    workbenchRequest:{ originalRequest:title,dataMode:'source' }
  }
  return { version:1, tasks:[{
    taskId:'task',canvasNodeId:'card',parentSessionId:'session',kind:'container',prompt:title,
    hostContext,state:'completed',createdAt:1,completedAt:2,finalOutput:JSON.stringify(spec)
  }] }
}

async function reopen(state) {
  let next = state
  const runtime = new ResearchTaskRuntime({
    storage:{ load:() => state, save:value => { next = structuredClone(value) } },
    adapter:{ start(){ throw Error('Reopening a board must not run a model') } }
  })
  try {
    await runtime.restore()
    const receipt = archivedTableReadings(plan, runtime.tasks)
    await runtime.persist()
    return { receipt, next }
  } finally { await runtime.dispose() }
}

const repair = (receipt, containerSpec) => restoredWorkbenchTable({
  kind:'generated-container', generationStatus:'completed', generationTaskId:'task', workbenchId:'board',
  id:'card',title,containerSpec
}, receipt, webcrypto.subtle)

it('repairs the original narrated chart after a renderer upgrade and a second restart, preserving user edits',async () => {
  const old = oldChart(7), current = chart(7)
  let state = saved(old)
  for (let pass = 0; pass < 2; pass++) {
    const { receipt, next } = await reopen(state)
    expect(next.tasks[0].finalOutput).not.toContain('previous renderer')
    expect(JSON.stringify(receipt)).not.toContain('sherlock-template-data')
    expect(receipt.readings).toHaveLength(1)
    const fixed = await repair(receipt, old)
    expect(fixed).toBeDefined()
    expect(fixed).toEqual(JSON.parse(composeOutput(JSON.stringify(old),reading)))
    expect(await repair(receipt, current)).toEqual(JSON.parse(composeOutput(JSON.stringify(current),reading)))
    expect(await repair(receipt, fixed)).toBeUndefined()
    expect(await repair(receipt, {...old,html:old.html+'\n'})).toBeUndefined()
    expect(await repair(receipt, oldChart(8))).toBeUndefined()
    state = next
  }
})

it('discards the old chart receipt when the saved task acquires new data',async () => {
  const old = oldChart(7)
  const { next } = await reopen(saved(old))
  next.tasks[0].finalOutput = JSON.stringify(chart(8))
  const { receipt } = await reopen(next)
  expect(await repair(receipt, old)).toBeUndefined()
  expect(await repair(receipt, chart(8))).toBeDefined()
})

it('does not persist an extra digest for an unchanged renderer or an already composed view',async () => {
  for (const spec of [chart(7), JSON.parse(composeOutput(JSON.stringify(oldChart(7)),reading))]) {
    const { receipt, next } = await reopen(saved(spec))
    expect(next.tasks[0]).not.toHaveProperty('legacyReadingReceipt')
    expect(receipt.readings[0]).not.toHaveProperty('legacySha256')
    expect(await repair(receipt, oldChart(7))).toBeUndefined()
  }
})
