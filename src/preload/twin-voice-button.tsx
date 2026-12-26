import React, { useEffect, useRef, useState } from 'react'
import { appearanceFor, type Figure } from '../../packages/digital-efund/tools/figure.mjs'
import {
  configureSpeech, localSpeech, officeSpeechStart, sampleStart, savedVoice, twinGreeting,
  twinVoiceChanged, type TwinVoice,
} from './twin-voice'

// A preview stays local to the current view. Closing a panel, turning over
// the badge or switching accounts must also stop a pending voices retry.
export function TwinVoiceButton({ person, value, badge, en, disabled }: {
  person: Figure & { name: string }
  value?: TwinVoice
  badge?: boolean
  en?: boolean
  disabled?: boolean
}) {
  const [state, setState] = useState<'idle' | 'playing' | 'error'>('idle')
  const active = useRef<() => void>()
  const button = useRef<HTMLButtonElement>(null)
  const female = appearanceFor(person).gender === 1
  const playing = state === 'playing'
  const label = badge
    ? en ? playing ? 'Stop introduction' : 'Play introduction' : playing ? '停止播放' : '播放自我介绍'
    : playing ? '停止试听' : '试听音色'
  const failure = en ? 'Check the Mandarin voices installed on this device.' : '请检查本机是否已安装普通话音色'
  useEffect(() => {
    const doc = button.current!.ownerDocument
    const win = doc.defaultView!
    const stop = () => { active.current?.() }
    const hide = () => { if (doc.hidden) stop() }
    setState('idle')
    win.speechSynthesis?.getVoices()
    win.addEventListener(twinVoiceChanged, stop)
    doc.addEventListener(sampleStart, stop)
    doc.addEventListener(officeSpeechStart, stop)
    doc.addEventListener('visibilitychange', hide)
    return () => {
      stop()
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
    const engine = win.speechSynthesis
    const preference = value ?? savedVoice(person.id, win)
    let utterance: SpeechSynthesisUtterance | undefined
    let timer: number | undefined
    const observer = new MutationObserver(() => { if (hidden()) stop() })
    for (let el: HTMLElement | null = trigger; el; el = el.parentElement)
      observer.observe(el, { attributes: true, attributeFilter: ['hidden', 'inert', 'aria-hidden'] })
    const stop = (error = false) => {
      if (active.current !== stop) return
      active.current = undefined
      win.clearTimeout(timer)
      observer.disconnect()
      if (utterance) {
        utterance.onend = utterance.onerror = null
        engine.cancel()
      }
      preview.abort()
      setState(error ? 'error' : 'idle')
    }
    active.current = stop
    setState('playing')
    const start = Date.now()
    const speak = () => {
      if (active.current !== stop) return
      if (hidden()) return stop()
      try {
        const voice = localSpeech(engine?.getVoices() ?? [], preference, female)
        if (!voice) {
          if (engine && Date.now() - start < 1600) timer = win.setTimeout(speak, 150)
          else stop(true)
          return
        }
        const sample = utterance = new win.SpeechSynthesisUtterance(twinGreeting(person.name))
        configureSpeech(sample, voice)
        sample.onend = () => { utterance = undefined; stop() }
        sample.onerror = () => { utterance = undefined; stop(true) }
        timer = win.setTimeout(() => stop(true), 25000)
        engine.speak(sample)
      } catch { stop(true) }
    }
    speak()
  }
  return <>
    <button type="button" ref={button} className="im-twin-play" disabled={disabled} aria-label={label}
      aria-pressed={playing} onClick={toggle} title={state === 'error' ? failure : label}>
      <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
        {playing ? <rect x="5" y="5" width="14" height="14" rx="3" />
          : <path d="M6 5.4c0-1.45 1.56-2.36 2.83-1.66L20 10.35a1.9 1.9 0 0 1 0 3.3L8.83 20.26A1.9 1.9 0 0 1 6 18.6Z" />}
      </svg>
      {!badge && <span>{playing ? '停止' : '试听'}</span>}
    </button>
    {state === 'error' && <span role="status" className="im-twin-voice-error">{failure}</span>}
  </>
}
