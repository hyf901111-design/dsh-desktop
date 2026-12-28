import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { ATHENA_GROUP_MEMORY_LIMIT } from '../../shared/athena-profile'
import type { AssistantMemoryCommand, AssistantMemoryDocument, MessagingSnapshot } from '../../shared/messaging'
import type { ProfileRequest } from './assistant-settings'
import { Modal } from './components'
import { MessagingIcon } from './icons'

type Page = 'personal' | 'group'
const memoryKindLabels = { preference: '偏好', background: '背景', decision: '约定', progress: '进度' }

// Both editors share the dialog's back, Escape and close behaviour. Keep
// unsaved text in this dialog until the user explicitly saves or discards it.
export function useMemoryPage(onLeave?: () => void) {
  const [page, setPage] = useState<Page>()
  const [draft, setDraft] = useState<string>()
  const [original, setOriginal] = useState('')
  const [working, setWorking] = useState(false)
  const [confirming, confirm] = useState(false)
  const dirty = draft !== undefined && draft !== original
  function edit(content?: string) {
    setOriginal(content ?? '')
    setDraft(content)
    confirm(false)
  }
  function finish() {
    edit()
    setPage(undefined)
    onLeave?.()
  }
  function back() {
    if (working) return
    if (confirming) confirm(false)
    else if (dirty) confirm(true)
    else finish()
  }
  return { page, open: (next: Page, content?: string) => { edit(content); setPage(next) }, edit,
    draft, dirty, setDraft, working, setWorking, confirming, confirm, back, finish }
}
type Editor = ReturnType<typeof useMemoryPage>

function MemoryFooter({ editor, children }: { editor: Editor; children: React.ReactNode }) {
  return <footer className="im-memory-footer">
    {editor.confirming ? <>
      <span role="alert">修改尚未保存</span>
      <button type="button" className="im-secondary" onClick={editor.finish}>放弃修改</button>
      <button type="button" autoFocus className="im-primary" onClick={() => editor.confirm(false)}>继续编辑</button>
    </> : children}
  </footer>
}

type PersonalProps = {
  accountId: string
  assistantId: string
  request: ProfileRequest
  accountSync?: MessagingSnapshot['assistantAccountSync']
  backLabel?: string
  onToggle?(): void
  onSaved?(document: AssistantMemoryDocument): void
}

export function PersonalMemory({ accountId, assistantId, request, accountSync, backLabel, onToggle, onSaved, editor }:
  PersonalProps & { editor: Editor }) {
  const [memory, setMemory] = useState<AssistantMemoryDocument>()
  const [search, setSearch] = useState('')
  const [error, setError] = useState('')
  const [readError, setReadError] = useState('')
  const [loadAttempt, setLoadAttempt] = useState(0)
  const { working, setWorking, draft, confirming } = editor
  const editing = draft !== undefined
  const hint = useId()
  const pane = useRef<HTMLDivElement>(null)
  const text = useRef<HTMLTextAreaElement>(null)
  const syncRevision = accountSync?.revision
  useLayoutEffect(() => {
    if (confirming) return
    if (editing) text.current?.focus({ preventScroll: true })
    else pane.current?.focus({ preventScroll: true })
  }, [editing, confirming])
  useEffect(() => {
    if (editing || working) return
    let current = true
    void request({ action: 'athena-memory', accountId, assistantId, command: { type: 'document-read' } }).then(value => {
      if (current) { setMemory(value); setReadError('') }
    }, failure => {
      if (current) setReadError(failure instanceof Error ? failure.message : '暂时无法读取记忆。')
    })
    return () => { current = false }
  }, [accountId, assistantId, editing, loadAttempt, request, syncRevision, working])

  async function change(command: AssistantMemoryCommand) {
    setWorking(true)
    setError('')
    try {
      const updated = await request({ action: 'athena-memory', accountId, assistantId, command })
      // A rejected edit must keep its original hash as well as the text.
      if (command.type === 'document-save' && updated.error) { setError(updated.error); return }
      setMemory(updated)
      onSaved?.(updated)
      if (command.type === 'settings') onToggle?.()
      if (command.type === 'document-save') { setSearch(''); editor.edit() }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '暂时无法保存记忆。')
    } finally {
      setWorking(false)
    }
  }
  const retry = () => {
    setError('')
    setReadError('')
    setMemory(undefined)
    editor.edit()
    setLoadAttempt(value => value + 1)
  }
  const terms = search.normalize('NFKC').toLowerCase().trim().split(/\s+/u).filter(Boolean)
  const matching = memory?.rows.filter(row => {
    const value = [row.title, row.content, memoryKindLabels[row.kind]].join(' ').normalize('NFKC').toLowerCase()
    return terms.every(term => value.includes(term))
  }) ?? []
  const alert = error || readError || memory?.error
  return <>
    <div className="im-memory-pane" ref={pane} tabIndex={-1} aria-label="长期记忆">
      {memory ? <>
        <div className="im-assistant-memory-switch-row">
          <div><strong>使用长期记忆</strong>
            <p>{memory.enabled ? '记住你的偏好和约定。你私聊或在群里 @ 它时，它会参考这些内容。'
              : '已暂停提炼和使用长期记忆。已保存的内容会保留。'}</p></div>
          <button type="button" role="switch" aria-label="使用记忆" aria-checked={memory.enabled}
            className="im-assistant-switch" disabled={working || editing}
            onClick={() => void change({ type: 'settings', use: !memory.enabled })} />
        </div>
        {editing ? <>
          <label className="im-memory-input">
            <span>编辑记忆</span>
            <textarea aria-label="记忆内容" ref={text} spellCheck={false} value={draft} readOnly={working || confirming}
              placeholder="例如，写周报时先列结论，数据注明来源。"
              onChange={event => editor.setDraft(event.currentTarget.value)} aria-describedby={hint} />
          </label>
          <p className="im-memory-note" id={hint}>直接写下希望它记住的事。多条记忆之间用单独一行 --- 分隔。</p>
        </> : <>
          {memory.rows.length > 0 && <input type="search" className="im-assistant-memory-search" aria-label="搜索记忆"
            placeholder="搜索记忆" value={search} onChange={event => setSearch(event.currentTarget.value)} />}
          <div className="im-assistant-memory-preview" aria-label="记忆内容">
            {matching.length ? matching.map(row => <article key={row.id}>
              <strong>{row.title}</strong>
              <small>{memoryKindLabels[row.kind]}{row.lastConfirmedAt > 0 && ' · ' + new Date(row.lastConfirmedAt).toLocaleDateString()}</small>
              <p>{row.content}</p>
            </article>) : <div className="im-memory-empty">
              <MessagingIcon name="memory" />
              <strong>{terms.length ? '没有匹配的记忆。' : '还没有记忆。'}</strong>
              {!terms.length && <p>可以先写一条偏好，例如“写周报时先列结论”。</p>}
            </div>}
          </div>
          {accountSync && <p className="im-memory-note">{accountSync.status === 'pending' ? '记忆正在等待账号同步。' : '记忆和开关会随账号同步。'}</p>}
        </>}
      </> : !alert && <p role="status" className="im-dialog-text">正在读取记忆…</p>}
      {alert && <p role="alert" className="im-contact-error">{alert}</p>}
    </div>
    <MemoryFooter editor={editor}>
      {memory && editing ? <>
        {alert && <button type="button" className="im-secondary" disabled={working} onClick={retry}>放弃修改并重读</button>}
        <button type="button" className="im-secondary" disabled={working}
          onClick={() => { editor.edit(); setError('') }}>取消编辑</button>
        <button type="button" className="im-primary" disabled={working || !editor.dirty}
          onClick={() => void change({ type: 'document-save', content: draft, expectedHash: memory.hash })}>
          {working ? '正在保存…' : '保存记忆'}
        </button>
      </> : <>
        {backLabel && <button type="button" className="im-secondary" disabled={working} onClick={editor.back}>{backLabel}</button>}
        {memory ? <button type="button" className="im-primary" disabled={working}
          onClick={() => { setError(''); editor.edit(memory.content.trim() === '# 记忆' ? '' : memory.content) }}>
          <MessagingIcon name="pencil" />编辑
        </button> : alert && <button type="button" className="im-primary" onClick={retry}>重试</button>}
      </>}
    </MemoryFooter>
  </>
}

export function AssistantMemorySettings({ back, backLabel = '返回设置', ...props }: PersonalProps & { back(): void }) {
  const editor = useMemoryPage(back)
  return <Modal name="智能体记忆" closeIcon="dismiss" className="im-assistant-settings im-assistant-memory" dismiss={editor.back}>
    <form onSubmit={event => event.preventDefault()}>
      <PersonalMemory {...props} editor={editor} backLabel={backLabel} />
    </form>
  </Modal>
}

const groupExamples: [string, string][] = [
  ['会议纪要', '整理会议纪要时，先列结论，再按负责人和截止日期列出待办。'],
  ['项目进展', '汇报项目进展时，按已完成、待解决和下一步来写。'],
  ['数据引用', '引用数据时，请注明统计日期、单位和来源。'],
]

export function GroupMemory({ editor, enabled, creating, save }: {
  editor: Editor
  enabled: boolean
  creating: boolean
  save(content: string): Promise<void>
}) {
  const [error, setError] = useState('')
  const input = useRef<HTMLTextAreaElement>(null)
  const hint = useId()
  const { confirming, draft = '', setDraft, working, setWorking } = editor
  useLayoutEffect(() => {
    if (!confirming) input.current?.focus({ preventScroll: true })
  }, [confirming])
  async function commit() {
    setWorking(true)
    setError('')
    try {
      await save(draft.trim())
      editor.finish()
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '暂时无法保存群聊记忆，请重试。')
    } finally {
      setWorking(false)
    }
  }
  return <>
    <div className="im-memory-pane im-group-memory">
      <div>
        <strong>各群通用的团队约定</strong>
        <p>把需要反复交代的要求写在这里。智能体在各个群里回复时会参考，私聊不使用。留空也能正常群聊。</p>
      </div>
      <label className="im-memory-input">
        <span>群聊记忆内容<small>{draft.length} / {ATHENA_GROUP_MEMORY_LIMIT}</small></span>
        <textarea ref={input} value={draft} aria-label="群聊记忆内容" aria-describedby={hint}
          readOnly={working || confirming} spellCheck={false} maxLength={ATHENA_GROUP_MEMORY_LIMIT}
          placeholder="例如，整理会议纪要时，先列结论，再按负责人和截止日期列出待办。"
          onChange={event => setDraft(event.currentTarget.value)} />
      </label>
      <div className="im-memory-examples" role="group" aria-label="填入示例">
        <span>填入示例</span>
        {groupExamples.map(([label, example]) => {
          const next = draft.trimEnd() ? draft.trimEnd() + '\n' + example : example
          return <button type="button" className="im-secondary" key={label}
            title={example} disabled={working || confirming || draft.includes(example) || next.length > ATHENA_GROUP_MEMORY_LIMIT}
            onClick={() => {
              setDraft(next)
              input.current?.focus({ preventScroll: true })
            }}>{label}</button>
        })}
      </div>
      <p id={hint} className="im-memory-note"><MessagingIcon name="people" />
        <span>群成员可能在回复中看到这些内容，请勿填写私人信息。{!enabled && '当前仅自己可用，请在使用范围中开启群聊后再使用。'}</span>
      </p>
      {error && <p role="alert" className="im-contact-error">{error}</p>}
    </div>
    <MemoryFooter editor={editor}>
      <button type="button" className="im-secondary" disabled={working} onClick={editor.finish}>取消</button>
      <button type="button" className="im-primary" disabled={working || !editor.dirty}
        onClick={() => void commit()}>{working ? '正在保存…' : creating ? '应用到设置' : '保存群聊记忆'}</button>
    </MemoryFooter>
  </>
}
