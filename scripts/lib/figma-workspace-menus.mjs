// A manually ordered workspace can place the active conversation below its preview.
function visibleWorkspaceSessions(rows, current, limit) {
  const preview = rows.slice(0, limit)
  if (!current || preview.some(row => row.id === current)) return preview
  const selected = rows.find(row => row.id === current)
  return selected ? [...preview.slice(0, limit - 1), selected] : preview
}

export function patchFigmaWorkspaceMenus(source) {
  source = patchNewChatWorkspaceIntent(patchSessionEntryActions(patchWorkspaceFolderActions(source)))
  const marker = '/* odyssey:workspace-menu-search:20260912 */'
  const exact = (before, after) => {
    if (source.split(before).length !== 2) throw Error('Workspace menu anchor drifted: '+before.slice(0,60))
    source = source.replace(before, after)
  }
  const preview = 'group.sessions.slice(0, COLLAPSED_SESSION_LIMIT)'
  const selectedPreview = 'visibleWorkspaceSessions(group.sessions, current, COLLAPSED_SESSION_LIMIT)'
  if (!source.includes(selectedPreview)) {
    exact('const COLLAPSED_SESSION_LIMIT = 5;', visibleWorkspaceSessions.toString() + '\nconst COLLAPSED_SESSION_LIMIT = 5;')
    exact(preview, selectedPreview)
  }
  for (const [key, oldLabels, label] of [
    ['session.new', ['新会话', '新对话'], '新工作'],
    ['session.new', ['New Session', 'New chat'], 'New work'],
    ['actions.newSession.aria', ['在“{name}”中新建会话'], '在“{name}”中新建工作'],
    ['actions.newSession.aria', ['New session in {name}'], 'New work in {name}'],
  ]) {
    const entry = value => JSON.stringify(key) + ': ' + JSON.stringify(value)
    if (!source.includes(entry(label))) {
      const previous = oldLabels.find(value => source.includes(entry(value)))
      exact(entry(previous ?? oldLabels[0]), entry(label))
    }
  }
  const addWorkspaceLabel = '"aria-label": t("workspace.add"),'
  const addWorkspaceAction = '"data-sidebar-add-workspace": "",'
  if (!source.includes(addWorkspaceAction)) exact(addWorkspaceLabel, addWorkspaceLabel + '\n' + addWorkspaceAction)
  // The directory button stays mounted but has no bounds in filtered or recent
  // views. Reuse the native picker and anchor it to the visible action instead.
  const anchor = '() => anchorRef?.current?.getBoundingClientRect() ?? null, [anchorRef]'
  if (source.includes(anchor)) exact(anchor, `() => {
    const original = anchorRef?.current;
    const shortcut = original?.ownerDocument?.querySelector('[data-sidebar-create="new-workspace"]:not([hidden]), [data-navigation-app="new-workspace"]:not([hidden])');
    const rect = original?.getBoundingClientRect();
    return shortcut && (!rect?.width || shortcut === original.ownerDocument.activeElement) ? shortcut.getBoundingClientRect() : rect ?? null;
  }, [anchorRef]`)
  if (source.includes(marker)) return source
  exact('const workspaceSnapshot = useWorkspaces((state) => state);', `const workspaceSnapshot = useWorkspaces((state) => state);
      ${marker}
      const [query,setQuery] = (0,react.useState)('');
      (0,react.useEffect)(()=>{if(!open)setQuery('');},[open]);
      const chinese = t('menu.addWorkspace').includes('工作区');
      const searchText = chinese ? '搜索工作区…' : 'Search workspaces…';`)
  exact('const items = pinAdd ? workspaces.map((workspace) => ({', 'const items = pinAdd ? workspaces.filter(workspace=>workspace.title.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())).map((workspace) => ({')
  exact('label: workspace.title,\n\t\t\t\ticon: (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.IconFolderClose16, { size: 16 }),','label: workspace.title,')
  const emptyCheck = source.includes('const menuIsEmpty = items.length === 0 && !allowStandalone;')
    ? 'const menuIsEmpty = items.length === 0 && !allowStandalone;'
    : 'const menuIsEmpty = items.length === 0;'
  exact(emptyCheck, `if(pinAdd) {
        if(items.length===0)items.push({type:'label',id:'workspace-empty',text:chinese ? '没有匹配的工作区' : 'No matching workspaces'});
        items.unshift({type:'label',id:'workspace-search',text:(0,react_jsx_runtime.jsx)('input',{
          type:'search',className:'odyssey-workspace-search',value:query,placeholder:searchText,'aria-label':searchText,
          autoFocus:true,onInput:event=>setQuery(event.currentTarget.value)
        })});
      }
      ${emptyCheck}`)
  exact('className: "srb-navigation-menu", open,','className: "odyssey-view-menu", open,')
  exact('"groupBy.label": "分组方式",','"groupBy.label": "显示方式",')
  exact('"orderBy.label": "排序方式",','"orderBy.label": "排序",')
  return source
}

function patchNewChatWorkspaceIntent(source) {
  const marker = '/* odyssey:workspace-new-chat-intent:v1 */'
  const before = 'ctx.workspaces.startSession(workspaceId);'
  const legacy = marker + '\nctx.workspaces.startSession(workspaceId, Object.assign((sessionId) => {\nwindow.dispatchEvent(new CustomEvent("sherlock:conversation-initial-chat", { detail: { sessionId } }));\n}, { canReuse: id => window[Symbol.for("sherlock:initial-chat-reuse")]?.canReuse(id) === true }));'
  const dismissHome = intent => intent.replace('window.dispatchEvent', 'document.dispatchEvent(new CustomEvent("sherlock:sidebar-home-opened"));\nwindow.dispatchEvent')
  const recentIntent = legacy.replace('{ sessionId }', '{ sessionId, newChat: true }')
  const after = dismissHome(recentIntent)
  if (source.includes('/* odyssey:workspace-new-chat-intent:')) {
    if (source.split(marker).length !== 2) throw Error('Workspace New Chat intent hook drifted')
    if (source.split(after).length === 2) return source
    for (const previous of [legacy, dismissHome(legacy), recentIntent]) {
      if (source.split(previous).length === 2) return source.replace(previous, after)
    }
    throw Error('Workspace New Chat intent hook drifted')
  }
  if (source.split(before).length !== 2) throw Error('Workspace New Chat intent anchor drifted')
  return source.replace(before, after)
}

function patchWorkspaceFolderActions(source) {
  const marker = '/* odyssey:workspace-folder-actions:v1 */'
  if (source.includes(marker)) return source
  const start = source.indexOf('function workspaceMenuItems(t) {')
  const end = source.indexOf('\n\t\t}', start)
  if (start < 0 || end < start) throw Error('Workspace folder menu boundary missing')
  let menu = source.slice(start, end + 5)
  for (const [key, id, icon] of [['openInFinder', 'finder', 'IconFolderOpenOutline16'], ['rename', 'rename', 'IconEditOutline16'], ['delete.workspace', 'delete', 'IconTrashOutline16']]) {
    const before = `label: t("${key}"),\n\t\t\t\ticon: (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.${icon}, {})`
    if (menu.split(before).length !== 2) throw Error('Workspace folder action anchor drifted: ' + id)
    menu = menu.replace(before, `label: (0, react_jsx_runtime.jsx)("span", { "data-odyssey-workspace-folder-action": "${id}", children: t("${key}") })`)
  }
  menu = menu.replace('id: "delete",', 'type: "separator", id: "workspace-delete-separator"\n            }, {\n                id: "delete",')
  return source.slice(0, start) + marker + '\n\t\t' + menu + source.slice(end + 5)
}

function patchSessionEntryActions(source) {
  const marker = '/* odyssey:session-entry-actions:v1 */'
  if (source.includes(marker)) return source
  const start = source.indexOf('const sessionMenuItems = [')
  const end = source.indexOf('\n\t\t\t];', start)
  if (start < 0 || end < start) throw Error('Session entry menu boundary missing')
  let menu = source.slice(start, end + 6)
  for (const [key, id, icon, props] of [['rename', 'rename', 'IconEditOutline16', '{}'], ['menu.fork', 'fork', 'IconBranchOutline16', '{}'], ['menu.archiveSession', 'archive', 'IconArchiveOutline20', '{ size: 16 }']]) {
    const before = `label: t("${key}"),\n\t\t\t\t\ticon: (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.${icon}, ${props})`
    if (menu.split(before).length !== 2) throw Error('Session entry action anchor drifted: ' + id)
    menu = menu.replace(before, `label: (0, react_jsx_runtime.jsx)("span", { "data-odyssey-session-entry-action": "${id}", children: t("${key}") })`)
  }
  menu = menu.replace('id: "archive",', 'type: "separator", id: "session-archive-separator"\n                }, {\n                    id: "archive",')
  return source.slice(0, start) + marker + '\n\t\t\t' + menu + source.slice(end + 6)
}
