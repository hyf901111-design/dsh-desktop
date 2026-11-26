import {afterEach,expect,it} from 'vitest'
import {createRequire} from 'node:module'
import {readFile,mkdtemp,writeFile,symlink,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
const {patchGoalToolGuidance,patchGoalRoundGuidance,stripGoalToolGuidance,stripGoalRoundGuidance}=createRequire(import.meta.url)('../scripts/lib/goal-stage-guidance.mjs')
const {foldGoal}=createRequire(import.meta.url)('@deepseek-ai/dsh-goal')
const {consecutiveEmptyGoalRounds,stripGoalRoundOutput}=createRequire(import.meta.url)('../scripts/lib/goal-round-output.mjs')
const baseline=process.env.SHERLOCK_GOAL_GUIDANCE_BASELINE==='1'
const roots=[]
afterEach(async()=>{for(const root of roots.splice(0))await rm(root,{recursive:true,force:true})})
async function actual(){
 const root=await mkdtemp(join(tmpdir(),'goal-guidance-sdk-'));roots.push(root)
 await symlink(join(process.cwd(),'node_modules'),join(root,'node_modules'))
 const sourceTool=stripGoalToolGuidance(await readFile('node_modules/@deepseek-ai/dsh-tool-goal/lib/index.js','utf8'))
 const sourceRound=stripGoalRoundGuidance(await readFile('node_modules/@deepseek-ai/dsh-goal-round-driver/lib/index.js','utf8'))
 await writeFile(join(root,'tool.mjs'),baseline?sourceTool:patchGoalToolGuidance(sourceTool))
 await writeFile(join(root,'round.mjs'),baseline?sourceRound:patchGoalRoundGuidance(sourceRound))
 const tool=await import(pathToFileURL(join(root,'tool.mjs')).href),driver=await import(pathToFileURL(join(root,'round.mjs')).href)
 const sections=[],tools=[]
 return{sourceTool,sourceRound,driver,policy(blockedAfter=3){
  sections.length=0;tools.length=0
  tool.apply({systemPrompt:{section:s=>sections.push(s)},tools:{register:t=>tools.push(t)}},{blockedAfterConsecutiveRounds:blockedAfter})
  expect(sections).toHaveLength(1);expect(sections[0].name).toBe('tool:goal')
  expect(tools.map(t=>t.name)).toEqual(['get_goal','create_goal','update_goal'])
  return sections[0].text
 }}
}
function actualGoal(){
 return foldGoal([{type:'goal/change',seq:1,time:1,data:{kind:'goal/change',version:1,operation:'create',goal:{id:'goal-guidance-qa',revision:1,objective:'先登记目标；后续每个自动轮只推进当前允许的一项。',phase:'active',maxGoalRounds:6},roundsStarted:0,createdAt:1,updatedAt:1}},{type:'user/message',seq:2,time:2,data:{source:{kind:'goal',goalId:'goal-guidance-qa',revision:1,round:1},content:[]}}]).goal
}
it('emits setup-only and normal immediate-work boundaries once from the actual registered Goal policy',async()=>{
 const f=await actual(),text=f.policy()
 expect(text).toContain('Creating or configuring a goal does not make the current human turn an automatic goal round')
 expect(text).toContain('If the human asks only to establish the goal in this turn, finish that setup without starting objective work')
 expect(text).toContain('If the human permits immediate work, proceed normally')
 expect(text.match(/Goal phases and truthful reporting:/g)).toHaveLength(1)
 expect(text).toContain('do not describe a violated execution constraint as satisfied')
})
it.each([3,5])('uses deployment threshold %i for the same missing-human-input blocker without allowing early blocking',async threshold=>{
 const f=await actual(),text=f.policy(threshold)
 expect(text).toContain(`Mark blocked only after the same blocking condition persists for at least ${threshold} consecutive goal rounds`)
 expect(text).toContain(`Once it has persisted for at least ${threshold} consecutive goal rounds, call get_goal and mark blocked`)
 expect(text).toContain('Before that threshold, do not block early or mark an unmet goal complete')
 expect(text).toContain('Do not manufacture work or repeatedly re-read unchanged known results merely to stay active')
 expect(text).toContain('the only remaining action needs missing human information or approval, and no permitted independent work can advance the objective')
})
it('keeps useful unfinished analysis and difficult or slow work eligible to continue',async()=>{
 const f=await actual(),text=f.policy()
 expect(text).toContain('difficulty, uncertainty, or useful remaining work is not blocked')
 expect(text).toContain('Useful analysis, permitted read-only research, difficult work, elapsed time, and a lack of file writes are not by themselves a blocker or lack of progress')
 expect(text).toContain('If useful permitted work remains, continue it')
 expect(text).toContain("Preserve the user's pause, stop, permissions, and scope")
})
it('renders the real admitted Goal round identity separately from human setup or model/tool steps',async()=>{
 const f=await actual(),goal=actualGoal(),source={kind:'goal',goalId:goal.id,revision:goal.revision,round:2}
 const text=f.driver.renderGoalRoundPrompt(goal,source.round)[0].text
 expect(text).toContain(`Objective: ${JSON.stringify(goal.objective)}`)
 expect(text).toContain('Round: 2/6')
 expect(text).toContain('Admission: this is automatic goal round 2; human setup turns and model/tool steps are not automatic rounds')
 expect(text).toContain('This prompt does not override explicit user phase or per-round constraints')
 expect(text).toContain('Make permitted concrete progress and verify the result')
 expect(text).toContain('If work remains, leave the goal active for the next round')
 expect(text).toContain('read the current goal, and mark it complete')
 // Detailed rules remain solely in tool:goal, not repeated in each round prompt.
 expect(text).not.toContain('Goal phases and truthful reporting:')
 expect(text).not.toContain('Waiting for human input:')
})
it('preserves the strict rc7 inverse and original scheduling outside the owned goal output guard',async()=>{
 const f=await actual()
 for(const[clean,patch,strip,marker]of[[f.sourceTool,patchGoalToolGuidance,stripGoalToolGuidance,'sherlock:goal-tool-stage-guidance:rc7:v1'],[f.sourceRound,patchGoalRoundGuidance,stripGoalRoundGuidance,'sherlock:goal-round-identity:rc7:v1']]){
  const next=patch(clean)
  expect(patch(next)).toBe(next);expect(strip(next)).toBe(clean)
  expect(()=>patch(next.replace(marker,''))).toThrow(/partial|drift/)
  expect(()=>patch(next+'\n/* '+marker+' */')).toThrow(/partial|drift/)
  expect(()=>patch(clean+'\n// unknown vendor edit')).toThrow(/drift/)
  const apply=clean.slice(clean.indexOf('function apply('))
  expect(stripGoalRoundOutput(next)).toContain(apply)
 }
})

const activeGoal={id:'goal-output',revision:2,roundsStarted:3,maxGoalRounds:256,phase:'active',activation:'armed',objective:'检查应用中的两项修改'}
function recordedRound(round,extra=[],overrides={}) {
 const event=(type,data)=>({type,data})
 return [
  event('turn/start',{turn:round}),
  event('user/message',{source:{kind:'goal',goalId:activeGoal.id,revision:2,round,...overrides}}),
  event('assistant/message',{turn:round,message:{content:[{type:'reasoning',text:'private'}]}}),
  ...extra.map(([type,data])=>event(type,{turn:round,...data})),
  event('turn/end',{turn:round,reason:{kind:'completed'}})
 ]
}
it('counts only contiguous empty automatic rounds of this goal revision',()=>{
 const count=events=>consecutiveEmptyGoalRounds(events,activeGoal,3)
 const r1=recordedRound(1),r2=recordedRound(2),r3=recordedRound(3)
 expect(count([...r1,...r2,...r3])).toBe(3)
 for(const prior of [
  recordedRound(2,[['tool/call',{}]]),
  recordedRound(2,[['assistant/message',{message:{content:[{type:'text',text:'检查了页面布局'}]}}]]),
  recordedRound(2,[['assistant/message',{message:{content:[{type:'image'}]}}]]),
  recordedRound(2,[],{kind:'user'}),recordedRound(2,[],{goalId:'other'}),
  recordedRound(2,[],{revision:1}),recordedRound(2,[],{round:1}),
  [...r2.slice(0,-1),{type:'turn/end',data:{turn:2,reason:{kind:'aborted'}}}],
  [...r2,{type:'goal/change',data:{operation:'resume'}}],
 ])expect(count([...r1,...prior,...r3])).toBe(1)
 expect(count([...r1,...r2,...r3,{type:'turn/start',data:{turn:4}}])).toBe(0)
})

it('recovers one empty round with actionable guidance and ends repeated paid empty rounds before another model request',async()=>{
 const {driver}=await actual()
 async function drive(rounds) {
  const events=Array.from({length:rounds},(_,i)=>recordedRound(i+1)).flat()
  const agent={id:'a',status:'idle',session:{events},followup(message){this.next=message}}
  const goal={...activeGoal,roundsStarted:rounds},listeners=new Map(),blocks=[]
  let pending
  driver.apply({
   effect:start=>start().next(),on:(name,fn)=>listeners.set(name,fn),fiber:{state:2},
   agents:{get:()=>agent,list:()=>[],withoutInitiator:fn=>(pending=fn())},sessions:{flush:async()=>true},
   goals:{get:()=>goal,block:(_agent,ref,reason)=>blocks.push({ref,reason})},logger:{warn:error=>{throw Error(error)}}
  })
  listeners.get('agent/status')({agent,status:'idle'});await pending
  return {next:agent.next,blocks}
 }
 const first=await drive(0),retry=await drive(1),blocked=await drive(3)
 expect(first.next.content[0].text).not.toContain('no visible reply')
 expect(retry.next.content[0].text).toContain('no visible reply or tool action')
 expect(retry.next.source.round).toBe(2)
 expect(blocked.next).toBeUndefined()
 expect(blocked.blocks).toEqual([{ref:{id:activeGoal.id,revision:2},reason:{code:'no-model-output',message:expect.stringContaining('连续 3 个自动轮次')}}])
})

it('handles an actual LlmError at the driver boundary and resumes only an empty, untouched admission',async()=>{
 const {LlmError}=await import('@deepseek-ai/dsh-llm')
 const {driver}=await actual()
 async function exercise({extra, code='EMPTY_RESPONSE', cancel=false, repeats=1}) {
  const listeners=new Map(), queued=[], stops=[]
  const session={id:'a',events:[]}, agent={id:'a',status:'idle',session,followup:message=>queued.push(message)}
  const goal={...activeGoal,roundsStarted:0}
  let pending
  driver.apply({effect:start=>start().next(),on:(key,fn)=>listeners.set(key,fn),fiber:{state:2},
   agents:{get:()=>agent,list:()=>[],withoutInitiator:fn=>(pending=fn())},sessions:{flush:async()=>true},
   goals:{get:()=>goal,disarm:()=>{goal.activation='disarmed';stops.push('disarmed')},
    pause:()=>{goal.phase='paused';stops.push('paused')},
    block:(_agent,_ref,reason)=>{goal.phase='blocked';stops.push(reason.code)}},logger:{warn:e=>{throw Error(e)}}})
  function append(type,data) {
   const event={type,data}
   session.events.push(event)
   listeners.get('session/event')(session,event)
  }
  function idle() {agent.status='idle';listeners.get('agent/status')({agent,status:'idle'});return pending}
  await idle()
  for(let i=0;i<repeats;i++){
   const message=queued.at(-1), turn=50+i
   agent.status='running'
   append('turn/start',{turn})
   listeners.get('agent/inbox/claimed')({agent,message})
   append('user/message',message)
   goal.roundsStarted=message.source.round
   if(extra)append(extra.type,{turn,...extra.data})
   if(cancel){goal.phase='paused';goal.revision++}
   const error=new LlmError('test model response',code)
   listeners.get('agent/error')({agent,turn,error})
   append('turn/end',{turn,reason:{kind:'error',error:error.failure}})
   await idle()
  }
  return {rounds:queued.map(m=>m.source.round),stops}
 }
 expect(await exercise({repeats:3})).toEqual({rounds:[1,2,3],stops:['no-model-output']})
 expect(await exercise({cancel:true})).toEqual({rounds:[1],stops:[]})
 for(const extra of [{type:'tool/result'}, {type:'assistant/chunk',data:{chunk:{type:'tool-call-delta'}}},
  {type:'assistant/chunk',data:{chunk:{type:'text-delta',text:'已写入'}}}, {type:'text-chunks',data:{texts:['部分回复']}}]){
  expect(await exercise({extra})).toEqual({rounds:[1],stops:['paused']})
 }
 expect(await exercise({code:'AUTH'})).toEqual({rounds:[1],stops:['paused']})
})
