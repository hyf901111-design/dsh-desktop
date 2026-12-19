import { readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
import { desktopMenuCommands, isDesktopMenuCommand } from '../src/shared/desktop-menu'

describe('Windows Odyssey shell', () => {
  it('uses the shared window controls on a frameless Windows main window', async () => {
    const main = await readFile('src/main/index.ts', 'utf8')
    const preload = await readFile('src/preload/index.ts', 'utf8')

    expect(main).toContain("const isWindows = process.platform === 'win32'")
    expect(main).toContain('const useDesktopWindowControls = isWindows || isLinux')
    expect(main).toContain('frame: !isMacOS && !useDesktopWindowControls')
    expect(main).toContain("titleBarStyle: 'hidden' as const, titleBarOverlay: false")
    expect(main).toContain('if (useDesktopWindowControls) installDesktopWindowControls(window)')
    expect(main).toContain('window.setMenuBarVisibility(false)')
    expect(main).not.toContain('window.setTitleBarOverlay(')
    expect(preload).toMatch(/if \(useDesktopWindowControls\) \{\s+window.addEventListener\('unload', mountDesktopWindowControls/)
    expect(preload).not.toContain('mountWindowsTitlebar')
  })

  it('enables Explore and the home wallpaper in the Windows preload', async () => {
    const preload = await readFile('src/preload/index.ts', 'utf8')

    expect(preload).toContain("const useDesktopWindowControls = process.platform === 'linux' || process.platform === 'win32'")
    expect(preload).toContain("const useOdysseyShell = process.platform === 'darwin' || useDesktopWindowControls")
    expect(preload).toContain('useOdysseyShell ? mountExploreMenu')
    expect(preload).toMatch(/\{ explore: useOdysseyShell(?:,| \})/)
    expect(preload).toContain('mountHomeThemes(document,')
  })

  it('accepts only the fixed menu command allowlist', async () => {
    const main = await readFile('src/main/index.ts', 'utf8')

    expect(desktopMenuCommands).not.toContain('connect-phone')
    expect(desktopMenuCommands).toContain('check-for-updates')
    expect(desktopMenuCommands).toContain('toggle-fullscreen')
    expect(isDesktopMenuCommand('copy')).toBe(true)
    expect(isDesktopMenuCommand('connect-phone')).toBe(false)
    expect(isDesktopMenuCommand('run-shell-command')).toBe(false)
    expect(isDesktopMenuCommand({ command: 'quit' })).toBe(false)
    expect(main).toContain("ipcMain.handle('desktop-menu:execute'")
    expect(main).toContain('assertTrustedMainWindowEvent(event, mainWindow)')
    expect(main).toContain('if (!isDesktopMenuCommand(command))')
  })
})
