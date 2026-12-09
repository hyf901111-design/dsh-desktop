import React, { useRef, useState } from 'react'
import { api, number } from './api'
import { Button, Header, Modal } from './components'

export function Broadcasts() {
  const [title, setTitle] = useState('')
  const [message, setMessage] = useState('')
  const [review, setReview] = useState(false)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [receipt, setReceipt] = useState('')
  const attempt = useRef(null)
  const locked = useRef(false)

  function prepare(event) {
    event.preventDefault()
    const draft = { title: title.trim(), message: message.trim() }
    if (!draft.title || !draft.message) return
    if (attempt.current?.title !== draft.title || attempt.current?.message !== draft.message)
      attempt.current = { operationId: crypto.randomUUID(), ...draft }
    setError('')
    setReview(true)
  }

  async function send(event) {
    event.preventDefault()
    if (locked.current) return
    locked.current = true
    setSending(true)
    setError('')
    try {
      const result = await api('/api/notifications/broadcast', attempt.current)
      setReceipt(`已向 ${number(result.recipientCount)} 个账号发送通知`)
    } catch (e) {
      if (e.status !== 409) { setError(e.message); return }
      setReceipt('这条群发已提交，可在操作记录中查看')
    } finally {
      locked.current = false
      setSending(false)
    }
    attempt.current = null
    setTitle('')
    setMessage('')
    setReview(false)
  }

  return <>
    <Header title="群发通知" description="向全体已注册用户的客户端消息中心发送通知。" />
    <section className="panel admin-broadcast-panel">
      <form onSubmit={prepare}>
        <label className="field">标题<input required maxLength={80} value={title} onChange={event => setTitle(event.target.value)} /></label>
        <label className="field">消息正文<textarea required maxLength={1800} rows={7}
          value={message} onChange={event => setMessage(event.target.value)} /></label>
        <div className="admin-broadcast-actions">
          <Button type="submit" className="primary" disabled={!title.trim() || !message.trim()}>预览群发</Button>
          {receipt && <span role="status">{receipt}</span>}
        </div>
      </form>
    </section>
    {review && <Modal title="确认群发通知" onClose={() => setReview(false)} busy={sending}>
      <form onSubmit={send}>
        <p className="dialog-description">接收范围为全体已注册用户。提交后，通知将进入用户的消息中心。</p>
        <div className="target-box"><strong>{attempt.current.title}</strong></div>
        <p className="admin-broadcast-preview">{attempt.current.message}</p>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="dialog-actions">
          <Button onClick={() => setReview(false)} disabled={sending}>返回编辑</Button>
          <Button className="primary" type="submit" loading={sending}>确认发送</Button>
        </div>
      </form>
    </Modal>}
  </>
}
