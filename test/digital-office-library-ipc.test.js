import { expect, it, vi } from 'vitest'
import { ipcMain } from 'electron'
import { installKnowledgeIpc } from '../src/main/knowledge/ipc'
import { findLibraryFiles } from '../src/shared/public-library'
import * as T from 'three'
import { stacks, displayStand, information } from '../packages/digital-efund/src/library-plan'
import { shelfAt } from '../packages/digital-efund/src/library-picker'

vi.mock('electron', () => ({ dialog:{}, ipcMain:{handle:vi.fn()}, nativeImage:{}, shell:{} }))

it('maps each physical shelf to its own category and leaves the aisle and hidden wall inert', () => {
  const camera = new T.OrthographicCamera(-14, 14, 14, -14, .1, 60)
  camera.position.set(0,28,0)
  camera.rotation.x = -Math.PI / 2
  camera.updateMatrixWorld()
  const point = (item, wall = true) => shelfAt(camera, item.x/14, -item.z/14, wall)
  for (const item of stacks) {
    expect(point(item)).toBe(item.category)
    expect(point(item, false)).toBe(item.category >= 4 ? undefined : item.category)
  }
  for (const item of [displayStand, information]) expect(point(item)).toBe(-1)
  expect(point({x:0,z:0})).toBeUndefined()
})

it('only lists signed-in shares and never returns a session, local path, private title or stale account data', async () => {
  const frame = { processId: 1, routingId: 2 }
  const main = { isDestroyed: () => false, webContents: { mainFrame:frame } }
  let generation = 1
  const identity = () => ({ owner:'local', generation })
  const doc = {name:'公共读本.pdf', size:70, updatedAt:87, source:'upload', path:'/private', sessionTitle:'内部'}
  const local = {...doc, id:crypto.randomUUID(), share:{id:'a'.repeat(32),category:'技术文档'}}
  const snapshot = vi.fn(async()=>({documents:[local,{...doc,id:crypto.randomUUID(),name:'个人笔记'}]}))
  const shared = { ...doc, name:'研究报告2026.pptx', id:'b'.repeat(32), updatedAt:198,
    received:{category:'行业研究',owner:'小雨'} }
  const received = vi.fn(async()=>[shared,shared,
    {...shared,id:'c'.repeat(32), name:'讨论.ework-session-notes',source:'generated'},
    {...shared,id:'d'.repeat(32), name:'私有', received:undefined}, {...shared,id:'../other'}])
  installKnowledgeIpc({window:()=>main,identity,store:{snapshot},sharing:{received}})
  const handler = ipcMain.handle.mock.calls.findLast(([name]) => name === 'knowledge:request')[1]
  const request = (senderFrame = frame) => handler({sender:main.webContents,senderFrame},'public-catalog',{refresh:true})
  expect(() => request({...frame,routingId:5})).toThrow('main EWork')
  expect(received).not.toHaveBeenCalled()
  const rows = await request()
  expect(received).toHaveBeenCalledWith(true)
  expect(rows).toEqual([
    {id:shared.id,name:shared.name,owner:'小雨',category:'行业研究',updatedAt:198,size:70},
    {id:local.id,name:doc.name,owner:'我的共享',category:'技术文档',updatedAt:87,size:70},
  ])
  expect(findLibraryFiles(rows,0,'小雨 报告 ＰＰＴ')).toEqual([rows[0]])
  expect(findLibraryFiles(rows,4,'pdf')).toEqual([rows[1]])
  expect(findLibraryFiles(rows,0,'文档')).toEqual([])
  expect(findLibraryFiles(rows,-1,'技术')).toEqual([rows[1]])
  received.mockRejectedValueOnce(Error('请登录后查看他人共享。'))
  await expect(request()).rejects.toThrow('请登录')
  received.mockImplementationOnce(async()=>{generation++;return [shared]})
  await expect(request()).rejects.toThrow('账号已变化')
})
