import { sameBinding, type WorkBinding } from './workspace-intent'
import type { InterfaceCommand } from './interface-native'
import { sameLabel } from './interface-sounds'

type Target = { field: 'canvas.title'; id: string; revision: string } | { field: 'library.query'; revision: string } | { field:'list.query'; revision:string; arrived?:true }
const expired = '候选已失效，请重新指定对象和内容'

// A spoken command may have one transcript and one visible spelling,
// or two corroborated readings. Keep both choices in this session, not in
// a model prompt, a global navigation list, or persistent command history.
export class LiteralQuestion extends Error {
  private readonly deadline = Date.now() + 25_000
  constructor(
    private readonly binding: WorkBinding,
    private readonly target: Target,
    private readonly alternatives: readonly [string, string] | string,
    private readonly words: readonly [string, string],
  ) {
    super(
      (target.field === 'list.query' && target.arrived ? '已打开目标页，筛选和搜索未修改。' : '') +
      (target.field === 'list.query' && !sameLabel(words[0],words[1])
        ? '列表里有相近的关键词'
        : (target.field === 'canvas.title' ? '标题' : '关键词') + '有两种听法') +
        '。1「' +
        words[0] +
        '」 2「' +
        words[1] +
        '」。请说“用第一个”或“用第二个”' +
        (target.field === 'list.query' && target.arrived ? '' : '，暂未修改'),
    )
  }
  applies(binding: WorkBinding | undefined) {
    return Date.now() < this.deadline && sameBinding(this.binding, binding)
  }
  // A follow-up can refer to a result that does not exist yet. Keep the
  // original deadline and both alternatives, but never queue that follow-up.
  depends(raw: string) {
    const text = raw.replace(/[\s，,。！？!?]/gu, '')
    if (text.length > 180 || /算了|不选|取消|撤回|重新(?:查|搜|筛)|不用选|不选了|别改|按原来/u.test(text)) return false
    if(this.target.field==='list.query'&&/(?:这些?|那[个些]|当前|刚才|上次).{0,9}(?:结果|词|搜索|查找)|(?:保留|沿用|保持).{0,15}(?:词|搜索|查询)/u.test(text))return true
    if (this.target.field !== 'canvas.title')
      return /(?:只?剩(?:下|余|了|几|多少|的)|余下|筛(?:选)?(?:出|完|过|好|后)|(?:查|搜)(?:找|索)?(?:出|完|到|好|后)|过滤(?:出|完|后)|这(?:批|些|组)结果|在这(?:个)?基础上)/u.test(
        text,
      )
    return /(?:改|换|调|重命名)(?:过|完|好|了)(?:名(?:字)?|标题)?(?:的|那|这|后|之后)|(?:刚才|刚刚)(?:你|我们?)?(?:改|换)(?:名|标题)/u.test(
      text,
    )
  }
  static index(raw: string) {
    if (raw.length > 48) return
    const words = raw.replace(/[\s，,。！!]/gu, '')
    const m =
      /^(?:嗯|哦|好|那|就|请|帮我|给我|标题|名字|关键词){0,4}(?:选用?|使用|用|采用|要|按)第([12一二两])(?:个|项|种)(?:候选|说法|写法|标题|名字|关键词)?(?:就好|就行|好了)?[吧哈啊哦呀]?$/u.exec(
        words,
      )
    return !m ? undefined : /[一1]/u.test(m[1]!) ? 0 : 1
  }
  bind(request: InterfaceCommand): InterfaceCommand {
    const index = LiteralQuestion.index(request.text)
    if (
      index === undefined ||
      request.readOnly ||
      !this.applies(request.binding) ||
      (request.local !== undefined && LiteralQuestion.index(request.local) !== index)
    )
      throw Error(expired)
    if (this.target.field !== 'canvas.title') {
      // Never turn a word extracted from a filename into a command. Replay
      // the speaker's original request, with the choice carried as data.
      return {
        ...request,
        ...(typeof this.alternatives==='string'
          ? {text:this.alternatives,local:undefined,voiceFinal:true as const}
          : {text:this.alternatives[0],local:this.alternatives[1]}),
        confirmed: { ...this.target, term: this.words[index],...(this.target.field==='list.query' && index===1 && {heard:this.words[0]}) },
      }
    }
    if (typeof this.alternatives==='string') throw Error(expired)
    const text = this.alternatives[index]
    return { ...request, text, local: request.local === undefined ? undefined : text, confirmed: this.target }
  }
  static literals(one: string, two: string) {
    return one !== two && one.length >= 2 && one.length <= 32 && sameLabel(one, two)
  }
}
export type LiteralTarget = Extract<Target,{field:'canvas.title'}> | (Extract<Target,{field:'library.query'|'list.query'}> & {term:string;heard?:string})
