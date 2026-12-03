const marker = '/* sherlock:feedback-from-session-export:v1 */'

export function patchSessionFeedbackExport(source) {
  if (source.includes(marker)) return source
  const start = source.indexOf('function SessionLogDownloadDialog(')
  const end = source.indexOf('\n\t\t//#endregion', start)
  const dialog = source.slice(start, end)
  const modal = '\n\t\t\treturn (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.Modal'
  const footerStart = dialog.indexOf('footer: ')
  const footerEnd = dialog.lastIndexOf('\n\t\t\t});')
  if (start < 0 || end < 0 || !dialog.includes(modal) || footerStart < 0 || footerEnd <= footerStart)
    throw Error('Session export dialog anchors changed')
  const footer = dialog.slice(footerStart + 'footer: '.length, footerEnd)
  const patched = dialog.slice(0, footerStart) +
    'footer: feedbackAction ? (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [feedbackAction, close] }) : close' +
    dialog.slice(footerEnd)
  return source.slice(0, start) + patched.replace(modal, `
            ${marker}
            const close = ${footer};
            const feedbackAction = status === "success" && window.dshDesktop
              ? (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.Button, {
                  variant: "outline",
                  onClick: () => {
                    dismiss(sessionId);
                    window.requestAnimationFrame(() => document.dispatchEvent(new CustomEvent("sherlock:feedback-import-session-log", {
                      detail: { sessionId: String(sessionId) }
                    })));
                  },
                  children: document.documentElement.dataset.odysseyLocale === "en" ? "Attach to feedback" : "导入问题反馈"
                }) : null;
            ${modal}`) + source.slice(end)
}

export function patchSessionFeedbackCommandLabel(source) {
  const before = 'description: c.description,'
  const after = 'description: c.name === "export" && window.dshDesktop && document.documentElement.dataset.odysseyLocale !== "en" ? "导出当前会话日志" : c.description,'
  if (source.includes(after)) return source
  if (source.split(before).length !== 2) throw Error('Session export command label anchor changed')
  return source.replace(before, after)
}
