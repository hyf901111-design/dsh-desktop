// @vitest-environment jsdom
import { expect, it, vi } from 'vitest'
import React from 'react'
import { createRoot } from 'react-dom/client'
import { DigitalOffice } from '../services/admin-console/ui/DigitalOffice.jsx'
import * as api from '../services/admin-console/ui/api.js'
import { emptyArea } from '../packages/digital-efund/tools/seating.mjs'

it.each([
  ['餐厅', ['m2']],
  ['方达剧院', []],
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
