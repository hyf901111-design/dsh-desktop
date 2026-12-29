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
])('%s旧名单不再限制排座，只显示手工指定的座位', (venue, selected) => {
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
  try {
    React.act(() => root.render(React.createElement(DigitalOffice, { dirtyRef:{ current:false },onToast:vi.fn() })))
    click(venue)
    expect(container.textContent).not.toContain('显示范围')
    expect(container.textContent).toContain('排座不限制入场')
    expect(container.querySelectorAll('.office-people button')).toHaveLength(2)
    expect(container.querySelector('.office-people').textContent).not.toContain('成员3')
    expect(container.textContent).not.toMatch(/楼层|固定本层|自动安排|[0-9]F ·/)
    expect(container.querySelector('[aria-label="楼层"]')).toBeNull()
    const capacity = {'餐厅':28,'方达剧院':53,'图书馆':18}[venue]
    expect(container.textContent).toContain('已固定 0 / ' + capacity + ' · 空位 ' + capacity)
    expect(container.querySelectorAll('.office-desk:not([data-kind=empty])')).toHaveLength(0)
    React.act(()=>container.querySelector('[aria-label="选位 成员1"]').click())
    React.act(()=>container.querySelector('.office-desk[data-kind=empty]').dispatchEvent(new MouseEvent('click',{bubbles:true})))
    expect(container.querySelectorAll('.office-desk[data-kind=fixed]')).toHaveLength(1)
    expect(container.querySelector('[aria-label="已固定 成员1"]')).toBeTruthy()
    const first = container.querySelector('.office-desk[data-kind=fixed]')
    const second = container.querySelector('.office-desk[data-kind=empty]')
    const tap = node => React.act(()=>node.dispatchEvent(new MouseEvent('click',{bubbles:true})))
    tap(first)
    tap(second)
    expect(first.dataset.kind).toBe('empty')
    expect(second.getAttribute('aria-label')).toContain('成员1')
    expect(container.querySelectorAll('.office-desk[data-kind=fixed]')).toHaveLength(1)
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
    React.act(()=> root.render(React.createElement(DigitalOffice,{dirtyRef,onToast:vi.fn()})))
    expect(container.textContent).toContain('已选数字富凯')
    expect(container.textContent).toContain('数字富凯按组织独立排座')
    React.act(()=>container.querySelector('.office-desk[data-kind=empty]').dispatchEvent(new MouseEvent('click',{bubbles:true})))
    React.act(()=>container.querySelector('[aria-label="固定在此 成员甲"]').click())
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

it('数字富凯只显示一层，18 位成员只显示 10 个预留工位，可选空位和取消固定', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const members = Array.from({length:18}, (_, i) => ({
    membershipId:'m'+i, id:'u'+String(i).padStart(2,'0'), username:'staff'+i, name:'成员'+i, available:true,
  }))
  const area = emptyArea('main','主办公区')
  area.seats = members.slice(0,10).map((m,i)=>({memberId:m.membershipId,floor:1,deskId:'d'+i}))
  const resource = vi.spyOn(api,'useResource').mockReturnValue({data:{
    organization:{id:'org',name:'组织'},revision:1,currentId:'main',areas:[area],members
  }})
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  const dirtyRef = {current:false}
  const tap = node => React.act(()=>node.dispatchEvent(new MouseEvent('click',{bubbles:true})))
  const row = () => container.querySelector('.office-row[aria-label$=" staff17"]')
  const fixed = () => container.querySelectorAll('.office-desk[data-kind=fixed]').length
  try {
    React.act(()=>root.render(React.createElement(DigitalOffice,{dirtyRef,onToast:vi.fn()})))
    expect(container.querySelector('[aria-label="楼层"]')).toBeNull()
    expect(container.textContent).not.toMatch(/添加楼层|本层已满|2F|固定本层/)
    expect(container.textContent).toContain('已固定 10 / 41')
    expect(container.textContent).not.toMatch(/固定全部|自动安排|自动分配/)
    expect(fixed()).toBe(10)
    expect(container.querySelectorAll('.office-desk[data-kind=empty]')).toHaveLength(31)
    expect(row().textContent).toContain('未指定工位')
    expect(row().textContent).toContain('选位')
    tap(row())
    expect(container.querySelector('.office-detail').textContent).toContain('选择空位')
    tap(container.querySelector('.office-desk[data-kind=fixed]'))
    expect(fixed()).toBe(10)
    expect(dirtyRef.current).toBe(false)
    const empty = container.querySelector('.office-desk[data-kind=empty]')
    tap(empty)
    expect(dirtyRef.current).toBe(true)
    expect(empty.dataset.kind).toBe('fixed')
    expect(empty.getAttribute('aria-label')).toContain('staff17')
    expect(fixed()).toBe(11)
    tap(container.querySelector('.office-owner button'))
    expect(fixed()).toBe(10)
    expect(dirtyRef.current).toBe(false)
    expect(empty.dataset.kind).toBe('empty')
    expect(row().textContent).toContain('未指定工位')
    expect(container.querySelector('.office-desk[data-kind=auto]')).toBeNull()
    const action = text => [...container.querySelectorAll('button')].find(b => b.textContent === text)
    tap(action('取消选择'))
    const original = container.querySelector('.office-desk[data-kind=fixed]')
    const member = original.getAttribute('aria-label').split(' · ')[2]
    tap(container.querySelector('[aria-label="移动 ' + member + '"]'))
    expect(dirtyRef.current).toBe(false)
    tap(empty)
    expect(original.dataset.kind).toBe('empty')
    expect(empty.getAttribute('aria-label')).toContain(member)
    expect(fixed()).toBe(10)
    expect(dirtyRef.current).toBe(true)
    tap(action('撤销修改'))
    expect(dirtyRef.current).toBe(false)
    expect(container.querySelector('.office-desk[aria-pressed=true]')).toBeNull()
    const destinations = () => container.querySelector('[aria-label="选择目标工位"]')
    tap(row())
    expect(destinations().options).toHaveLength(32)
    expect([...destinations().options].some(option=>option.value===area.seats[0].deskId)).toBe(false)
    React.act(()=>{
      destinations().selectedIndex=1
      destinations().dispatchEvent(new Event('change',{bubbles:true}))
    })
    expect(fixed()).toBe(11)
    expect(container.querySelector('.office-desk[aria-pressed=true]').getAttribute('aria-label')).toContain('staff17')
  } finally {
    React.act(()=>root.unmount())
    container.remove()
    resource.mockRestore()
    vi.unstubAllGlobals()
  }
})
