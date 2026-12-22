import type { BrowserWindow } from 'electron'
import type { TroyJob, TroyReply } from '../shared/troy-night'
import { troyCredential, troyInference, troySpeech, troyTranscribe } from './troy-inference'

type Capture = { owner:string; id:string; window:BrowserWindow; expires:number }
let capture: Capture | undefined

// Grant audio (never video) to the trusted top-level composer just while it
// opens a stream. The normal main-frame and origin checks are still required.
export function allowsTroyMicrophone(window:BrowserWindow,owner:string|null) {
  return !!capture&&capture.window===window&&capture.owner===owner&&capture.expires>Date.now()&&window.isFocused()
}

export function createTroyService(profile:string, current:()=>string|null, mainWindow:()=>BrowserWindow|undefined) {
  const pending=new Map<string,{owner:string;abort:AbortController}>()
  return async (owner:unknown,job:TroyJob):Promise<TroyReply>=>{
    const window=mainWindow()
    if (!window || window.isDestroyed() || !owner || typeof owner!=='string' || !job || typeof job!=='object')return {status:403}
    if (job.kind!=='ready') {
      if(typeof job.id!=='string'||!/^[0-9a-f-]{36}$/.test(job.id))return {status:400}
      if (job.kind==='cancel') {
        const request=pending.get(job.id)
        if(request?.owner===owner)request.abort.abort()
        return {status:204}
      }
      if (job.kind==='release') {
        if(capture?.id===job.id&&capture.owner===owner)capture=undefined
        return {status:204}
      }
    }
    if(current()!==owner)return {status:403}
    if(job.kind==='ready')return {status:await troyCredential(profile)?200:503}
    if(job.kind==='lease') {
      if(!window.isFocused()||!await troyCredential(profile)||current()!==owner||window!==mainWindow()||
        window.isDestroyed()||!window.isFocused())return {status:403}
      if(capture&&capture.expires>Date.now()&&capture.window===window&&capture.owner===owner)return {status:409}
      capture={window,owner,id:job.id,expires:Date.now()+10000}
      return {status:200}
    }
    if(job.kind!=='text'&&job.kind!=='line'&&job.kind!=='listen')return {status:400}
    if(job.kind==='listen'?
      !(job.pcm instanceof Uint8Array)||!job.pcm.length||job.pcm.length>384000||job.pcm.length%2!==0:
      typeof job.body!=='string'||Buffer.byteLength(job.body)>49152)return {status:413}
    if(pending.size>=8||pending.has(job.id))return {status:429}
    const abort=new AbortController()
    pending.set(job.id,{owner,abort})
    const stop=()=>abort.abort()
    const dispose=()=>{ stop(); if(capture?.window===window)capture=undefined }
    window.webContents.once('destroyed',dispose)
    const timer=setTimeout(stop,job.kind==='line'?7500:job.kind==='listen'?11500:15500)
    try {
      const key=await troyCredential(profile)
      if(!key||current()!==owner)return {status:503}
      abort.signal.throwIfAborted()
      const result=job.kind==='listen'?JSON.stringify({text:await troyTranscribe(key,job.pcm,abort.signal)}):
        job.kind==='line'?await troySpeech(key,JSON.parse(job.body),abort.signal):
          JSON.stringify(await troyInference(key,JSON.parse(job.body),abort.signal))
      if(abort.signal.aborted||current()!==owner||window!==mainWindow())return {status:409}
      return {status:200,body:result}
    } catch { return {status:abort.signal.aborted?408:503} }
    finally {
      if(!window.isDestroyed())window.webContents.removeListener('destroyed',dispose)
      clearTimeout(timer)
      pending.delete(job.id)
    }
  }
}
