import { beforeEach, expect, it, vi } from 'vitest'
import type { MenuItemConstructorOptions } from 'electron'
import type { SessionSummary } from '@deepseek-ai/dsh-host-apiproxy/api'
import type { ScheduledTask } from '../src/shared/scheduled-tasks'
import { MenuBarStatus, menuBarTasks } from '../src/main/menu-bar-status'

const host = vi.hoisted(() => ({
  menu: [] as MenuItemConstructorOptions[], events: new Map<string, () => void>(),
  tooltip: vi.fn(), crop: vi.fn(), destroy: vi.fn()
}))
vi.mock('electron', () => ({
  Menu: { buildFromTemplate: (menu: MenuItemConstructorOptions[]) => menu },
  Tray: class {
    setToolTip = host.tooltip
    setImage() {}
    on(name: string, listener: () => void) { host.events.set(name, listener) }
    destroy = host.destroy
    popUpContextMenu(menu: MenuItemConstructorOptions[]) { host.menu = menu }
  },
  nativeImage: {
    createFromPath: () => ({ getSize: () => ({ width: 880, height: 418 }), crop: (bounds: unknown) => {
      host.crop(bounds)
      return { toPNG: () => new Uint8Array() }
    } }),
    createEmpty: () => ({ addRepresentation() {} })
  }
}))

beforeEach(() => { host.menu = []; host.events.clear(); vi.clearAllMocks() })

it('lists active and recent visible tasks once, applying genuine recent use', () => {
  const session = (id: string, time: number, extra = {}) => ({ sessionId: id, updatedAt: time,
    blank: false, running: false, projections: { values: { title: id } }, ...extra }) as SessionSummary
  const task = (id: string, time: number) => ({ id, title: '背景任务', runs: [{ startedAt: time, status: 'running', sessionId: 'run' }] }) as ScheduledTask
  const sessions = [session('opened-recently', 1), session('older', 14), session('current', 20, { running: true }),
    session('archived', 50), session('run', 25, { running: true }), session('athena-private', 20, { running: true }),
    session('blank', 25, { blank: true }), session('child', 27, { parentSessionId: 'current' })]
  const tasks = menuBarTasks(sessions, new Set(['archived']), new Map([['opened-recently', 30]]), [task('scheduled', 22)], false)
  expect(tasks.map(row => [row.target.kind, row.target.id, row.running])).toEqual([
    ['session', 'opened-recently', false], ['scheduled', 'scheduled', true], ['session', 'current', true], ['session', 'older', false]
  ])
})

it('renders native menu groups, combines unread counts and routes item activation', async () => {
  const target = { kind: 'session' as const, id: 'running-session' }
  const openTask = vi.fn(), openCenter = vi.fn(), openMessaging = vi.fn()
  const item = new MenuBarStatus({ iconPath: 'fixture', english: () => false,
    tasks: async () => [{ target, title: '验收中的任务', time: 4, running: true }],
    openTask, openCenter, openMessaging, openApp: vi.fn() })
  item.setUnread(4, 3)
  expect(host.tooltip).toHaveBeenLastCalledWith('EWork Odyssey · 7 条未读')
  expect(host.crop).toHaveBeenLastCalledWith({ x: 7 * 88, y: 0, width: 67, height: 38 })
  host.events.get('click')!()
  await vi.waitFor(() => expect(host.menu.map(entry => entry.label)).toContain('验收中的任务'))
  expect(host.menu).toEqual(expect.arrayContaining([
    expect.objectContaining({ label: '正在进行' }), expect.objectContaining({ label: '最近任务' }), expect.objectContaining({ role: 'quit' })
  ]))
  for (const label of ['验收中的任务', '易沟通 · 4 条未读', '消息中心 · 3 条未读']) {
    const activate = host.menu.find(entry => entry.label === label)?.click as (() => void) | undefined
    activate?.()
  }
  expect(openTask).toHaveBeenCalledWith(target)
  expect(openCenter).toHaveBeenCalledOnce()
  expect(openMessaging).toHaveBeenCalledOnce()
  item.setUnread(104, 0)
  expect(host.crop).toHaveBeenLastCalledWith({ x: 0, y: 10 * 38, width: 86, height: 38 })
  item.setUnread(0, 0)
  expect(host.tooltip).toHaveBeenLastCalledWith('EWork Odyssey')
  item.dispose()
  expect(host.destroy).toHaveBeenCalledOnce()
})
