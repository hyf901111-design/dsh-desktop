import React, { useEffect, useId, useRef, useState } from 'react'
import { api, number, time, useResource } from './api'
import { Badge, Button, Feedback, Modal, Note } from './components'

const decimal = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 })
const fractional = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 6 })
export const formatAfp = value => (value > 0 && value < 0.01 ? fractional : decimal).format(value)

function QuotaTile({ title, quota }) {
  return <article className="quota-tile">
    <h4>{title}</h4>
    <div className="quota-balance"><strong>{formatAfp(quota.remaining)}</strong><span>AFP 可用</span></div>
    <dl className="quota-amounts">
      <div><dt>额度</dt><dd>{formatAfp(quota.limit)}</dd></div>
      <div><dt>已用</dt><dd>{formatAfp(quota.used)}</dd></div>
      <div><dt>预留</dt><dd>{formatAfp(quota.reserved)}</dd></div>
    </dl>
    <p className="secondary">{quota.resetAt ? time(quota.resetAt) + ' 更新' : '首次调用后起算'}</p>
  </article>
}

export function UserAiQuota({ user, quota, error, loading, onRefresh }) {
  const heading = useId()
  const [editing, setEditing] = useState(false)
  const [saved, setSaved] = useState(false)
  const status = user.disabled ? '账号已停用' : quota?.paused ? '额度已暂停' :
    quota && (quota.fiveHourLimit !== null || quota.weekLimit !== null) ? '含手动上限' : '自动分配'

  return <section className="detail-section quota-section" aria-labelledby={heading}>
    <div className="quota-heading">
      <h3 id={heading}>AI 额度</h3>
      {quota && <Button disabled={loading} onClick={() => { setSaved(false); setEditing(true) }}>调整额度</Button>}
    </div>
    {quota ? <>
      <Badge disabled={!quota.eligible}>{status}</Badge>
      <div className="quota-tiles">
        <QuotaTile title="本 5 小时" quota={quota.fiveHour}/>
        <QuotaTile title="本周" quota={quota.week}/>
      </div>
      {saved && <p className="quota-feedback green" role="status">额度已保存</p>}
      {editing && <QuotaEditor user={user} quota={quota}
        onClose={() => setEditing(false)}
        onReload={() => { setEditing(false); onRefresh() }}
        onSaved={() => { setEditing(false); setSaved(true); onRefresh() }}/>}
    </> : error ? <p className="error" role="alert">{error}</p> : <p className="secondary">AI 额度池尚未初始化。</p>}
  </section>
}

function readLimit(value, maximum) {
  if (value === '') return null
  const limit = Number(value)
  return /^\d+$/.test(value) && Number.isSafeInteger(limit) && limit <= maximum ? limit : undefined
}

function QuotaEditor({ user, quota, onClose, onReload, onSaved }) {
  const [initial] = useState(quota)
  const [fiveHour, setFiveHour] = useState(String(initial.fiveHourLimit ?? ''))
  const [week, setWeek] = useState(String(initial.weekLimit ?? ''))
  const [paused, setPaused] = useState(initial.paused)
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [conflict, setConflict] = useState(false)
  const [operationId] = useState(() => crypto.randomUUID())
  const request = useRef(null)
  useEffect(() => () => request.current?.abort(), [])

  const fiveHourLimit = readLimit(fiveHour, initial.maxFiveHourLimit)
  const weekLimit = readLimit(week, initial.maxWeekLimit)
  const changed = fiveHourLimit !== initial.fiveHourLimit || weekLimit !== initial.weekLimit || paused !== initial.paused
  const canSave = !busy && !conflict && changed && fiveHourLimit !== undefined && weekLimit !== undefined && reason.trim().length >= 2

  async function save(event) {
    event.preventDefault()
    if (!canSave || request.current) return
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    setError('')
    try {
      await api(`/api/users/${user.id}/ai-quota`, {
        version: initial.version, fiveHourLimit, weekLimit, paused, reason: reason.trim(), operationId
      }, controller.signal)
      if (!controller.signal.aborted) onSaved()
    } catch (error) {
      if (controller.signal.aborted) return
      setError(error.message)
      setConflict(error.status === 409)
    } finally {
      if (!controller.signal.aborted) setBusy(false)
      request.current = null
    }
  }

  return <Modal title="调整 AI 额度" busy={busy} onClose={onClose}>
    <form onSubmit={save}>
      <p className="dialog-description"><strong>{user.username}</strong> · 留空按剩余额度自动平分，填 0 时该窗口不可用。手动上限仍受总池和实际可分配份额限制。</p>
      <div className="quota-fields">
        <label className="field">5 小时上限（AFP）
          <input type="number" min="0" max={initial.maxFiveHourLimit} step="1" placeholder="自动分配"
            value={fiveHour} onChange={e => setFiveHour(e.target.value)} disabled={busy || conflict}/>
        </label>
        <label className="field">周上限（AFP）
          <input type="number" min="0" max={initial.maxWeekLimit} step="1" placeholder="自动分配"
            value={week} onChange={e => setWeek(e.target.value)} disabled={busy || conflict}/>
        </label>
      </div>
      <label className="quota-pause"><input type="checkbox" checked={paused}
        onChange={e => setPaused(e.target.checked)} disabled={busy || conflict}/>暂停该用户的 AI 额度</label>
      <label className="field">操作原因
        <textarea required minLength={2} maxLength={200} value={reason} disabled={busy || conflict}
          onChange={e => setReason(e.target.value)} placeholder="例如：临时限制该用户的周额度"/>
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="dialog-footer">
        <Button disabled={busy} onClick={onClose}>取消</Button>
        {conflict ? <Button className="primary" onClick={onReload}>刷新额度</Button> :
          <Button type="submit" className="primary" disabled={!canSave} loading={busy}>{busy ? '正在保存…' : '保存额度'}</Button>}
      </div>
    </form>
  </Modal>
}

function PoolQuotaDialog({ mode, summary, onClose, onSaved, onRefresh }) {
  const { settings } = summary
  const [fiveHour, setFiveHour] = useState(String(summary.fiveHour.limit))
  const [week, setWeek] = useState(String(summary.week.limit))
  const [operationId] = useState(() => crypto.randomUUID())
  const [pending, setPending] = useState(null)
  const [error, setError] = useState('')
  const [conflict, setConflict] = useState(false)
  const request = useRef(null)
  useEffect(() => () => request.current?.abort(), [])

  const resetting = mode === 'reset'
  const busy = pending !== null
  const fiveHourLimit = readLimit(fiveHour, settings.maximum)
  const weekLimit = readLimit(week, settings.maximum)
  const valid = fiveHourLimit != null && weekLimit != null
  const changed = fiveHourLimit !== summary.fiveHour.limit || weekLimit !== summary.week.limit

  async function submit(payload, selected) {
    if (request.current || conflict) return
    const controller = new AbortController()
    request.current = controller
    setPending(selected)
    setError('')
    try {
      await api(resetting ? '/api/ai-quota/reset' : '/api/ai-quota/settings', {
        operationId, version: settings.version, ...payload
      }, controller.signal)
      if (!controller.signal.aborted) onSaved(resetting ? '已重置所有用户额度' : '全局额度已保存')
    } catch (error) {
      if (controller.signal.aborted) return
      setError(error.message)
      if (error.status === 409) {
        setConflict(true)
        onRefresh()
      }
    } finally {
      if (!controller.signal.aborted) setPending(null)
      request.current = null
    }
  }

  return <Modal title={resetting ? '重置所有用户额度' : '全局额度设置'} busy={busy} onClose={onClose}>
    <form onSubmit={event => {
      event.preventDefault()
      if (resetting || (valid && changed)) void submit(resetting ? {} : { fiveHourLimit, weekLimit }, 'submit')
    }}>
      {resetting ? <p className="dialog-description">
        清零当前 5 小时和本周窗口的已用量，按现有上限重新分配。月度用量和在途预留继续计入月池，个人上限及暂停状态继续生效。
      </p> : <>
        <p className="dialog-description">分别设置所有用户共享的 5 小时和周上限，快捷档位点击即生效。</p>
        <div className="quota-presets" role="group" aria-label="快捷档位">
          {['正常额度', '2 倍额度', '3 倍额度'].map((label, index) => {
            const multiplier = index + 1
            const active = summary.fiveHour.limit === settings.normal.fiveHour * multiplier &&
              summary.week.limit === settings.normal.week * multiplier
            return <Button key={multiplier} disabled={busy || conflict || active} loading={pending === multiplier}
              aria-pressed={active} onClick={() => submit({ multiplier }, multiplier)}>{label}</Button>
          })}
        </div>
        <div className="quota-fields">
          <label className="field">全局 5 小时上限（AFP）
            <input type="number" required min="0" max={settings.maximum} step="1" value={fiveHour}
              disabled={busy || conflict} onChange={event => setFiveHour(event.target.value)}/>
          </label>
          <label className="field">全局周上限（AFP）
            <input type="number" required min="0" max={settings.maximum} step="1" value={week}
              disabled={busy || conflict} onChange={event => setWeek(event.target.value)}/>
          </label>
        </div>
      </>}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="dialog-footer">
        <Button disabled={busy} onClick={onClose}>{conflict ? '关闭' : '取消'}</Button>
        {!conflict && <Button type="submit" className={resetting ? 'danger' : 'primary'}
          loading={pending === 'submit'} disabled={busy || (!resetting && (!valid || !changed))}>
          {resetting ? '确认重置' : '保存上限'}
        </Button>}
      </div>
    </form>
  </Modal>
}

export function AiQuotaSummary({ revision, refresh }) {
  const resource = useResource('/api/ai-quota', revision)
  const summary = resource.data
  const [dialog, setDialog] = useState(null)
  const [feedback, setFeedback] = useState('')
  function open(mode) {
    setFeedback('')
    setDialog({mode, summary})
  }
  return <section className="panel quota-overview">
    <div className="panel-toolbar"><h2>AI 总额度</h2>
      {summary && <div className="quota-toolbar-actions">
        <span className="secondary">{number(summary.eligibleUsers)} 人参与分配</span>
        {summary.settings && <>
          <Button disabled={resource.loading || !!resource.error} onClick={() => open('settings')}>全局额度设置</Button>
          <Button className="danger-text" disabled={resource.loading || !!resource.error}
            onClick={() => open('reset')}>重置所有用户额度</Button>
        </>}
      </div>}
    </div>
    <div className="quota-overview-body">
      <Feedback {...resource}/>
      {summary && <div className="quota-tiles">
        <QuotaTile title="本月总池" quota={summary.month}/>
        <QuotaTile title="本周总池" quota={summary.week}/>
        <QuotaTile title="本 5 小时总池" quota={summary.fiveHour}/>
      </div>}
      {summary && <Note>按北京时间刷新。这里显示 EWork 的内部额度与预留量。</Note>}
      {feedback && <p className="quota-feedback green" role="status">{feedback}</p>}
    </div>
    {dialog && <PoolQuotaDialog {...dialog} onRefresh={refresh} onClose={() => setDialog(null)}
      onSaved={message => { setDialog(null); setFeedback(message); refresh() }}/>}
  </section>
}
