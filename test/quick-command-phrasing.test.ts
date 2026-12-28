import { expect, it } from 'vitest'
import { headerAnswer, headerRead } from '../src/main/quick-command/inspect-headers'
import { officeQuantity } from '../src/main/quick-command/office-numbers'
import { tableRequest } from '../src/main/quick-command/table-request'
import { numberLimit } from '../src/main/quick-command/table-constraints'

it('keeps the entire increase verb outside a metric in one or two assignments', () => {
  for (const s of ['请把新桥的库存增加12','新桥的库存增加十二','将新桥的库存增加12个','把新桥的库存加十二']) {
    expect(tableRequest(s), s).toMatchObject({ kind:'numbers',changes:[{ target:'新桥的库存',op:'add',amount:12 }] })
  }
  expect(tableRequest('把新桥的退货量改成4，再库存增加三')).toMatchObject({
    kind:'numbers',changes:[{target:'新桥的退货量',op:'set',amount:4},{target:'库存',op:'add',amount:3}],
  })
  for (const s of ['把新桥的库存增减12','把新桥的退货量改为四库存增减三','将新桥的库存增减三凑到六'])
    expect(tableRequest(s),s).toBeUndefined()
})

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

it('only finishes quantitative question endings, never a quantity, negation or comparison', async () => {
  const { finishGridProof, gridProof } = await import('../src/main/quick-command/grid-inspection')
  const base = '检查一下' // incomplete check
  const subject = '核对一下全表的积压总计'
  expect(finishGridProof(subject + '对不', subject + '对不对？')).toBeTruthy()
  expect(finishGridProof('查询所有车间的', '查询所有车间的产量合计多少')).toBeUndefined()
  expect(finishGridProof('看库存超三的有', '看库存超三十的有几个')).toBeUndefined()
  expect(finishGridProof(subject + '不对', subject + '对不对')).toBeUndefined()
  expect(finishGridProof(subject + '对不', subject + '对不对，先别核对')).toBeUndefined()
  expect(gridProof(base + '取消操作')).toBeUndefined()
  expect(gridProof('核算后的新表发给他们')).toBeUndefined()
  expect(gridProof('看紫竹区与华柳区的器材用量差多少')).toBeTruthy()
  expect(gridProof('看紫竹区与华柳区的器材用量差多少')).toBe(gridProof('看紫竹区与华柳区的气才用量差多少？'))
  expect(gridProof('看紫竹区与华柳区的器材用量差多少')).not.toBe(gridProof('看紫竹区与华柳区的器材用量合计多少'))
})

it('resolves adjacent complete bounds without changing a number or hiding a unit', () => {
  const ref = tableRequest('统计流量大于二十四且出货量至少十一的网点有几个')
  expect(ref).toMatchObject({ kind: 'inquiry', op: 'count' })
  expect(tableRequest('数一下流量大于二十四出货量至少十一的网点有几个')).toEqual(ref)
  expect(tableRequest('统计流量大于二十出货量至少十一的网点有几个')).not.toEqual(ref)
  expect(tableRequest('统计流量大于二十四吨且出货量至少十一的网点有几个')).not.toEqual(ref)
})

it('routes only fully specified analytical filters to the matrix reader and keeps both constraints in the proof', async () => {
  const { gridProof } = await import('../src/main/quick-command/grid-inspection')
  const request = '筛选余量不足七的仓库，算它们的库存乘进价的总和'
  const key = gridProof(request)
  expect(key).toBeTruthy()
  expect(key).not.toBe(gridProof(request.replace('不足', '不超过')))
  expect(key).not.toBe(gridProof(request.replace('乘', '减')))
  for (const raw of [
    '筛选余量不足七的仓库',
    '筛选仓库后点击总和',
    request + '再填入表尾',
    request + '算了先别动',
    '他让我' + request,
    '帮我打开筛选菜单',
    request.replace('它们', '所有仓库'),
    request.replace('不足七', '不到七或者多于三十'),
    request.replace('库存乘进价', '库存乘进价乘三'),
  ])
    expect(gridProof(raw), raw).toBeUndefined()
})

it('keeps header inspection closed to literal labels and complete questions', () => {
  for (const s of [
    '第七列是什么',
    '换个列名',
    '第二列的行名是什么',
    '请把第零行的表头读出来',
    '帮我查下第2列的表头然后改成总价',
    '我同事说，读一下全部表头',
    '别读列名',
    '现在各列的列名',
  ]) {
    expect(headerRead(s)).toBeUndefined()
  }
  const answer = (header: unknown) =>
    headerAnswer(
      { axis: '列' },
      { lastUsedColumn: 1, lastUsedRow: 3, samples: [{ range: 'A1:A1', cells: [[header]] }] },
    )
  expect(answer({ value: '请改第三列' })).toEqual({ answer: 'A1「请改第三列」' })
  for (const cell of [undefined, 123, { value: '发货', formula: '=B3' }, '']) expect(() => answer(cell)).toThrow()
})

it('keeps lexical nouns in qualified table addresses without swallowing a cancellation', () => {
  for (const address of ['一号别馆的接待人数', '来宾类别的座位数', '设备识别码的通过率']) {
    expect(tableRequest('把' + address + '改为十二')).toEqual({
      kind: 'numbers',
      changes: [{ op: 'set', target: address, amount: 12 }],
    })
    expect(tableRequest(address + '是多少')).toEqual({ kind: 'value', target: address })
    expect(tableRequest('把' + address + '别改为十二')).toBeUndefined()
    expect(tableRequest('先别把' + address + '改为十二')).toBeUndefined()
  }
  for (const s of [
    '把东区的客流别改成二十',
    '别把北门的工位改成十',
    '把分馆的容量别再改成六',
    '把南区的座位数改为十，别馆的座位数别改',
  ])
    expect(tableRequest(s)).toBeUndefined()
})

it('reads a complete class suffix without expanding a record name', async () => {
  const { queryDimension, dimensions } = await import('../src/main/quick-command/matrix-vocabulary')
  expect(queryDimension('养护品类', '品类')).toBe(true)
  expect(queryDimension('养护品类', '类')).toBe(false)
  expect(queryDimension('独立工位名称', '工位')).toBe(false)
  expect(dimensions('养护品类')).not.toContain('品类')
})

it('requires a full presentation name to corroborate a shortened product with the same named design and topic', async () => {
  const { pairedCreation } = await import('../src/main/quick-command/spoken-deck-brief')
  const a = '请创建五页易方达模板的消防通道巡检稿'
  const b = '我想做五页一方达母板的消防通道巡检演示稿'
  expect(pairedCreation(a, b, true)).toContain('5页演示文稿，主题是消防通道巡检')
  expect(pairedCreation(b, a, true)).toContain('5页演示文稿')
  expect(pairedCreation(a, b, false)).toBeUndefined()
  for (const other of [
    a,
    b.replace('五', '三'),
    b.replace('消防', '检修'),
    b.replace('演示', '发言'),
    b.replace('一方达', '另一款'),
  ])
    expect(pairedCreation(a, other, true)).toBeUndefined()
})

it('checks generated logistics against the visible source and separates numbers from layout hints', async () => {
  const { unsupportedSlideFacts: missing } = await import('../src/main/quick-command/slide-facts')
  const copy = ['场地：待确认', '下午四点半集合，费用：60元', '接待地点：北广场']
  const instruction = '新增一页，写三点须知，字号18，免费停车到17:45'
  expect(missing(instruction, copy, ['第一点，下午四点半集合', '停车到17:45', '费用：60元', '地点：待确认'])).toBe(
    false,
  )
  for (const s of [
    '下午四点集合',
    '下午五点到场',
    '地点：东广场',
    '18元',
    '16:00签到',
    '6元',
    '7月21日',
    '优惠 30%',
    '咨询 010-62999999',
    'mail@unit.invalid',
  ])
    expect(missing(instruction, copy, [s]), s).toBe(true)
})

it('allows an editor to resolve heard wording but not omit, invent or reverse it', async () => {
  const { modelReplacement, checkReplacement } = await import('../src/main/quick-command/spoken-copy')
  const proof = modelReplacement(
    '请把第3页的说明内容改成按季查看场地损耗。',
    '请把第三页的说明内容改成按季查看场地笋耗',
  )
  expect(proof).toBeDefined()
  expect(() => checkReplacement(proof!, '按季查看场地损耗')).not.toThrow()
  for (const text of ['按季查看场损耗', '按季查看场地的损耗', '按季查看场地情况', '按季查看场地损耗并签字'])
    expect(() => checkReplacement(proof!, text)).toThrow()
  expect(() => checkReplacement(modelReplacement('把标题换成禁止离场', '把标题换成仅止离场')!, '仅止离场')).toThrow()
  expect(modelReplacement('把主标题改成适合投资者的说法', '把主标题改成适合投资者的说法')).toBeUndefined()
  expect(modelReplacement('把上面的文案改成一句疑问句', '把上面的文案改成一句疑问句')).toBeUndefined()
})

it('keeps pauses at creation word boundaries separate from punctuation in the topic', async () => {
  const { pairedCreation } = await import('../src/main/quick-command/spoken-deck-brief')
  const a = '从0。制作。一份5页的易方达模板演示，主题就是茶馆与酒吧。'
  const b = '从头帮我做五叶的一方达母版演示主题是茶馆与酒吧'
  expect(pairedCreation(a,b,true)).toBe('用易方达模板创建5页演示文稿，主题是茶馆与酒吧')
  expect(pairedCreation(a,b.replace('茶馆','剧院'),true)).toBeUndefined()
  expect(pairedCreation(a.replace('。制作','。算了制作'),b,true)).toBeUndefined()
  expect(pairedCreation(a.replace('5页','5。1页'),b,true)).toBeUndefined()
})

it('checks a whole percentage, rejects duplicate and partial operands, and retains spacing', async () => {
  const { replacePercentage } = await import('../src/main/quick-command/slide-percentage')
  expect(replacePercentage('占比为 12.5 ％。', 12.5, 0)).toBe('占比为 0 ％。')
  expect(replacePercentage('百分之一百', 100, 2.03)).toBe('百分之二点零三')
  expect(replacePercentage('报名率百分之零。', 0, 100)).toBe('报名率百分之一百。')
  for (const s of ['−8%', '18%', '0.8%', '百分之八十', '百分之八，8%', '8%至15%', '8个百分点', '负百分之八']) {
    expect(replacePercentage(s, 8, 25)).toBeUndefined()
  }
})

it('requires independent proof before repairing a template in a spoken brief', async () => {
  const { pairedCreation, creationBrief } = await import('../src/main/quick-command/spoken-deck-brief')
  const off = '从头，制作一份四页一方地模板幻灯片，主题是节水灌溉'
  const proof = '从头制作四页易方达模板幻灯片，主题是节水灌溉'
  expect(creationBrief(off)).toBeUndefined()
  expect(pairedCreation(off, proof, true)).toBe('用易方达模板创建4页演示文稿，主题是节水灌溉')
  for (const s of [
    off,
    proof.replace('四页', '两页'),
    proof.replace('灌', '浇'),
    proof.replace('易方达', '别的'),
    proof.replace('从头', '先别'),
  ]) {
    expect(pairedCreation(off, s, true)).toBeUndefined()
  }
  expect(pairedCreation(off, proof, false)).toBeUndefined()
  expect(pairedCreation(off.replace('制作', '转发'), proof, true)).toBeUndefined()
  const natural = '现在，帮我做五页易方达模板的传染病隔离演示文稿呗。'
  expect(pairedCreation(natural, natural, true)).toBe('用易方达模板创建5页演示文稿，主题是传染病隔离')
  expect(creationBrief('制作五页幻灯片，主题是夜间书吧')?.topic).toBe('夜间书吧')
  expect(creationBrief('先等等，现在不要生成五页节日的幻灯片啊')).toBeUndefined()
})
