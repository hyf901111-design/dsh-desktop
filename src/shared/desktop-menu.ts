export const desktopMenuCommands = [
  'restart-harness',
  'show-harness-log',
  'stop-computer-use',
  'check-for-updates',
  'undo',
  'redo',
  'cut',
  'copy',
  'paste',
  'select-all',
  'reload',
  'toggle-devtools',
  'zoom-reset',
  'zoom-in',
  'zoom-out',
  'toggle-fullscreen',
  'about',
  'quit'
] as const

export type DesktopMenuCommand = (typeof desktopMenuCommands)[number]

export const desktopComputerActivityChannel = 'desktop-computer:activity'
export const desktopComputerStateChannel = 'desktop-computer:state'
export const windowsComputerStopAccelerator = 'CommandOrControl+Shift+F12'

const desktopMenuCommandSet = new Set<string>(desktopMenuCommands)

export function isDesktopMenuCommand(value: unknown): value is DesktopMenuCommand {
  return typeof value === 'string' && desktopMenuCommandSet.has(value)
}
