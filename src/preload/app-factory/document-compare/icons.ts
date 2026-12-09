const namespace = 'http://www.w3.org/2000/svg'
const rotations = { up: 180, left: 90, right: -90 }

export function icon(name: string) {
  const svg = document.createElementNS(namespace, 'svg')
  const use = document.createElementNS(namespace, 'use')
  const angle = rotations[name as keyof typeof rotations]
  svg.classList.add('icon')
  svg.setAttribute('aria-hidden', 'true')
  svg.setAttribute('focusable', 'false')
  use.setAttribute('href', `#compare-icon-${angle ? 'down' : name}`)
  if (angle) svg.style.rotate = `${angle}deg`
  svg.append(use)
  return svg
}
