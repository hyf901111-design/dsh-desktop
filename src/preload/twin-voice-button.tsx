import React, { useEffect, useRef, useState } from 'react'
import { appearanceFor, type Figure } from '../../packages/digital-efund/tools/figure.mjs'
import {
  officeSpeechStart, sampleStart, savedVoice, twinGreeting,
  twinVoiceChanged, type TwinVoice,
} from './twin-voice'

import { playTwinSpeech, resolvedTwinVoice, speechMessage } from './twin-speech'
import type { TwinSpeechError } from '../shared/twin-voice'

// A preview belongs to the current account, open panel and selected voice.
export function TwinVoiceButton({ person, value, badge, en, disabled }: {
  person: Figure & { name: string }
  value?: TwinVoice
  badge?: boolean
  en?: boolean
  disabled?: boolean
}) {
  const [state, setState] = useState<'idle' | 'playing' | TwinSpeechError>('idle')
  const active = useRef<() => void>()
  const button = useRef<HTMLButtonElement>(null)
  const female = appearanceFor(person).gender === 1
  const playing = state === 'playing'
  const label = badge
    ? en ? playing ? 'Stop introduction' : 'Play introduction' : playing ? '停止播放' : '播放自我介绍'
    : playing ? '停止试听' : '试听音色'
  const failure = state === 'idle' || playing ? '' : speechMessage(state, en)
  const provider = en ? 'Volcengine · Uses account quota' : '火山引擎 · 使用账号云端额度'
  useEffect(() => {
    const doc = button.current!.ownerDocument
    const win = doc.defaultView!
    const stop = () => { active.current?.() }
    const hide = () => { if (doc.hidden) stop() }
    setState('idle')
    doc.addEventListener('sherlock:knowledge-account-changed', stop)
    win.addEventListener(twinVoiceChanged, stop)
    doc.addEventListener(sampleStart, stop)
    doc.addEventListener(officeSpeechStart, stop)
    doc.addEventListener('visibilitychange', hide)
    return () => {
      stop()
      doc.removeEventListener('sherlock:knowledge-account-changed', stop)
      win.removeEventListener(twinVoiceChanged, stop)
      doc.removeEventListener(sampleStart, stop)
      doc.removeEventListener(officeSpeechStart, stop)
      doc.removeEventListener('visibilitychange', hide)
    }
  }, [person.id, person.name, female, value, disabled])

  function toggle() {
    if (active.current) return active.current()
    const trigger = button.current!
    const doc = trigger.ownerDocument
    const win = doc.defaultView!
    const hidden = () => doc.hidden || !trigger.isConnected || trigger.closest('[hidden],[inert],[aria-hidden="true"]')
    if (hidden()) return
    // Hold office replies until this particular sample finishes or is
    // cancelled. Switching between two samples cannot release the new one.
    const preview = new AbortController()
    doc.dispatchEvent(new CustomEvent(sampleStart, { detail: preview.signal }))
    const preference = value ?? savedVoice(person.id, win)
    const observer = new MutationObserver(() => { if (hidden()) stop() })
    for (let el: HTMLElement | null = trigger; el; el = el.parentElement)
      observer.observe(el, { attributes: true, attributeFilter: ['hidden', 'inert', 'aria-hidden'] })
    const stop = (error?: TwinSpeechError) => {
      if (active.current !== stop) return
      active.current = undefined
      observer.disconnect()
      preview.abort()
      setState(error && error !== 'cancelled' ? error : 'idle')
    }
    active.current = stop
    setState('playing')
    playTwinSpeech({ owner: person.id, voice: resolvedTwinVoice(preference, female),
      text: twinGreeting(person.name), preview: true }, preview.signal, stop)
  }
  return <>
    <button type="button" ref={button} className="im-twin-play" disabled={disabled} aria-label={label}
      aria-pressed={playing} onClick={toggle} title={failure || (playing ? label : label + ' · ' + provider)}>
      <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
        {playing ? <rect x="5" y="5" width="14" height="14" rx="3" />
          : <path d="M6 5.4c0-1.45 1.56-2.36 2.83-1.66L20 10.35a1.9 1.9 0 0 1 0 3.3L8.83 20.26A1.9 1.9 0 0 1 6 18.6Z" />}
      </svg>
      {!badge && <span>{playing ? '停止' : '试听'}</span>}
    </button>
    {failure && <span role="status" className="im-twin-voice-error">{failure}</span>}
  </>
}
