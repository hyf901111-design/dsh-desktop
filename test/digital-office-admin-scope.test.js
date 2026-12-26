// @vitest-environment jsdom
import { expect, it, vi } from 'vitest'
import React from 'react'
import { createRoot } from 'react-dom/client'
import { DigitalOffice } from '../services/admin-console/ui/DigitalOffice.jsx'
import * as api from '../services/admin-console/ui/api.js'
import { deskLabel, emptyArea } from '../packages/digital-efund/tools/seating.mjs'
import { desks } from '../packages/digital-efund/src/layout.ts'
import { OfficePlan } from '../services/admin-console/ui/OfficePlan.jsx'

it('41 个工位的椅子与 3D 人物朝向一致，侧向桌牌保持正读并且可点选', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const rootEl = document.createElement('div')
  const root = createRoot(rootEl)
  const onPick = vi.fn()
  const sideways = desks.filter(d => d.yaw === Math.PI / 2)
  const seats = sideways.map(({id}) => ({deskId:id,memberId:id,fixed:true}))
  const members = new Map(sideways.map(({id}) => [id,{name:'测试成员的数字分身',displayName:'测试成员'}]))
  try {
    React.act(() => root.render(React.createElement(OfficePlan,{members,seats,onPick,selected:'d5'})))
    const places = [...rootEl.querySelectorAll('.office-desk')]
    expect(places).toHaveLength(41)
    expect(sideways.map(d=>deskLabel(d.id))).toEqual(['A06','B01','C06'])
    const midpoint = (rect,axis) => Number(rect.getAttribute(axis)) +
      Number(rect.getAttribute(axis === 'x' ? 'width' : 'height'))/2
    for (const {id,yaw} of desks) {
      const g = places.find(el => el.querySelector('text').textContent === deskLabel(id))
      const chair = g.querySelector('.office-chair'), top = g.querySelector('.office-top')
      const dx = midpoint(top,'x')-midpoint(chair,'x'), dz = midpoint(top,'y')-midpoint(chair,'y')
      expect(Math.sin(yaw),id).toBeCloseTo(dx/Math.hypot(dx,dz))
      expect(Math.cos(yaw),id).toBeCloseTo(dz/Math.hypot(dx,dz))
      if (yaw === Math.PI / 2) {
        expect(Number(top.getAttribute('height'))).toBeGreaterThan(Number(top.getAttribute('width')))
        expect(g.getAttribute('transform')).not.toContain('rotate')
        expect(g.getAttribute('aria-label')).toContain('测试成员的数字分身')
        React.act(()=>chair.dispatchEvent(new MouseEvent('click',{bubbles:true})))
        expect(onPick).toHaveBeenLastCalledWith(id)
      }
    }
  } finally {
    React.act(()=>root.unmount())
    vi.unstubAllGlobals()
  }
})

it.each([
  ['餐厅', ['m2']],
  ['方达剧院', []],
  ['图书馆', ['m2']],
])('从跟随数字富凯改为指定成员时，%s沿用当前名单，只有点击全选才加入全部可用成员', (venue, selected) => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const data = {
    organization: { id:'efund', name:'易方达' }, revision:1, currentId:'main',
    areas: [{ ...emptyArea('main', '主办公区'), members:selected }],
    members: [1, 2, 3].map(i => ({
      membershipId:'m' + i, id:'u' + i, username:'成员' + i, name:'分身' + i, available: i !== 3,
    })),
  }
  const resource = vi.spyOn(api, 'useResource').mockReturnValue({ data })
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  const click = text => React.act(() =>
    [...container.querySelectorAll('button,label')].find(el => el.textContent.trim() === text).click())
  const checked = () => [...container.querySelectorAll('input[type=checkbox]:checked')].map(el => el.getAttribute('aria-label'))
  try {
    React.act(() => root.render(React.createElement(DigitalOffice, { dirtyRef:{ current:false } })))
    click(venue)
    click('显示范围 · ' + selected.length)
    const before = checked()
    expect(before).toEqual(selected.length ? ['显示 成员2'] : [])
    click('指定成员')
    expect(checked()).toEqual(before)
    click('全选')
    expect(checked()).toEqual(['显示 成员1', '显示 成员2'])
    click('跟随数字富凯')
    expect(checked()).toEqual(before)
  } finally {
    React.act(() => root.unmount())
    container.remove()
    resource.mockRestore()
    vi.unstubAllGlobals()
  }
})

it('切换组织先确认放弃未保存的修改，独立读取同名办公区和本人选择的场景', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const organizations = [{id:'ef',name:'易方达'},{id:'other',name:'同业'}]
  const resource = vi.spyOn(api,'useResource').mockImplementation(endpoint=>{
    const second = endpoint.endsWith('?organizationId=other')
    return {data:{ organizations, organization:organizations[Number(second)], revision:0, currentId:'main',
      areas:[{...emptyArea('main','主办公区'),mode:'all'}],
      members:[{id:'u',membershipId:second?'y':'x',username:second?'成员乙':'成员甲',name:'分身',
        presenceVenue:second?'theater':'office',available:true}] }}
  })
  const confirm = vi.spyOn(window,'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container), dirtyRef = {current:false}
  const select = () => container.querySelector('select[aria-label="组织"]')
  const change = () => React.act(() => {
    select().value='other'
    select().dispatchEvent(new Event('change',{bubbles:true}))
  })
  try {
    React.act(()=> root.render(React.createElement(DigitalOffice,{dirtyRef})))
    expect(container.textContent).toContain('已选数字富凯')
    expect(container.textContent).toContain('数字富凯仅显示易方达成员')
    React.act(()=> [...container.querySelectorAll('button')].find(el=>el.textContent==='显示范围 · 1').click())
    React.act(()=> container.querySelector('[aria-label="显示 成员甲"]').click())
    expect(dirtyRef.current).toBe(true)
    change()
    expect(select().value).toBe('ef')
    expect(dirtyRef.current).toBe(true)
    change()
    expect(select().value).toBe('other')
    expect(dirtyRef.current).toBe(false)
    expect(container.textContent).toContain('成员乙')
    expect(container.textContent).not.toContain('成员甲')
    expect(container.textContent).toContain('已选方达剧院')
    expect(confirm).toHaveBeenCalledTimes(2)
  } finally {
    React.act(()=>root.unmount())
    container.remove()
    resource.mockRestore()
    confirm.mockRestore()
    vi.unstubAllGlobals()
  }
})
