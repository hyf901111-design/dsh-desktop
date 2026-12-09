import type { EventEmitter } from 'node:events'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DesktopNotifications } from '../src/main/desktop-notifications'

type Content = { title: string; body: string }
const native = vi.hoisted(() => ({ supported: true, delivered: [] as (EventEmitter & { content: Content })[] }))
vi.mock('electron', async () => {
  const { EventEmitter } = await import('node:events')
  class FakeNotification extends EventEmitter {
    static isSupported() { return native.supported }
    constructor(readonly content: Content) { super() }
    show() { native.delivered.push(this) }
    close() {
      native.delivered = native.delivered.filter(item => item !== this)
      this.emit('close', {})
    }
  }
  return { Notification: FakeNotification }
})

beforeEach(() => {
  native.delivered = []
  native.supported = true
})

describe('native desktop alerts', () => {
  it('delivers through the native presenter and accepts a delayed activation once', async () => {
    const alerts = new DesktopNotifications()
    const navigate = vi.fn()
    alerts.show('同事乙', '新的消息', navigate)
    expect(native.delivered.map(item => item.content)).toEqual([{ title: '同事乙', body: '新的消息' }])
    const alert = native.delivered[0]!
    alert.emit('close', { reason: 'timedOut' })
    alert.emit('click')
    alert.emit('click')
    await vi.waitFor(() => expect(navigate).toHaveBeenCalledTimes(1))
  })

  it('removes existing native alerts on clear and ignores stale activations', async () => {
    const alerts = new DesktopNotifications()
    const navigate = vi.fn()
    alerts.show('本机账号', '退出后不继续展示', navigate)
    const old = native.delivered[0]!
    alerts.clear()
    expect(native.delivered).toEqual([])
    old.emit('click')
    await Promise.resolve()
    expect(navigate).not.toHaveBeenCalled()
  })

  it('surfaces a native permission error without activating a failed alert', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const navigate = vi.fn()
      new DesktopNotifications().show('易沟通', '系统拒绝的通知', navigate)
      const alert = native.delivered[0]!
      alert.emit('failed', {}, 'Notifications are not allowed for this application')
      alert.emit('click')
      await Promise.resolve()
      expect(warn).toHaveBeenCalledWith('[desktop-notification] native delivery failed', 'Notifications are not allowed for this application')
      expect(navigate).not.toHaveBeenCalled()
    } finally {
      warn.mockRestore()
    }
  })

  it('does not attempt a delivery on a system without a supported presenter', () => {
    native.supported = false
    new DesktopNotifications().show('不受支持', '不发送')
    expect(native.delivered).toEqual([])
  })
})
