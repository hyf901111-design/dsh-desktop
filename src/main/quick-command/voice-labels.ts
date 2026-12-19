import { pinyin } from 'pinyin-pro'
import { clientCommands } from '../../shared/command-navigation'

// A finite UI vocabulary, independent of the speaker's verbs. Never read
// project titles, contact names or user content into a phonetic dictionary.
const labels = [
  '工作主页','工作首页','主界面','研究看板','演示文稿','电子表格','图像工厂','知识库','资料库',
  '笔记','演示','表格','研究','聊天','浏览器','定时任务','插件','设置','探索','主题壁纸','应用程序',
  '管理用量','管理我的应用','最近项目','文件资料','经验记忆','右侧屏','底部面板','侧边栏','面板',
  '底下','左边栏','右边栏','左侧栏','右侧栏','底栏','工作区','页签','看板','幻灯片',
  '额度','用量','五小时','文件','技能','插件中心','壁纸'
]
const excluded = /[a-z0-9「」“”《》"'？?]|不|别|取消|错了|算了|没|如果|假如|说|让他|是否|怎么|搜索?|查找|名为|叫(?!出)做?|标题|输入|编辑|填入|复制|粘贴|打字|修改|提交|发送|支付|确认|删除|转账|安装|新建|新开|创建|空白|第|编号|密码|验证码/iu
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

// Agreement may select an existing final, never invent an action or extract
// a command from a question, a title or a quoted piece of speech.
const unsafeAgreement = /[吗嘛呢么问点]|能否|选择|选中|按下|键入|口令|助记词|私钥|密钥|证件|银行卡|授权|付款|购买|清空|转发|分享|下载|上传|保存|导入|导出|生成|发布|外部|桌面|网址|网站|链接|退出登录|告诉|别人|刚才|等等|等一下|改口|还是|或者|要是|比如|禁止|要求|建议|已经|的时候/u
const implicitCreation = /新(?:工作|会话|对话)|(?<!打)开(?:一个|个)?(?:对话|工作|会话)$/u
function comparisonText(text: string) {
  if (text.length > 72 || !/^[\p{Script=Han} ，,、。.!！；;]+$/u.test(text)) return
  const words = text.replace(/[，,、 ](?:嗯+|呃+|啊+)(?=[，,、 ])/gu,'').replace(/[ ，,、。.!！；;]/gu,'')
  if (excluded.test(words) || unsafeAgreement.test(words) || implicitCreation.test(words)) return
  // Only isolated or edge fillers can be dropped. Preserve every verb, object, direction
  // and conjunction, including the order of the clauses.
  return words.replace(/^[嗯呃哦噢]+/u,'').replace(/[吧呀啊啦呗哈哦噢]+$/u,'')
}

export function agreeOnNavigation(local: string, cloud: string): string | undefined {
  const a = comparisonText(local), b = comparisonText(cloud)
  if (!a || !b || a.length !== b.length) return
  const first = clientCommands(local,true), second = clientCommands(cloud,true)
  const plan = second ?? first
  if (!plan?.length || !plan.every(({target}) => typeof target === 'string'
    ? !target.startsWith('odyssey-')
    : ['panel','order','explore','tab','knowledge','settings','plugin','recent-projects'].includes(target.kind))) return
  if (first && second && JSON.stringify(first.map(s => s.target)) !== JSON.stringify(second.map(s => s.target))) return
  if (a !== b) {
    // Two adjacent homophones must be confined to a long, canonical
    // UI label present in one complete reading. Never fill in a missing
    // verb or step, or use an approximate phonetic match.
    const mismatch = Array.from(a).flatMap((ch,i) => ch === b[i] ? [] : [i])
    if (mismatch.length !== 1) {
      if (mismatch.length!==2 || mismatch[1]!==mismatch[0]!+1) return
      const exact = second ? b : a
      if (!labels.some(label => label.length >= 4 && exact.includes(label) &&
          exact.indexOf(label) <= mismatch[0]! && exact.indexOf(label)+label.length > mismatch[1]!)) return
    }
    const left = syllables(a), right = syllables(b)
    if (left.length !== a.length || right.length !== b.length || left.some((p,i) => p !== right[i])) return
  }
  return second ? cloud : local
}
