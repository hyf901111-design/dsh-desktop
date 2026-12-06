import {expect,it} from 'vitest'
import {requestsFactoryAppFromPrototype,requestsFactoryPrototype} from '../src/preload/app-factory/prototype-intent'
import {compareDemoTurns} from '../packages/dsh-research-task-runtime/document-compare-guide-copy.js'

it.each([
  ['帮我在左侧原型画板上绘制一个番茄时钟的产品原型图',false],
  ['生成一个番茄时钟应用的线框原型',false],
  ['在当前原型画板上生成一个可交互的应用界面',false],
  ['画板上把开始按钮挪到下面，再加一个时长输入框',false],
  ['先画一个待办应用的原型，再做成可运行应用',false],
  ['暂不生成应用，先看看画板内容',false],
  ['按原型修改',false],
  ['Create a timer app wireframe.',false],
  ["Don't build an app yet. Add a focus button.",false],
  ['根据原型生成应用',true],
  ['把画板上的原型图做成可运行的番茄时钟应用',true],
  ['不要生成示例数据，根据原型构建待办应用。',true],
  ['请读取中间画板上的原型，根据布局、按钮和连接关系生成可交互的应用，并在中间工作区预览。',true],
  ['将这份原型实现成可运行的番茄钟',true],
  ['请构建并部署下面的 GitHub 项目',true],
  ['Read the current prototype and build an interactive app from its layout.',true]
])('routes an active-board instruction to app generation only when explicit: %s', (prompt,build) => {
  expect(requestsFactoryAppFromPrototype(prompt)).toBe(build)
})

it.each([
  ['请先在原型画板上生成一个可编辑的文档比对原型，暂不生成应用。',true],
  ['生成一个番茄时钟应用的线框原型',true],
  ['根据当前原型生成完整的文档比对应用。',false],
  ['生成一个应用，并参考之前的原型。',false],
])('opens a native board directly only for a prototype request: %s', (prompt,prototype) => {
  expect(requestsFactoryPrototype(prompt)).toBe(prototype)
})

it('routes the demo from the native prototype board to an app build', () => {
  expect(requestsFactoryPrototype(compareDemoTurns[0]!.prompt)).toBe(true)
  expect(requestsFactoryAppFromPrototype(compareDemoTurns[1]!.prompt)).toBe(true)
})
