import { existsSync, mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { claimPostUpdateIntro, preparePostUpdateIntro } from '../src/main/post-update-intro'

const releaseVersion = '2.0.0'
let profile: string
beforeEach(() => { profile = mkdtempSync(join(tmpdir(), 'odyssey-update-intro-')) })
afterEach(() => rmSync(profile, { recursive: true, force: true }))

function installReceipt(version: string): void {
  const harness = join(profile, 'harness')
  mkdirSync(harness, { recursive: true })
  writeFileSync(join(harness, 'bundled-plugin-profile.json'), JSON.stringify({ version: 1, appVersion: version }))
}

describe('Cyclops update introduction', () => {
  it.each([releaseVersion, '2.0.1'])('shows the game once on upgrade to %s even after the creation guide', version => {
    installReceipt('1.9.18')
    writeFileSync(join(profile, 'post-update-intro-1.9.1.shown'), '')
    writeFileSync(join(profile, 'post-update-intro-cyclops.shown'), '')
    writeFileSync(join(profile, 'first-install-intro.shown'), '')
    preparePostUpdateIntro(profile, version)
    installReceipt(version)
    expect(claimPostUpdateIntro(profile)).toBe('cyclops')
    expect(claimPostUpdateIntro(profile)).toBe(false)
    installReceipt('1.9.18')
    preparePostUpdateIntro(profile, version)
    expect(claimPostUpdateIntro(profile)).toBe(false)
  })

  it('keeps the game pending across interrupted startup and replaces an unseen first-install prompt', () => {
    preparePostUpdateIntro(profile, '1.7.5')
    installReceipt('1.7.5')
    preparePostUpdateIntro(profile, releaseVersion)
    installReceipt(releaseVersion)
    preparePostUpdateIntro(profile, releaseVersion)
    expect(claimPostUpdateIntro(profile)).toBe('cyclops')
    expect(claimPostUpdateIntro(profile)).toBe(false)
  })

  it('retains the creation guide on a fresh install and skips later unrelated updates', () => {
    preparePostUpdateIntro(profile, releaseVersion)
    installReceipt(releaseVersion)
    preparePostUpdateIntro(profile, releaseVersion)
    expect(claimPostUpdateIntro(profile)).toBe('app-factory')
    expect(claimPostUpdateIntro(profile)).toBe(false)
    preparePostUpdateIntro(profile, '2.0.1')
    expect(claimPostUpdateIntro(profile)).toBe(false)
  })

  it.each([releaseVersion, '2.0.1', 'broken', '1.9.18-beta.1'])('rejects an invalid or non-upgrade receipt for %s', version => {
    installReceipt(version)
    preparePostUpdateIntro(profile, releaseVersion)
    expect(claimPostUpdateIntro(profile)).toBe(false)
  })

  it.each(['1.9.18', '1.9.17', '1.9.19', '2.0.0-beta.1'])('does not announce a same version, downgrade or preview %s', version => {
    installReceipt('1.9.18')
    preparePostUpdateIntro(profile, version)
    expect(claimPostUpdateIntro(profile)).toBe(false)
  })
})

describe('E Fund Town update introduction', () => {
  it.each(['2.1.0', '2.1.1', '2.1.2', '2.1.3', '2.1.4', '2.1.5', '2.1.6', '2.1.7', '3.0.0'])('shows the town only once when upgrading from 2.0.6 to %s', version => {
    installReceipt('2.0.6')
    writeFileSync(join(profile, 'post-update-intro-cyclops-2.0.0.shown'), '')
    preparePostUpdateIntro(profile, version)
    installReceipt(version)
    preparePostUpdateIntro(profile, version)
    expect(claimPostUpdateIntro(profile)).toBe('town')
    expect(claimPostUpdateIntro(profile)).toBe(false)
    installReceipt('2.0.6')
    preparePostUpdateIntro(profile, version)
    expect(claimPostUpdateIntro(profile)).toBe(false)
  })

  it('replaces older pending introductions even for an interrupted, skipped release', () => {
    preparePostUpdateIntro(profile, '1.9.18')
    installReceipt('1.9.18')
    preparePostUpdateIntro(profile, '2.0.0')
    preparePostUpdateIntro(profile, '2.1.0')
    installReceipt('2.1.0')
    preparePostUpdateIntro(profile, '2.1.0')
    expect(claimPostUpdateIntro(profile)).toBe('town')
    expect(claimPostUpdateIntro(profile)).toBe(false)
  })

  it.each(['2.1.0', '2.1.1', '2.1.2', '2.1.3', '2.1.4', '2.1.5', '2.1.6', '2.1.7'])('introduces the town once on a fresh %s install', version => {
    preparePostUpdateIntro(profile, version)
    expect(claimPostUpdateIntro(profile)).toBe('town')
    installReceipt(version)
    preparePostUpdateIntro(profile, version)
    expect(claimPostUpdateIntro(profile)).toBe(false)
  })

  it.each(['shown', 'pending', 'missing'])('shows one 2.1.1 introduction after a %s 2.1.0 guide', state => {
    installReceipt('2.1.0')
    if (state !== 'missing') writeFileSync(join(profile, 'post-update-intro-town-2.1.0.' + state), '')
    preparePostUpdateIntro(profile, '2.1.1')
    // The first launch may end before login, after the plugin receipt has already changed.
    installReceipt('2.1.1')
    preparePostUpdateIntro(profile, '2.1.1')
    expect(claimPostUpdateIntro(profile)).toBe('town')
    expect(claimPostUpdateIntro(profile)).toBe(false)
    preparePostUpdateIntro(profile, '2.1.1')
    expect(claimPostUpdateIntro(profile)).toBe(false)
    installReceipt('2.1.0')
    preparePostUpdateIntro(profile, '2.1.1')
    expect(claimPostUpdateIntro(profile)).toBe(false)
  })

  it.each(['2.1.0', '2.1.1', '2.1.2', '2.1.3', '2.1.4', '2.1.5', '2.1.6', '2.1.7'])('includes existing profiles without a plugin receipt on %s', version => {
    mkdirSync(join(profile, 'launch-root'))
    preparePostUpdateIntro(profile, version)
    expect(claimPostUpdateIntro(profile)).toBe('town')
    preparePostUpdateIntro(profile, version)
    expect(claimPostUpdateIntro(profile)).toBe(false)
  })

  describe.each([
    ['2.1.1', '2.1.2'],
    ['2.1.2', '2.1.3'],
    ['2.1.3', '2.1.4'],
    ['2.1.1', '2.1.4'],
    ['2.1.4', '2.1.5'],
    ['2.1.2', '2.1.5'],
    ['2.1.5', '2.1.6'],
    ['2.1.4', '2.1.6'],
    ['2.1.6', '2.1.7'],
    ['2.1.5', '2.1.7'],
  ])('town guide on %s → %s', (previous, current) => {
    it.each(['shown', 'pending', 'missing'])('plays once after a %s guide', state => {
      installReceipt(previous)
      if (state !== 'missing') writeFileSync(join(profile, 'post-update-intro-town-' + previous + '.' + state), '')
      preparePostUpdateIntro(profile, current)
      // A quit before login can leave a new receipt and an unclaimed prompt.
      installReceipt(current)
      preparePostUpdateIntro(profile, current)
      expect(claimPostUpdateIntro(profile)).toBe('town')
      expect(existsSync(join(profile, 'post-update-intro-town-' + current + '.shown'))).toBe(true)
      expect(claimPostUpdateIntro(profile)).toBe(false)
      preparePostUpdateIntro(profile, current)
      expect(claimPostUpdateIntro(profile)).toBe(false)
      installReceipt(previous)
      preparePostUpdateIntro(profile, current)
      expect(claimPostUpdateIntro(profile)).toBe(false)
    })
  })

  it('consolidates all interrupted tours when upgrading past the new map', () => {
    for (const marker of ['first-install-intro', 'post-update-intro-cyclops-2.0.0',
      'post-update-intro-town-2.1.0', 'post-update-intro-town-2.1.1', 'post-update-intro-town-2.1.2',
      'post-update-intro-town-2.1.3', 'post-update-intro-town-2.1.4', 'post-update-intro-town-2.1.5', 'post-update-intro-town-2.1.6'])
      writeFileSync(join(profile, marker + '.pending'), '')
    installReceipt('2.1.1')
    preparePostUpdateIntro(profile, '2.2.0')
    expect(claimPostUpdateIntro(profile)).toBe('town')
    expect(claimPostUpdateIntro(profile)).toBe(false)
    installReceipt('2.1.0')
    preparePostUpdateIntro(profile, '2.1.2')
    expect(claimPostUpdateIntro(profile)).toBe(false)
  })

  it.each(['2.1.2', '2.1.3', 'broken', '2.1.1-beta.1'])('skips non-upgrades to the new map from %s', from => {
    installReceipt(from)
    preparePostUpdateIntro(profile, '2.1.2')
    expect(claimPostUpdateIntro(profile)).toBe(false)
  })

  it('announces the actual first release even if a preview already showed a guide', () => {
    installReceipt('2.0.7')
    writeFileSync(join(profile, 'post-update-intro-town-2.0.7.shown'), '')
    preparePostUpdateIntro(profile, '2.1.0')
    expect(claimPostUpdateIntro(profile)).toBe('town')
    expect(claimPostUpdateIntro(profile)).toBe(false)
  })

  it.each(['2.1.1', '2.1.2', 'broken', '2.1.0-beta.1'])('skips non-upgrades to 2.1.1 from %s', from => {
    installReceipt(from)
    preparePostUpdateIntro(profile, '2.1.1')
    expect(claimPostUpdateIntro(profile)).toBe(false)
  })

  it('keeps the creation guide on other fresh installs and ignores unrelated upgrades and downgrades', () => {
    preparePostUpdateIntro(profile, '2.1.8')
    expect(claimPostUpdateIntro(profile)).toBe('app-factory')
    installReceipt('2.1.7')
    for (const release of ['2.0.6', '2.1.0', '2.1.2', '2.1.3', '2.1.4', '2.1.5', '2.1.6', '2.1.7', '2.1.8']) {
      preparePostUpdateIntro(profile, release)
      expect(claimPostUpdateIntro(profile)).toBe(false)
    }
    installReceipt('2.0.6')
    for (const release of ['2.0.6', '2.0.7', '2.1.0-beta.1']) {
      preparePostUpdateIntro(profile, release)
      expect(claimPostUpdateIntro(profile)).toBe(false)
    }
  })
})
