const isMacKeyboard = (platform: string) => /^(?:darwin|mac)/i.test(platform)
const keyboardPlatform = () => globalThis.navigator?.platform ?? ''

export function primaryShortcutModifier(
  event: Pick<KeyboardEvent, 'ctrlKey' | 'metaKey'>,
  platform = keyboardPlatform()
): boolean {
  return isMacKeyboard(platform) ? event.metaKey : event.ctrlKey
}

export function formatDesktopShortcut(label: string, platform = keyboardPlatform()): string {
  if (isMacKeyboard(platform)) return label
  const match = /^([⌘⌃⇧⌥]+)\s*(\S.*)$/u.exec(label)
  const modifiers = match?.[1]
  const key = match?.[2]
  if (!modifiers || !key) return label
  const keys = [
    ...(modifiers.includes('⌘') || modifiers.includes('⌃') ? ['Ctrl'] : []),
    ...(modifiers.includes('⇧') ? ['Shift'] : []),
    ...(modifiers.includes('⌥') ? ['Alt'] : []),
    key
  ]
  return keys.join('+')
}
