import { expect, it, vi } from 'vitest'
import { ipcMain } from 'electron'
import { installKnowledgeIpc } from '../src/main/knowledge/ipc'
import { findLibraryFiles, libraryCategories, publicLibraryFiles } from '../src/shared/public-library'
import * as T from 'three'
import { stacks, displayStand, information } from '../packages/digital-efund/src/library-plan'
import { ledger, uploadTray } from '../packages/digital-efund/src/library-targets'
import { shelfAt } from '../packages/digital-efund/src/library-picker'

vi.mock('electron', () => ({ dialog:{}, ipcMain:{handle:vi.fn()}, nativeImage:{}, shell:{} }))

it('maps physical shelves, the all-files stand and the sharing counter and leaves the aisle and hidden wall inert', () => {
  const camera = new T.OrthographicCamera(-14, 14, 14, -14, .1, 60)
  camera.position.set(0,28,0)
  camera.rotation.x = -Math.PI / 2
  camera.updateMatrixWorld()
  const point = (item, wall = true) => shelfAt(camera, item.x/14, -item.z/14, wall)
  for (const item of stacks) {
    expect(point(item)).toBe(item.slot)
    expect(point(item, false)).toBe(item.slot >= 4 ? undefined : item.slot)
  }
  expect(point(displayStand)).toBe(-1)
  expect(point(ledger)).toBe(-1)
  expect(point({x:information.x+uploadTray.x,z:information.z+uploadTray.z})).toBe(-2)
  expect(point({x:0,z:0})).toBeUndefined()
})

it('only lists files shared by other users and never returns a session, local path, private title or stale account data', async () => {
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
  ])
  expect(snapshot).not.toHaveBeenCalled()
  expect(libraryCategories(rows)).toEqual(['行业研究'])
  expect(findLibraryFiles(rows,'行业研究','小雨 报告 ＰＰＴ')).toEqual([rows[0]])
  expect(findLibraryFiles(rows,'技术文档','pdf')).toEqual([])
  expect(findLibraryFiles(rows,'行业研究','文档')).toEqual([])
  expect(findLibraryFiles(rows,undefined,'技术')).toEqual([])
  received.mockRejectedValueOnce(Error('请登录后查看他人共享。'))
  await expect(request()).rejects.toThrow('请登录')
  received.mockImplementationOnce(async()=>{generation++;return [shared]})
  await expect(request()).rejects.toThrow('账号已变化')
})

it('uses actual non-empty folder names and keeps unclassified documents searchable without fabricating folders',()=>{
  const received = ['自定义目录','自定义目录','  ','数据 & 合规'].map((category,i)=>({
    id:String(i).repeat(32),name:'文档'+i+'.pdf',size:14,updatedAt:i,received:{owner:'同事',category}
  }))
  const files=publicLibraryFiles(received)
  expect(libraryCategories(files)).toEqual(['数据 & 合规','自定义目录'].sort((a,b)=>a.localeCompare(b)))
  expect(findLibraryFiles(files,'自定义目录','')).toHaveLength(2)
  expect(findLibraryFiles(files,undefined,'文档2')[0].category).toBe('')
  expect(libraryCategories([])).toEqual([])
})

it('keeps a private register of current published files and never revokes a newer share with a stale slip',async()=>{
  const frame={processId:1,routingId:2}
  const main={isDestroyed:()=>false,webContents:{mainFrame:frame}}
  let generation=1
  const identity=()=>({owner:'owner',generation})
  const id=crypto.randomUUID()
  const shareId='e'.repeat(32)
  const published={id,name:'样本.pdf',updatedAt:15,source:'upload',path:'/secret',share:{id:shareId,category:'技术文档'}}
  const snapshot=vi.fn(async()=>({documents:[published,{id:'hidden',name:'未共享.pdf'},
    {...published,id:'session',source:'generated',name:'讨论.ework-session-notes'},
    {...published,id:'stray',received:{owner:'other'}}]}))
  const setSharing=vi.fn(async(docId,update)=>{
    expect(docId).toBe(id)
    published.share=await update(published)
  })
  const revoke=vi.fn(async()=>{})
  installKnowledgeIpc({window:()=>main,identity,store:{snapshot,setSharing},sharing:{revoke}})
  const handler=ipcMain.handle.mock.calls.findLast(([name])=>name==='knowledge:request')[1]
  const request=(method,args)=>handler({sender:main.webContents,senderFrame:frame},method,args)
  expect(await request('library-receipts')).toEqual([{id,name:published.name,category:'技术文档',shareId}])
  await expect(request('unshare',{id,shareId:'outdated'})).rejects.toThrow('这份共享已变更')
  expect(revoke).not.toHaveBeenCalled()
  await request('unshare',{id,shareId})
  expect(revoke).toHaveBeenCalledWith(shareId)
  expect(await request('library-receipts')).toEqual([])
  snapshot.mockImplementationOnce(async()=>{generation++;return {documents:[]}})
  await expect(request('library-receipts')).rejects.toThrow('账号已变化')
})
