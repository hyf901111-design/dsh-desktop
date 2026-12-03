import { isSessionFeedbackReply, mergeSessionFeedbackReplies, readSessionFeedbackReplies,
  sessionFeedbackReplyEvent, sessionFeedbackReplyKey, sessionFeedbackReplyLimit, sessionFeedbackReplyPrefix
} from '../../src/shared/session-feedback-reply.mjs'

const marker = '/* sherlock:feedback-from-session-export:v2 */'
const feedbackPopup = `
                if (commandName === "feedback" && window.dshDesktop)
                  document.dispatchEvent(new CustomEvent("sherlock:feedback-import-session-log", {
                    detail: {sessionId: String(sessionId)}
                  }));`
const exact = (source, before, after) => {
  if (source.split(before).length !== 2) throw Error('Session feedback patch anchor changed: ' + before.slice(0, 80))
  return source.replace(before, () => after)
}

export function patchSessionFeedbackExport(source) {
  if (source.includes(marker)) return source.replace(feedbackPopup, '')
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
                }`)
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
  const marker = '/* sherlock:session-feedback-command:v3 */'
  if (source.includes(marker)) return source
  const before = `description: "record feedback about this session",
		input: { hint: "<text>" },
		recordInput: false,
		handler: (invocation) => executeFeedbackCommand(invocation, ctx)`
  const v2 = `/* sherlock:session-feedback-command:v2 */
    description: "Report a problem with this session",
    recordInput: false,
    handler: (invocation) => invocation.rawInput.trim() === ""
      ? {kind: "success"}
      : executeFeedbackCommand(invocation, ctx)`
  return exact(source, source.includes(v2) ? v2 : before, `${marker}
    description: "Report a problem with this session",
    input: { hint: "<text>" },
    recordInput: false,
    handler: (invocation) => executeFeedbackCommand(invocation, ctx)`)
}

export function patchSessionFeedbackCommandLabel(source) {
  const before = 'description: c.description,'
  const old = 'description: c.name === "export" && window.dshDesktop && document.documentElement.dataset.odysseyLocale !== "en" ? "导出当前会话日志" : c.description,'
  const after = 'description: window.dshDesktop && document.documentElement.dataset.odysseyLocale !== "en" ? ({export:"导出当前会话日志", feedback:"问题反馈（附上当前会话日志）"}[c.name] ?? c.description) : c.description,'
  if (source.includes(after)) return source
  return exact(source, source.includes(old) ? old : before, after)
}

export function createSessionFeedbackReplyStore(doc) {
  const listeners = new Set()
  const pending = new Map()
  let revision = 0
  const nativeStorage = () => doc?.defaultView?.dshDesktop?.researchCanvasStorage
  const read = key => {
    if (!key) return []
    if (pending.has(key)) return pending.get(key)
    try { return readSessionFeedbackReplies(nativeStorage()?.getItem(key)) ?? [] }
    catch { return [] }
  }
  doc?.addEventListener(sessionFeedbackReplyEvent, event => {
    const { sessionId, accountId, id, time } = event.detail ?? {}
    const key = sessionFeedbackReplyKey(accountId, sessionId)
    const row = { id, time }
    if (!key || !isSessionFeedbackReply(row)) return
    const previous = read(key)
    if (previous.some(reply => reply.id === id)) return
    const rows = [...previous, row].sort((a, b) => a.time - b.time).slice(-sessionFeedbackReplyLimit)
    let stored = false
    try { stored = nativeStorage()?.setItem(key, JSON.stringify(rows)) === true } catch {}
    if (stored) pending.delete(key)
    else {
      pending.delete(key)
      pending.set(key, rows)
      if (pending.size > 25) pending.delete(pending.keys().next().value)
    }
    revision++
    for (const notify of listeners) notify()
  })
  return {
    read,
    version: () => revision,
    subscribe: notify => {
      listeners.add(notify)
      return () => listeners.delete(notify)
    }
  }
}

function useSessionFeedbackReplies(sessionId) {
  const revision = react.useSyncExternalStore(eworkSessionFeedbackReplies.subscribe, eworkSessionFeedbackReplies.version)
  const accountId = react.useSyncExternalStore(
    notify => sherlockBoardsAdapter?.subscribe?.(notify) ?? (() => {}),
    () => sherlockBoardsAdapter?.getState()?.account.user?.userId
  )
  return react.useMemo(() => eworkSessionFeedbackReplies.read(sessionFeedbackReplyKey(accountId, sessionId)), [accountId, sessionId, revision])
}

function sessionFeedbackFlowTime(entry, nodeStore, timeline) {
  if (entry.kind === 'node') return nodeStore.get(entry.key)?.data?.time
  if (entry.kind === 'execution') return timeline.turns.get(entry.turn)?.start?.time
  if (entry.kind === 'note-conversation') return entry.row.startedAt
  if (entry.kind === 'canvas-task') return entry.task.resumedAt ?? entry.task.createdAt
  return entry.submission?.observedAt
}

function SessionFeedbackAssistantReply({ reply, t }) {
  const locale = react.useSyncExternalStore(subscribeEWorkModeLocale, eworkModeLocale)
  const text = locale === 'en'
    ? 'Your feedback has been sent to the EWork Odyssey Intelligent R&D Center. Issues that are reviewed and resolved will be included in the corresponding release.'
    : '你的反馈已发送至 EWork Odyssey 智能研发中心。通过评估并完成优化的问题，将随对应版本更新发布。'
  const key = 'feedback:' + reply.id
  const blocks = react.useMemo(() => [{ kind: 'text', text }], [text])
  return react.createElement('div', {
    className: ChatView_module_css_default.flowItem,
    'data-chat-anchor-key': key,
    'data-chat-flow-key': key,
    'data-chat-flow-kind': 'assistant-step',
    'data-session-feedback-reply': '',
  },
  react.createElement(AssistantMarkdown, { blocks, streaming: false, t }),
  react.createElement(MessageIconActions, { text, time: reply.time, clock: 'end', t }))
}

function isComposerFeedbackDraft(draft) {
  return /^\s*\/feedback(?:\s|$)/u.test(draft)
}

async function submitComposerFeedback(shell, attempt, imageIds) {
  const snapshot = shell.snapshot
  if (snapshot.occurrences.length)
    throw Error(document.documentElement.dataset.odysseyLocale === 'en'
      ? 'Feedback supports text and images. Remove other references and try again.'
      : '反馈支持文字和图片，请移除其他引用后重试。')
  const sessionId = shell.deps.conversationComponentSessionId
  const conversation = shell.deps.imageConversation?.()
  const files = conversation?.draftImages(imageIds) ?? []
  if (files.length !== imageIds.length)
    throw Error(document.documentElement.dataset.odysseyLocale === 'en'
      ? 'An attachment is unavailable. Attach the image again.'
      : '有图片附件已失效，请重新添加。')
  const signature = JSON.stringify([sessionId, attempt.draftSnapshot, imageIds])
  let submission = eworkComposerFeedbackOperations.get(shell)
  if (submission?.signature !== signature) {
    submission = { signature, operationId: crypto.randomUUID() }
    eworkComposerFeedbackOperations.set(shell, submission)
  }
  const attachments = await Promise.all(files.map(async ({ file }) => ({
    type: file.type, bytes: await file.arrayBuffer()
  })))
  attempt.signal.throwIfAborted()
  await window.dshDesktop.submitSessionFeedback({
    sessionId, operationId: submission.operationId,
    message: attempt.draftSnapshot.trim().slice('/feedback'.length).trim(), attachments
  })
  eworkComposerFeedbackOperations.delete(shell)
  return { kind: 'success' }
}

const previousReplyStart = '/* sherlock:session-feedback-reply:start */'
const replyStart = '/* sherlock:session-feedback-reply:v2 */'
const replyEnd = '/* sherlock:session-feedback-reply:end */'
const conversationPairs = [
  ['\n                if (this.deps.sharedSubmit?.(mode)) return;',
    '\n                if (!(window.dshDesktop?.submitSessionFeedback && isComposerFeedbackDraft(this.snapshot.draft)) && this.deps.sharedSubmit?.(mode)) return;'],
  ['adjudicate(attempt, draft) {\n', `adjudicate(attempt, draft) {
      if (window.dshDesktop?.submitSessionFeedback && isComposerFeedbackDraft(draft)) {
        this.run(this.core.dispatch({type:"adjudicated",attempt,outcome:{claim:{token:"/feedback "}}}));
        return;
      }
`],
  ['Promise.resolve().then(() => claim.submit(args, this.deps.actx)).then((outcome) => {\n\t\t\t\t\tif (this.dead(attempt)) return;',
    `const feedback = claim.token === "/feedback " && window.dshDesktop?.submitSessionFeedback;
    const images = feedback ? [...this.imageIds] : [];
    Promise.resolve().then(() => feedback ? submitComposerFeedback(this, attempt, images) : claim.submit(args, this.deps.actx)).then((outcome) => {
      if (this.dead(attempt)) return;
      if (feedback && outcome.kind === "success") {
        const submitted = new Set(images);
        this.imageIds = this.imageIds.filter(id => !submitted.has(id));
        for (const id of images) this.deps.imageConversation?.()?.releaseDraftImage(id);
      }`],

  ['const order = useSession((s) => s.chat.order);\n\t\t\tconst nodeStore', 'const sessionFeedbackReplies = useSessionFeedbackReplies(sessionId);\n\t\t\tconst order = useSession((s) => s.chat.order);\n\t\t\tconst nodeStore'],
  ['renderConversationTurnHistory(nativeSubmittedFlow,nodeStore,timeline,seatProps,', 'renderConversationTurnHistory(mergeSessionFeedbackReplies(nativeSubmittedFlow,sessionFeedbackReplies,entry=>sessionFeedbackFlowTime(entry,nodeStore,timeline)),nodeStore,timeline,seatProps,'],
  ['(entry) => {if(entry.kind==="native-submitted-user")', '(entry) => {if(entry.kind==="feedback-reply")return react.createElement(SessionFeedbackAssistantReply,{key:entry.key,reply:entry.reply,t});if(entry.kind==="native-submitted-user")'],
  ['const followSig = \`${openState}:${firstSeq}:', 'const followSig = \`${sessionFeedbackReplies.at(-1)?.id ?? ""}:${openState}:${firstSeq}:'],
  ['\n const conversationVacant=!primarySubmitted', '\n const hasFeedbackReply=useSessionFeedbackReplies(sessionId).length>0;\n const conversationVacant=!hasFeedbackReply&&!primarySubmitted'],
  ['\n  const order = props.useSession(s => s.chat.order)', '\n  const sessionFeedbackReplies = useSessionFeedbackReplies(props.sessionId)\n  const order = props.useSession(s => s.chat.order)'],
  ['NativeGroup: SharedResearchRequest, NativeMessage: SharedResearchMessage, nativeProps', 'NativeGroup: SharedResearchRequest, NativeMessage: SharedResearchMessage, nativeProps,\n    sessionFeedbackReplies, FeedbackReply: SessionFeedbackAssistantReply'],
]

export function stripSessionFeedbackConversation(source) {
  source = source.replace('"data-session-feedback-flow": sessionId, ', '')
  const current = source.includes(replyStart)
  const start = source.indexOf(current ? replyStart : previousReplyStart)
  if (start < 0) return source
  const end = source.indexOf(replyEnd, start)
  if (end < 0) throw Error('Session feedback reply patch boundary missing')
  source = source.slice(0, start) + source.slice(end + replyEnd.length + 1)
  for (const [before, after] of current ? conversationPairs : conversationPairs.slice(3)) {
    source = exact(source, after, before)
  }
  return source
}

export function patchSessionFeedbackConversation(source) {
  if (source.includes(replyStart)) return source
  source = stripSessionFeedbackConversation(source)
  const helpers = [
    'const sessionFeedbackReplyEvent = '+JSON.stringify(sessionFeedbackReplyEvent),
    'const sessionFeedbackReplyPrefix = '+JSON.stringify(sessionFeedbackReplyPrefix),
    'const sessionFeedbackReplyLimit = '+sessionFeedbackReplyLimit,
    'const eworkComposerFeedbackOperations = new WeakMap()',
    ...[isSessionFeedbackReply, mergeSessionFeedbackReplies, readSessionFeedbackReplies, sessionFeedbackReplyKey,
      createSessionFeedbackReplyStore, useSessionFeedbackReplies, sessionFeedbackFlowTime, SessionFeedbackAssistantReply, isComposerFeedbackDraft, submitComposerFeedback].map(fn => fn.toString()),
    'const eworkSessionFeedbackReplies = createSessionFeedbackReplyStore(typeof document === "undefined" ? undefined : document)'
  ].join('\n')
  const anchor = 'function ChatView('
  source = exact(source, anchor, replyStart + '\n' + helpers + '\n' + replyEnd + '\n' + anchor)
  for (const [before, after] of conversationPairs) source = exact(source, before, after)
  return source
}
