import { randomUUID } from 'node:crypto'
import { expect, it, vi } from 'vitest'
import { ChatAppReviews } from '../src/main/chat-app-reviews'
import { serializeFactoryBundle } from '../src/shared/app-factory-bundle'

const owner='profile', sessionId='session-1', source={kind:'file' as const,value:'app/index.html'}
const ref={repo:'odyssey-local/test',commit:'a'.repeat(40),entry:'index.html'}
const candidate={source,html:serializeFactoryBundle(ref),name:'清单',description:'我的清单'}

it('allows the reviewed source only in the active private conversation and revokes it on close or change',async()=>{
  let generation: string | undefined = 'a'
  const close=vi.fn()
  const reviews=new ChatAppReviews((profile,id)=>profile===owner&&id===sessionId?generation:undefined,close)
  const projectId='factory-app-'+randomUUID()
  const request={projectId,scope:'draft' as const,owner,nonce:randomUUID(),theme:'light' as const,ref}
  await expect(reviews.prepare(owner,'other',projectId,async()=>candidate)).rejects.toThrow()
  await expect(reviews.prepare(owner,sessionId,projectId,async()=>candidate)).resolves.toEqual(candidate)
  expect(reviews.allowsBundle(request)).toBe(true)
  expect(reviews.allowsBundle({...request,scope:'published'})).toBe(false)
  expect(reviews.allowsBundle({...request,owner:'other'})).toBe(false)
  expect(reviews.allowsBundle({...request,ref:{...ref,entry:'other.html'}})).toBe(false)
  const origin={sessionId,...source}
  expect(reviews.canPublish(owner,projectId,origin,candidate.html)).toBe(true)
  expect(reviews.canPublish(owner,projectId,origin,'changed')).toBe(false)
  expect(reviews.canPublish(owner,projectId,{...origin,value:'fake.html'},candidate.html)).toBe(false)
  generation='b'
  expect(reviews.canPublish(owner,projectId,origin,candidate.html)).toBe(false)
  expect(reviews.allowsBundle(request)).toBe(false)
  reviews.cancel(projectId)
  expect(close).toHaveBeenCalledWith(owner,projectId)
})

it('cancels superseded builds and cannot accept a late result',async()=>{
  const reviews=new ChatAppReviews(()=> 'current',()=>{})
  const id=()=> 'factory-app-'+randomUUID()
  let finish!:()=>void
  const first=reviews.prepare(owner,sessionId,id(),signal=>new Promise(resolve=>{
    finish=()=>{expect(signal.aborted).toBe(true);resolve(candidate)}
  }))
  const next=id()
  await reviews.prepare(owner,sessionId,next,async()=>candidate)
  finish()
  await expect(first).rejects.toThrow()
  expect(reviews.canPublish(owner,next,{sessionId,...source},candidate.html)).toBe(true)
  reviews.cancel(next)
})
