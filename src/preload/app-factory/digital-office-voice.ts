import { appearanceFor } from '../../../packages/digital-efund/tools/figure.mjs'
import { configureSpeech, localSpeech, officeSpeechStart, sampleStart, savedVoice } from '../twin-voice'

type Actor = { id:string; name:string; mine:boolean; character?:string; appearance?:{ gender:number } }
type Receipt = {id:string; event:string; text:string}
type Part = { id:string; agent:Actor; answer?:string; arrival?:number; status:string }
type Job = {
  id:string; target:string; parts:Part[]; intent?:string; stopped?:boolean; mode:string
  summary?:string; writing?:boolean
}
type Line = {
  id:string; name:string; turn:string; words:string; peer?:string
  kind:'spoken'; live:true
}
type Playback = {line:Line; read:boolean; female:boolean}

const icon = (muted:boolean) =>
  '<svg viewBox="0 0 24 24" aria-hidden="true" width="19" height="19" fill="currentColor">' +
  '<path d="M3 8h3l5.3-4.6A1 1 0 0 1 13 4.2v15.6a1 1 0 0 1-1.7.8L6 16H3a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z"/>' +
  (muted ? '<path d="M15 9.4 16.4 8l2.6 2.6L21.6 8 23 9.4 20.4 12l2.6 2.6-1.4 1.4-2.6-2.6-2.6 2.6-1.4-1.4 2.6-2.6z"/>'
    : '<path d="M15 8.5a1 1 0 0 1 1.5-1.3 7 7 0 0 1 0 9.6 1 1 0 0 1-1.5-1.3 5 5 0 0 0 0-7Zm3.4-3a1 1 0 1 1 1.5-1.3 11.6 11.6 0 0 1 0 15.6 1 1 0 1 1-1.5-1.3 9.6 9.6 0 0 0 0-13Z"/>') + '</svg>'

export function chineseVoice(list: SpeechSynthesisVoice[], female:boolean) {
  return localSpeech(list,'auto',female)?.voice
}

// Short chunks avoid platform utterance limits. Keep the complete text
// (including punctuation and emoji) without splitting surrogate pairs.
export function speechChunks(input:string) {
  const chunks:string[] = []
  let part = ''
  for (const c of input) {
    part += c
    if (part.length >= 168 || (part.length >= 55 && /[\n。？！；.!?]/.test(c))) {
      chunks.push(part)
      part = ''
    }
  }
  if (part) chunks.push(part)
  return chunks
}

// Only a fresh main-process acknowledgement can enqueue speech. A status
// snapshot can provide a reply bubble, never a new voice instruction.
export class OfficeVoice {
  private queue: Playback[] = []
  private watching = new Map<string,number>()
  private owner = ''
  private enabled = true
  private warned = false
  private playing?:Playback
  private utterance?:SpeechSynthesisUtterance
  private timer?:number
  private button?: HTMLButtonElement
  private synth?: SpeechSynthesis
  private readonly win:Window & typeof globalThis

  constructor(private readonly doc:Document, private readonly header:HTMLElement|undefined,
    private readonly current:()=>boolean, private readonly bubble:(line:Line|null)=>void) {
    this.win = doc.defaultView!
    this.synth = this.win.speechSynthesis
    this.synth?.getVoices()
    doc.addEventListener('visibilitychange',this.visibility)
    doc.addEventListener(sampleStart,this.interrupt)
  }
  private interrupt = () => this.clear()
  private visibility = () => { if (this.doc.hidden) this.clear() }
  private get key() { return 'ework.office.read-aloud.' + this.owner }
  private reflect() {
    const button=this.button
    if (!button) return
    const muted=!this.enabled || this.warned
    button.innerHTML=icon(muted)
    button.setAttribute('aria-pressed',String(!muted))
    button.title = this.warned ? '本机中文朗读暂不可用，点击重试' :
      this.enabled ? '关闭分身朗读' : '开启分身朗读'
    button.setAttribute('aria-label',button.title)
  }
  private toggle = () => {
    this.enabled = !this.enabled || this.warned
    this.warned = false
    try { this.win.localStorage.setItem(this.key,this.enabled ? '1' : '0') } catch {}
    if (!this.enabled) this.clear()
    this.reflect()
  }
  bind(id='') {
    if (id === this.owner) return
    this.clear()
    this.owner = id
    this.warned = false
    this.enabled = true
    this.button?.remove()
    this.button = undefined
    if (!id) return
    try { this.enabled = this.win.localStorage.getItem(this.key) !== '0' } catch {}
    if (!this.header) return
    const button = this.button = this.doc.createElement('button')
    button.type = 'button'
    button.className = 'im-office-voice'
    button.addEventListener('click',this.toggle)
    this.header.append(button)
    this.reflect()
  }
  update(state:Record<string,unknown>, posted?:unknown) {
    if (!this.owner || !this.current() || this.doc.hidden || !Array.isArray(state.jobs) || !Array.isArray(state.agents)) return
    const jobs=state.jobs as Job[]
    const self=(state.agents as Actor[]).find(p=>p.mine && p.id===this.owner)
    if (!self) return
    const receipt = posted as Receipt|undefined
    const accepted = receipt && jobs.find(j=>j.id===receipt.id)
    if (accepted && receipt) {
      if (accepted.intent !== 'delegate' && receipt.text) this.add(self,receipt.event,receipt.text,true,accepted)
      if (accepted.target==='*' && accepted.mode!=='meeting' && accepted.parts.length)
        this.watching.set(accepted.id,Date.now())
    }
    for (const [id,since] of this.watching) {
      const job=jobs.find(j=>j.id===id)
      if (!job || job.stopped || Date.now()-since>180000) {
        this.watching.delete(id)
        continue
      }
      const answer=job.parts.filter(p=>p.answer && p.status==='answered')
        .sort((a,b)=>(a.arrival??0)-(b.arrival??0))[0]
      if (answer?.answer) {
        this.add(answer.agent,answer.id,answer.answer,false,job)
        this.watching.delete(id)
      } else if (!job.parts.some(p=>['waiting','sending','queued'].includes(p.status))) {
        this.watching.delete(id)
      }
    }
    this.next()
  }
  private add(actor:Actor,turn:string,words:string,read:boolean,job:Job) {
    const peer=job.target==='*' ? undefined : job.target
    const line:Line={id:actor.id,name:actor.name,turn,words,peer,live:true,kind:'spoken'}
    const gender = actor.appearance?.gender ?? appearanceFor({ id:actor.id, character:actor.character ?? '' }).gender
    this.queue.push({line,read:read && this.enabled,female:gender===1})
  }
  private next() {
    if (this.playing || !this.queue.length) return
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
      this.utterance = undefined
      this.bubble(null)
      this.next()
    }
    const silent=()=>delay(finish,Math.min(5200,1500+line.words.length*100))
    if (!item.read || !this.enabled) return silent()
    const fail = () => {
      if (this.playing!==item) return
      const speaking=!!this.utterance
      this.utterance=undefined
      if (speaking) this.synth?.cancel()
      this.warned=true
      this.reflect()
      silent()
    }
    this.doc.dispatchEvent(new Event(officeSpeechStart))
    const preference=savedVoice(this.owner,this.win)
    const parts=speechChunks(line.words)
    const start=Date.now()
    const speak = () => {
      if (this.playing!==item) return
      if (!this.current() || this.doc.hidden) return this.clear()
      try {
        const voice=localSpeech(this.synth?.getVoices() ?? [],preference,item.female)
        if (!this.synth || !voice) {
          if (Date.now()-start<1600) return delay(speak,150)
          return fail()
        }
        if (this.warned) { this.warned=false; this.reflect() }
        const piece = parts.shift()
        if (!piece) return delay(finish,Math.max(160,1550-(Date.now()-start)))
        const u = this.utterance = new this.win.SpeechSynthesisUtterance(piece)
        configureSpeech(u,voice)
        u.onend = () => {
          if (this.utterance!==u) return
          this.utterance=undefined
          speak()
        }
        u.onerror=()=>{if(this.utterance===u) fail()}
        delay(fail,Math.max(15000,piece.length*600))
        this.synth.speak(u)
      } catch { fail() }
    }
    speak()
  }
  clear() {
    this.win.clearTimeout(this.timer)
    this.watching.clear()
    this.queue.length=0
    if (this.playing) this.bubble(null)
    this.playing=undefined
    if (this.utterance) {
      this.utterance=undefined
      this.synth?.cancel()
    }
  }
  dispose() {
    this.clear()
    this.doc.removeEventListener('visibilitychange',this.visibility)
    this.doc.removeEventListener(sampleStart,this.interrupt)
    this.button?.remove()
  }
}
