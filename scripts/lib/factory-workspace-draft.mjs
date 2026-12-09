// A native session's cwd is immutable. Stage the draft on the new session,
// then clear the old input only after its owner finishes selecting the new one.
export function transferFactoryWorkspaceDraft(from, into, {doc, win, isCurrent} = {}) {
  const editable = shell => shell && !shell.disposed && shell.snapshot.phase === 'plain' && !shell.snapshot.researchContextPreparing
  if (!editable(from) || !editable(into) || from === into || into.snapshot.draft || into.snapshot.imageIds.length ||
      into.snapshot.occurrences.length) throw Error('新会话输入尚未就绪，原输入已保留。')
  const input = () => doc?.querySelector('[data-research-composer-host] textarea:not([disabled])')
  const caret = () => {
    const el = input()
    if (el && el.value === from.snapshot.draft) return [el.selectionStart, el.selectionEnd, el.selectionDirection]
  }
  let selection = caret()
  const copy = () => {
    const source = from.snapshot, ids = [...source.imageIds]
    if (ids.length && !into.addImages(ids)) throw Error('图片未能加入新会话，原输入已保留。')
    try { into.restoreDraftState(source) }
    catch (error) { for (const id of ids) into.removeImage(id); throw error }
    return { source, target: into.snapshot }
  }
  const unchanged = (shell, snapshot) => editable(shell) &&
    (shell.snapshot.draftRev === snapshot.draftRev || JSON.stringify(shell.snapshot.occurrences) === JSON.stringify(snapshot.occurrences)) &&
    shell.snapshot.draft === snapshot.draft && shell.snapshot.imageIds.length === snapshot.imageIds.length &&
    shell.snapshot.imageIds.every((id, index) => id === snapshot.imageIds[index])
  let staged = copy()
  const clear = (shell, state) => shell.commitSend([...state.imageIds], state.draft)
  let settled = false
  return {
    commit() {
      if (settled || (isCurrent && !isCurrent()) || !editable(from) || !unchanged(into, staged.target)) return false
      if (!unchanged(from, staged.source)) {
        // Keep edits made while the native host was choosing the destination.
        selection = caret()
        clear(into, staged.target)
        staged = copy()
      }
      clear(from, staged.source)
      settled = true
      if (selection) win?.requestAnimationFrame(() => {
        const el = input()
        if (!isCurrent?.() || !el || el.value !== staged.source.draft || !unchanged(into, staged.target)) return
        el.focus({preventScroll: true})
        el.setSelectionRange(...selection)
      })
      return true
    },
    rollback() {
      if (!settled && unchanged(into, staged.target)) clear(into, staged.target)
      settled = true
    }
  }
}
