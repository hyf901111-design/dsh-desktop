import React, { useState, useRef, useLayoutEffect } from 'react'
import { Button, Feedback } from './components'
import { api, useResource } from './api'
import './guide.css'

export function TownGuide({ organization, onToast, saving, setSaving, onDirty }) {
  const path = '/api/digital-office/guide?organizationId=' + encodeURIComponent(organization.id)
  const [version, reload] = useState(0)
  const result = useResource(path, version)
  const [saved, commit] = useState(null)
  const [draft, setDraft] = useState(null)
  const [index, select] = useState(0)
  const [error, setError] = useState('')
  const [pending, confirm] = useState('')
  const editor = useRef(null),
    lock = useRef(false),
    added = useRef(false),
    list = useRef(null)
  const data = saved ?? result.data
  const entries = draft ?? data?.entries ?? []
  const active = entries[index]
  const count = entries.filter((e) => e.enabled).length
  const length = entries.reduce((n, e) => n + e.title.length + e.content.length, 0)
  const blocked = saving || result.loading || !!result.error
  useLayoutEffect(() => {
    list.current?.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest' })
    if (added.current) {
      editor.current?.focus()
      added.current = false
    }
  }, [index, entries.length])
  function change(next) {
    const changed = JSON.stringify(next) !== JSON.stringify(data.entries)
    setDraft(changed ? next : null)
    onDirty(changed)
    setError('')
    confirm('')
  }
  function edit(values) {
    change(entries.map((entry, i) => (i === index ? { ...entry, ...values } : entry)))
  }
  function add() {
    added.current = true
    change([...entries, { title: '', content: '', enabled: true }])
    select(entries.length)
  }
  function remove() {
    change(entries.filter((_, i) => i !== index))
    select(Math.max(0, Math.min(index, entries.length - 2)))
  }
  function refresh() {
    setDraft(null)
    onDirty(false)
    commit(null)
    confirm('')
    setError('')
    select(0)
    reload((n) => n + 1)
  }
  async function save() {
    if (lock.current || blocked || !draft) return
    const missing = entries.findIndex((e) => !e.title.trim() || !e.content.trim())
    if (missing >= 0) {
      select(missing)
      setError('请填写标题和正文。')
      return
    }
    const titles = entries.map((e) => e.title.trim().normalize('NFKC').toLowerCase())
    const duplicate = titles.findIndex((title, i) => titles.indexOf(title) !== i)
    if (duplicate >= 0) {
      select(duplicate)
      setError('每条知识需要不同的标题。')
      return
    }
    if (length > 15000) {
      setError('知识库总字数超过 15000，请精简后保存。')
      return
    }
    lock.current = true
    setSaving(true)
    setError('')
    try {
      const next = await api(path, {
        organizationId: organization.id,
        revision: data.revision,
        entries,
        operationId: crypto.randomUUID(),
        reason: '维护社区保安知识库',
      })
      commit(next)
      setDraft(null)
      onDirty(false)
      onToast('已更新社区知识库，保安下次回答时生效')
    } catch (e) {
      setError(e.message)
    } finally {
      lock.current = false
      setSaving(false)
    }
  }
  return (
    <div className="town-guide">
      <div className="homes-tools">
        <span>
          已启用 {count} / {entries.length} 条 · 仅供本组织的社区保安回答问题
        </span>
        <Button disabled={blocked || entries.length >= 32} onClick={add}>
          新增知识
        </Button>
      </div>
      <Feedback {...result} />
      {data && (
        <div className="guide-sheet">
          <div className="guide-index" ref={list} role="group" aria-label="知识条目">
            {entries.map((entry, i) => (
              <button
                type="button"
                key={i}
                disabled={saving}
                aria-pressed={i === index}
                onClick={() => {
                  select(i)
                  confirm('')
                  setError('')
                }}
              >
                <span data-enabled={entry.enabled} aria-label={entry.enabled ? '已启用' : '已停用'} />
                <strong>{entry.title || '未命名知识'}</strong>
              </button>
            ))}
          </div>
          {active ? (
            <div className="guide-compose">
              <div className="guide-topic">
                <label htmlFor="guide-title">标题</label>
                <label className="guide-toggle">
                  <input
                    type="checkbox"
                    checked={active.enabled}
                    disabled={blocked}
                    onChange={(e) => edit({ enabled: e.target.checked })}
                  />{' '}
                  允许保安引用
                </label>
              </div>
              <input
                id="guide-title"
                ref={editor}
                disabled={blocked}
                value={active.title}
                onChange={(e) => edit({ title: e.target.value })}
                placeholder="例如，社区图书交换日"
                maxLength={60}
              />
              <div className="guide-topic">
                <label htmlFor="guide-note">正文</label>
                <small>{active.content.length} / 1000</small>
              </div>
              <textarea
                id="guide-note"
                disabled={blocked}
                value={active.content}
                onChange={(e) => edit({ content: e.target.value })}
                placeholder="填写可向本组织住户公开的内容"
                maxLength={1000}
              />
              <div className="guide-bottom">
                <small>住户位置按住房地图查询。修改说明不会改变积分和房价。</small>
                <button type="button" className="guide-remove" disabled={blocked} onClick={() => confirm('remove')}>
                  删除条目
                </button>
              </div>
            </div>
          ) : (
            <p className="guide-empty">还没有知识条目，点击“新增知识”开始填写。</p>
          )}
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      {pending ? (
        <div className="homes-tools" role="alert">
          <span>{pending === 'remove' ? '删除当前条目？保存后保安将不再引用它。' : '刷新会放弃尚未保存的修改。'}</span>
          <Button onClick={() => confirm('')}>取消</Button>
          <Button onClick={pending === 'remove' ? remove : refresh}>
            {pending === 'remove' ? '确认删除' : '放弃并刷新'}
          </Button>
        </div>
      ) : (
        <div className="homes-tools">
          <span aria-live="polite">
            {draft ? '有未保存的修改' : data ? '内容已同步' : ''} · {length} / 15000 字
          </span>
          <Button disabled={saving || result.loading} onClick={() => (draft ? confirm('refresh') : refresh())}>
            刷新
          </Button>
          <Button className="primary" disabled={blocked || !draft} loading={saving} onClick={save}>
            保存知识库
          </Button>
        </div>
      )}
    </div>
  )
}
