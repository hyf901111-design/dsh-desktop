import paths from './figma-settings-assets/nav-icons.json'

/** Matches the native settings rows rendered by patchFigmaSettingsGeneral. */
export function settingsNavIcon(document: Document, name: 'back' | 'account' | 'memory') {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.classList.add('VOzbGW_navIcon')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  svg.setAttribute('fill', 'currentColor')
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  path.setAttribute('fill-rule', 'evenodd')
  path.setAttribute('d', paths[name])
  svg.append(path)
  return svg
}
