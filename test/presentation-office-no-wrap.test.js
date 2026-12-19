// @vitest-environment jsdom
import { expect, it } from 'vitest'
import { officeNoWrap } from '../packages/presentation-editor/overlay/office-no-wrap'

it('round-trips explicit nonwrapping Office paragraphs in a single shape', () => {
  const byline = '<p style="text-align: left;white-space: pre;tab-size: 4;"><span>联合工作小组</span></p>'
  const date = '<p style="white-space:pre"><span>2026</span>年</p>'
  expect(officeNoWrap(byline + date)).toBe(true)
  expect(officeNoWrap(date)).toBe(true)
  expect(officeNoWrap(byline + '<p>普通正文</p>')).toBe(false)
  expect(officeNoWrap(byline + date.replace('pre', 'pre-wrap'))).toBe(false)
  expect(officeNoWrap('<p>white-space: pre</p>')).toBe(false)
  expect(officeNoWrap('<p><span style="white-space: pre">只针对单个文字片段</span></p>')).toBe(false)
  expect(officeNoWrap('')).toBe(false)
})
