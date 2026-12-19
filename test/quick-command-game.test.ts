import { expect, it, vi } from 'vitest'
import { gameCommand, type GameAction } from '../src/shared/game-command'
import { CommandController } from '../src/main/quick-command/controller'
import { GameControls } from '../src/main/quick-command/game'
import type { ResearchVoiceEvent } from '../src/shared/research-voice'

it('accepts only complete bounded game controls, including diagonals, short holds and chained actions',()=>{
  expect(gameCommand('向右下移动两秒，然后跳一下。')).toEqual([
    {kind:'keys',keys:['D','S'],ms:2000},{kind:'keys',keys:['Space'],ms:95}
  ])
  expect(gameCommand('按住 W 键半秒')).toEqual([{kind:'keys',keys:['W'],ms:500}])
  expect(gameCommand('往左走一点',true)).toEqual([{kind:'keys',keys:['Left'],ms:170}])
  expect(gameCommand('再来一局')).toEqual([{kind:'retry'}])
  for (const input of ['他刚才说向左走','向右走的时候','向左走吗','别向前走','开启游戏模式吗','游戏里要跳吗',
    '向右然后发消息','按住W十秒','按回车','按command','按住Alt','向右再向左再向右再向左再向右'])
    expect(gameCommand(input),input).toBeUndefined()
})

it('preempts a held sequence and disarms on a target switch or idle timeout',()=>{
  vi.useFakeTimers()
  const log:GameAction[]=[]
  let active=true
  const close=vi.fn(), notify=vi.fn()
  const controls=new GameControls(()=>({title:'练习场',current:()=>active,close,send:a=>{log.push(a);return true}}),notify)
  try {
    expect(controls.handle('向左走')).toBeUndefined()
    controls.handle('进入游戏模式')
    controls.handle('用方向键移动')
    controls.handle('往右走一秒然后跳跃')
    expect(log.at(-1)).toEqual({kind:'keys',keys:['Right'],ms:1000})
    controls.handle('向左走半秒')
    vi.advanceTimersByTime(1200)
    expect(log.at(-1)).toEqual({kind:'keys',keys:['Left'],ms:500})
    controls.handle('向左走一秒然后跳跃')
    active=false
    vi.advanceTimersByTime(1300)
    expect(log.at(-1)).toEqual({kind:'release'})
    expect(controls.active).toBe(false)
    expect(close).toHaveBeenCalledTimes(1)
    active=true
    controls.handle('开启游戏模式')
    vi.advanceTimersByTime(61_000)
    expect(controls.active).toBe(false)
    expect(notify).toHaveBeenCalledTimes(2)
  } finally {controls.close();vi.useRealTimers()}
})

it('only acts on a final in an explicitly armed session, without forwarding chatter or starting model runs',async()=>{
  const run=vi.fn(),send=vi.fn(()=>true),close=vi.fn(),draw=vi.fn()
  let emit!:(event:object)=>void
  const controller=new CommandController({startCommand(req,receive){
    emit=e=>receive({...req,...e} as ResearchVoiceEvent)
    return {ok:true}
  },stop:vi.fn(),cancel:vi.fn()},{run,dispose:vi.fn()},draw,()=>({title:'测试游戏',current:()=>true,send,close}))
  const say=(text:string)=>emit({type:'utterance',text})
  try {
    controller.microphone()
    say('向左走')
    emit({type:'partial',text:'开启游戏模式'})
    expect(send).not.toHaveBeenCalled()
    for(let i=0;i<5;i++) emit({type:'level',level:.5})
    say('开启游戏模式')
    emit({type:'partial',text:'往右走'})
    for(let i=0;i<5;i++) emit({type:'level',level:.12})
    emit({type:'utterance',text:'往右走',clearSpeech:true})
    say('他说按空格')
    say('帮我打开浏览器')
    expect(send).not.toHaveBeenCalled()
    say('向右走')
    expect(send).toHaveBeenLastCalledWith({kind:'keys',keys:['D'],ms:460})
    controller.takeOver()
    expect(send).toHaveBeenLastCalledWith({kind:'release'})
    say('向左走')
    expect(send).toHaveBeenLastCalledWith({kind:'keys',keys:['A'],ms:460})
    say('停下')
    expect(send).toHaveBeenLastCalledWith({kind:'release'})
    say('暂停游戏')
    expect(send).toHaveBeenLastCalledWith({kind:'pause'})
    say('停止监听')
    expect(close).toHaveBeenCalledOnce()
    await Promise.resolve()
    expect(run).not.toHaveBeenCalled()
  } finally {controller.dispose()}
})
