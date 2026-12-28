import {guideAreas,knownGuide,type GuideSlot} from '../../shared/command-guide'
import type { LiveScene, ScenePulse, SceneInterruption } from '../../shared/command-live'

// Each visible Siren session has its own ordered, window-bound feed.
// A pulse arriving while a probe is in flight must not be lost. A new
// reader always checks actual UI state, even after a timeout.
export class ClientLive implements LiveScene {
  targets:readonly GuideSlot[]=[]
  private serial = 0
  private observers = new Set<() => void>()
  private active = false
  private version = 0
  private controls = 0
  get listControlsSequence() {
    return this.controls
  }
  get sequence() {
    return this.version
  }

  setActive(active: boolean) {
    this.active = active
    this.targets=[]
    this.serial = 0
    this.notify()
  }

  receive(message: ScenePulse): SceneInterruption | undefined {
    if (!this.active || !message || !Number.isSafeInteger(message.serial) || message.serial <= this.serial) return
    // An interrupted IPC stream must never hide a missed transition.
    const lost = message.serial !== this.serial + 1
    this.serial = message.serial
    if (lost || message.interrupt) this.targets = []
    else if (message.targets) {
      const slots = message.targets
      this.targets =
        Array.isArray(slots) &&
        slots.length <= 80 &&
        slots.every((slot) => slot && knownGuide(slot.name) && Object.hasOwn(guideAreas, slot.area))
          ? slots.map(({ name, area }) => ({ name, area }))
          : []
    }
    // Result hydration can finish between explicit navigation and the
    // next spoken tab. Always wake waiters, but preserve this one fixed
    // control witness when nothing except results could have changed.
    const resultsOnly = !lost && !message.interrupt && message.targets === undefined &&
      message.changed?.length === 1 && message.changed[0] === 'results'
    this.notify(resultsOnly)
    if (lost) return 'moved'
    if (message.interrupt === 'obscured' || message.interrupt === 'moved') return message.interrupt
  }

  private notify(resultsOnly = false) {
    this.version++
    if (!resultsOnly) this.controls = this.version
    for (const next of this.observers) next()
  }

  wait(after: number, deadline: number, signal: AbortSignal) {
    signal.throwIfAborted()
    const left = deadline - Date.now()
    if (this.version !== after || left <= 0) return Promise.resolve()
    return new Promise<void>((resolve, reject) => {
      const finish = () => {
        clearTimeout(timer)
        signal.removeEventListener('abort', finish)
        this.observers.delete(finish)
        if (signal.aborted) reject(signal.reason)
        else resolve()
      }
      const timer = setTimeout(finish, this.active ? left : Math.min(left, 65))
      this.observers.add(finish)
      signal.addEventListener('abort', finish, { once: true })
    })
  }
}
