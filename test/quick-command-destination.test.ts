import { expect, it, vi } from 'vitest'
import { CommandController, type CommandView } from '../src/main/quick-command/controller'
import type { InterfaceCommand } from '../src/main/quick-command/client-interface'
import type { CommandTranscriber } from '../src/main/hosted-composer-voice'

// Feed the two recognizers through the same live controller as capture.
// The test starts on a searchable page that is not the requested page.
function session(live?:{listScene:()=>number;visibleChoice:()=>number|undefined}) {
  let binding={mode:'knowledge',ownerAccountId:'a',sessionId:'s',generation:'1'}
  const move=(mode:string,ownerAccountId=binding.ownerAccountId)=>{binding={...binding, mode,ownerAccountId, generation:String(Number(binding.generation)+1)}}
  const workspace={current:()=>binding,acquire:vi.fn(),run:vi.fn()}
  const actions:InterfaceCommand[]=[]
  const desk=vi.fn(async()=> 'unexpected desktop fallthrough')
  const run=vi.fn(async (req:InterfaceCommand)=>{
    if(!req.readOnly)actions.push(req)
    return '已处理'
  })
  let emit!:(event:object,tx?:CommandTranscriber)=>void
  let current:CommandView|undefined
  const c=new CommandController({
    startCommand(req,send){
      emit=(event,tx)=>send({...req,...event} as Parameters<typeof send>[0],tx)
      return {ok:true,source:'cloud'}
    },stop:vi.fn(),cancel:vi.fn(),
  },{run:desk,clientFocused:()=>true,dispose:vi.fn()},next=>current=next,undefined,undefined,undefined,workspace,
    {run,...live})
  c.microphone()
  async function speak(local:string, remote=local){
    for(let i=0;i<6;i++)emit({type:'level',level:.6})
    emit({type:'partial',text:local})
    emit({type:'utterance',text:local},async()=>remote)
    await (c as any).recognition?.tail
    await (c as any).draining
  }
  return {c,actions,move,speak,desk,run,emit,state:()=>current}
}

it('sends a role-first option to the currently visible list as a selection',async()=>{
  const s=session()
  try{
    await s.speak('选标签经验记忆','选标签，经验记忆。')
    expect(s.actions).toHaveLength(1)
    expect(s.actions[0]).toMatchObject({binding:{mode:'knowledge'}})
    expect(s.desk).not.toHaveBeenCalled()
  }finally{s.c.dispose()}
})

it.each([
  ['到定时任务里去文先帅已开启到。','到定时任务里去闻，先晒已开启的。','再给我搜小队','再给我搜校队。'],
  ['到定时任务那边去先筛已完成','到定时任务那边去，先筛已完成','帮我搜索项目','帮我搜索项目。'],
  ['直接去计划任务那儿状态选已暂停','直接去计划任务，那状态旋已暂停','接着查找资料','接着查找资料。'],
  ['先把知识库打开','先把知识库打开。','搜索会议','搜索会议。'],
  ['快去把定时任务打开吧','快去把定时任务打开吧。','再搜通知','再搜通知。'],
])('retains a named destination across a pause after an unsuccessful request %s',async(a,b,term,peer)=>{
  const s=session()
  try{
    s.move('integrations')
    const original=s.run.getMockImplementation()!
    let opening=true
    s.run.mockImplementation(req=>opening?Promise.reject(Error('页面未切换')):original(req))
    s.desk.mockRejectedValueOnce(Error('页面未切换'))
    await s.speak(a,b)
    opening=false
    const before=s.actions.length, calls=s.desk.mock.calls.length
    await s.speak(term,peer)
    expect(s.actions).toHaveLength(before)
    expect(s.state()?.speechHint).toContain('目标列表')
    expect(s.desk).toHaveBeenCalledTimes(calls)
    await s.speak('搜索文档','搜索文档。')
    expect(s.actions.at(-1)?.text).toContain('文档')
  }finally{s.c.dispose()}
})

it('does not run a detached search on the source list when the requested list never opened',async()=>{
  const s=session()
  try{
    await s.speak('去定时任务那儿状态悬已暂停。','去定时任务，那状态旋已暂停。')
    await s.speak('搜一下账单','搜一下账单。')
    expect(s.actions.filter(a=>a.text.includes('账单'))).toEqual([])
    expect(s.state()?.speechHint).toContain('目标列表')
    expect(s.desk).not.toHaveBeenCalled()
  }finally{s.c.dispose()}
})

it.each(['confirmed','no scene change','changed scene','another page','changed account','different finals','no target'])(
  'binds an overlapping option only to the verified navigation with the same visible target (%s)',async kind=>{
    let scene=19
    const s=session({listScene:()=>scene,visibleChoice:()=>kind==='no target'?undefined:scene})
    let done!:(v:string)=>void
    const receipt=new Promise<string>(resolve=>{done=resolve})
    try{
      s.move('integrations')
      s.desk.mockImplementationOnce(()=>receipt)
      const first=s.speak('你马上去知识库','你马上去知识库。')
      await vi.waitFor(()=>expect(s.run.mock.calls.length+s.desk.mock.calls.length).toBe(1))
      for(let i=0;i<6;i++)s.emit({type:'level',level:.6})
      s.emit({type:'command-onset'})
      s.emit({type:'partial',text:'选标签'})
      s.move(kind==='another page'?'scheduled':'knowledge',kind==='changed account'?'b':'a')
      if(kind!=='no scene change')scene++
      done('已打开页面')
      await first

      if(kind==='changed scene')scene++
      const prior=s.actions.length,other=s.desk.mock.calls.length
      s.emit({type:'utterance',text:'选标签经验记忆'},async()=>kind==='different finals'?'选标签文件资料。':'选标签，经验记忆。')
      await (s.c as any).recognition?.tail
      await (s.c as any).draining

      expect(s.actions.length-prior).toBe(kind==='confirmed'?1:0)
      if(kind==='confirmed')expect(s.actions.at(-1)).toMatchObject({binding:{mode:'knowledge'},local:'选标签经验记忆'})
      expect(s.desk).toHaveBeenCalledTimes(other)
    }finally{done('结束');s.c.dispose()}
  })

it('allows the next lookup after a verified switch',async()=>{
  const s=session()
  try{
    await s.speak('去定时任务那儿状态悬已暂停。','去定时任务，那状态旋已暂停。')
    s.move('scheduled')
    await s.speak('搜一下账单','搜一下账单。')
    expect(s.actions.filter(a=>a.text.includes('账单'))).toHaveLength(1)
    expect(s.desk).not.toHaveBeenCalled()
  }finally{s.c.dispose()}
})

it.each([true,false])('checks the actual destination after a slow page change, opened=%s',async opened=>{
  const s=session()
  let done!:(reply:string)=>void
  const receipt=new Promise<string>(resolve=>{done=resolve})
  try{
    s.run.mockImplementationOnce(()=>receipt)
    const first=s.speak('去定时任务选标签已开启','去定时任务，选标签已开启。')
    await vi.waitFor(()=>expect(s.run).toHaveBeenCalledTimes(1))
    const second=s.speak('再搜一下清单','再搜一下清单。')
    await new Promise(resolve=>setImmediate(resolve))
    expect(s.actions).toEqual([])
    if(opened)s.move('scheduled')
    done('切页操作返回')
    await Promise.all([first,second])
    expect(s.actions.filter(a=>a.text.includes('清单'))).toHaveLength(opened?1:0)
    expect(s.desk).not.toHaveBeenCalled()
  }finally{done('结束');s.c.dispose()}
})

it('lets a new independently scoped utterance take precedence over a failed destination',async()=>{
  const s=session()
  try{
    await s.speak('去定时任务那儿状态悬已暂停','去定时任务，那状态旋已暂停。')
    await s.speak('去知识库选标签经验记忆','去知识库，选标签，经验记忆。')
    expect(s.actions.some(a=>a.text.includes('经验记忆'))).toBe(true)
    await s.speak('搜一下账单')
    expect(s.actions.some(a=>a.text.includes('账单'))).toBe(true)
    expect(s.desk).not.toHaveBeenCalled()
  }finally{s.c.dispose()}
})

it('does not retain an unconfirmed destination for a later unrelated lookup',async()=>{
  const s=session()
  const realNow=Date.now()
  const clock=vi.spyOn(Date,'now').mockReturnValue(realNow)
  try{
    await s.speak('去定时任务那儿状态悬已暂停','去定时任务，那状态旋已暂停。')
    clock.mockReturnValue(realNow+15000)
    await s.speak('查找清单','查找清单。')
    expect(s.actions.some(a=>a.text.includes('清单'))).toBe(true)
  }finally{clock.mockRestore();s.c.dispose()}
})
