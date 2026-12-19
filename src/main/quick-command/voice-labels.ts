import { pinyin } from 'pinyin-pro'
import { clientCommands } from '../../shared/command-navigation'

// A finite UI vocabulary, independent of the speaker's verbs. Never read
// project titles, contact names or user content into a phonetic dictionary.
const labels = [
  '工作主页','工作首页','主界面','研究看板','演示文稿','电子表格','图像工厂','知识库','资料库',
  '笔记','演示','表格','研究','聊天','浏览器','定时任务','插件','设置','探索','主题壁纸','应用程序',
  '管理用量','管理我的应用','最近项目','文件资料','经验记忆','右侧屏','底部面板','侧边栏','面板',
  '底下','左边栏','右边栏','左侧栏','右侧栏','底栏','工作区','页签','看板','幻灯片'
]
const excluded = /[a-z0-9「」“”《》"'？?]|不|别|取消|错了|算了|没|如果|假如|说|让他|是否|怎么|搜索?|查找|名为|叫做?|标题|输入|编辑|填入|复制|粘贴|打字|修改|提交|发送|支付|确认|删除|转账|安装|新建|新开|创建|空白|第|编号|密码|验证码/iu
const syllables = (s:string) => pinyin(s,{toneType:'none',type:'array',nonZh:'consecutive'})
let vocabulary: Map<string,string[]> | undefined

// Final readings only. One different character in a UI label with an
// identical pronunciation is recoverable if the entire result compiles
// as unambiguous, reversible client navigation.
export function repairVoiceLabel(text:string) {
  if (text.length < 3 || text.length > 72 || excluded.test(text) || clientCommands(text,true)) return text
  if (!vocabulary) {
    vocabulary = new Map()
    for (const label of labels) {
      const key = syllables(label).join(' ')
      vocabulary.set(key,[...(vocabulary.get(key) ?? []),label])
    }
  }
  let fixed:string | undefined
  const tokens = syllables(text)
  if (tokens.length !== text.length) return text
  for (let i=0; i<tokens.length-1; i++) {
    for (let end=i+2; end<=Math.min(i+6,tokens.length); end++) {
      const candidates = vocabulary.get(tokens.slice(i,end).join(' '))
      if (candidates?.length !== 1) continue
      const label = candidates[0]!
      if (Array.from(label).filter((ch,k)=>ch!==text[i+k]).length !== 1) continue
      const candidate = text.slice(0,i)+label+text.slice(end)
      if (candidate === fixed) continue
      const plan = clientCommands(candidate,true)
      if (!plan?.length || !plan.every(({target}) => typeof target === 'string' ||
          ['panel','order','explore','tab','knowledge','settings','plugin','recent-projects'].includes(target.kind))) continue
      if (fixed) return text
      fixed = candidate
    }
  }
  return fixed ?? text
}
