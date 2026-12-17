import { app } from 'electron'
import { createRequire } from 'node:module'
import { join } from 'node:path'

export interface WindowCapture {
  start(pid: number, windowId: number, freshAfterMs?: number): Promise<{ data: Buffer; width: number; height: number; windowBounds: { x: number; y: number; width: number; height: number } }>
  watch(pid:number,windowId:number): Promise<void>
  stop(): Promise<void>
  state(): { active: boolean; stoppedBySystem: boolean; frameTimeMs: number; completeFrames: number }
}

let loaded: WindowCapture | undefined
export function createWindowCapture(): WindowCapture {
  if (!loaded) {
    const path = join(app.isPackaged ? process.resourcesPath : join(app.getAppPath(), 'build'), 'native', 'computer-capture.node')
    loaded = createRequire(import.meta.url)(path) as WindowCapture
  }
  return loaded
}

// A short, optional signal while a validated web action is in flight. A
// frame is only a timing hint. Element identity still comes from fresh AX.
let monitoring = false
export function monitorWindow(target:{pid:number; windowId:number}, signal:AbortSignal) {
  if (process.platform!=='darwin' || monitoring || signal.aborted) return
  let native: WindowCapture
  try {
    native = createWindowCapture()
    const state = native.state()
    if (state.active || state.stoppedBySystem || !native.watch) return
  } catch { return }
  let closed = false, ready = false
  monitoring = true
  const opening = native.watch(target.pid,target.windowId).then(()=>{ready=true},()=>{})
  const timeout = setTimeout(close, 3000)
  timeout.unref()
  function close() {
    if (closed) return
    closed = true
    clearTimeout(timeout)
    signal.removeEventListener('abort', close)
    // Never let an old, late stop apply to a subsequent window.
    void Promise.allSettled([opening, native.stop()]).then(()=>{monitoring=false})
  }
  signal.addEventListener('abort',close,{once:true})
  return {
    read() {
      if (!ready || closed) return
      const state = native.state()
      return {stopped:state.stoppedBySystem, last:state.active && state.completeFrames>0 ? state.frameTimeMs : 0}
    },
    close
  }
}
