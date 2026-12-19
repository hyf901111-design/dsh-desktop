import { expect, it } from 'vitest'
import { repairVoiceLabel } from '../src/main/quick-command/voice-labels'
import { confirmedTranscript, VoiceIntent } from '../src/main/quick-command/voice-intent'
import { clientCommands } from '../src/shared/command-navigation'

it('repairs single-character UI homophones on final readings only',()=>{
  for(const [asr,target] of [
    ['切到电子表各','切到电子表格'],['把左侧拦收起来','把左侧栏收起来'],
    ['帮我去智识库看看','帮我去知识库看看'],['展开底部面版','展开底部面板'],
    ['打开演示文搞','打开演示文稿'],['进浏揽器','进浏览器']
  ]) {
    const intent = new VoiceIntent()
    expect(intent.preview(asr!)).toBe(asr)
    expect(repairVoiceLabel(asr!),asr).toBe(target)
    expect(intent.accept(asr!,Date.now(),undefined,true,undefined,true)).toBe(target)
    expect(confirmedTranscript(target!,asr!,true)).toBe(target)
  }
})

it('keeps titles, search terms, typed commands, other apps and non-navigation actions literal',()=>{
  for(const asr of ['输入面版','点开编号三','切到面包','帮我新建空白笔迹','搜索会话演示文搞',
    '打开标题为电子表各的笔记','切到智识库然后点击发送','不要调出智识库','帮我选择第一个看版','打开智识库，算了']) {
    expect(repairVoiceLabel(asr),asr).toBe(asr)
  }
  expect(clientCommands('切到电子表各',true)).toBeUndefined()
  expect(new VoiceIntent().accept('打开演示文搞',Date.now(),undefined,true,undefined,false)).toBe('打开演示文搞')
})

it('separates the purpose of a request from a second instruction and respects inline pane ownership',()=>{
  const targets=(s:string)=>clientCommands(s,true)?.map(step=>step.target)
  for(const purpose of ['我核对下本月数据','我记两笔','我写点备注','方便我整理资料']) {
    for(const pause of ['', '，']) expect(targets('先给我建张空白工作表'+pause+purpose)).toEqual([{kind:'blank',app:'spreadsheet'}])
  }
  for (const separator of ['','，']) {
    expect(targets('把右侧栏展开'+separator+'切换到文件')).toEqual([{kind:'panel',panel:'right',open:true},{kind:'tab',tab:'files'}])
    expect(targets('上面' + separator + '收好')).toBeUndefined()
  }
  expect(targets('把底部面板收起右边那一栏拉出来')).toEqual([{kind:'panel',panel:'bottom',open:false},{kind:'panel',panel:'right',open:true}])
  for (const bad of ['我想请别人帮我打开插件','今天我得帮我妈打开表格','我想过一会再帮我去笔记',
    '给我建个空白工作簿，我要你再打开它','帮我调出表格，我要改成英文','打开笔记，我还没决定','把右侧栏展开切换到未知页面']) {
    expect(targets(bad),bad).toBeUndefined()
  }
})
