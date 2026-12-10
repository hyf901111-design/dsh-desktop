import { visibleGroupWorkMessage } from '../../packages/dsh-research-task-runtime/group-work-display.js'

export function patchGroupWorkHistory(source) {
  const marker = '/* ework:group-work-history:v1 */'
  if (source.includes(marker)) return source
  const start = 'function conversationInput(entry) {\n\t\t\treturn {\n\t\t\t\tevent: entry.event,'
  if (source.split(start).length !== 2) throw Error('Group work history anchor drifted')
  return source.replace(start, () => `${marker}
${visibleGroupWorkMessage}
function conversationInput(entry) {
  const event = entry.event;
  const display = event.type === "user/message" ? visibleGroupWorkMessage(event.data) : event.data;
  return {
    event: display === event.data ? event : {...event,data:display},`)
}
