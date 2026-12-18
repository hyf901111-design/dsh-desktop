// The command panel owns this namespace and a per-account directory. Titles
// are editable and can also belong to ordinary user-created conversations.
function isCommandSession(id) {
  return typeof id === 'string' && id.startsWith('quick-command-')
}

export function isCommandWorkspace(workspace) {
  return /[\\/]quick-commands[\\/][a-f0-9]{64}[\\/]?$/.test(workspace?.path)
}

// Keep the execution channel (create, prompt, history, cancel and tool events)
// intact. Only the public directory, search and catalog announcements change.
export function patchQuickCommandCatalog(source) {
  const marker = '/* ework:quick-command-catalog */'
  if (source.includes(marker)) return source
  const replace = (before, after) => {
    if (source.split(before).length !== 2) throw Error('Quick command catalog anchor drifted: ' + before)
    source = source.replace(before, () => after)
  }
  const view = 'function workspaceView(workspace) {'
  replace(view, [marker, isCommandSession.toString(), isCommandWorkspace.toString(), view].join('\n'))
  // Exclude cold logs before projection reads. session.search uses the same
  // visible set, and scoped reconciliation must not reinsert a running row.
  for (const id of ['session.id', 'meta.id', 'item.sessionId']) {
    const predicate = '!/^athena-[a-f0-9]{64}$/.test(' + id + ')'
    replace(predicate, '!isCommandSession(' + id + ') && ' + predicate)
  }
  replace('items: ctx.workspaceRegistry.list().map(workspaceView)',
    'items: ctx.workspaceRegistry.list().filter(workspace => !isCommandWorkspace(workspace)).map(workspaceView)')
  replace('other.id !== workspace.id && other.title === title',
    'other.id !== workspace.id && !isCommandWorkspace(other) && other.title === title')
  // Handle both the initial workspace announcement and committed updates.
  // Leave per-session event streams, including approvals, untouched.
  const host = source.indexOf('host(_request, signal) {')
  const end = source.indexOf('return queue.iterate(signal,', host)
  if (host < 0 || end < host) throw Error('Quick command host stream missing')
  const stream = source.slice(host, end)
  const queue = 'const queue = new FrameQueue();'
  if (!stream.includes(queue) || !stream.includes('queue.push(frame(')) throw Error('Quick command host queue missing')
  replace(stream, stream.replaceAll('queue.push(frame(', 'publish(frame(').replace(queue, queue + `
        const publish = envelope => {
          const event = envelope.payload;
          if (isCommandSession(event.sessionId) || isCommandWorkspace(event.workspace)) return;
          queue.push(envelope);
        };`))
  return source
}
