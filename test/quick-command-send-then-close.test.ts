import { expect, it } from 'vitest'
import { sendThenClose, SendThenClose } from '../src/main/quick-command/send-then-close'

function shot(id:string,status:string,window_id=7,used_cache=false,draft='你好') {
  const text = [
    'Snapshot ID: ps1_'+id,
    'AXButton (2 found, 2 actionable):',
    '  elem_2 - "发送" - at (70, 40) size 40×20',
    '  elem_4 - "close button" - at (8, 8) size 16×16',
    'AXStaticText (1 found, 0 actionable):',
    '  elem_3 - "'+status+'" - at (11, 11) size 45×12',
    'AXTextField (1 found, 1 actionable):',
    '  elem_1 - "草稿" - at (45, 20) size 220×30 - value: "'+draft+'"'
  ].join('\n')
  return {screenshots:[{}],data:{content:[{text}],metadata:{target_receipt:{pid:82,window_id},used_cache}}}
}
const click=(id:string,on:string)=>({op:'call',name:'click',arguments:{snapshot:'ps1_'+id,on,double:true}})
const start=()=>{
  const flow=new SendThenClose()
  flow.observe(shot('a','聊天'))
  expect(flow.prepare(click('a','elem_2'))).toEqual({op:'call',name:'action',arguments:{on:'elem_2',snapshot:'ps1_a',action:'AXPress'}})
  return flow
}

it('recognizes spoken send then close requests, not dictation or plain clicks',()=>{
  for(const text of ['点击发送后，关闭豆包','点发送关掉豆包','点击“发送”按钮之后再关闭窗口']) expect(sendThenClose(text)).toBe(true)
  for(const text of ['输入“点击发送后关闭豆包”','点击发送','不要发送，关闭窗口']) expect(sendThenClose(text)).toBe(false)
})

it.each([shot('a','发送成功'),shot('b','发送成功',8),shot('b','发送成功',7,true),
  shot('b','网络异常，发送状态未知，请勿重复提交'),shot('b','聊天'),shot('b','你好')])(
  'does not retry or close on stale, changed or inconclusive observations %#',observation=>{
    const flow=start()
    flow.observe(observation)
    expect(flow.warning).toContain('未确认')
    for(const target of ['elem_2','elem_4']) expect(()=>flow.prepare(click('b',target))).toThrow('未确认')
    expect(()=>flow.prepare({name:'press',arguments:{key:'return'}})).toThrow('未确认')
  })

it.each(['发送成功，已发送次数：1','你好'])('allows one close after new evidence in the same window: %s',status=>{
  const flow=start()
  expect(flow.warning).toContain('未确认')
  flow.observe(shot('b',status,7,false,''))
  expect(flow.warning).toBeUndefined()
  expect(flow.prepare(click('b','elem_4')).arguments).toEqual({on:'elem_4',snapshot:'ps1_b',action:'AXPress'})
  expect(()=>flow.prepare(click('b','elem_4'))).toThrow('已经请求关闭')
  expect(flow.prepare({name:'window',arguments:{action:'list'}}).name).toBe('window')
})
