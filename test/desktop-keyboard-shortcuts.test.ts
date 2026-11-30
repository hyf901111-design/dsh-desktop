import { describe, expect, it } from 'vitest'
import { formatDesktopShortcut, primaryShortcutModifier } from '../src/shared/keyboard-shortcuts'
import { boardSelectionMode } from '../src/preload/app-factory/board-selection'

const ctrl = { ctrlKey: true, metaKey: false, shiftKey: false }
const command = { ctrlKey: false, metaKey: true, shiftKey: false }

describe('desktop shortcuts', () => {
  it('uses Ctrl for Linux on both x86_64 and ARM64', () => {
    for (const platform of ['Linux x86_64', 'Linux aarch64', 'linux']) {
      expect(primaryShortcutModifier(ctrl, platform)).toBe(true)
      expect(primaryShortcutModifier(command, platform)).toBe(false)
      expect(boardSelectionMode(ctrl, platform)).toBe('toggle')
      expect(boardSelectionMode(command, platform)).toBe('replace')
      expect(formatDesktopShortcut('⇧⌘T', platform)).toBe('Ctrl+Shift+T')
      expect(formatDesktopShortcut('⌥⌘B', platform)).toBe('Ctrl+Alt+B')
    }
  })

  it('preserves native Mac shortcut rendering and Command gestures', () => {
    expect(primaryShortcutModifier(command, 'MacIntel')).toBe(true)
    expect(boardSelectionMode(ctrl, 'darwin')).toBe('replace')
    expect(boardSelectionMode(command, 'darwin')).toBe('toggle')
    expect(boardSelectionMode({ ...ctrl, shiftKey: true }, 'darwin')).toBe('add')
    expect(formatDesktopShortcut('⇧⌘T', 'MacIntel')).toBe('⇧⌘T')
    expect(formatDesktopShortcut('Ctrl+Y', 'Win32')).toBe('Ctrl+Y')
  })
})
