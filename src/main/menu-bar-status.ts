import { Menu, Tray, nativeImage, type MenuItemConstructorOptions, type NativeImage } from 'electron'
import type { SessionSummary } from '@deepseek-ai/dsh-host-apiproxy/api'
import type { ScheduledTask } from '../shared/scheduled-tasks'
import type { MenuBarTarget, MenuBarTask } from '../shared/menu-bar-tasks'

export function menuBarTasks(sessions: SessionSummary[], archived: ReadonlySet<string>, recentUse: ReadonlyMap<string, number>,
  scheduled: ScheduledTask[], english: boolean): MenuBarTask[] {
  const scheduledSessions = new Set(scheduled.flatMap(task => [task.sessionId, ...task.runs.map(run => run.sessionId)]))
  const chatTasks = sessions.flatMap((session): MenuBarTask[] => {
    const id = session.sessionId
    if (archived.has(id) || scheduledSessions.has(id) || session.parentSessionId || session.origin === 'subagent' ||
      id.startsWith('athena-') || session.blank && !session.running) return []
    const title = session.projections?.values.title
    return [{ target: { kind: 'session', id }, running: session.running,
      time: Math.max(session.updatedAt, recentUse.get(id) ?? 0),
      title: (typeof title === 'string' && title.trim()) || (english ? 'Untitled conversation' : '未命名会话') }]
  })
  const planned = scheduled.flatMap((task): MenuBarTask[] => {
    const latest = task.runs[0]
    return task.deletedAt ? [] : [{ target: { kind: 'scheduled', id: task.id },
      running: latest?.status === 'running', time: latest?.startedAt ?? task.createdAt, title: task.title }]
  })
  return [...chatTasks, ...planned].sort((a, b) => b.time - a.time)
}

const cleanTitle = (title: string) => {
  const chars = [...title.replace(/\s+/gu, ' ').trim()]
  return chars.length > 46 ? chars.slice(0, 45).join('') + '…' : chars.join('')
}

type Options = {
  iconPath: string
  english: () => boolean
  tasks: () => Promise<MenuBarTask[]>
  openApp: () => void
  openCenter: () => void
  openMessaging: () => void
  openTask: (target: MenuBarTarget) => void
}

export class MenuBarStatus {
  private readonly atlas: NativeImage
  private readonly tray: Tray
  private tasks: MenuBarTask[] = []
  private pending?: Promise<void>
  private menuPending = false
  private generation = 0
  private disposed = false
  private messageCount = 0
  private centerCount = 0

  constructor(private readonly options: Options) {
    this.atlas = nativeImage.createFromPath(options.iconPath)
    if (this.atlas.getSize().width !== 880 || this.atlas.getSize().height !== 418) throw Error('Invalid EWork menu bar icon')
    this.tray = new Tray(this.icon(0))
    this.tray.setToolTip('EWork Odyssey')
    this.tray.on('mouse-enter', () => void this.refresh())
    this.tray.on('click', () => void this.openMenu())
    this.tray.on('right-click', () => void this.openMenu())
  }

  setUnread(messages: number, center: number) {
    if (messages === this.messageCount && center === this.centerCount) return
    this.messageCount = messages
    this.centerCount = center
    const count = messages + center
    const english = this.options.english()
    this.tray.setImage(this.icon(count))
    this.tray.setToolTip(count ? `EWork Odyssey · ${english ? `${count} unread` : `${count} 条未读`}` : 'EWork Odyssey')
  }

  resetTasks() {
    this.generation++
    this.tasks = []
    this.pending = undefined
  }

  dispose() {
    this.disposed = true
    this.resetTasks()
    this.tray.destroy()
  }

  private icon(count: number) {
    const index = Math.min(100, Math.max(0, count))
    const width = index === 0 ? 35 : index < 10 ? 67 : index < 100 ? 74 : 86
    const crop = this.atlas.crop({ x: index % 10 * 88, y: Math.floor(index / 10) * 38, width, height: 38 })
    const icon = nativeImage.createEmpty()
    icon.addRepresentation({ scaleFactor: 2, buffer: crop.toPNG() })
    return icon
  }

  private refresh() {
    if (this.pending) return this.pending
    const generation = this.generation
    const pending = this.options.tasks().then(rows => {
      if (!this.disposed && this.generation === generation) this.tasks = rows
    }).catch(() => {}).finally(() => { if (this.pending === pending) this.pending = undefined })
    return this.pending = pending
  }

  private async openMenu() {
    if (this.menuPending || this.disposed) return
    this.menuPending = true
    let deadline: ReturnType<typeof setTimeout> | undefined
    try {
      await Promise.race([this.refresh(), new Promise<void>(resolve => { deadline = setTimeout(resolve, 480) })])
      if (this.disposed) return
      const english = this.options.english(), t = (zh: string, en: string) => english ? en : zh
      const entries = (running: boolean): MenuItemConstructorOptions[] => this.tasks.filter(row => row.running === running).slice(0, 6)
        .map(row => ({ label: cleanTitle(row.title), toolTip: row.title, click: () => this.options.openTask(row.target) }))
      const list = (running: boolean, empty: string) => {
        const rows = entries(running)
        return rows.length ? rows : [{ label: this.pending && !this.tasks.length ? t('正在读取任务…', 'Loading tasks…') : empty, enabled: false }]
      }
      const menu: MenuItemConstructorOptions[] = [{ label: t('打开 EWork Odyssey', 'Open EWork Odyssey'), click: this.options.openApp }]
      if (this.messageCount) menu.push({ label: t(`易沟通 · ${this.messageCount} 条未读`, `Messaging · ${this.messageCount} unread`), click: this.options.openMessaging })
      if (this.centerCount) menu.push({ label: t(`消息中心 · ${this.centerCount} 条未读`, `Notifications · ${this.centerCount} unread`), click: this.options.openCenter })
      menu.push({ type: 'separator' }, { label: t('正在进行', 'Running'), enabled: false },
        ...list(true, t('暂无进行中的任务', 'No tasks running')), { type: 'separator' },
        { label: t('最近任务', 'Recent tasks'), enabled: false }, ...list(false, t('暂无最近任务', 'No recent tasks')),
        { type: 'separator' }, { role: 'quit', label: t('退出 EWork Odyssey', 'Quit EWork Odyssey') })
      this.tray.popUpContextMenu(Menu.buildFromTemplate(menu))
    } finally {
      clearTimeout(deadline)
      this.menuPending = false
    }
  }
}
