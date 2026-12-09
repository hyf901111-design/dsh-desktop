export const MENU_BAR_OPEN = 'desktop:menu-bar-open'
export const MENU_BAR_RECENCY = 'desktop:menu-bar-recency'
export type MenuBarTarget = { kind: 'session' | 'scheduled' | 'messaging'; id: string }

export type MenuBarTask = {
  target: MenuBarTarget
  title: string
  time: number
  running: boolean
}
