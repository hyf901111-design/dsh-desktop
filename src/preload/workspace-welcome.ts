import styles from '../shared/workspace-welcome-dots.css?raw'

export const workspaceWelcomeDots = '<span class="ew-welcome-dots" aria-hidden="true"></span>'

export function mountWorkspaceWelcomeStyles(doc: Document) {
  if (doc.getElementById('ew-workspace-welcome-style')) return
  const style = doc.createElement('style')
  style.id = 'ew-workspace-welcome-style'
  style.textContent = styles
  doc.head.append(style)
}
