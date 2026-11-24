// These functions are installed inside the pinned WorkspaceBrowser bundle.
// They use its existing React instance, native modal, store and locale.
function ArchiveList({ useSessions, workspaces, archived, deleted, t, busy, act, confirm, readHistory }) {
  const h = react.createElement
  const byId = useSessions(state => state.byId)
  const [query, setQuery] = react.useState("")
  const [preview, setPreview] = react.useState(null)
  const [limit, setLimit] = react.useState(40)
  const rows = react.useMemo(() => {
    const hidden = new Set(deleted)
    const folders = new Map()
    for (const folder of workspaces) for (const id of folder.sessionIds) folders.set(id, folder.title)
    return archived.filter(id => !hidden.has(id)).reverse().map(id => {
      const session = byId[id]
      const title = session?.title?.trim() || (session && sessionTitle(session)) || id
      return { id, title, updated: session?.updatedAt, folder: folders.get(id) ?? t("archive.ungrouped") }
    })
  }, [archived, deleted, workspaces, byId, t])
  const needle = query.trim().toLocaleLowerCase()
  const hits = rows.filter(row => [row.title, row.folder, row.id].some(text => text.toLocaleLowerCase().includes(needle)))
  return h("div", { className: "odyssey-session-archive" },
    h("input", { type: "search", autoFocus: true, className: WorkspaceBrowser_module_css_default.renameInput,
      placeholder: t("archive.search"), "aria-label": t("archive.search"), value: query,
      onChange: event => { setQuery(event.target.value); setLimit(40) } }),
    h("ul", { "aria-label": t("archive.title") }, hits.slice(0, limit).map(row => h("li", { key: row.id },
      h("div", { className: "odyssey-archive-name" }, h("button", { type: "button", className: "odyssey-archive-preview-link", title: row.title,
        "aria-expanded": preview === row.id, onClick: () => setPreview(preview === row.id ? null : row.id) }, row.title),
        h("small", { title: row.folder }, row.folder,
          Number.isFinite(row.updated) && " · " + t("archive.lastActive") + " " + new Date(row.updated).toLocaleDateString(t("archive.title") === "会话归档" ? "zh-CN" : "en-US"))),
      h("button", { type: "button", disabled: busy, onClick: () => act(row.id, "restore") }, t("archive.restore")),
      h("button", { type: "button", disabled: busy, onClick: () => confirm(row) }, t("archive.remove")),
      preview === row.id && h(ArchivePreview, { key: row.id, id: row.id, readHistory, t })))),
    !hits.length && h("p", null, t(rows.length ? "archive.noMatch" : "archive.empty")),
    hits.length > limit && h("button", { type: "button", onClick: () => setLimit(limit + 40) }, t("archive.more")))
}

// Read the last page without opening the session or changing its archive state.
function ArchivePreview({ id, readHistory, t }) {
  const h = react.createElement
  const [rows, setRows] = react.useState(null)
  const [failed, setFailed] = react.useState(false)
  react.useEffect(() => {
    const controller = new AbortController()
    readHistory(id, controller.signal).then(events => {
      if (controller.signal.aborted) return
      setRows(events.flatMap(({ event }) => {
        const human = event.type === "user/message" && event.data.source?.kind === "user"
        const assistant = event.type === "assistant/message"
        if (!human && !assistant) return []
        const content = human ? event.data.content : event.data.message?.content
        const text = content?.filter(part => part.type === "text").map(part => part.text).join("\n")
        return text?.trim() ? [{ key: event.seq, human, text }] : []
      }))
    }).catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => controller.abort()
  }, [id, readHistory])
  return h("section", { className: "odyssey-archive-preview", "aria-label": t("archive.preview") },
    h("h3", null, t("archive.preview")),
    failed || !rows?.length ? h("p", {role:"status"}, t(failed ? "archive.previewFailed" : rows ? "archive.noText" : "archive.loading"))
      : rows.map(row => h("p", {key:row.key}, h("strong", null, t(row.human ? "archive.you" : "archive.assistant")), row.text)))
}

function useSessionArchive(archiveSession, t) {
  const [target, setTarget] = react.useState(null)
  const [notice, setNotice] = react.useState(null)
  const [error, setError] = react.useState("")
  const [busy, setBusy] = react.useState(false)
  const lock = react.useRef(false)
  const show = () => { setNotice(null); setError(""); document.dispatchEvent(new Event("ework-open-session-archive")) }
  const confirm = row => { setNotice(null); setError(""); setTarget(row) }
  const close = () => {
    if (lock.current) return
    setError("")
    setTarget(null)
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
  return { target, busy, notice, error, act, close, confirm, show, dismiss: () => { setNotice(null); setError("") } }
}

function ArchiveControls({ manager, t, settings = false }) {
  const h = react.createElement
  const { Button, Modal } = _deepseek_ai_dsh_client_ui_primitives
  const { target, busy, notice, error, act, close, show, dismiss } = manager
  const feedback = error || notice ? h("div", { className: "odyssey-archive-notice", "data-toast": !settings && !target || undefined, role: error ? "alert" : "status" },
    h("span", null, error || t("archive.done." + notice)),
    notice === "archive" && h("button", { type: "button", onClick: show }, t("archive.view")),
    h("button", { type: "button", "aria-label": t("close"), onClick: dismiss }, "×")) : null
  if (!target) return feedback
  const buttons = h(react.Fragment, null,
    h(Button, { variant: "outline", autoFocus:true, disabled: busy, onClick: close }, t("cancel")),
    h(Button, { variant: "outline", className: WorkspaceBrowser_module_css_default.deleteAction, disabled: busy, onClick: () => act(target.id, "delete") }, t("archive.deleteSession")))
  const description = t("archive.confirm", { name: target.title })
  if (settings) return h("section", { role:"alertdialog", "aria-label":t("archive.deleteSession"), className:"odyssey-archive-confirm",
    onKeyDown:e => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close() } } },
    h("p", null, description), buttons, feedback)
  return h(Modal, { open:true, onClose:close, closeLabel:t("close"), title:t("archive.deleteSession"), description, footer:buttons }, feedback)
}

function ArchiveSettings({ useSessions, useWorkspaces, archiveSession, readHistory, t }) {
  const h = react.createElement
  const workspace = useWorkspaces(state => state)
  const manager = useSessionArchive(archiveSession, t)
  return h("section", { className:"odyssey-archive-settings" },
    h("header", {className:"sherlock-settings-heading"}, h("h1",null,t("archive.title")), h("p",null,t("archive.description"))),
    h(ArchiveControls, {manager, t, settings:true}),
    h("div", {hidden:Boolean(manager.target)}, workspace.phase === "ready" ? h(ArchiveList, { useSessions, workspaces:workspace.items,
      archived:workspace.archivedSessionIds, deleted:workspace.deletedSessionIds, t, busy:manager.busy,
      act:manager.act, confirm:manager.confirm, readHistory }) : h("p", {role:"status"}, t(workspace.error ? "archive.unavailable" : "archive.loading"))))
}

const messages = {
  title: ["会话归档", "Session archive"], description: ["归档会将此会话及其已有子会话的日志移入归档目录。工作区文件保留原位。点击标题可预览最近消息，恢复只影响所选会话。", "Archiving moves the logs of this session and its existing descendants into the archive. Workspace files stay in place. Select a title to preview recent messages. Restore applies to the selected session only."],
  lastActive: ["最后活动", "Last active"], preview: ["最近消息", "Recent messages"], loading: ["正在加载…", "Loading…"],
  previewFailed: ["暂时无法读取消息。", "Could not load messages."], noText: ["最近记录中没有文本消息。", "No text messages in recent history."],
  you: ["你", "You"], assistant: ["助手", "Assistant"],
  deleteSession: ["删除会话", "Delete session"],
  remove: ["删除", "Delete"], restore: ["恢复", "Restore"], view: ["查看归档", "View archive"],
  confirm: ["删除「{name}」？此会话将从客户端移除，无法恢复。工作区的文件会保留。", "Delete “{name}”? This removes the session from the client permanently. Workspace files are kept."],
  empty: ["暂无已归档会话", "No archived sessions"], noMatch: ["没有匹配的会话", "No matching sessions"],
  search: ["搜索会话或工作区", "Search sessions or workspaces"], ungrouped: ["未分组", "Ungrouped"],
  more: ["显示更多", "Show more"], busy: ["请等待会话中的任务结束后再删除。", "Wait for the session task to finish before deleting."],
  failure: ["操作失败。", "Action failed."], unavailable: ["当前服务尚不支持会话管理。", "Session management is unavailable on this host."],
  "done.archive": ["已归档至「设置 → 会话归档」", "Archived in Settings → Session archive"], "done.delete": ["已删除会话", "Session deleted"],
  "done.restore": ["会话已恢复到工作区列表", "Session restored to the workspace list"]
}

export function patchArchiveUI(replace, source, legacy) {
  const jsx = '(0, react_jsx_runtime.jsx)'
  for (const [i, lang] of ["归档会话", "Archive session"].entries()) {
    const anchor = '"menu.archiveSession": "' + lang + '",'
    let previous = anchor
    if (legacy) {
      const start = source.indexOf(anchor)
      const last = source.indexOf('"archive.done.restore":', start)
      if (start < 0 || last < start) throw Error('Missing legacy archive locale')
      previous = source.slice(start, source.indexOf('\n', last))
    }
    const dictionary = Object.entries(messages).map(([key, values]) =>
      JSON.stringify("archive." + key) + ": " + JSON.stringify(values[i]) + ",")
    replace(previous, [anchor, ...dictionary].join('\n'))
  }
  const components = [ArchiveList, ArchivePreview, useSessionArchive, ArchiveControls, ArchiveSettings].map(fn => fn.toString()).join('\n')
  if (legacy) {
    const start = source.indexOf('function ArchiveList(')
    const end = source.indexOf('function WorkspaceBrowser({', start)
    const shortcut = source.indexOf('react.createElement(_deepseek_ai_dsh_client_ui_primitives.Tooltip, {\n      label: t("archive.title")')
    const plus = source.indexOf('directoryFlowAvailable && ', shortcut)
    if (start < 0 || end < start || shortcut < 0 || plus < shortcut) throw Error('Missing legacy workspace archive controls')
    replace(source.slice(start,end), components + '\n ')
    replace(source.slice(shortcut,plus),'')
    replace('const deletedSessionIds = useWorkspaces(state => state.deletedSessionIds);', '')
    replace('manager: archiveManager, useSessions, workspaces, archived: archivedSessionIds, deleted: deletedSessionIds, t', 'manager: archiveManager, t')
  } else {
    const archiveLabel = 'label: ' + jsx + '("span", { "data-odyssey-session-entry-action": "archive", children: t("menu.archiveSession") })'
    replace(archiveLabel, archiveLabel + '\n }, { id: "delete", danger: true, label: ' + jsx + '("span", { "data-odyssey-session-entry-action": "delete", children: t("archive.deleteSession") })')
    replace('if (id === "archive") onArchive(node.id);', 'if (id === "archive" || id === "delete") onArchive(node.id, id, title);')
    replace('function WorkspaceBrowser({', components + '\n function WorkspaceBrowser({')
    replace('const onSessionArchive = (sessionId) => {\n\t\t\t\tarchiveSession(sessionId).catch((reason) => {\n\t\t\t\t\tconsole.warn("session archive rejected:", reason);\n\t\t\t\t});\n\t\t\t};',
      `const archiveManager = useSessionArchive(archiveSession, t);
        const onSessionArchive = (id, action, title) => {
          if (action === "delete") archiveManager.confirm({ id, title });
          else archiveManager.act(id, "archive");
        };`)
    const modal = jsx.replace('.jsx)', '.jsxs)') + '(_deepseek_ai_dsh_client_ui_primitives.Modal, {\n\t\t\t\t\t\topen: renameTarget'
    replace(modal, 'react.createElement(ArchiveControls, {manager: archiveManager, t}),\n' + modal)
    replace('archiveSession: async (sessionId) => {\n\t\t\t\t\tawait ctx.workspaces.archiveSession(sessionId);', 'archiveSession: async (sessionId, action) => {\n await ctx.workspaces.archiveSession(sessionId, action);')
  }
  const sidebar = 'ctx.slots.inject("sidebar.workspaces", () => ctx.slots.register({'
  replace(sidebar, `ctx.slots.inject("settings.section", () => ctx.slots.register({
    name:"settings.section", id:"session-archive", order:5, locale:NS, label:() => ctx.locale.bind(NS)("archive.title"),
    inject:() => ({archiveSession:(id,action) => ctx.workspaces.archiveSession(id,action),
      readHistory:async(id,signal) => {
        const {result} = await ctx.get("connection").api.sessions.history({sessionId:id,maxMessages:20},signal);
        if (!result.ok) throw Error(result.error.message);
        return result.value.events;
      }})
  }, ArchiveSettings));
  ` + sidebar)
}

export function updateArchiveDescription(source) {
  return source.replace('归档会将会话从工作区列表收起，保留对话记录和工作区文件。点击标题可预览最近消息，恢复后可以继续对话。', messages.description[0]).replace('Archive a session to hide it from the workspace list and keep its conversation and files. Select a title to preview recent messages, or restore it to continue.', messages.description[1])
}
