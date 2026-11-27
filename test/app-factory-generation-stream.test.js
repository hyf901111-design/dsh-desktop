import { DeepSeekAdapter, resolveAdapterOptions } from '@deepseek-ai/dsh-llm-deepseek'
import { expect, it, vi } from 'vitest'
import { factoryGenerationProgress } from '../packages/dsh-research-task-runtime/app-factory-progress.js'

it('projects real adapter SSE deltas before the final block, including late call ids, escaped HTML and private reasoning', async () => {
  const output=[], progress=factoryGenerationProgress(value=>output.push(value),()=>true)
  let wire
  const stream=new ReadableStream({start(controller){wire=controller}})
  const provider=vi.spyOn(globalThis,'fetch').mockResolvedValue(new Response(stream,{headers:{'content-type':'text/event-stream'}}))
  const adapter=new DeepSeekAdapter({options:()=>resolveAdapterOptions({baseURL:'http://fixture.test'}),
    resolveApiKey:async()=>'fixture',resolveUserId:()=>'fixture'})
  const encode=new TextEncoder()
  const send=delta=>wire.enqueue(encode.encode('data: '+JSON.stringify({choices:[{delta}]})+'\n\n'))
  const tool=(fragment,metadata={})=>send({tool_calls:[{index:0,...metadata,function:{...metadata.function,arguments:fragment}}]})
  const run=(async()=>{for await (const chunk of adapter.stream({provider:'deepseek-official',model:'fixture',messages:[]}))progress.chunk(chunk)})()
  try{
    send({reasoning_content:'private scratch <script>should never appear</script>'})
    tool('{"op":"save","html":"<!doctype html>')
    tool('<label title=\\"实际\\"', {id:'source',function:{name:'app_factory'}})
    await expect.poll(()=>output.at(-1)?.source).toBe('<!doctype html><label title="实际"')
    tool('>费用</label>"}')
    wire.enqueue(encode.encode('data: [DONE]\n\n'));wire.close()
    await run
    expect(output.at(-1)).toEqual({phase:'writing',kind:'html',source:'<!doctype html><label title="实际">费用</label>',mutation:true})
    expect(output).toContainEqual({phase:'thinking'})
    expect(JSON.stringify(output)).not.toMatch(/private scratch|should never appear/)
  }finally{progress.dispose();provider.mockRestore()}
})

it('streams only the replacement in a patch and labels actual Code Mode program text independently',async()=>{
  let allowsSourceChange=true
  const output=[], progress=factoryGenerationProgress(value=>output.push(value),()=>allowsSourceChange)
  try{
    const part=(index,delta)=>progress.chunk({type:'tool-call-delta',index,...delta})
    const reset=(name,raw)=>progress.chunk({type:'block-end',index:9,block:{type:'tool-call',id:'last',name,arguments:JSON.stringify(raw)}})
    progress.start()
    part(0,{id:'a',name:'app_factory',argumentsDelta:'{"op":"patch","edits":[{"find":"private old value","replace":"new'})
    await expect.poll(()=>output.at(-1)?.source).toBe('new')
    part(1,{id:'other',name:'unrelated',argumentsDelta:'{"html":"other context"}'})
    part(0,{argumentsDelta:' value"}]}'})
    await expect.poll(()=>output.at(-1)?.source).toBe('new value')
    expect(output.at(-1).mutation).toBe(true)
    progress.operation('read_source')
    reset('app_factory',{op:'read_source',offset:0})
    reset('app_factory',{op:'repository',repository:'private/repo'})
    expect(output.at(-1)).toEqual({phase:'repository'})
    reset('run_code',{description:'private description',code:'await app_factory({op:"observe"})'})
    expect(output.at(-1)).toEqual({phase:'scripting',kind:'script',source:'await app_factory({op:"observe"})'})
    expect(JSON.stringify(output)).not.toMatch(/private|other context/)
    reset('app_factory',{op:'save',html:'x'.repeat(7000)+'actual tail'})
    expect(output.at(-1).source.length).toBeLessThan(5000)
    expect(output.at(-1).source.endsWith('actual tail')).toBe(true)
    allowsSourceChange=false
    reset('app_factory',{op:'save',html:'<!doctype html><button>Forbidden write</button>'})
    expect(output.at(-1)).not.toHaveProperty('mutation')
  }finally{progress.dispose()}
})
