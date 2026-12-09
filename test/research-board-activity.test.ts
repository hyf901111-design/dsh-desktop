import { expect, it } from 'vitest'
import { researchBoardRunning } from '../src/preload/research-board-activity'
it('tracks parent, descendants and queued component work, then clears on completion', () => {
  expect(researchBoardRunning({p:{running:true}},'p')).toBe(true)
  expect(researchBoardRunning({p:{runningSubagentCount:2}},'p')).toBe(true)
  const sessions={p:{running:false},c:{parentId:'p',running:false},d:{parentId:'c',running:true},other:{running:true}}
  expect(researchBoardRunning(sessions,'p')).toBe(true)
  sessions.d.running=false
  expect(researchBoardRunning(sessions,'p')).toBe(false)
  expect(researchBoardRunning(sessions,'p',[{generationStatus:'queued'}])).toBe(true)
  expect(researchBoardRunning(sessions,'p',[{generationStatus:'running'}])).toBe(true)
  expect(researchBoardRunning(sessions,'p',[{generationStatus:'failed'},{generationStatus:'completed'}])).toBe(false)
  expect(researchBoardRunning({p:{parentId:'c'},c:{parentId:'p'}},'p')).toBe(false)
})

it('clears paused or detached replay placeholders while preserving independent child work', () => {
  const group = 'hwb:board:overview'
  const staged = { id: group + ':quote', workbenchId: group, generationStatus: 'running' }
  const live = { ...staged, generationTaskId: 'child-task' }
  const sessions = { board: { running: true }, child: { parentId: 'board', running: false } }
  expect(researchBoardRunning(sessions, 'board', [staged], true)).toBe(true)
  expect(researchBoardRunning(sessions, 'board', [staged], false)).toBe(false)
  sessions.board.running = false
  expect(researchBoardRunning(sessions, 'board', [staged])).toBe(false)
  expect(researchBoardRunning(sessions, 'board', [live])).toBe(true)
  sessions.child.running = true
  expect(researchBoardRunning(sessions, 'board', [staged], false)).toBe(true)
})
