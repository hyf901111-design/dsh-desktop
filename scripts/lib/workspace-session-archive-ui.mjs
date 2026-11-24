// These functions are installed inside the pinned WorkspaceBrowser bundle.
// They use its existing React instance, native modal, store and locale.
function ArchiveList({ useSessions, workspaces, archived, deleted, t, busy, act, confirm }) {
  const h = react.createElement
  const byId = useSessions(state => state.byId)
  const [query, setQuery] = react.useState("")
  const [limit, setLimit] = react.useState(40)
  const rows = react.useMemo(() => {
    const hidden = new Set(deleted)
    const folders = new Map()
    for (const folder of workspaces) for (const id of folder.sessionIds) folders.set(id, folder.title)
    return archived.filter(id => !hidden.has(id)).reverse().map(id => {
      const session = byId[id]
      const title = session?.title?.trim() || (session && sessionTitle(session)) || id
      return { id, title, folder: folders.get(id) ?? t("archive.ungrouped") }
    })
  }, [archived, deleted, workspaces, byId, t])
  const needle = query.trim().toLocaleLowerCase()
  const hits = rows.filter(row => [row.title, row.folder, row.id].some(text => text.toLocaleLowerCase().includes(needle)))
  return h("div", { className: "odyssey-session-archive" },
    h("input", { type: "search", autoFocus: true, className: WorkspaceBrowser_module_css_default.renameInput,
      placeholder: t("archive.search"), "aria-label": t("archive.search"), value: query,
      onChange: event => { setQuery(event.target.value); setLimit(40) } }),
    h("ul", { "aria-label": t("archive.title") }, hits.slice(0, limit).map(row => h("li", { key: row.id },
      h("div", { className: "odyssey-archive-name" }, h("strong", { title: row.title }, row.title), h("small", { title: row.folder }, row.folder)),
      h("button", { type: "button", disabled: busy, onClick: () => act(row.id, "restore") }, t("archive.restore")),
      h("button", { type: "button", disabled: busy, onClick: () => confirm(row) }, t("archive.remove"))))),
    !hits.length && h("p", null, t(rows.length ? "archive.noMatch" : "archive.empty")),
    hits.length > limit && h("button", { type: "button", onClick: () => setLimit(limit + 40) }, t("archive.more")))
}

function useSessionArchive(archiveSession, t) {
  const [open, setOpen] = react.useState(false)
  const [target, setTarget] = react.useState(null)
  const [notice, setNotice] = react.useState(null)
  const [error, setError] = react.useState("")
  const [busy, setBusy] = react.useState(false)
  const lock = react.useRef(false)
  const show = () => { setNotice(null); setError(""); setOpen(true) }
  const confirm = row => { setNotice(null); setError(""); setTarget(row) }
  const close = () => {
    if (lock.current) return
    setError("")
    if (target) setTarget(null)
    else setOpen(false)
  }
  const act = async (id, action) => {
    if (lock.current) return
    lock.current = true
    setBusy(true); setError(""); setNotice(null)
    try {
      await archiveSession(id, action)
      setTarget(null)
      setNotice(action)
    } catch (reason) {
      const detail = String(reason?.message ?? reason)
      setError(detail.includes("session-busy") ? t("archive.busy") : detail.includes("session-management-unavailable") ? t("archive.unavailable") : t("archive.failure") + " " + detail)
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  return { open, target, busy, notice, error, act, close, confirm, show, dismiss: () => { setNotice(null); setError("") } }
}

function ArchiveControls({ manager, useSessions, workspaces, archived, deleted, t }) {
  const h = react.createElement
  const { Button, Modal } = _deepseek_ai_dsh_client_ui_primitives
  const { open, target, busy, notice, error, act, close, confirm, show, dismiss } = manager
  const feedback = error || notice ? h("div", { className: "odyssey-archive-notice", "data-toast": !open && !target || undefined, role: error ? "alert" : "status" },
    h("span", null, error || t("archive.done." + notice)),
    notice === "archive" && h("button", { type: "button", onClick: show }, t("archive.view")),
    h("button", { type: "button", "aria-label": t("close"), onClick: dismiss }, "×")) : null
  if (!open && !target) return feedback
  return h(Modal, {
    open: true, onClose: close, closeLabel: t("close"), title: t(target ? "archive.deleteSession" : "archive.title"),
    description: target ? t("archive.confirm", { name: target.title }) : undefined,
    footer: target ? h(react.Fragment, null,
      h(Button, { variant: "outline", disabled: busy, onClick: close }, t("cancel")),
      h(Button, { variant: "outline", className: WorkspaceBrowser_module_css_default.deleteAction, disabled: busy, onClick: () => act(target.id, "delete") }, t("archive.deleteSession"))) : undefined
  }, !target && h(ArchiveList, { useSessions, workspaces, archived, deleted, t, busy, act, confirm }), feedback)
}

const messages = {
  title: ["会话归档", "Session archive"], shortcut: ["归档", "Archive"],
  deleteSession: ["删除会话", "Delete session"],
  remove: ["删除", "Delete"], restore: ["恢复", "Restore"], view: ["查看归档", "View archive"],
  confirm: ["删除「{name}」？此会话将从客户端移除，无法恢复。工作区的文件会保留。", "Delete “{name}”? This removes the session from the client permanently. Workspace files are kept."],
  empty: ["暂无已归档会话", "No archived sessions"], noMatch: ["没有匹配的会话", "No matching sessions"],
  search: ["搜索会话或工作区", "Search sessions or workspaces"], ungrouped: ["未分组", "Ungrouped"],
  more: ["显示更多", "Show more"], busy: ["请等待会话中的任务结束后再删除。", "Wait for the session task to finish before deleting."],
  failure: ["操作失败。", "Action failed."], unavailable: ["当前服务尚不支持会话管理。", "Session management is unavailable on this host."],
  "done.archive": ["已移至会话归档", "Moved to the session archive"], "done.delete": ["已删除会话", "Session deleted"],
  "done.restore": ["会话已恢复到工作区列表", "Session restored to the workspace list"]
}

export function patchArchiveUI(replace) {
  const jsx = '(0, react_jsx_runtime.jsx)'
  for (const [i, lang] of ["归档会话", "Archive session"].entries()) {
    const anchor = '"menu.archiveSession": "' + lang + '",'
    replace(anchor, anchor + '\n' + Object.entries(messages).map(([key, values]) => JSON.stringify("archive." + key) + ": " + JSON.stringify(values[i]) + ",").join('\n'))
  }
  const archiveLabel = 'label: ' + jsx + '("span", { "data-odyssey-session-entry-action": "archive", children: t("menu.archiveSession") })'
  replace(archiveLabel, archiveLabel + '\n }, { id: "delete", danger: true, label: ' + jsx + '("span", { "data-odyssey-session-entry-action": "delete", children: t("archive.deleteSession") })')
  replace('if (id === "archive") onArchive(node.id);', 'if (id === "archive" || id === "delete") onArchive(node.id, id, title);')
  replace('function WorkspaceBrowser({', [ArchiveList, useSessionArchive, ArchiveControls].map(fn => fn.toString()).join('\n') + '\n function WorkspaceBrowser({')
  replace('const onSessionArchive = (sessionId) => {\n\t\t\t\tarchiveSession(sessionId).catch((reason) => {\n\t\t\t\t\tconsole.warn("session archive rejected:", reason);\n\t\t\t\t});\n\t\t\t};',
    `const archiveManager = useSessionArchive(archiveSession, t);
      const deletedSessionIds = useWorkspaces(state => state.deletedSessionIds);
      const onSessionArchive = (id, action, title) => {
        if (action === "delete") archiveManager.confirm({ id, title });
        else archiveManager.act(id, "archive");
      };`)
  const plus = 'directoryFlowAvailable && ' + jsx + '(_deepseek_ai_dsh_client_ui_primitives.Tooltip, {\n\t\t\t\t\t\t\t\t\tlabel: t("workspace.add"),'
  replace(plus, `react.createElement(_deepseek_ai_dsh_client_ui_primitives.Tooltip, {
      label: t("archive.title"), side: "bottom",
      children: react.createElement("button", {type: "button", className: WorkspaceBrowser_module_css_default.iconButton + (wide ? " odyssey-archive-shortcut" : ""),
        "aria-label": t("archive.title"), onClick: archiveManager.show
      }, react.createElement(_deepseek_ai_dsh_client_ui_primitives.IconArchiveOutline20, {size: 16}), wide && t("archive.shortcut"))
    }), ` + plus)
  const modal = jsx.replace('.jsx)', '.jsxs)') + '(_deepseek_ai_dsh_client_ui_primitives.Modal, {\n\t\t\t\t\t\topen: renameTarget'
  replace(modal, 'react.createElement(ArchiveControls, {manager: archiveManager, useSessions, workspaces, archived: archivedSessionIds, deleted: deletedSessionIds, t}),\n' + modal)
  replace('archiveSession: async (sessionId) => {\n\t\t\t\t\tawait ctx.workspaces.archiveSession(sessionId);', 'archiveSession: async (sessionId, action) => {\n await ctx.workspaces.archiveSession(sessionId, action);')
}
