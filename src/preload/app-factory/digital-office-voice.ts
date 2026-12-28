import { appearanceFor } from '../../../packages/digital-efund/tools/figure.mjs'
import { spokenMentions } from '../../../packages/digital-efund/tools/address.mjs'
import { playTwinSpeech, resolvedTwinVoice, speechMessage } from '../twin-speech'
import type { TwinSpeechError } from '../../shared/twin-voice'
import { officeSpeechStart, sampleStart, savedVoice, saveReadAloud, savedReadAloud, voicePreference, type TwinVoice } from '../twin-voice'

type Actor = { id:string; name:string; owner:string; mine:boolean; character?:string; appearance?:{ gender:number }; voice?:TwinVoice }
type Receipt = {id:string; event:string; text:string}
type Part = { id:string; agent:Actor; answer?:string; arrival?:number; answeredAt?:number; status:string }
type Job = {
  id:string; target:string; parts:Part[]; discussion?:Part[]; mode:string; intent?:string; stopped?:boolean; paused?:boolean
  round?:string
}
type Line = {
  id:string; name:string; turn:string; words:string; peer?:string
  kind:'spoken'; live:true; meeting?:boolean
}
type Playback = {line:Line; speech:string; jobId:string; reply:boolean; read:boolean; female:boolean; preference?:TwinVoice}
const responses = (job:Job) => job.discussion ? [...job.discussion,...job.parts] : job.parts
const order = (p:Part) => p.arrival ?? p.answeredAt ?? 0

const icon = (muted:boolean) =>
  '<svg viewBox="0 0 24 24" aria-hidden="true" width="19" height="19" fill="currentColor">' +
  '<path d="M3 8h3l5.3-4.6A1 1 0 0 1 13 4.2v15.6a1 1 0 0 1-1.7.8L6 16H3a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z"/>' +
  (muted ? '<path d="M15 9.4 16.4 8l2.6 2.6L21.6 8 23 9.4 20.4 12l2.6 2.6-1.4 1.4-2.6-2.6-2.6 2.6-1.4-1.4 2.6-2.6z"/>'
    : '<path d="M15 8.5a1 1 0 0 1 1.5-1.3 7 7 0 0 1 0 9.6 1 1 0 0 1-1.5-1.3 5 5 0 0 0 0-7Zm3.4-3a1 1 0 1 1 1.5-1.3 11.6 11.6 0 0 1 0 15.6 1 1 0 1 1-1.5-1.3 9.6 9.6 0 0 0 0-13Z"/>') + '</svg>'

// Split longer answers at sentence boundaries within the gateway's 600 UTF-16
// unit limit. A short chat message should only require one paid request.
export function speechChunks(input:string) {
  const chunks:string[] = []
  let part = ''
  for (const c of input) {
    part += c
    if (part.length >= 599 || (input.length > 600 && part.length >= 340 && /[\n。？！；.!?]/.test(c))) {
      chunks.push(part)
      part = ''
    }
  }
  if (part) chunks.push(part)
  return chunks
}

// The two frames share one speech engine. Only follow tasks explicitly
// submitted or resumed in this view; attaching to a transcript is silent.
export class OfficeVoice {
  private reading = false
  speaker(agents: unknown) {
    const me = Array.isArray(agents) && (agents as Actor[]).find(a => a.mine && a.id === this.owner)
    if (!me || !this.owner) return
    const gender = me.appearance?.gender ?? appearanceFor({id:me.id, character:me.character ?? ''}).gender
    return {owner:this.owner, voice:resolvedTwinVoice(savedVoice(this.owner, this.win), gender === 1)}
  }
  setReading(on: boolean) {
    if (on === this.reading) return
    this.reading = on
    if (on && this.narration) {
      this.stopPlaying()
      this.next()
    }
  }
  private queue: Playback[] = []
  private watching = new Map<string,Set<string>>()
  private receipts = new Set<string>()
  private owner = ''
  private enabled = true
  private warning?: TwinSpeechError
  private playing?:Playback
  private narration?: AbortController
  private preview?:AbortSignal
  private visibleSince = 0
  private timer?:number
  private button?: HTMLButtonElement
  private readonly win:Window & typeof globalThis

  constructor(private readonly doc:Document, private readonly header:HTMLElement|undefined,
    private readonly current:()=>boolean, private readonly bubble:(line:Line|null)=>void) {
    this.win = doc.defaultView!
    doc.addEventListener('sherlock:knowledge-account-changed', this.logout)
    doc.addEventListener('visibilitychange',this.visibility)
    doc.addEventListener(sampleStart,this.interrupt)
  }
  private logout = () => this.bind()
  private interrupt = (event:Event) => {
    this.stopPlaying()
    const signal = (event as CustomEvent<AbortSignal>).detail
    if (!(signal instanceof AbortSignal) || signal.aborted) return
    this.preview = signal
    signal.addEventListener('abort', () => {
      if (this.preview !== signal) return
      this.preview = undefined
      // Another sample may start in this same click.
      queueMicrotask(() => this.next())
    }, { once:true })
  }
  private visibility = () => {
    if (this.doc.hidden) {
      this.queue.length=0
      this.stopPlaying()
    } else this.visibleSince=Date.now()
  }
  private reflect() {
    const button=this.button
    if (!button) return
    const muted=!this.enabled || !!this.warning
    button.innerHTML=icon(muted)
    button.setAttribute('aria-pressed',String(!muted))
    button.title = this.warning ? speechMessage(this.warning) + '，点击重试' :
      this.enabled ? '关闭分身朗读' : '开启分身朗读'
    button.setAttribute('aria-label',button.title)
  }
  private toggle = () => {
    this.enabled = !this.enabled || !!this.warning
    this.warning = undefined
    const persisted = saveReadAloud(this.owner,this.enabled,this.win)
    // Discard the current sound and muted bubbles, but keep the cursor.
    // Replies already received in silence must not become a backlog.
    this.queue.length=0
    this.stopPlaying()
    this.reflect()
    if (!persisted && this.button) this.button.title += '（本次有效，未能保存）'
  }
  bind(id='') {
    if (id === this.owner) return
    this.clear()
    this.owner = id
    this.warning = undefined
    this.enabled = true
    this.button?.remove()
    this.button = undefined
    if (!id) return
    this.enabled = savedReadAloud(this.owner,this.win)
    if (!this.header) return
    const button = this.button = this.doc.createElement('button')
    button.type = 'button'
    button.className = 'im-office-voice'
    button.addEventListener('click',this.toggle)
    this.header.append(button)
    this.reflect()
  }
  private follow(job:Job) {
    if (!this.watching.has(job.id))
      this.watching.set(job.id,new Set(responses(job).filter(p=>p.answer).map(p=>p.id)))
  }
  update(state:Record<string,unknown>, posted?:unknown, context?:{ attached?:boolean; continued?:unknown }) {
    if (!this.owner || !this.current() || this.doc.hidden || !Array.isArray(state.jobs) || !Array.isArray(state.agents)) return
    const jobs=state.jobs as Job[]
    const roster=state.agents as Actor[]
    const actors=new Map(roster.map(actor=>[actor.id,actor]))
    const self=actors.get(this.owner)
    if (!self?.mine) return this.clear()
    const receipt = posted as Receipt|undefined
    const accepted = receipt && jobs.find(j=>j.id===receipt.id)
    if (accepted && receipt && !this.receipts.has(receipt.event)) {
      this.receipts.add(receipt.event)
      if (accepted.intent !== 'delegate' && receipt.text) this.add(self,receipt.event,receipt.text,accepted,false,roster)
      if (!this.watching.has(accepted.id)) this.watching.set(accepted.id,new Set())
    }
    // Returning while work is still pending is silent. Follow only new
    // deliveries after that snapshot, including after a deliberate retry.
    if (context?.continued) this.follow(context.continued as Job)
    if (context?.attached) {
      for (const job of jobs) {
        if (!job.paused && !job.stopped && (job.round==='minutes' || job.round==='discussion' ||
            job.parts.some(p=>['waiting','sending','queued'].includes(p.status)))) this.follow(job)
      }
    }
    const fresh:{job:Job;part:Part;actor:Actor}[]=[]
    const live=new Map<string,Part>()
    const present=new Set<string>()
    for (const job of jobs) {
      const seen=this.watching.get(job.id)
      if (!seen || job.stopped || job.paused) continue
      present.add(job.id)
      // When a meeting moves to work, the first answers move from
      // parts to discussion. They keep their IDs. Past rounds, human
      // replies, model instructions and generated reports are not speech.
      for (const part of responses(job)) {
        const actor=actors.get(part.agent.id)
        if (!actor || part.status!=='answered' || !part.answer?.trim()) continue
        live.set(part.id,part)
        if (seen.has(part.id)) continue
        seen.add(part.id)
        // The office stamps arrival on this computer. A throttled poll can
        // bring both hidden and newly arrived responses in one snapshot.
        if (part.answeredAt && part.answeredAt < this.visibleSince) continue
        fresh.push({job,part,actor})
      }
    }
    for (const id of this.watching.keys()) if (!present.has(id)) this.watching.delete(id)
    const valid=(item:Playback) => {
      if (!item.reply) return true
      const part=live.get(item.line.turn)
      return present.has(item.jobId) && part?.answer===item.line.words && part.agent.id===item.line.id
    }
    this.queue=this.queue.filter(valid)
    if (this.playing && !valid(this.playing)) this.stopPlaying()
    // arrival is allocated by the account's office engine across all jobs,
    // independently of roster order, polling cadence or concurrent sends.
    for (const {job,part,actor} of fresh.sort((a,b)=>order(a.part)-order(b.part)))
      this.add(actor,part.id,part.answer!,job,true,roster)
    this.next()
  }
  private add(actor:Actor,turn:string,words:string,job:Job,reply:boolean,roster:Actor[]) {
    const peer=job.target==='*' ? undefined : job.target
    const line:Line={id:actor.id,name:actor.name,turn,words,peer,live:true,kind:'spoken',meeting:reply && job.mode==='meeting'}
    const gender = actor.appearance?.gender ?? appearanceFor({ id:actor.id, character:actor.character ?? '' }).gender
    const read=this.enabled && !(actor.mine && job.intent==='delegate')
    // The native preference store is scoped strictly to the signed-in
    // account. A colleague's preset can only come from the verified roster.
    const preference=actor.mine ? undefined : voicePreference(actor.voice)
    // Keep original text for visual bubbles and retract/edit checks.
    const speech=read ? spokenMentions(words,roster) : words
    this.queue.push({line,speech,jobId:job.id,reply,read,female:gender===1,preference})
  }
  private next() {
    if (this.preview || this.playing || !this.queue.length) return
    if (!this.current() || this.doc.hidden) return this.clear()
    const item = this.playing = this.queue.shift()!
    const {line}=item
    this.bubble(line)
    const delay = (fn:()=>void,ms:number) => {
      this.win.clearTimeout(this.timer)
      this.timer=this.win.setTimeout(()=>{if(this.playing===item) fn()},ms)
    }
    const finish = () => {
      if (this.playing!==item) return
      this.win.clearTimeout(this.timer)
      this.playing = undefined
      this.narration = undefined
      this.bubble(null)
      this.next()
    }
    const silent=()=>delay(finish,Math.min(5200,1500+line.words.length*100))
    if (this.reading || !item.read || !this.enabled || (this.warning && this.warning !== 'unavailable')) return silent()
    this.doc.dispatchEvent(new Event(officeSpeechStart))
    const voice = resolvedTwinVoice(item.preference ?? savedVoice(this.owner, this.win), item.female)
    const parts = speechChunks(item.speech).filter(text => text.trim())
    const start = Date.now()
    const speak = () => {
      if (this.playing !== item) return
      if (!this.current() || this.doc.hidden) return this.clear()
      const text = parts.shift()
      if (!text) return delay(finish, Math.max(160, 1550 - (Date.now() - start)))
      const controller = this.narration = new AbortController()
      playTwinSpeech({ owner: this.owner, text, voice, preview: false }, controller.signal, error => {
        if (this.narration !== controller || this.playing !== item) return
        this.narration = undefined
        if (error) {
          controller.abort()
          if (error !== 'cancelled') { this.warning = error; this.reflect() }
          return silent()
        }
        if (this.warning) { this.warning = undefined; this.reflect() }
        speak()
      })
    }
    speak()
  }
  private stopPlaying() {
    this.win.clearTimeout(this.timer)
    if (this.playing) this.bubble(null)
    this.playing=undefined
    this.narration?.abort()
    this.narration = undefined
  }
  clear() {
    this.watching.clear()
    this.receipts.clear()
    this.queue.length=0
    this.stopPlaying()
  }
  dispose() {
    this.clear()
    this.doc.removeEventListener('sherlock:knowledge-account-changed', this.logout)
    this.doc.removeEventListener('visibilitychange',this.visibility)
    this.doc.removeEventListener(sampleStart,this.interrupt)
    this.button?.remove()
  }
}
