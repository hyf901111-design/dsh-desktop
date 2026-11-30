import { mkdtempSync, mkdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { hostname, tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { findReplacedLinuxInstance } from '../src/main/linux-upgrade-restart'

const previousPid = 28001
let root: string
let profile: string
let proc: string
let executable: string

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'ework-linux-upgrade-')))
  profile = join(root, 'profile')
  proc = join(root, 'proc')
  executable = join(root, 'opt', 'ework-odyssey')
  mkdirSync(profile)
  mkdirSync(dirname(executable))
  mkdirSync(join(proc, String(previousPid)), { recursive: true })
  writeFileSync(executable, 'installed')
  writeFileSync(`${executable} (deleted)`, 'old image still opened by procfs')
})

afterEach(() => rmSync(root, { recursive: true, force: true }))

function lock(exe: string, host = hostname()) {
  symlinkSync(`${host}-${previousPid}`, join(profile, 'SingletonLock'))
  symlinkSync(exe, join(proc, String(previousPid), 'exe'))
}

describe('Linux package replacement', () => {
  it('recognizes the replaced executable owned by this profile on this machine', () => {
    lock(`${executable} (deleted)`)
    expect(findReplacedLinuxInstance(profile, executable, proc)).toMatchObject({ pid: previousPid })
  })

  it('leaves an ordinary launch of the same executable on the normal singleton path', () => {
    lock(executable)
    expect(findReplacedLinuxInstance(profile, executable, proc)).toBeUndefined()
  })

  it('does not mistake a different package executable for this upgrade', () => {
    lock(join(root, 'portable', 'ework-odyssey (deleted)'))
    expect(findReplacedLinuxInstance(profile, executable, proc)).toBeUndefined()
  })

  it('does not use a lock from another host', () => {
    lock(`${executable} (deleted)`, 'another-host')
    expect(findReplacedLinuxInstance(profile, executable, proc)).toBeUndefined()
  })
})
