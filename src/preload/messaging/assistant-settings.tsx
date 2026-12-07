import React, { useEffect, useState } from 'react'
import { ATHENA_CHARACTERS, ATHENA_NAME_LIMIT, ATHENA_PERSONA_LIMIT, athenaCharacter, type AthenaProfile } from '../../shared/athena-profile'
import type { MessagingRequest, MessagingResult } from '../../shared/messaging'
import { Avatar, Modal } from './components'

type ProfileAction = 'athena-profile' | 'save-athena-profile'

export function AssistantSettings({ accountId, request, dismiss, saved }: {
  accountId: string
  request<Action extends ProfileAction>(command: MessagingRequest<Action>): Promise<MessagingResult<Action>>
  dismiss: () => void
  saved: () => void
}) {
  const [profile, setProfile] = useState<AthenaProfile>()
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    let current = true
    void request({ action: 'athena-profile', accountId }).then(value => {
      if (current) setProfile(value)
    }, () => { if (current) setError('暂时无法读取助手设置。') })
    return () => { current = false }
  }, [accountId, loadAttempt, request])

  const close = () => { if (!saving) dismiss() }
  return <Modal name="助手设置" className="im-assistant-settings" dismiss={close}>
    {profile ? <form onSubmit={async event => {
      event.preventDefault()
      if (saving) return
      setSaving(true)
      setError('')
      try {
        await request({ action: 'save-athena-profile', accountId, profile })
        saved()
      } catch (error) {
        setError(error instanceof Error ? error.message : '暂时无法保存助手设置。')
        setSaving(false)
      }
    }}>
      <fieldset disabled={saving}>
        <legend>头像</legend>
        <div className="im-assistant-characters" role="group" aria-label="角色头像">
          {ATHENA_CHARACTERS.map(role => <button type="button" key={role.key} title={role.name}
            aria-label={role.englishName} aria-pressed={profile.character === role.key}
            onClick={() => {
              if (profile.character !== role.key) setProfile({ ...profile, character: role.key, name: role.englishName })
            }}>
            <Avatar name={role.englishName} athena character={role.key} />
            <span>{role.englishName}</span>
          </button>)}
        </div>
        <label>
          <span>助手名称</span>
          <input value={profile.name} maxLength={ATHENA_NAME_LIMIT} placeholder={athenaCharacter(profile.character)?.englishName}
            onChange={event => setProfile({ ...profile, name: event.target.value })} />
        </label>
        <label>
          <span>角色设定</span>
          <textarea value={profile.persona} rows={3} maxLength={ATHENA_PERSONA_LIMIT}
            placeholder="例如：作为我的研究助理，先给结论，再列依据。"
            aria-describedby="im-assistant-persona-hint"
            onChange={event => setProfile({ ...profile, persona: event.target.value })} />
        </label>
        <p id="im-assistant-persona-hint">保存后，助手优先按这里的设定组织回复。</p>
      </fieldset>
      {error && <p className="im-contact-error" role="alert">{error}</p>}
      <footer>
        <button className="im-secondary" type="button" disabled={saving} onClick={close}>取消</button>
        <button className="im-primary" type="submit" disabled={saving}>{saving ? '正在保存…' : '保存'}</button>
      </footer>
    </form> : error ? <>
      <p className="im-contact-error" role="alert">{error}</p>
      <footer><button className="im-secondary" type="button" onClick={() => { setError(''); setLoadAttempt(attempt => attempt + 1) }}>重试</button></footer>
    </> : <p className="im-dialog-text" role="status">正在读取设置…</p>}
  </Modal>
}
