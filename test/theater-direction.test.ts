import { expect, it, vi, afterEach } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { directTheaterBooking, theaterDirection, validateTheaterRequest } from '../src/main/messaging/theater-direction'
import { AthenaService } from '../src/main/messaging/athena'
const now = Date.parse('2027-01-02T02:00:00Z')
const prompt = '帮我在方达剧院预约明天 14:00 到 14:30 的演讲《年度展望》，到点用同名 PPT 的备注做 TTS 自动演讲。'
const reservation = { action:'reserve', title:'年度展望', deckTitle:'年度展望', startsAt:'2027-01-03T14:00', endsAt:'2027-01-03T14:30' }

it.each(['请不要预约剧院', '如何预约演讲', '转发 预约演讲', '他说“帮我去方达剧院预约演讲”', '如果明天有空，请预约演讲',
  '帮我安排演讲稿的章节结构', '帮我写一段方达剧院预约演讲的示例', '先别取消演讲'])('rejects indirect or negative requests %s', text => {
  expect(theaterDirection(text)).toBeUndefined()
})
it('distinguishes bookings, readings, queries and cancellation', () => {
  expect(theaterDirection(prompt)).toBe('present')
  expect(theaterDirection('明天上午9点到10点在方达剧院预约演讲《年度展望》')).toBe('reserve')
  expect(theaterDirection('查看我的剧院预约')).toBe('query')
  expect(theaterDirection('取消方达剧院的演讲《年度展望》')).toBe('cancel')
  expect(directTheaterBooking(prompt, 'present', now)).toEqual(reservation)
  expect(directTheaterBooking(prompt + ' 并修改PPT', 'present', now)).toBeUndefined()
  expect(() => validateTheaterRequest('query', prompt, reservation, now)).toThrow()
  expect(() => validateTheaterRequest('present', prompt, {...reservation, deckTitle:undefined}, now)).toThrow()
  expect(() => validateTheaterRequest('present', prompt, {...reservation, endsAt:'2027-01-03T14:31'}, now)).toThrow()
  expect(() => validateTheaterRequest('reserve', prompt, reservation, now)).toThrow()
  expect(() => validateTheaterRequest('present', prompt, {...reservation, deckTitle:'其他'}, now)).toThrow()
  for (const time of ['明天下午2点半之前从14:00开始', '2027-01-03 14:00 至 14:30','周日下午2点，30分钟','明天下午两点到两点半','1月3日下午2点到2点半']) {
    const test = () => validateTheaterRequest('present', prompt.replace('明天 14:00 到 14:30', time), reservation, now)
    if (time.includes('之前')) expect(test).toThrow()
    else expect(test).not.toThrow()
  }
})
const dirs: string[] = []
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); dirs.splice(0).forEach(root => rmSync(root, {recursive:true,force:true})) })
function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'theater-owner-'))
  dirs.push(root)
  const theater = vi.fn(async (_owner:string,_id:string,args:Record<string,unknown>) =>
    args.action === 'list' ? { items:[], org:'efund' } : { ...reservation, status:'scheduled' })
  const service = new AthenaService({root, runtime:()=>'http://127.0.0.1', token:'mock', theater, retrieve:vi.fn(),
    isWorkspaceCurrent:()=>true, navigate: vi.fn(async command => ({token:'owned',app:command.app,sessionId:'existing'})),
    workspace:vi.fn(), insertImage:vi.fn()})
  const signal = new AbortController().signal
  const turn = { id:'turn', owner:'me', sessionId:'agent-test', primary:true, theater:'present' as const, text:prompt, signal, files:[],
    isCurrent:()=>true, isVisible:()=>true, messages:vi.fn(), searchHistory:vi.fn(), images:vi.fn(), image:vi.fn() }
  return { service, turn, theater, signal }
}
it('books an explicit same-title deck through the authenticated action even if no model is available', async () => {
  vi.useFakeTimers({toFake:['Date']}); vi.setSystemTime(now)
  const {service,turn,theater} = fixture()
  const receipt = await service.run(turn)
  expect(receipt.text).toContain('已安排自动演讲')
  expect(theater.mock.calls[0]?.[2]).toMatchObject(reservation)
})
it('allows create → list → reserve from one turn and returns a real receipt on a retry', async () => {
  vi.useFakeTimers({toFake:['Date']}); vi.setSystemTime(now)
  const {service,turn,theater,signal} = fixture()
  turn.text = '帮我新建PPT《年度展望》，并为每页写好备注。' + prompt
  let failed: unknown
  vi.stubGlobal('fetch',async () => {
    try {
      const call = (data:object) => service.action({turnId:turn.id,...data},signal)
      await call({operation:'create',app:'presentation',title:'年度展望'})
      turn.isVisible = () => false
      await call({operation:'theater',arguments:{action:'list'}})
      const booking = {operation:'theater',requestId:'once',arguments:reservation}
      await call(booking)
      await call(booking)
      await expect(call({...booking,requestId:'twice'})).rejects.toThrow()
    } catch (error) { failed = error }
    return Response.json({text:'已讲完'})
  })
  const reply = await service.run(turn)
  expect(failed).toBeUndefined()
  expect(theater).toHaveBeenCalledTimes(2)
  expect(reply.text).toContain('已安排自动演讲')
  expect(reply.text).not.toContain('已讲完')
})
it('does not accept a subagent, group or unbound turn even if the tool submits a valid reservation', async () => {
  const {service,turn,theater,signal} = fixture()
  const errors: unknown[] = []
  vi.stubGlobal('fetch',async () => {
    try { await service.action({turnId:turn.id, operation:'theater',arguments:reservation, requestId:'attempt'},signal) }
    catch (error) { errors.push(error) }
    return Response.json({text:'未执行'})
  })
  await service.run({...turn,primary:false})
  await service.run({...turn,theater:undefined})
  await service.run({...turn,group:true})
  expect(errors).toHaveLength(3)
  expect(theater).not.toHaveBeenCalled()
})
