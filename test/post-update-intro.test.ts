import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { claimPostUpdateIntro, preparePostUpdateIntro } from '../src/main/post-update-intro'

const releaseVersion = '1.8.7'

let profile: string
beforeEach(() => { profile = mkdtempSync(join(tmpdir(), 'odyssey-update-intro-')) })
afterEach(() => rmSync(profile, { recursive: true, force: true }))

function installReceipt(version: string): void {
  const harness = join(profile, 'harness')
  mkdirSync(harness, { recursive: true })
  writeFileSync(join(harness, 'bundled-plugin-profile.json'), JSON.stringify({ version: 1, appVersion: version }))
}

describe('1.8.7 update introduction', () => {
  it('claims a verified upgrade once, even if the user closes the dialog immediately', () => {
    installReceipt('1.8.6')
    writeFileSync(join(profile, 'post-update-intro-1.8.6.shown'), '')
    preparePostUpdateIntro(profile, releaseVersion)
    installReceipt(releaseVersion)
    expect(claimPostUpdateIntro(profile, releaseVersion)).toBe(true)
    expect(claimPostUpdateIntro(profile, releaseVersion)).toBe(false)
    installReceipt('1.8.6')
    preparePostUpdateIntro(profile, releaseVersion)
    expect(claimPostUpdateIntro(profile, releaseVersion)).toBe(false)
  })

  it('keeps an eligible update pending if startup stops before the main interface is ready', () => {
    installReceipt('1.7.5')
    preparePostUpdateIntro(profile, releaseVersion)
    installReceipt(releaseVersion)
    preparePostUpdateIntro(profile, releaseVersion)
    expect(claimPostUpdateIntro(profile, releaseVersion)).toBe(true)
  })

  it('shows the same introduction once for a fresh install of the current version', () => {
    const current = '1.8.9'
    preparePostUpdateIntro(profile, current)
    installReceipt(current)
    preparePostUpdateIntro(profile, current)
    expect(claimPostUpdateIntro(profile, current)).toBe(true)
    expect(claimPostUpdateIntro(profile, current)).toBe(false)
    preparePostUpdateIntro(profile, '1.9.0')
    expect(claimPostUpdateIntro(profile, '1.9.0')).toBe(false)
  })

  it.each([releaseVersion, '1.8.8', 'broken', '1.8.7-beta.1'])('does not treat an installation receipt for %s as an upgrade', version => {
    installReceipt(version)
    preparePostUpdateIntro(profile, releaseVersion)
    expect(claimPostUpdateIntro(profile, releaseVersion)).toBe(false)
  })

  it.each(['1.8.6', '1.8.8', '1.8.7-beta.1'])('does not show on %s even with a pending 1.8.7 prompt', version => {
    installReceipt('1.8.4')
    preparePostUpdateIntro(profile, releaseVersion)
    preparePostUpdateIntro(profile, version)
    expect(claimPostUpdateIntro(profile, version)).toBe(false)
  })
})
