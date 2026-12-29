// @vitest-environment jsdom
import React from 'react'
import {createRoot} from 'react-dom/client'
import {expect,it,vi} from 'vitest'
import {DigitalOffice} from '../services/admin-console/ui/DigitalOffice.jsx'
import {drawSeats} from '../services/admin-console/ui/BatchSeating.jsx'
import * as api from '../services/admin-console/ui/api.js'
import {areaForVenue,emptyArea,venuePlans} from '../packages/digital-efund/tools/seating.mjs'

it('随机抽取不放回，空位不足或重复成员时不产生部分结果',()=>{
  const seats=['A','B','C'], ids=['甲','乙','丙']
  expect(drawSeats(seats,ids,()=>.999).map(s=>s.deskId)).toEqual(['C','B','A'])
  expect(drawSeats(seats,ids,()=>0).map(s=>s.deskId)).toEqual(seats)
  expect(drawSeats(seats,[...ids,'丁'])).toEqual([])
  expect(drawSeats(['A','A'],['甲','乙'])).toEqual([])
  expect(drawSeats(seats,['甲','甲'])).toEqual([])
})

it.each(Object.keys(venuePlans))('%s 批量排座保留已保存和未保存的手动位置，预览不写入，新增位置可撤销',venue=>{
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT',true)
  const original=HTMLDialogElement.prototype.showModal
  const close=HTMLDialogElement.prototype.close
  HTMLDialogElement.prototype.showModal=function(){this.open=true}
  HTMLDialogElement.prototype.close=function(){this.open=false}
  const area=emptyArea('main','主办公区')
  const plan=venuePlans[venue]
  const members=Array.from({length:plan.deskIds.length+3},(_,i)=>({
    membershipId:'m'+i,id:'u'+i,username:'staff'+i,name:'成员'+i,available:i!==2
  }))
  const pin={memberId:'m0',deskId:plan.deskIds[0],floor:1}
  if(venue==='office') area.seats=[pin]
  else area.scenes={[venue]:{...areaForVenue(area,venue),seats:[pin]}}
  const resource=vi.spyOn(api,'useResource').mockReturnValue({data:{
    organization:{id:'org',name:'组织'},revision:2,currentId:area.id,areas:[area],members,
  }})
  const container=document.createElement('div')
  document.body.append(container)
  const root=createRoot(container)
  const dirtyRef={current:false}
  const el=s=>container.querySelector(s)
  const button=text=>[...container.querySelectorAll('button')].find(n=>n.textContent===text)
  const click=n=>React.act(()=>n.click())
  const fixed=()=>[...container.querySelectorAll('.office-desk[data-kind=fixed]')].map(n=>n.getAttribute('aria-label'))
  try {
    React.act(()=>root.render(React.createElement(DigitalOffice,{dirtyRef,onToast:vi.fn()})))
    click(button(plan.name))
    click(button('批量排座'))
    click(button('选满空位'))
    click(button('随机分配'))
    expect(dirtyRef.current).toBe(false)
    click(el('dialog [aria-label="关闭"]'))
    expect(fixed()).toHaveLength(1)
    click(el('[aria-label="选位 staff1"]'))
    React.act(()=>el('.office-desk[data-kind=empty]').dispatchEvent(new MouseEvent('click',{bubbles:true})))
    const existing=fixed()
    expect(existing).toHaveLength(2)
    click(button('批量排座'))
    for (const name of ['staff0','staff1','staff2'])expect(el('dialog input[aria-label="'+name+'"]')).toBeNull()
    click(button('选满空位'))
    expect(container.querySelectorAll('dialog input:checked')).toHaveLength(plan.deskIds.length-2)
    expect(container.querySelectorAll('dialog input:disabled')).toHaveLength(2)
    click(button('随机分配'))
    click(button('重新分配'))
    expect(fixed()).toEqual(existing)
    expect(el('dialog').textContent).not.toContain('3排5座')
    click(button('加入场景'))
    expect(fixed()).toHaveLength(plan.deskIds.length)
    expect(fixed()).toEqual(expect.arrayContaining(existing))
    expect(new Set(fixed().map(label=>label.split(' · ')[2])).size).toBe(plan.deskIds.length)
    expect(button('批量排座').disabled).toBe(true)
    expect(el('[data-kind=auto]')).toBeNull()
    click(button('撤销修改'))
    expect(fixed()).toHaveLength(1)
    expect(dirtyRef.current).toBe(false)
  } finally {
    React.act(()=>root.unmount())
    container.remove()
    resource.mockRestore()
    HTMLDialogElement.prototype.showModal=original
    HTMLDialogElement.prototype.close=close
    vi.unstubAllGlobals()
  }
})
