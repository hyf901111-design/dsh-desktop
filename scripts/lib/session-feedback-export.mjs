const marker = '/* sherlock:feedback-from-session-export:v2 */'
const exact = (source, before, after) => {
  if (source.split(before).length !== 2) throw Error('Session feedback patch anchor changed: ' + before.slice(0, 80))
  return source.replace(before, () => after)
}

export function patchSessionFeedbackExport(source) {
  if (source.includes(marker)) return source
  const start = source.indexOf('function SessionLogDownloadDialog(')
  const end = source.indexOf('\n\t\t//#endregion', start)
  if (start < 0 || end < 0) throw Error('Session export dialog not found')
  let next = source.slice(0, start) + `function SessionLogDownloadDialog({ sessionId, useSessionLogDownload, request, dismiss, t }) {
            ${marker}
            const entry = useSessionLogDownload((state) => state.bySession[String(sessionId)]);
            const status = entry?.status;
            const ready = status === "ready";
            const english = document.documentElement.dataset.odysseyLocale === "en";
            const button = (label, variant, onClick) => (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.Button,
              {variant, onClick, children: label});
            const close = () => dismiss(sessionId);
            const download = () => request(sessionId);
            const feedback = () => {
              close();
              window.requestAnimationFrame(() => document.dispatchEvent(new CustomEvent("sherlock:feedback-import-session-log", {
                detail: {sessionId: String(sessionId)}
              })));
            };
            const actions = ready ? [
              button(english ? "Attach to feedback" : "导入问题反馈", "outline", feedback),
              button(english ? "Download ZIP" : "下载 ZIP", "primary", download)
            ] : button(t("dialog.close"), "primary", close);
            const error = entry?.error || t("dialog.commandFailed");
            return (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.Modal, {
              open: entry?.open === true,
              onClose: close,
              title: ready ? (english ? "Export session log" : "导出当前会话日志") : status === "downloading" ? t("dialog.preparingTitle") : status === "success" ? t("dialog.successTitle") : t("dialog.errorTitle"),
              description: ready
                ? (english ? "Download the full ZIP or add diagnostics to a feedback draft." : "下载完整 ZIP，或将诊断日志附到问题反馈草稿。")
                : status === "downloading" ? t("dialog.preparingDescription") : status === "success" ? t("dialog.successDescription") : error,
              closeLabel: t("dialog.close"),
              footer: ready ? (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, {children: actions}) : actions
            });
          }` + source.slice(end)
  next = exact(next, 'dismiss(sessionId) {', `choose(sessionId) {
                if (!this.disposed && !this.active.has(sessionId))
                  this.publish(sessionId, {open:true, status:"ready", error:null});
            }
            dismiss(sessionId) {`)
  return exact(next, 'if (commandName === "export" && result.kind === "success") controller.download(sessionId);', `
                if (result.kind !== "success") return;
                if (commandName === "export") {
                  if (window.dshDesktop) controller.choose(sessionId);
                  else controller.download(sessionId);
                }
                if (commandName === "feedback" && window.dshDesktop)
                  document.dispatchEvent(new CustomEvent("sherlock:feedback-import-session-log", {
                    detail: {sessionId: String(sessionId)}
                  }));`)
}

export function stripDuplicateSessionFeedbackCommand(source) {
  const start = '\n    /* sherlock:session-feedback-command:v1 */'
  const end = '}), "session-feedback: command");'
  const offset = source.indexOf(start)
  if (offset < 0) return source
  const boundary = source.indexOf(end, offset)
  if (boundary < 0) throw Error('Duplicate session feedback command boundary missing')
  return source.slice(0, offset) + source.slice(boundary + end.length)
}

export function patchSessionFeedbackHost(source) {
  const marker = '/* sherlock:session-feedback-command:v2 */'
  if (source.includes(marker)) return source
  const before = `description: "record feedback about this session",
		input: { hint: "<text>" },
		recordInput: false,
		handler: (invocation) => executeFeedbackCommand(invocation, ctx)`
  return exact(source, before, `${marker}
    description: "Report a problem with this session",
    recordInput: false,
    handler: (invocation) => invocation.rawInput.trim() === ""
      ? {kind: "success"}
      : executeFeedbackCommand(invocation, ctx)`)
}

export function patchSessionFeedbackCommandLabel(source) {
  const before = 'description: c.description,'
  const old = 'description: c.name === "export" && window.dshDesktop && document.documentElement.dataset.odysseyLocale !== "en" ? "导出当前会话日志" : c.description,'
  const after = 'description: window.dshDesktop && document.documentElement.dataset.odysseyLocale !== "en" ? ({export:"导出当前会话日志", feedback:"问题反馈（附上当前会话日志）"}[c.name] ?? c.description) : c.description,'
  if (source.includes(after)) return source
  return exact(source, source.includes(old) ? old : before, after)
}

export function patchSessionFeedbackConversation(source) {
  const marker = '"data-session-feedback-flow": sessionId,'
  if (source.includes(marker)) return source
  const flow = '"data-chat-flow": "", "data-research-task-conversation":'
  return exact(source, flow, marker + ' ' + flow)
}
