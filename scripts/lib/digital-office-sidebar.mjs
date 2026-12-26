// Keep native IDs, workspaces, archive rules and user titles. An office session
// has no ordinary turns, so the generic "blank except current" filter would
// otherwise hide it when + opens the next one. Never edit the backing store.
export function projectDigitalOfficeSessions(list, rows) {
  let byId
  for (const { id, title, status, updatedAt } of rows) {
    const native = list.byId[id]
    if (!native || native.id !== id || native.removed || native.origin === 'subagent') continue
    const custom = native.title?.trim()
    const named = custom && !['新应用', 'New App', '新会话', 'New session'].includes(custom)
    if (!native.blank && named) continue
    const label = named ? custom : status ? title + ' · ' + status : title
    byId ??= { ...list.byId }
    byId[id] = { ...native, blank: false, title: label, displayTitle: label, updatedAt: updatedAt || native.updatedAt }
  }
  return byId ? { ...list, byId } : list
}

function digitalOfficeSnapshot() {
  return window.dshDesktop?.appFactoryOfficeSessions?.() ?? '[]'
}

function subscribeDigitalOfficeSessions(listener) {
  document.addEventListener('sherlock:digital-office-sessions', listener)
  return () => document.removeEventListener('sherlock:digital-office-sessions', listener)
}

export function patchDigitalOfficeSidebar(source) {
  const marker = '/* ework:digital-office-sidebar:v1 */'
  if (source.includes(marker)) return source
  const list = 'function useBoardWorkspaceList(list) {'
  const switcher = 'function switcherWorkspaceGroups(snapshot, workspace, english) {'
  for (const anchor of [list, switcher]) {
    if (source.split(anchor).length !== 2) throw Error('Digital office sidebar anchor drifted: ' + anchor)
  }
  const helpers = [projectDigitalOfficeSessions, digitalOfficeSnapshot, subscribeDigitalOfficeSessions]
    .map(fn => fn.toString()).join('\n')
  return source.replace(list, `${marker}
${helpers}
${list}
  const office = (0, react.useSyncExternalStore)(subscribeDigitalOfficeSessions, digitalOfficeSnapshot);
  const original = list;
  list = (0, react.useMemo)(() => projectDigitalOfficeSessions(original, JSON.parse(office)), [original, office]);`)
    .replace(switcher, `${switcher}
  snapshot = projectDigitalOfficeSessions(snapshot, JSON.parse(digitalOfficeSnapshot()));`)
}
