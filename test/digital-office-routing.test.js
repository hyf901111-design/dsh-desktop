import { afterEach, it, expect } from 'vitest'
import { officeFixture } from './digital-office-fixture'
import { route, interpretDecision } from '../packages/digital-efund/tools/routing.mjs'
import { mentions, memberName } from '../packages/digital-efund/tools/address.mjs'

const roster = Array.from({length:17},(_,i)=>({name:'同事'+i+'的数字分身',owner:'同事'+i,id:'p'+i,mine:i===0}))
const decide = (text,options={}) => route({roster,text,source:'broadcast',jobs:[],...options})
it('publishes once to 17 local seats, requests one other speaker, prefers continuity and skips busy peers',()=>{
  const first=decide('大家好')
  expect(first.audience).toHaveLength(17)
  expect(first.agents).toEqual([roster[1]])
  const job={...first,created:1,parts:[{agent:roster[1],status:'answered',answer:'你好'}]}
  const next=(text)=>decide(text,{jobs:[job]}).agents[0]
  expect(next('给个建议')).toEqual(roster[2])
  expect(next('继续')).toEqual(roster[1])
  job.parts[0].status='waiting'
  expect(next('继续')).toEqual(roster[2])
  expect(decide('开会讨论').agents).toHaveLength(3)
  expect(decide('分工检查').agents).toEqual(roster.slice(1,4))
  expect(decide('无需回复').agents).toEqual([])
  expect(()=>decide('你好',{roster:roster.slice(0,1)})).toThrow(/空闲/)
  expect(decide('仅通知',{roster:roster.slice(0,1)}).agents).toHaveLength(0)
})

it('resolves only exact roster addresses, including duplicate names, IME punctuation and mixed email',()=>{
  expect(decide('请＠同事1 和 @同事11的数字分身，发送到 dev@example.com @同事1').agents)
    .toEqual([roster[1],roster[11]])
  expect(decide('@同事2 帮忙',{source:'team'}).body).toBe('帮忙')
  expect(()=>decide('@同事2 @不在名单 任务')).toThrow(/成员/)
  expect(()=>decide('@同事2 任务',{members:['p1']})).toThrow(/变化/)
  const people=[...roster,{...roster[2],id:'duplicate'}]
  expect(mentions('@同事2的数字分身 请帮忙',people).error).toMatch(/同名/)
  expect(mentions('@'+memberName(roster[2],people)+' 帮忙',people).ids).toEqual(['p2'])
  expect(decide('＠自己 请联系同事').intent).toBe('delegate')
  expect(decide('@同事0的数字分身 保密，独立完成').helper).toBeUndefined()
  expect(decide('@我 @同事9 帮我问一下').helper.id).toBe('p9')
})
it('never publishes a private instruction or another session as context',()=>{
  const prev=decide('请大家明早来一趟')
  const jobs=[{...prev,parts:[],officeSession:'one'},{intent:'delegate',body:'私密任务',parts:[],officeSession:'one'}]
  expect(decide('刚才的广播是什么',{jobs,officeSession:'one'}).context).toBe(prev.body)
  expect(decide('刚才的广播是什么',{jobs,officeSession:'two'}).context).toBeUndefined()
  expect(decide('@自己 继续',{jobs,officeSession:'one'}).context).toBeUndefined()
  expect(decide('你好',{jobs,officeSession:'one'}).context).toBeUndefined()
})
it('does not forward untrusted JSON, echoes, addresses, secrets, or unapproved questions',()=>{
  const job={body:'复核场地方案',help:true,helper:roster[1]}
  for(const question of ['复核场地方案？','场地','@另一位 转发','请核对验证码','x'.repeat(201),'请看 https://example.com',{}])
    expect(interpretDecision(JSON.stringify({reply:'收到',question}),job).question).toBeUndefined()
  expect(interpretDecision('{"reply":',job).question).toBeUndefined()
  expect(interpretDecision('{"question":"请问还有多少座位？","reply":"收到"}',{...job,help:false}).question).toBeUndefined()
})
const services=[]
afterEach(()=>{ for(const lab of services.splice(0)) lab.service.dispose() })
async function start(){
  const lab=officeFixture()
  services.push(lab)
  const {version}=(await lab.request({action:'attach'})).body
  const plan=async (text,opts={})=>{
    const r=await lab.request({action:'plan',target:'*',source:'broadcast',version,mode:'auto',text,auto:true,...opts})
    expect(r.status,JSON.stringify(r.body.error)).toBe(200)
    return r.body.plan
  }
  const send=async (p,allowHelp)=>{
    const r=await lab.request({action:'send',id:p.id,members:p.parts.map(p=>p.agent.id),allowHelp})
    expect(r.status,JSON.stringify(r.body.error)).toBe(200)
  }
  const latest=async ()=>(await lab.request({action:'status'})).body.jobs.at(-1)
  return {...lab,plan,send,latest}
}
it('does not spend on a notice, draft, duplicate approval, or selector',async()=>{
  const lab=await start()
  const note=await lab.plan('仅通知，明天调休')
  expect(note.intent).toBe('notice')
  await lab.send(note)
  expect(lab.delivered).toEqual([])
  const ask=await lab.plan('大家早')
  expect(ask.parts).toHaveLength(1)
  expect(lab.delivered).toEqual([])
  await lab.send(ask)
  await lab.send(ask)
  await expect.poll(()=>lab.delivered).toEqual(['大家早'])
  expect(lab.hosted).toEqual([])
  expect((await lab.latest()).parts[0].agent.mine).toBe(false)
})
it('sends @only to the named peers, never to the speaker',async()=>{
  const lab=await start()
  const plan=await lab.plan('@翎风 请说明',{source:'team'})
  expect(plan.parts[0].agent.id).toBe('u1')
  await lab.send(plan)
  await expect.poll(()=>lab.delivered).toEqual(['请说明'])
  expect(lab.hosted).toEqual([])
})
it('uses the user’s own persona in private, makes only one model call if independent and cannot bypass permission',async()=>{
  const lab=await start()
  lab.completions.push(JSON.stringify({reply:'我独立整理了清单',question:'可以提供会议安排吗？'}))
  const plan=await lab.plan('@演练用户的数字分身 帮我整理清单')
  expect(plan.intent).toBe('delegate')
  expect(plan.parts.map(p=>p.agent.id)).toEqual(['reader'])
  await lab.send(plan,false)
  await expect.poll(lab.latest).toMatchObject({parts:[{answer:'我独立整理了清单'}]})
  expect(lab.hosted).toHaveLength(1)
  expect(lab.inference[0][0].content).toContain('private context')
  expect(lab.delivered).toEqual([])
  expect(lab.routes).not.toContain('/contacts/assistant-chat')
})
it('consults once with a rewritten question, records its real reply, then resolves as the user’s twin',async()=>{
  const lab=await start()
  lab.completions.push(JSON.stringify({reply:'我会核对人数。',question:'请帮忙核实大会议室能坐几人？'}),'建议选大会议室。')
  const plan=await lab.plan('@自己 @小岚 帮忙复核场地方案')
  expect(plan.help).toBe(true)
  expect(plan.helper.id).toBe('u0')
  await lab.send(plan,true)
  await expect.poll(lab.latest,{timeout:6500}).toMatchObject({summary:'建议选大会议室。'})
  expect(lab.hosted).toHaveLength(2)
  expect(lab.inference[1][0].content).toContain('private context')
  expect(lab.hosted[1]).toContain('会议反馈 u0')
  expect(lab.delivered).toEqual(['请帮忙核实大会议室能坐几人？'])
  expect((await lab.latest()).parts[1].consultation).toEqual(lab.delivered[0])
},8000)
