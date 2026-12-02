import menuMaterial from './desktop-menu-material.css?raw'

export function mountDesktopMenuMaterial(document: Document): void {
  if (document.documentElement.hasAttribute('data-ework-splash') || document.getElementById('sherlock-desktop-menu-material')) return

  const style = document.createElement('style')
  style.id = 'sherlock-desktop-menu-material'
  style.textContent = menuMaterial
  document.documentElement.appendChild(style)
}
