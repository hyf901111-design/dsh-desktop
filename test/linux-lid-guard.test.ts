import { EventEmitter } from 'node:events'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PassThrough } from 'node:stream'
import { describe, expect, it, vi } from 'vitest'
import { LinuxLidGuard, linuxSleepPreventionSafe } from '../src/main/power/linux-lid-guard'

function fixture() {
  const children: (EventEmitter & {
    stdin: PassThrough; stdout: PassThrough; kill: (signal: NodeJS.Signals) => boolean; allowAuthorization: boolean
  })[] = []
  function launch(allowAuthorization: boolean) {
    const child = Object.assign(new EventEmitter(), {
      stdin: new PassThrough(),
      stdout: new PassThrough(),
      kill: vi.fn(() => {
        queueMicrotask(() => child.emit('close', null, 'SIGTERM'))
        return true
      }),
      allowAuthorization
    })
    child.stdin.once('finish', () => child.emit('close', 0, null))
    children.push(child)
    return child
  }
  const child = () => {
    if (!children[0]) throw Error('Expected an inhibitor process')
    return children[0]
  }
  return { child, guard: new LinuxLidGuard(launch) }
}

describe('Linux closed-lid lease', () => {
  it('waits for a logind lock and releases it with the parent pipe', async () => {
    const { child, guard } = fixture()
    const started = guard.start(false)
    expect(await guard.active()).toBe(false)
    expect(child().allowAuthorization).toBe(false)
    child().stdout.write('act')
    child().stdout.write('ive\n')
    await expect(started).resolves.toBe('active')
    expect(await guard.active()).toBe(true)
    await guard.stop()
    expect(child().stdin.writableEnded).toBe(true)
    expect(child().kill).not.toHaveBeenCalled()
    expect(await guard.active()).toBe(false)
  })

  it('cancels a pending authorization and never reuses its late readiness', async () => {
    const { child, guard } = fixture()
    const started = guard.start(true)
    guard.cancel()
    child().stdout.write('active\n')
    await expect(started).rejects.toThrow('authorization-cancelled')
    expect(child().kill).toHaveBeenCalledWith('SIGTERM')
    expect(await guard.active()).toBe(false)
    await guard.stop()
  })

  it('detects exit after an apparently successful lease', async () => {
    const { child, guard } = fixture()
    const started = guard.start()
    child().stdout.write('active\n')
    await started
    child().emit('close', 1, null)
    await expect(guard.active()).rejects.toThrow('system-changed')
    await guard.stop()
    expect(await guard.active()).toBe(false)
  })

  it('distinguishes unavailable logind from an authorization failure', async () => {
    const { child, guard } = fixture()
    const started = guard.start()
    child().stdout.write('helper-unavailable\n')
    child().emit('close', 2, null)
    await expect(started).rejects.toThrow('helper-unavailable')
    expect(await guard.active()).toBe(false)
  })

  it('releases prevention for low system battery or a hot thermal zone', () => {
    const root = mkdtempSync(join(tmpdir(), 'ework-linux-power-'))
    const battery = join(root, 'power_supply', 'BAT0')
    const zone = join(root, 'thermal', 'thermal_zone0')
    try {
      mkdirSync(battery, { recursive: true })
      mkdirSync(zone, { recursive: true })
      writeFileSync(join(battery, 'type'), 'Battery\n')
      writeFileSync(join(battery, 'status'), 'Charging\n')
      writeFileSync(join(battery, 'capacity'), '4\n')
      writeFileSync(join(zone, 'trip_point_0_type'), 'hot\n')
      writeFileSync(join(zone, 'trip_point_0_temp'), '90000\n')
      writeFileSync(join(zone, 'temp'), '49000\n')
      expect(linuxSleepPreventionSafe(root)).toBe(true)
      writeFileSync(join(battery, 'status'), 'Discharging\n')
      expect(linuxSleepPreventionSafe(root)).toBe(false)
      writeFileSync(join(battery, 'scope'), 'Device\n')
      expect(linuxSleepPreventionSafe(root)).toBe(true)
      writeFileSync(join(zone, 'temp'), '90000\n')
      expect(linuxSleepPreventionSafe(root)).toBe(false)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})
