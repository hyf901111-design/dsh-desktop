import { expect,it } from 'vitest'
import { nextReferenceCheck } from '../packages/dsh-research-task-runtime/workbench-reference-clock.js'
import { nextComponentCheck } from '../packages/dsh-research-task-runtime/workbench-fund-clock.js'
import { readFileSync } from 'node:fs'

// Dates published by the ECB. Only *marked TARGET closures* suppress
// fixings. In particular the Christmas Eve fixing is a trading day.
it('respects TARGET closures, both daylight time transitions and published Christmas Eve',()=>{
 for(const [at,next] of [
  ['2026-03-27T16:05','2026-03-30T15:05'],['2026-04-02T15:06','2026-04-07T15:05'],
  ['2026-04-30T15:05','2026-05-04T15:05'],['2026-05-13T15:05','2026-05-14T15:05'],
  ['2026-10-23T15:06','2026-10-26T16:05'],['2026-12-24T15:59','2026-12-24T16:05'],
  ['2026-12-24T16:05','2026-12-28T16:05'],['2026-12-31T16:06','2027-01-04T16:05'],
  ['2027-03-25T16:09','2027-03-30T15:05']
 ])expect(nextReferenceCheck(Date.parse(at+'Z')),at).toBe(Date.parse(next+'Z'))
 const due=Date.parse('2026-12-24T16:08Z')
 expect(nextReferenceCheck(due,true)).toBe(due+1800000)
 expect(nextReferenceCheck(due+3*3600000,true)).toBe(Date.parse('2026-12-28T16:05Z'))
})

const file=process.env.EWORK_VERIFY_REFERENCE_BOARD
it.runIf(file)('uses the saved source recipe only for the daily ECB cadence',()=>{
 const {recipe}=JSON.parse(readFileSync(file,'utf8'))
 expect(recipe.intervalMinutes).toBe(1440)
 expect(recipe.mapping.observedWorkbench.kind).toBe('ecb-cross-rate')
 const now=Date.parse('2026-12-24T16:05Z')
 expect(nextComponentCheck(recipe.mapping,recipe.intervalMinutes,now)).toBe(Date.parse('2026-12-28T16:05Z'))
 for(const manual of [0,30,120,2880])
  expect(nextComponentCheck(recipe.mapping,manual,now)).toBe(now+manual*60000)
})
