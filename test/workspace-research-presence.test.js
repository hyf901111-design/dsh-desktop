import { expect, it, vi } from 'vitest'
import { runInNewContext } from 'node:vm'
import { patchWorkspaceResearchPresence } from '../scripts/lib/workspace-research-presence.mjs'

const fixture = `
function researchSessionState(sessionId, includeTitle = true) {
  return {engaged:window.readCurrent(sessionId), title:includeTitle ? sessionId : ''};
}
function deriveFlat(list, archivedSessionIds) {
  return list.ids.filter(id=>list.byId[id].origin!=='subagent'&&!archivedSessionIds.includes(id)&&
    (!list.byId[id].blank||researchSessionState(id).engaged));
}
function deriveGroups(list, workspaces, archivedSessionIds, view) {
  return list.ids.map(id=>researchSessionState(id).title);
}
`
it('checks blank local sessions in bounded batches and uses current authority for shared and legacy records', () => {
  const ids=Array.from({length:540},(_,i)=>'session-'+i)
  const list={ids,byId:Object.fromEntries(ids.map(id=>[id,{blank:true}]))}
  list.byId[ids[0]].blank=false
  list.byId[ids[1]].origin='subagent'
  const shared=ids[3], legacy=ids[4], active=new Set([legacy,shared]), legacyKeys=new Map([['sherlock.research.canvas.files.v1:'+legacy,'[]']])
  const readCurrent=vi.fn(id=>active.has(id))
  const missingSessions=vi.fn(batch=>batch.filter(id=>id!==shared))
  const localStorage={getItem:key=>legacyKeys.get(key)??null}
  const window={dshDesktop:{researchCanvasStorage:{missingSessions}},readCurrent}
  const patched=patchWorkspaceResearchPresence(fixture)
  expect(patchWorkspaceResearchPresence(patched)).toBe(patched)
  const {deriveFlat, researchSessionState}=runInNewContext(patched+';({deriveFlat,researchSessionState})',{window,localStorage})
  expect(deriveFlat(list,[ids[2]])).toEqual([ids[0],shared,legacy])
  expect(missingSessions.mock.calls.map(([batch])=>batch.length)).toEqual([256,256,25])
  expect(readCurrent.mock.calls.map(([id])=>id)).toEqual([shared,legacy])
  active.delete(shared)
  expect(deriveFlat(list,[ids[2]])).toEqual([ids[0],legacy])
  expect(researchSessionState(ids[5]).title).toBe(ids[5])
  missingSessions.mockImplementation(()=>{throw Error('Old bridge')})
  readCurrent.mockClear()
  expect(deriveFlat(list,[ids[2]])).toEqual([ids[0],legacy])
  expect(readCurrent).toHaveBeenCalledTimes(537)
})
