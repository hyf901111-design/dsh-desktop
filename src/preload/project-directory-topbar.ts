import { sheetIcon } from './spreadsheet/icons'
import styles from './app-factory/project-directory.css?raw'

export function mountProjectDirectoryTopbar(header: HTMLElement, back: HTMLButtonElement) {
  const doc = header.ownerDocument
  if (!doc.getElementById('ew-project-directory-style')) {
    const style = doc.createElement('style')
    style.id = 'ew-project-directory-style'
    style.textContent = styles
    doc.head.append(style)
  }
  const brand = doc.createElement('span')
  const icon = doc.createElement('i')
  const title = doc.createElement('span')
  header.classList.add('af-directory-topbar')
  back.classList.add('af-directory-back')
  back.innerHTML = sheetIcon('left', 17)
  brand.className = 'af-directory-brand'
  icon.setAttribute('aria-hidden', 'true')
  brand.append(icon, title)
  header.append(back, brand)
  return (label: string, mask: string, backLabel: string) => {
    title.textContent = label
    icon.style.maskImage = mask
    back.title = backLabel
    back.setAttribute('aria-label', backLabel)
  }
}
