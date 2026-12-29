import {readFileSync} from 'node:fs'
import {expect,it} from 'vitest'
import {PublicDataError,catalog} from '../skills/ework-free-data-sources/scripts/query.mjs'
import {createPublicDataTool} from '../packages/dsh-research-task-runtime/public-data-tool.js'
import {workbenchSourceProgress} from '../packages/dsh-research-task-runtime/workbench-source-progress.js'
import {missingWorkbenchReason} from '../packages/dsh-research-task-runtime/workbench-webpage-delivery.js'
import {publicWaitError,publicWaitSeconds,wasPublicWait} from '../packages/dsh-research-task-runtime/public-data-wait.js'

const closed=process.env.EWORK_VERIFY_CLOSED_TURNS
const limits=process.env.EWORK_VERIFY_RATE_EVENTS
const read=path=>JSON.parse(readFileSync(path,'utf8'))

it.runIf(closed)('identifies the exact built-in source and legal fields for the rejected public queries',async()=>{
  const folder=JSON.parse(closed).find(dir=>dir.endsWith('h95-strong'))
  const events=read(folder+'/closed-commands.json')
  const calls=events.filter(x=>x.type==='tool/call'&&x.data.name==='public_data_query')
    .map(event=>JSON.parse(event.data.arguments))
  expect(calls).toHaveLength(3)
  const tool=createPublicDataTool()
  const directory=await tool.execute(calls[0])
  const entry=catalog().sources.find(item=>item.id===calls[0].source)
  expect(directory.sources).toEqual([entry])
  expect(directory.sources[0].category).not.toBe(calls[0].category)
  for(const args of calls.slice(1)){
    // Validation must fail before dispatch. Do not convert timeRange to
    // days, or copy any guessed value into a live data request.
    expect(args.source).toBe(entry.id)
    expect(JSON.parse(args.parameters_json)).toHaveProperty('timeRange')
    const error=await tool.execute(args).catch(e=>e)
    expect(error.code).toBe('INVALID_PARAMETERS')
    expect(error.message).toContain(JSON.stringify(entry.parameters))
    expect(error.message).not.toContain('timeRange')
  }
})

it('keeps public wait intervals limited to a typed host error and a bounded whole second',()=>{
  const api={PublicDataError}
  const original=new PublicDataError('RATE_LIMITED','',60)
  const error=publicWaitError(api,original)
  expect(error).toMatchObject({code:'RATE_LIMITED',retryAfterSeconds:60})
  expect(publicWaitSeconds(error.message)).toBe(60)
  expect(publicWaitSeconds('Error: '+error.message)).toBe(60)
  for(const text of [null,JSON.stringify(error.message),'ref '+error.message,error.message+'!',error.message.replace('60','86401')])
    expect(wasPublicWait(text)).toBe(false)
  for(const other of [new PublicDataError('TIMEOUT','',60),new Error(),{code:'RATE_LIMITED',retryAfterSeconds:1},
     ...[0,-1,0.1,86401,NaN].map(s=>new PublicDataError('RATE_LIMITED','',s))])
    expect(publicWaitError(api,other)).toBe(other)
})

it.runIf(limits)('keeps only an active and matched cooldown from the recorded journal attempts',()=>{
  const events=read(limits)
  expect(events).toHaveLength(6)
  const [start,first,second,,third]=events
  const exec=event=>({...event.data,arguments:JSON.parse(event.data.arguments)})
  const response=event=>event.data.message.content[0]
  expect([second,third].map(call=>exec(call).arguments)).toEqual([exec(start).arguments,exec(start).arguments])
  for(const event of events.filter(item=>item.type==='tool/result')){
    expect(response(event).isError).toBe(true)
    expect(wasPublicWait(response(event).content[0].text)).toBe(true)
  }
  // The old recording lacked delay metadata. Only exercise the host's
  // typed 60 s minimum on the error envelope, without generating a board,
  // faking a data response or changing the original receipt.
  const progress=workbenchSourceProgress('')
  expect(progress.guard(exec(start),{})).toBeUndefined()
  progress.accept(first)
  expect(progress.waitGuidance()).toBeUndefined()
  const enriched=structuredClone(first)
  const failure=response(enriched).content[0]
  failure.text='Error: '+publicWaitError({PublicDataError},new PublicDataError('RATE_LIMITED',failure.text,60)).message
  enriched.time=Date.now()
  progress.accept(enriched)
  expect(progress.waitGuidance()).toBeUndefined()
  expect(progress.guard(exec(start),{})).toBeUndefined()
  progress.accept(enriched)
  expect(progress.waitGuidance()).toMatch(/crossref 至少等待 (?:59|60) 秒/u)
  expect(publicWaitSeconds(progress.guard(exec(second),{}))).toBeGreaterThan(55)
  expect(progress.guard(exec(third),{})).toContain('不要反复')
  expect(workbenchSourceProgress('').guard(exec(second),{})).toBeUndefined()
  const expired=workbenchSourceProgress('')
  expired.guard(exec(start),{})
  expired.accept({...enriched,time:Date.now()-61000})
  expect(expired.waitGuidance()).toBeUndefined()
  expect(expired.guard(exec(second),{})).toBeUndefined()
  expect(missingWorkbenchReason({turn:start.data.turn,events})).toBe('unconfirmed')
})
