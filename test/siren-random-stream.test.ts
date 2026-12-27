import { expect, it } from 'vitest'
import { StreamTrace } from '../scripts/siren-random/lab/stream-trace'

function setup() {
  const reports: unknown[] = []
  let row = {}
  return {
    trace: new StreamTrace(() => row, (data) => reports.push(data)),
    reports,
    advance: () => { row = {} },
  }
}

it('assigns a warmed socket to the first writing row and reports the final only once', () => {
  const { trace, reports, advance } = setup()
  advance()
  trace.begin(6400)
  trace.sent(6400)
  expect(trace.receive('partial')).toBe(true)
  trace.begin(1920)
  trace.sent(1920)
  trace.finishing()
  trace.finished()
  trace.receive('state')
  expect(reports).toEqual([])
  expect(trace.receive('final')).toBe(true)
  expect(trace.receive('cancelled')).toBe(false)
  expect(reports).toEqual([{ outcome: 'final', phase: 'result', attemptedBytes: 8320, completedBytes: 8320 }])
})

it('ignores errors on unused spares and late results from a preceding row', () => {
  const spare = setup()
  spare.trace.receive('error')
  expect(spare.reports).toEqual([])
  const { trace, reports, advance } = setup()
  trace.begin(320)
  advance()
  expect(trace.receive('partial')).toBe(false)
  expect(trace.receive('final')).toBe(false)
  expect(reports).toEqual([])
})

it('keeps the first error even if cancellation or a final follows', () => {
  const { trace, reports } = setup()
  trace.begin(320)
  trace.sent(320)
  trace.finishing()
  trace.finished()
  trace.receive('error')
  trace.receive('cancelled')
  expect(trace.receive('final')).toBe(false)
  expect(reports).toEqual([{ outcome: 'receive-error', phase: 'result', attemptedBytes: 320, completedBytes: 320 }])
})

it('does not count a failed frame as completed', () => {
  const { trace, reports } = setup()
  trace.begin(6400)
  trace.sent(6400)
  trace.begin(320)
  trace.end('write-error')
  trace.receive('error')
  expect(reports).toEqual([{ outcome: 'write-error', phase: 'upload', attemptedBytes: 6720, completedBytes: 6400 }])
})

it('distinguishes local finish failure from early results and cancellation', () => {
  const { trace, reports } = setup()
  trace.begin(320)
  trace.sent(320)
  trace.finishing()
  trace.end('finish-error')
  expect(reports).toMatchObject([{ outcome: 'finish-error', phase: 'finish' }])
  for (const type of ['final', 'cancelled'] as const) {
    const early = setup()
    early.trace.begin(320)
    early.trace.receive(type)
    expect(early.reports).toMatchObject([{ outcome: type === 'final' ? 'early-final' : 'cancelled', phase: 'upload' }])
  }
})
