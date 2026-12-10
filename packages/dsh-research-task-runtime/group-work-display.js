// Older background turns stored a host-generated block after the owner's request.
export function visibleGroupWorkMessage(message) {
  if (message?.source?.kind !== 'user' || message.source.clientMode !== 'group-work' || !Array.isArray(message.content))
    return message
  const internal = message.content[1]
  if (internal?.type !== 'text' || typeof internal.text !== 'string' ||
      !internal.text.startsWith('<group-work-context>\n') || !internal.text.endsWith('\n</group-work-context>'))
    return message
  return { ...message, content: [message.content[0], ...message.content.slice(2)] }
}
