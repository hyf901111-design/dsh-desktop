import { expect, it } from 'vitest'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { createQueryClient, prepareRequest } from '../skills/ework-free-data-sources/scripts/query.mjs'
import { createPublicDataClient } from '../packages/dsh-research-task-runtime/public-data-client.js'
import { JsonResearchTaskStorage, ResearchTaskRuntime } from '../packages/dsh-research-task-runtime/index.js'
import { readTemplateModel } from '../packages/dsh-research-task-runtime/component-template-registry.js'

// Replay the actual failed request. Exercise the transport timeout with
// a short first deadline, never a fabricated receipt, clock or observation.
it.runIf(process.env.EWORK_VERIFY_OFFICIAL_SOURCES==='1'&&process.env.EWORK_VERIFY_WDI_RECOVERY)(
  'recovers a slow World Bank request once without recomputing the plan or filling missing values',async()=>{
  const base=process.env.EWORK_VERIFY_WDI_RECOVERY
  const [panel]=JSON.parse(await readFile(join(base,'h130-aviation/native.json'),'utf8'))
  const original=JSON.parse(await readFile(join(base,'wdi-air-real1355.json'),'utf8')).result
  expect(panel.state).toBe('failed')
  expect(panel.error).toContain('超时')
  const dir=await mkdtemp(join(tmpdir(),'ework-wdi-'))
  const quick=createQueryClient({timeoutMs:1}),regular=createQueryClient()
  const calls=[]
  const client=createPublicDataClient({moduleLoader:async()=>({prepareRequest,queryClient:{
    async query(args,signal){
      calls.push({at:Date.now(),args})
      // Use the same public adapter with the standard deadline on recovery.
      return (calls.length<=2?quick:regular).query(args,signal)
    }
  }})})
  const runtime=new ResearchTaskRuntime({adapter:{start(){throw Error('unexpected model call')}},
    publicDataClient:client,storage:new JsonResearchTaskStorage(join(dir,'tasks.json'))})
  const parentSessionId=panel.parentSessionId
  try{
    const [first]=await runtime.startPublicDataBatch({parentSessionId,panels:[panel]})
    const task=runtime.tasks.get(first.taskId)
    const inspect=()=>runtime.inspect({parentSessionId,taskId:first.taskId})
    await task.runPromise
    expect(inspect().state).toBe('running')
    expect(runtime.publicDataActive).toBe(0)
    const event=inspect().events.find(e=>e.detail?.includes('60 秒'))
    expect(event?.detail).toContain('自动重试一次')
    expect(calls).toHaveLength(1)
    // A sibling using the same endpoint observes the cooldown without
    // contacting the provider. Cancelling it must clear its reservation.
    const [sibling]=await runtime.startPublicDataBatch({parentSessionId,
      panels:[{...panel,canvasNodeId:panel.canvasNodeId+'-cancel'}]})
    const second={parentSessionId,taskId:sibling.taskId}
    await runtime.tasks.get(second.taskId).runPromise
    expect(runtime.inspect(second).state).toBe('running')
    expect(runtime.publicDataActive).toBe(0)
    const before=runtime.inspect(second).events.find(e=>e.detail?.includes('自动重试一次'))
    expect(before).toBeDefined()
    await runtime.cancel(second)
    expect(runtime.inspect(second).state).toBe('cancelled')
    const end=Date.now()+85000
    while(!task.completedAt&&Date.now()<end)await wait(150)
    expect(inspect().state).toBe('completed')
    expect(runtime.inspect(second).state).toBe('cancelled')
    expect(calls).toHaveLength(3)
    expect(calls[2].at-calls[0].at).toBeGreaterThanOrEqual(60000)
    expect(calls[2].args).toEqual(calls[0].args)
    expect(inspect().startedAt).toBeLessThanOrEqual(event.time)
    const {data,reading}=readTemplateModel(JSON.parse(inspect().finalOutput))
    expect(reading.rows).toEqual(['endpoints: magnitude'])
    expect(data.asOf).toContain(original.releasedAt)
    for(const [i,id] of original.coverage.countries.entries()){
      const rows=original.records.filter(r=>r.countryCode===id)
      expect(rows).toHaveLength(13)
      for(const r of rows)expect(data.series[i].values[data.labels.indexOf(r.time)]).toBe(r.value)
    }
  }finally{
    await runtime.dispose()
    await rm(dir,{force:true,recursive:true})
  }
},100000)
