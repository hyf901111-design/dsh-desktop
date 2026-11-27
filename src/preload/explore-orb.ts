import first from './explore-assets/orb-0.svg?inline'
import second from './explore-assets/orb-1.svg?inline'
import third from './explore-assets/orb-2.svg?inline'
import styles from './explore-orb.css?raw'

/** Three original Figma phases blend continuously, including without hover. */
export function createExploreOrb(doc:Document) {
  if (!doc.getElementById('odyssey-explore-orb-style')) {
    const style = doc.createElement('style')
    style.id = 'odyssey-explore-orb-style'
    style.textContent = styles
    doc.head.append(style)
  }
  const orb=doc.createElement('i');orb.className='odyssey-explore-orb';orb.setAttribute('aria-hidden','true')
  for(const source of [first,second,third]){const image=doc.createElement('img');image.src=source;image.alt='';image.width=40;image.height=40;image.draggable=false;orb.append(image)}
  return orb
}
