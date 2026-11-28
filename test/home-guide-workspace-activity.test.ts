import { expect, it } from 'vitest'
import { homeGuideWorkspaceActivity } from '../src/preload/home-guide-workspace-activity'

it('only lights the workspace once the demo submits a task or applies its result', () => {
  for (const [kind, submitted, processing, manual] of [
    ['spreadsheet', 'ask-trend', 'trend', 'select-trend'],
    ['image-poster', 'poster-ask', 'poster-edit', 'poster-template'],
    ['note', 'note-task-compose', 'note-task-review', 'note-task-apply']
  ] as const) {
    expect(homeGuideWorkspaceActivity(kind, submitted, false)).toBe(false)
    expect(homeGuideWorkspaceActivity(kind, submitted, true)).toBe(true)
    expect(homeGuideWorkspaceActivity(kind, processing, false)).toBe(true)
    expect(homeGuideWorkspaceActivity(kind, processing, true)).toBe(false)
    expect(homeGuideWorkspaceActivity(kind, manual, false)).toBe(false)
  }
})

it('covers the planning and build phases without lighting unrelated chat demos', () => {
  expect(homeGuideWorkspaceActivity('workbench', 'wb-03', false)).toBe(false)
  for (const step of ['wb-03', 'wb-04', 'wb-07', 'wb-11', 'wb-23']) {
    expect(homeGuideWorkspaceActivity('workbench', step, true)).toBe(true)
  }
  expect(homeGuideWorkspaceActivity('workbench', 'wb-24', false)).toBe(true)
  expect(homeGuideWorkspaceActivity('workbench', 'wb-24', true)).toBe(false)
  expect(homeGuideWorkspaceActivity('presentation-edit', 'notes', false)).toBe(true)
  expect(homeGuideWorkspaceActivity('presentation-edit', 'drag-import', false)).toBe(false)
  expect(homeGuideWorkspaceActivity('board', 'board-smart-generate', false)).toBe(true)
  expect(homeGuideWorkspaceActivity('report', 'deliver', false)).toBe(false)
})
