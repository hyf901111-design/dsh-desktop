import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { claimPostUpdateIntro, preparePostUpdateIntro } from '../src/main/post-update-intro'

let profile: string
beforeEach(() => { profile = mkdtempSync(join(tmpdir(), 'odyssey-update-intro-')) })
afterEach(() => rmSync(profile, { recursive: true, force: true }))

function installReceipt(version: string): void {
  const harness = join(profile, 'harness')
  mkdirSync(harness, { recursive: true })
  writeFileSync(join(harness, 'bundled-plugin-profile.json'), JSON.stringify({ version: 1, appVersion: version }))
}

describe('1.8.5 update introduction', () => {
  it('claims a verified upgrade once, even if the user closes the dialog immediately', () => {
    installReceipt('1.8.4')
    preparePostUpdateIntro(profile, '1.8.5')
    installReceipt('1.8.5')
    expect(claimPostUpdateIntro(profile, '1.8.5')).toBe(true)
    expect(claimPostUpdateIntro(profile, '1.8.5')).toBe(false)
    installReceipt('1.8.4')
    preparePostUpdateIntro(profile, '1.8.5')
    expect(claimPostUpdateIntro(profile, '1.8.5')).toBe(false)
  })

  it('keeps an eligible update pending if startup stops before the main interface is ready', () => {
    installReceipt('1.7.5')
    preparePostUpdateIntro(profile, '1.8.5')
    installReceipt('1.8.5')
    preparePostUpdateIntro(profile, '1.8.5')
    expect(claimPostUpdateIntro(profile, '1.8.5')).toBe(true)
  })

  it('shows once on a new install, even when the receipt is written before the interface opens', () => {
    preparePostUpdateIntro(profile, '1.8.5')
    installReceipt('1.8.5')
    expect(claimPostUpdateIntro(profile, '1.8.5')).toBe(true)
    preparePostUpdateIntro(profile, '1.8.5')
    expect(claimPostUpdateIntro(profile, '1.8.5')).toBe(false)
  })

  it.each(['1.8.5', '1.8.6', 'broken', '1.8.5-beta.1'])('does not treat an installation receipt for %s as an upgrade', version => {
    installReceipt(version)
    preparePostUpdateIntro(profile, '1.8.5')
    expect(claimPostUpdateIntro(profile, '1.8.5')).toBe(false)
  })

  it.each(['1.8.4', '1.8.6', '1.8.5-beta.1'])('does not show on %s even with a pending 1.8.5 prompt', version => {
    installReceipt('1.8.4')
    preparePostUpdateIntro(profile, '1.8.5')
    preparePostUpdateIntro(profile, version)
    expect(claimPostUpdateIntro(profile, version)).toBe(false)
  })
})
