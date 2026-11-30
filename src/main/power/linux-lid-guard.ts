import { spawn } from 'node:child_process'
import type { EventEmitter } from 'node:events'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Readable, Writable } from 'node:stream'
import type { LidGuard } from './controller'

type Child = EventEmitter & { stdin: Writable; stdout: Readable; kill(signal: NodeJS.Signals): boolean }
type Lease = {
  child: Child
  ready: Promise<'active'>
  closed: Promise<void>
  reject: (error: Error) => void
  timer: ReturnType<typeof setTimeout>
  releaseTimer?: ReturnType<typeof setTimeout>
  acquired: boolean
  closing: boolean
  exited: boolean
}

export class LinuxLidGuard implements LidGuard {
  private lease?: Lease

  static forHelper(python: string, helper: string): LinuxLidGuard {
    return new LinuxLidGuard(interactive =>
      spawn(python, ['-I', '-B', helper, interactive ? 'interactive' : 'non-interactive'], {
        stdio: ['pipe', 'pipe', 'ignore']
      }))
  }

  constructor(private readonly launch: (allowAuthorization: boolean) => Child) {}

  start(allowAuthorization = true): Promise<'active'> {
    const current = this.lease
    if (current && !current.exited) {
      if (current.closing) return current.closed.then(() => this.start(allowAuthorization))
      return current.ready
    }
    const child = this.launch(allowAuthorization)
    let resolveReady!: (mode: 'active') => void
    let rejectReady!: (error: Error) => void
    let resolveClosed!: () => void
    const ready = new Promise<'active'>((resolve, reject) => { resolveReady = resolve; rejectReady = reject })
    const closed = new Promise<void>(resolve => { resolveClosed = resolve })
    const timer = setTimeout(() => {
      rejectReady(Error('lid-unavailable'))
      this.cancel()
    }, allowAuthorization ? 65_000 : 12_000)
    timer.unref()
    const lease: Lease = { child, ready, closed, reject: rejectReady, timer, acquired: false, closing: false, exited: false }
    this.lease = lease

    let line = ''
    child.stdin.on('error', () => {})
    child.once('error', () => rejectReady(Error('helper-unavailable')))
    child.stdout.on('data', chunk => {
      if (lease.closing || lease.acquired) return
      line += String(chunk)
      const end = line.indexOf('\n')
      if (end < 0 && line.length <= 80) return
      const status = line.slice(0, end)
      if (status === 'active') {
        lease.acquired = true
        clearTimeout(timer)
        resolveReady('active')
      } else {
        rejectReady(Error(status === 'authorization-cancelled' || status === 'helper-unavailable' ? status : 'lid-unavailable'))
        this.cancel()
      }
    })
    child.once('close', () => {
      lease.exited = true
      clearTimeout(timer)
      clearTimeout(lease.releaseTimer)
      if (!lease.acquired) rejectReady(Error('helper-unavailable'))
      resolveClosed()
    })
    return ready
  }

  async active(): Promise<boolean> {
    if (this.lease?.acquired && this.lease.exited && !this.lease.closing) throw Error('system-changed')
    return this.lease?.acquired === true && !this.lease.closing && !this.lease.exited
  }

  cancel(): void {
    const lease = this.lease
    if (!lease || lease.closing || lease.exited) return
    lease.closing = true
    clearTimeout(lease.timer)
    if (lease.acquired) {
      lease.releaseTimer = setTimeout(() => lease.child.kill('SIGKILL'), 1500)
      lease.releaseTimer.unref()
      lease.child.stdin.end()
    } else {
      lease.reject(Error('authorization-cancelled'))
      lease.child.kill('SIGTERM')
    }
  }

  async stop(): Promise<void> {
    const lease = this.lease
    if (!lease) return
    this.cancel()
    await lease.closed
    if (this.lease === lease) this.lease = undefined
  }
}

export function linuxSleepPreventionSafe(sysClass = '/sys/class'): boolean {
  const list = (path: string): string[] => {
    try { return readdirSync(path) } catch { return [] }
  }
  const value = (path: string): string => {
    try { return readFileSync(path, 'utf8').trim() } catch { return '' }
  }
  const numeric = (path: string): number => {
    const raw = value(path)
    return /^-?\d+$/.test(raw) ? Number(raw) : NaN
  }

  const supplies = join(sysClass, 'power_supply')
  for (const name of list(supplies)) {
    const battery = join(supplies, name)
    if (value(join(battery, 'type')) !== 'Battery' || value(join(battery, 'scope')) === 'Device' ||
      value(join(battery, 'present')) === '0' || value(join(battery, 'status')) !== 'Discharging') continue
    const charge = numeric(join(battery, 'capacity'))
    if (charge >= 0 && charge <= 5) return false
  }

  const thermal = join(sysClass, 'thermal')
  for (const name of list(thermal).filter(name => /^thermal_zone\d+$/.test(name))) {
    const zone = join(thermal, name)
    const temperature = numeric(join(zone, 'temp'))
    for (const entry of list(zone).filter(entry => /^trip_point_\d+_type$/.test(entry))) {
      if (!['hot', 'critical'].includes(value(join(zone, entry)))) continue
      const trip = numeric(join(zone, entry.replace(/_type$/, '_temp')))
      if (trip > 0 && temperature >= trip) return false
    }
  }
  return true
}
