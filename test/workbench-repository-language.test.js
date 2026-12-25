import {expect,it} from 'vitest'
import {coversPushComparison} from '../packages/dsh-research-task-runtime/workbench-measurement-intent.js'

// Request recognition only. Identifying a real repository and validating
// its timestamps require matching same-turn GitHub API results.
const subject='GitHub 上的 k2-fsa/sherpa-onnx、whisper.cpp 和 SenseVoice'
const request='帮我做一个研究工作台，比较'+subject+'，最后推送离今天几天？各自的星标数，能点开原始仓库。'

it('recognizes last-push, elapsed time, stars and repository links',()=>{
 expect(coversPushComparison(request)).toBe(true)
 expect(coversPushComparison('对比 '+subject+'。最近一次 push 是什么时候，Stars 多少，点进去能回 GitHub。')).toBe(true)
 expect(coversPushComparison('我想选开源工具，做一张每天能看的研究页。'+subject+'，最后一次推送距今多久？')).toBe(true)
})

it('keeps unknown operations, other sources and separate deliverables open',()=>{
 for(const extra of ['按天分布','想知道近 7 天提交数','看最近三个月增量','最近版本发布时间',
  '给出许可证','还需共同贡献者','附 README','做对比表','看看其他仓库','每小时更新',
  '也查 npm 下载量','分析文档质量','列出 PR','不需要星标','不要使用 GitHub','删掉第二项']){
  expect(coversPushComparison(request+extra),extra).toBe(false)
 }
 expect(coversPushComparison('比较'+subject+'的 Stars 和最后上线时间')).toBe(false)
})
