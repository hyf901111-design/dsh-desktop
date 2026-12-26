import { advanceLabel, changedReport, control, done, received, type Task } from './collaboration'
import { desktop } from './desktop'
import { FeedbackBox, type MeetingDraft } from './feedback'
import { Mentions } from './mentions'
import type { PaneRequest } from './meeting-pane'

// Focusing a meeting temporarily replaces the scene composer. No message
// body, recipient picker or task dashboard is mounted in the reading pane.
export function meetingActions(signal: AbortSignal, request: (action: PaneRequest) => Promise<void>) {
  const dock = document.getElementById('dock')!
  const box = document.createElement('section')
  box.id = 'meeting-actions'
  box.hidden = true
  box.setAttribute('aria-label', '参与会议')
  box.innerHTML = `<div class="meeting-bar">
    <strong class="clip"></strong><span></span>
    <button type="button" class="leave" aria-label="回到全景">回到全景</button>
  </div><div class="error" hidden role="alert"></div>`
  box.append(document.getElementById('assignments')!, document.getElementById('feedback')!)
  dock.prepend(box)
  const heading = box.querySelector('strong')!
  const actions = box.querySelector('span')!
  const error = box.querySelector<HTMLElement>('.error')!
  const mentions = new Mentions(signal)
  const editor = new FeedbackBox(signal, change => request({ action: 'post', change }),
    () => mentions.hide(), undefined, note => desktop?.rememberNote?.(note))
  const clearEditor = () => editor.disconnect()
  window.addEventListener('odyssey:office-session', clearEditor, { signal })
  window.addEventListener('odyssey:office-venue', clearEditor, { signal })
  const back = box.querySelector<HTMLButtonElement>('.leave')!
  back.onclick = () => void request({ action: 'close' })
  let working = false
  let current: Task | undefined
  let signature = ''
  function render(job?: Task, note?: MeetingDraft, focused = false) {
    if (!job || job.id !== current?.id) {
      error.hidden = true
      mentions.hide()
    }
    current = job
    back.hidden = !focused
    box.hidden = !job
    if (!job) {
      signature = ''
      // Changing the camera can be faster than a round trip to the host.
      // Keep the local editor until the meeting or session actually changes.
      editor.dismiss()
      return
    }
    const members = job.parts.map(p => p.agent)
    const editable = !job.stopped && !job.paused
    editor.bind(job, false, editable, false, members, note)
    mentions.bind(editable ? members : [])
    heading.textContent = job.paused ? '已暂停 · ' + job.text : job.text
    heading.title = job.text
    const key = JSON.stringify([job.id, job.round, job.paused, job.stopped, job.writing,
      job.mayAdvance, job.summaryCount, !!job.summary, received(job), done(job), job.interventions?.length])
    if (key === signature) return
    signature = key
    actions.replaceChildren()
    function action(type: Parameters<typeof control>[1], text: string) {
      const button = document.createElement('button')
      button.type = 'button'
      button.dataset.command = type
      button.textContent = text
      button.onclick = async () => {
        if (working || !current || current.id !== job?.id || key !== signature) return
        working = button.disabled = true
        error.hidden = true
        try {
          await request({ action: 'manage', change: control(current, type) })
        } catch (reason) {
          if (current?.id === job.id) {
            error.textContent = reason instanceof Error ? reason.message : '暂时无法更新会议。'
            error.hidden = false
          }
        } finally {
          working = button.disabled = false
        }
      }
      actions.append(button)
    }
    if (job.stopped) return
    if (job.paused) {
      action('resume', '继续协作')
      action('stop', '停止')
      return
    }
    if (job.mayAdvance) action('advance', advanceLabel(job))
    if (!done(job)) action('stop', '停止')
    else if (received(job) && (!job.summary || changedReport(job)))
      action('summarize', job.summary ? '更新汇总' : '汇总成果')
  }
  return render
}
