import {it,expect} from 'vitest'
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
const require=createRequire(import.meta.url)
const {conversationResponseHistory:fold,patchConversationResponseHistory:patch,stripConversationResponseHistory:strip}=require('../scripts/lib/conversation-response-history.mjs')
const text=(key,turn)=>({key,kind:'assistant-step',location:{turn:{turn}},data:{blocks:[{kind:'text',text:key}]}})
it('does not move progress across a steering message or another human turn',()=>{
 const nodes=new Map(['a','b','c','d'].map(key=>[key,text(key,key==='d'?2:1)]));nodes.set('steer',{kind:'steering',location:{turn:{turn:1}}})
 const flow=[{kind:'node',key:'a'},{kind:'execution',key:'e1',turn:1,nodeKeys:['tool1']},{kind:'node',key:'b'},{kind:'node',key:'steer'},{kind:'execution',key:'e2',turn:1,nodeKeys:['tool2']},{kind:'node',key:'c'},{kind:'node',key:'d'}]
 const result=fold(flow,nodes,null)
 expect(result.map(row=>row.key)).toEqual(['e1','b','steer','e2','c','d'])
 expect(result[0].nodeKeys).toEqual(['a','tool1'])
 expect(result[3].nodeKeys).toEqual(['tool2'])
 expect(flow[1].nodeKeys).toEqual(['tool1'])
})
it('keeps latest running reply and active work outside the historical disclosure',()=>{
 const nodes=new Map(['a','b'].map(key=>[key,text(key,1)])),flow=[{kind:'node',key:'a'},{kind:'execution',key:'e1',turn:1,nodeKeys:['tool1']},{kind:'node',key:'b'},{kind:'execution',key:'e2',turn:1,nodeKeys:['tool2'],running:true}]
 expect(fold(flow,nodes,1)).toEqual([{...flow[1],nodeKeys:['a','tool1'],running:false,responseHistory:true},flow[2],flow[3]])
})
it('places total time before the first public reply even when no earlier reasoning group exists',()=>{
 const nodes=new Map([['a',text('a',1)]]),flow=[{kind:'node',key:'a'},{kind:'execution',key:'e1',turn:1,nodeKeys:['tool1'],running:true}]
 const result=fold(flow,nodes,1)
 expect(result[0]).toMatchObject({kind:'execution',turn:1,responseHistory:true,running:false,nodeKeys:[]})
 expect(result.slice(1)).toEqual(flow)
 expect(new Set(result.map(row=>row.key)).size).toBe(result.length)
})
it('installs and reverses the exact history layer without accepting altered patch bytes',()=>{
 const raw=readFileSync('node_modules/@deepseek-ai/dsh-client-ui-conversation/lib/client.js','utf8'),base=strip(raw),next=patch(base)
 expect(strip(next)).toBe(base);expect(patch(next)).toBe(next)
 expect(()=>strip(next.replace('gap:14px;margin:16px','gap:18px;margin:16px'))).toThrow(/drifted/)
 expect(()=>strip(next+'\n/* ework:conversation-response-history:v1 */')).toThrow(/drifted/)
})

it('keeps silent goal rounds bounded by goal identity, public progress, human input and terminal errors',()=>{
 const nodes=new Map(),flow=[]
 function add(turn,goalId,round,options={}){
  const put=(kind,key,data)=>{nodes.set(key,{kind,key,location:{kind:'step',turn:{turn}},data});return key}
  const input=put(goalId?'context':'user','input-'+turn, {source:goalId?{kind:'goal',goalId,round}:{kind:'user'}})
  if(!goalId)flow.push({kind:'node',key:input})
  const nodeKeys=goalId?[input]:[]
  if(options.tool)nodeKeys.push(put('tool-call','tool-'+turn,{root:{kind:'tool-result',isError:options.tool==='error'}}))
  if(options.tool)nodeKeys.push('tool-'+turn)
  flow.push({kind:'execution',key:'group-'+turn,turn,running:turn===9,nodeKeys})
  if(options.reply)flow.push({kind:'node',key:put('assistant-step','reply-'+turn,{blocks:[{kind:'text',text:options.reply}]})})
  if(options.error)flow.push({kind:'node',key:put('turn-error','error-'+turn,{message:'真实模型错误'})})
 }
 add(1,'a',1);add(2,'a',2,{tool:'done'});add(3,'b',1,{tool:'error'})
 add(4,'b',2,{reply:'公开阶段回复'});add(5,'b',3,{error:true});add(6,undefined,undefined,{tool:'done'})
 add(7,'b',4);add(8,'b',5);add(9,'b',6)
 const result=fold(flow,nodes,9)
 expect(result.map(row=>row.key)).toEqual(['group-2','group-3','reply-4','error-5','input-6','group-6','group-9'])
 expect(result[0].goalGroups).toEqual([{turn:2,round:2,keys:['tool-2']}])
 expect(result[1].goalGroups).toEqual([{turn:3,round:1,keys:['tool-3']}])
 expect(result.at(-1)).toMatchObject({running:true,firstGoalRound:4,goalRound:6,goalGroups:[]})
})
