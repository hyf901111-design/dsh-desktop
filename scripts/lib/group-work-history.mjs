import { groupHistoryDisplay, groupTranscriptEntry, groupTranscriptState, visibleGroupReply, visibleGroupWorkMessage } from '../../packages/dsh-research-task-runtime/group-work-display.js'

const start = 'function conversationInput(entry) {\n\t\t\treturn {\n\t\t\t\tevent: entry.event,'
const previous = `/* ework:group-work-history:v1 */
${visibleGroupWorkMessage}
function conversationInput(entry) {
  const event = entry.event;
  const display = event.type === "user/message" ? visibleGroupWorkMessage(event.data) : event.data;
  return {
    event: display === event.data ? event : {...event,data:display},`
const marker = '/* ework:group-work-history:v3 */'
const bundled = [visibleGroupWorkMessage, visibleGroupReply, groupHistoryDisplay, groupTranscriptState, groupTranscriptEntry].join('\n')
const replaceWindow = 'replaceWindow(entries, hasMore) {'
const appendInput = 'if (this.inputs.has(input.event.seq)) return "none";'
const prependInputs = 'const fresh = entries.filter((entry) => !this.inputs.has(entry.event.seq)).sort((left, right) => left.event.seq - right.event.seq);'
const rules = [
  [start, `${marker}\n${bundled}\n${start}`],
  [replaceWindow, `${replaceWindow}
    const groupEntries = [...entries].sort((left, right) => left.event.seq - right.event.seq);
    this.groupTranscript = groupTranscriptState(groupEntries);
    entries = groupEntries.map(entry => groupTranscriptEntry(entry, this.groupTranscript));`],
  [appendInput, `${appendInput}
    input = groupTranscriptEntry(input, this.groupTranscript ??= groupTranscriptState());`],
  [prependInputs, `${prependInputs}
    const olderGroupTranscript = groupTranscriptState(fresh);
    for (let index = 0; index < fresh.length; index++) fresh[index] = groupTranscriptEntry(fresh[index], olderGroupTranscript);`]
]

function swap(source, before, after) {
  if (source.split(before).length !== 2) throw Error('Group work history anchor drifted: ' + before.slice(0, 90))
  return source.replace(before, () => after)
}

export function stripGroupWorkHistory(source) {
  if (source.includes('/* ework:group-work-history:v1 */')) return swap(source, previous, start)
  if (!source.includes(marker)) return source
  for (const [before, after] of [...rules].reverse()) source = swap(source, after, before)
  return source
}

export function patchGroupWorkHistory(source) {
  source = stripGroupWorkHistory(source)
  for (const [before, after] of rules) source = swap(source, before, after)
  return source
}
