export type MeetingNote = {
  id: string
  revision: number
  text: string
  edits: { agent: string; brief: string }[]
}
export type OfficeDraftRecord = {
  updatedAt: number
  texts: [string, string][]
  group?: string[]
  note?: MeetingNote
}

// A desktop broadcast, a group task, a private conversation and an amendment
// all have separate editors. Only bind saved content to a verified roster.
export class OfficeDrafts {
  constructor(private readonly changed: () => void = () => {}) {}
  private version = ''
  private modified = 0
  private restoring = false
  private recipients = new Set<string>()
  private texts = new Map<string, string>()
  private group?: string[]
  private note?: MeetingNote
  clear() {
    this.version = ''
    this.modified = 0
    this.recipients.clear()
    this.texts.clear()
    this.group = undefined
    this.note = undefined
  }
  bind(body: Record<string, unknown>, attach: boolean) {
    if (typeof body.version !== 'string' || !body.version || !Array.isArray(body.agents)) return
    if (body.version !== this.version) {
      this.clear()
      this.version = body.version
      this.modified = Date.now()
      this.recipients.add('*')
      this.recipients.add('@broadcast')
      for (const agent of body.agents) this.recipients.add(agent.id)
      if (attach && body.savedDraft) this.restore(body.savedDraft as OfficeDraftRecord)
    }
    if (attach) {
      body.unsent = Array.from(this.texts)
      body.unsentMembers = this.group?.slice()
    }
  }
  record(): OfficeDraftRecord {
    return { updatedAt:this.modified, texts:Array.from(this.texts), group:this.group?.slice(), note:this.note }
  }
  private restore(record: OfficeDraftRecord) {
    this.restoring = true
    try {
      if (Array.isArray(record.texts)) for (const entry of record.texts) {
        if (!Array.isArray(entry) || entry.length !== 2) continue
        const [target, text] = entry
        this.write(target, text, target === '*' ? record.group : undefined)
      }
      if (record.note) this.rememberNote(record.note)
      if (Number.isSafeInteger(record.updatedAt) && record.updatedAt > 0) this.modified = record.updatedAt
    } finally { this.restoring = false }
  }
  get updatedAt() {
    return this.modified
  }
  get hasDraft() {
    return !!(this.texts.size || this.note || this.group)
  }
  groupText() { return this.texts.get('@broadcast') ?? '' }
  write(target: string, text: string, members?: string[]) {
    if (!this.recipients.has(target) || typeof text !== 'string' || text.length > 7600) return
    if (members !== undefined && (
      target !== '*' || !Array.isArray(members) || members.length < 1 || members.length > this.recipients.size - 2 ||
      new Set(members).size !== members.length || !members.every(id => id !== '*' && id !== '@broadcast' && this.recipients.has(id))
    )) return
    // A confirmed subset is a recipient choice even before typing. Never
    // broaden it to the entire office on an empty-draft session switch.
    if ((this.texts.get(target) ?? '') === text &&
        (target !== '*' || JSON.stringify(this.group) === JSON.stringify(members))) return
    this.modified = Date.now()
    if (target === '*') this.group = members?.slice()
    if (text) this.texts.set(target, text)
    else this.texts.delete(target)
    if (!this.restoring) this.changed()
  }
  // The scene may have closed while waiting for the confirmed send to
  // finish. Remove only the submitted draft, never a newer edit or account.
  sent(body: Record<string, unknown>, id: string) {
    if (body.version !== this.version || !Array.isArray(body.jobs)) return
    const job = body.jobs.find((item) => item.id === id)
    const target = job?.source === 'broadcast' ? '@broadcast' : job?.source === 'self' ? job.parts[0]?.agent.id : job?.target
    if (!job || this.texts.get(target)?.trim() !== job.text) return
    if (target === '*') {
      // A matching message with a different audience is a different draft.
      const ids = job.subset && Array.isArray(job.parts) ? job.parts.map((p: { agent: { id: string } }) => p.agent.id) : undefined
      if ((!job.source || this.group) && JSON.stringify(ids) !== JSON.stringify(this.group)) return
      this.group = undefined
    }
    this.texts.delete(target)
    if (!this.restoring) this.changed()
  }
  rememberNote(note: MeetingNote) {
    if (
      !this.version ||
      typeof note.id !== 'string' ||
      !Number.isSafeInteger(note.revision) ||
      typeof note.text !== 'string' ||
      note.text.length > 1200 ||
      !Array.isArray(note.edits) ||
      note.edits.length > this.recipients.size - 2 ||
      !note.edits.every(
        (e) => e && e.agent !== '*' && e.agent !== '@broadcast' && this.recipients.has(e.agent) && typeof e.brief === 'string' && e.brief.length <= 240,
      )
    )
      return
    const next = note.text || note.edits.length ? note : undefined
    const previous = this.note
    if (!previous && !next) return
    if (previous && next && previous.id === next.id && previous.revision === next.revision &&
        previous.text === next.text && previous.edits.length === next.edits.length &&
        previous.edits.every((edit, i) => edit.agent === next.edits[i]?.agent && edit.brief === next.edits[i]?.brief)) return
    this.modified = Date.now()
    this.note = next && { id:next.id, revision:next.revision, text:next.text,
      edits:next.edits.map(({agent,brief}) => ({agent,brief})) }
    if (!this.restoring) this.changed()
  }
  noteFor(job: { id: string; interventions?: unknown[] }) {
    if (this.note?.id !== job.id) return
    if (this.note.revision !== (job.interventions?.length ?? 0)) {
      this.note = undefined
      this.changed()
    }
    return this.note
  }
}
