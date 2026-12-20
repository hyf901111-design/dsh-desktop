import { expect, it } from 'vitest'
import { officeQuantity } from '../src/main/quick-command/office-numbers'
import { tableRequest } from '../src/main/quick-command/table-request'
import { numberLimit } from '../src/main/quick-command/table-constraints'

it('reads the whole numeric slot, preserving sign and magnitude without guessing missing units', () => {
  for (const [spoken, value] of [
    ['八千零三十一', 8031],
    ['两百零五', 205],
    ['一千零一', 1001],
    ['一千二百', 1200],
    ['负一百零六点零五', -106.05],
    ['零点零九', 0.09],
    ['十五', 15],
    ['两', 2],
    ['-98.5', -98.5],
    ['负0.25', -0.25],
    ['0', 0],
  ] as const) {
    expect(officeQuantity(spoken), spoken).toBe(value)
    expect(numberLimit('不少于' + spoken)).toEqual({ op: 'ge', value })
  }
  for (const invalid of [
    '一百二',
    '一千三',
    '两千三四',
    '千零九',
    '一百三千',
    '十百',
    '三点',
    '百',
    '三百十',
    '两点五点四',
    '一百零十六',
    '二三',
    '零七',
    '-1.4.5',
    '+4',
    '3%',
    '一万',
    '五十万',
    '大概一百',
    '一 2',
    '01',
    '3到7',
    '一百多',
    '1e4',
    '一千2百',
  ])
    expect(officeQuantity(invalid), invalid).toBeUndefined()
})

it('compares numerical assignments only after separating proper nouns and the numeric argument', () => {
  const a = tableRequest('请把一号库的入库数改到三百一十六')
  expect(a).toEqual({ kind: 'numbers', changes: [{ op: 'set', target: '一号库的入库数', amount: 316 }] })
  expect(a).toEqual(tableRequest('一号库的入库数改到316。'))
  expect(a).not.toEqual(tableRequest('二号库的入库数改到316'))
  expect(tableRequest('一号库的入库数改为三百一')).toBeUndefined()
  expect(tableRequest('一号库的入库数减去三十七点五')).toEqual({
    kind: 'numbers',
    changes: [{ op: 'subtract', target: '一号库的入库数', amount: 37.5 }],
  })
})

it('keeps strict and inclusive comparisons distinct, even at signed or decimal boundaries', () => {
  for (const [token, op] of [
    ['不足八', 'lt'],
    ['不超过八', 'le'],
    ['不低于八', 'ge'],
    ['多于八', 'gt'],
  ] as const)
    expect(numberLimit(token)).toEqual({ op, value: 8 })
  expect(tableRequest('算一算延时低于负二点五的线路占比是多少')).toMatchObject({
    kind: 'inquiry',
    op: 'share',
    selection: { conditions: [{ field: '延时', limit: { op: 'lt', value: -2.5 } }] },
  })
})
it('does not fuse a distribution, an inconsistent comma or a signed decimal into a single amount', () => {
  for (const input of ['货站的货量调至2,30', '货站的货量调至2,3,400', '货站的货量调至1,300和2', '货站的货量调至-0,025'])
    expect(tableRequest(input), input).toBeUndefined()
})
