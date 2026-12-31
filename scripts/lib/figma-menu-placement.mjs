export function placeFigmaMenu(rect, width, height, viewportWidth, viewportHeight, side, align) {
  const margin = 12, gap = 8;
  const menuWidth = Math.min(width, Math.max(0, viewportWidth - margin * 2));
  const below = Math.max(0, viewportHeight - rect.bottom - gap - margin);
  const above = Math.max(0, rect.top - gap - margin);
  let left = align === 'end' ? rect.right - menuWidth : rect.left;
  let top, maxHeight;
  if (side === 'right') {
    left = rect.right + gap + menuWidth <= viewportWidth - margin ? rect.right + gap : rect.left - menuWidth - gap;
    maxHeight = Math.max(0, viewportHeight - margin * 2);
    top = Math.max(margin, Math.min(rect.top, viewportHeight - Math.min(height, maxHeight) - margin));
  } else {
    const preferAbove = side === 'top';
    const up = preferAbove ? (above >= height || above >= below) : (below < height && above > below);
    maxHeight = up ? above : below;
    top = up ? rect.top - gap - Math.min(height, maxHeight) : rect.bottom + gap;
  }
  return {left:Math.max(margin, Math.min(left, viewportWidth - menuWidth - margin)),top:Math.max(margin,top),maxHeight,maxWidth:Math.max(0,viewportWidth-margin*2)};
}

// Injected alongside placeFigmaMenu into both builds of the shared Menu.
// DOMRects are visual pixels, whereas offset sizes and the edge policy use
// the unscaled desktop. Settings already inherits the desktop transform.
function placeFigmaPortal(rect, list, side, align) {
  const width = list?.offsetWidth ?? 0, height = list?.offsetHeight ?? 0;
  const vw = window.innerWidth, vh = window.innerHeight;
  const doc = list?.ownerDocument;
  const root = doc?.documentElement.hasAttribute('data-town-depth') && doc.getElementById('root');
  const bodyPortal = list?.parentElement === doc?.body;
  if (!root || (!bodyPortal && !root.contains(list)))
    return placeFigmaMenu(rect, width, height, vw, vh, side, align);
  const glass = root.getBoundingClientRect();
  const scale = glass.width / vw || 1;
  const pos = placeFigmaMenu({
    left: (rect.left - glass.left) / scale, right: (rect.right - glass.left) / scale,
    top: (rect.top - glass.top) / scale, bottom: (rect.bottom - glass.top) / scale
  }, width, height, vw, vh, side, align);
  if (!bodyPortal) return pos;
  return {...pos, left: glass.left + pos.left * scale, top: glass.top + pos.top * scale,
    transformOrigin: '0 0', scale: String(scale)};
}

export function patchFigmaMenuPlacement(source, bundled = false) {
  const marker='/* odyssey:menu-edge-placement:20261231 */';
  if(source.includes(marker))return source;
  const previous=source.indexOf('/* odyssey:menu-edge-placement:20260912 */');
  const fn=bundled?'function Y3(':'function Menu(';
  const start=source.indexOf(fn);
  const anchor=previous<0
    ? (bundled?'const le=12,he=window.innerWidth':'const MARGIN = 12;')
    : (bundled?'Q(placeFigmaMenu(':'setFixedPos(placeFigmaMenu(');
  const begin=source.indexOf(anchor,start);
  const finish=source.indexOf(bundled?'};return q()':'\n\t\t};',begin);
  if(start<0||previous>=start||begin<0||finish<0)throw Error('Shared Menu placement boundary drifted');
  const replacement=bundled
    ? 'Q(placeFigmaPortal(ce,B.current,g,p))'
    : 'setFixedPos(placeFigmaPortal(r,listRef.current,side,align));';
  const helpers=[marker,placeFigmaMenu.toString(),placeFigmaPortal.toString(),''].join('\n');
  return source.slice(0,previous<0?start:previous)+helpers+source.slice(start,begin)+replacement+source.slice(finish);
}
