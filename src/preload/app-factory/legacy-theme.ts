// Runs inside the preview. Adapt plain, single-palette releases in memory, leaving
// their snapshots and any authored theme, graphics or brand palette intact.
export function installFactoryLegacyColors() {
  function apply() {
    if (!document.body || document.querySelector('.od-app,.od-panel,.od-toolbar,.od-primary,.od-muted')) return
    const sheets = Array.from(document.styleSheets).filter(sheet => !sheet.ownerNode?.parentElement?.closest('svg') &&
      !(sheet.ownerNode as Element | null)?.hasAttribute('data-odyssey-native-ui'))
    const rules: CSSStyleRule[] = []
    function collect(list: CSSRuleList): boolean {
      for (const rule of list) {
        if (rule instanceof CSSMediaRule && /prefers-color-scheme/i.test(rule.conditionText)) return false
        if (rule instanceof CSSStyleRule) {
          if (/\[data-(?:(?:bs|odyssey)-)?theme\b|\.dark(?![\w-])/i.test(rule.selectorText) ||
              /var\(\s*--od-|light-dark\(|color-scheme:\s*(?:only|light dark|dark light)/i.test(rule.style.cssText)) return false
          rules.push(rule)
        } else if (rule instanceof CSSGroupingRule && !collect(rule.cssRules)) return false
      }
      return true
    }
    for (const sheet of sheets) {
      try { if (!collect(sheet.cssRules)) return } catch { return }
    }
    const neutralNames: Record<string, number> = { white:255, black:0, gray:128, grey:128, silver:192, whitesmoke:245, gainsboro:220 }
    const literal = (value: string) => {
      const rgb = /^rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/i.exec(value)
      if (!rgb) return Object.hasOwn(neutralNames, value) ? neutralNames[value] : undefined
      const channels = rgb.slice(1).map(Number)
      if (Math.max(...channels) - Math.min(...channels) > 46) return
      return .213 * channels[0]! + .715 * channels[1]! + .072 * channels[2]!
    }
    // Read the author’s page colour without the host stylesheet’s default body fill.
    const defaults = document.querySelector<HTMLStyleElement>('style[data-odyssey-native-ui]')?.sheet
    if (defaults) defaults.disabled = true
    let base: number | undefined
    try {
      base = literal(getComputedStyle(document.body).backgroundColor) ?? literal(getComputedStyle(document.documentElement).backgroundColor)
    } finally { if (defaults) defaults.disabled = false }
    const sourceDark = base !== undefined && base < 110
    function adapt(style: CSSStyleDeclaration, page: boolean) {
      for (const property of ['background-color','color','border-top-color','border-right-color','border-bottom-color','border-left-color']) {
        const original = style.getPropertyValue(property)
        const level = literal(original)
        if (level === undefined) continue
        const lightness = sourceDark ? 255 - level : level
        let token: string
        if (property === 'color') {
          if (lightness > 185) continue // Preserve reversed text on filled or branded controls.
          token = lightness < 87 ? '--od-text' : '--od-muted'
        } else if (property === 'background-color') {
          if (lightness < 148) continue
          token = page ? '--od-bg' : lightness > 225 ? '--od-surface' : '--od-hover'
        } else {
          token = '--od-border'
        }
        const alternate = 'var(' + token + ')'
        const pair = sourceDark ? [alternate, original] : [original, alternate]
        style.setProperty(property, 'light-dark(' + pair.join(', ') + ')', style.getPropertyPriority(property))
      }
    }
    for (const rule of rules) {
      if (!/(?:^|[\s>,])(?:svg|canvas|img|path|circle|rect)(?:$|[\s:[.#,])/i.test(rule.selectorText))
        adapt(rule.style, /^(?:html|body|:root)$/.test(rule.selectorText))
    }
    for (const node of document.querySelectorAll<HTMLElement>('[style]')) {
      if (node instanceof HTMLElement && !node.closest('svg,canvas,picture')) adapt(node.style, node === document.body || node === document.documentElement)
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', apply, { once:true })
  else apply()
}
