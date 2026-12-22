import { expect, it } from 'vitest'
import { summarizeDuration, summarizeObjects, usageWarnings } from '../scripts/report-cloudflare-usage.mjs'

it('counts both Windows paths, manifest and indexes in the decimal 3 GB budget', () => {
  const summary = summarizeObjects([
    { key: 'releases/v2.0.5/sherlock-dev-windows-x64-setup.exe', size: 1_500_000_000 },
    { key: 'preview/windows/releases/v2.0.5/sherlock-dev-windows-x64-setup.exe', size: 1_499_999_000 },
    { key: 'preview/windows/manifest.json', size: 100 },
    { key: 'releases/v2.0.3/sherlock-dev-windows-x64-setup.exe.blockmap', size: 900 },
    { key: 'releases/v2.0.5/sherlock-mac-arm64.zip', size: 300 }
  ])
  expect(summary).toEqual({ windowsInstallers: 2, windowsIndexes: 1, releaseBytes: 3_000_000_300, windowsBytes: 3_000_000_000 })
  expect(usageWarnings(summary, summarizeDuration([], new Date()))).toHaveLength(1)
  expect(() => summarizeObjects([{ key: 'a', size: -1 }])).toThrow()
})

it('separates rolling usage and UTC month usage, excluding partial days from projections', () => {
  const daily = (date, duration) => ({ dimensions: { date }, sum: { duration } })
  const totals = summarizeDuration([
    daily('2026-11-26', 5000), daily('2026-11-27', 35000), daily('2026-12-03', 35000), daily('2026-12-04', 100)
  ], new Date('2026-12-04T02:00:00Z'))
  expect(totals).toEqual({ last30DaysGBs: 75100, monthToDateGBs: 35100, sevenFullDaysGBs: 70000, projected30DaysGBs: 300000 })
  expect(usageWarnings({ windowsBytes: 1 }, totals)).toHaveLength(1)
  expect(usageWarnings({ windowsBytes: 2_999_999_999 }, { ...totals, projected30DaysGBs: 299999 })).toEqual([])
})
