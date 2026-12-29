import { interfaceFields } from '../../shared/command-interface'
import { fixedNavigationPhrase, publicPageName } from '../../shared/spoken-navigation'
import { literalFilter } from './interface-form'
import { controlIntent } from './interface-activation'

// A correction is one complete request for two different labels on the
// same fixed selector. Never execute a substring following a negation.
const sections = { scheduled: 'status', integrations: 'category', knowledge: 'library' } as const
const labels = new Map<string, { page: string; value: string }>()
const publicNames = new Map<string, string>()
for (const [page, field] of Object.entries(sections)) {
  for (const [id, value] of Object.entries(interfaceFields[field])) {
    labels.set(value.toLowerCase(), { page, value })
    publicNames.set(field + '.' + id, value.toLowerCase())
  }
}

// Speech can emit overlapping fragments in an intermediate hypothesis
// (e.g. 中心中 or 标标签). Ignore only repeats of these public nouns.
// Neither final, a verb, a stop syllable nor a hosted result uses this.
const echoes = new Map<string, string>()
for (const noun of ['中心', '工厂', '图像', '表格', '文稿', '笔记', '插件', '技能', '应用', '知识', '看板',
  '任务', '资料', '记忆', '首页', '开启', '完成', '面板', '边栏', '侧栏', '标签', '选项', '分类', '按钮', '页签',
  '组件', '类型', '状态', '全部', '全局', '左侧', '右侧', '侧边']) {
  const [first, last] = noun
  for (const repeat of [noun + noun, noun + first, noun + last, first + noun])
    echoes.set(repeat, noun)
}
const splitName = new Map<string,string>()
for (const noun of ['左侧栏', '右侧栏', '左边栏', '右边栏', '侧边栏', '左侧边栏', '右侧边栏',
  '知识库', '定时任务', '插件中心', '图像工厂', '研究看板', '工作首页', '演示文稿', '经验记忆', '文件资料']) {
  // 左边 and 右边 are already valid addresses on their own.
  if (noun.length===4 && !noun.endsWith('边栏')) splitName.set(noun.charAt(0)+noun.charAt(2),noun)
  for (let n = 1; n <= noun.length; n++) {
    echoes.set(noun + noun.slice(0,n),noun)
    echoes.set(noun + noun.slice(-n),noun)
  }
}
const overlap = new RegExp([...echoes.keys()].sort((a,b)=>b.length-a.length).join('|'), 'gu')
export function devicePreview(text: string) {
  if (text.length > 96) return text
  // “左边” + “边栏” contains two different 边. Collapsing either
  // one retracts the preceding preview and disagrees with a literal
  // final. A single 边 in another reading remains a different phrase.
  return text.replace(overlap, (key, offset: number) =>
    key === '边边栏' && /[左右] *$/u.test(text.slice(0,offset)) ? key : echoes.get(key)!)
    .replace(/(?:文件(?=文件资料)|经验(?=经验记忆))/gu,'')
    .replace(/((?:点击|点按|选择|选中|点|选|切换?到)(?:一下|下)? *m *c *p) +m(?: *c)?$/iu,'$1')
    // The provisional Latin token can repeat just as a tab role
    // arrives. Keep every following syllable and require word spacing.
    .replace(/((?:点击|点按|选择|选中|点|选)(?:一下|下)? *m *c *p) +m *c *p(?= *(?:[这那]个?|(?:[这那]个)?(?:标(?:签页?)?|分类?|页签?|选(?:项卡?)?))$)/iu,'$1')
    .replace(/说错错了/gu,'说错了')
    .replace(/((?:不要|别)(?:点|选)[\p{Script=Han}a-zA-Z]{2,5}我要)我$/u,'$1')
}

// One repeated syllable inside a closed control word can overlap a
// preview, in either direction. Keep the *whole* suffix. Only a later
// clean preview and three complete readings may release this constraint.
// 选中中 belongs to overlappingRevision below. An ambiguous 已 must
// never count as a restored public target.
const repeatedControl = new Map<string, string>()
for (const word of ['帮我','替我','给我','带我','点击','点按','选择','切换','切去',
  '切到','打开','调出','进入','前往','显示','展开','折叠','收起','那个','这个','一下']) {
  repeatedControl.set(word.charAt(0) + word, word)
  repeatedControl.set(word + word.charAt(1), word)
  repeatedControl.set(word + word, word)
}
const repeatPattern = new RegExp([...repeatedControl.keys()].sort((a,b)=>b.length-a.length).join('|'),'u')
function withoutRepeat(prefix: string) {
  return prefix.replace(repeatPattern, part => repeatedControl.get(part)!)
}
// A device revision *before* the page name is sometimes local to
// the object marker. Keep the whole corrected prefix as a constraint.
// An already named page may not change, disappear or gain a suffix.
const pageIntro = '^(?:嘿|喂|哎|嗯)?(?:你|请你?|帮我|给我|替我|麻烦你?|现在|立刻|马上|赶紧|快点?){0,4}'
const pageRole = new RegExp(pageIntro+'(?:把|将)(?:当前)?页签$', 'u')
const pageObject = new RegExp(pageIntro+'去吧(?:'+publicPageName+')?$', 'u')
const pageLead = new RegExp(pageIntro+'把$', 'u')
export function revisedPageLead(previous:string,next:string,pending:boolean){
  if(previous.length>32||next.length>64)return false
  if(pageRole.test(previous))return next.startsWith(previous.slice(0,-1)+'面')
  if(pending)return false
  if(pageObject.test(previous))return next===previous.replace('去吧','去把')
  return pageLead.test(previous)&&next===previous.slice(0,-1)+'去把'
}

export function controlOverlap(previous: string, next: string) {
  if (!previous || previous.length > 64 || next.length > 64) return
  // Keep an already observed state in full even when the last syllable
  // disappears. A new target cannot replace it, and only a fresh preview
  // can discharge the hold. Never infer 暂停 from a clipped 停.
  if (previous.slice(0,-1) === next && /已(?:完成|开启)$/u.test(previous))
    return {prefix:previous,restored:false}
  // An overlapping 一 can occur after the verb in a second clause.
  // Drop just that echoed syllable, never an ordinal or a following noun.
  if (previous === next + '一' && /(?:点击|点按|选择|点|选)一下$/u.test(next))
    return {prefix:next,restored:true}
  if (/[不别勿？?]|取消|等一下|先停|算了|口误|说[错反]/u.test(previous)) return
  // Apple can show the first syllable of two words (文资) before
  // restoring 文件资料. Constrain the whole name, never insert a
  // syllable into an actionable reading. A second rollback vetoes it.
  const name=splitName.get(previous.slice(-2))
  if(name){
    const full=previous.slice(0,-2)+name
    if(next===full.slice(0,-1))return {prefix:full,restored:false}
    if(next.startsWith(full))return {prefix:next,restored:true}
  }
  // One incomplete overlap at the very end of a control word. Only
  // a later clean preview can release it. Never remove 停, a different
  // role or an objection.
  const edge = /(切到|换到|切换|点按|点击|选择|打开|调出|进入|显示|收起|展开|折叠|暂停)(.)$/u.exec(previous)
  if (edge && edge[1]![0] === edge[2] && next.startsWith(previous.slice(0,-1)))
    return {prefix:next,restored:true}
  // When a complete field or a long tab name retracts, do not turn
  // its short form into evidence. Keep all syllables as a constraint
  // until a later device preview and both other readers catch up.
  if (previous.startsWith(next) && (
    (/任务(?:状态|类型)$/u.test(previous) && previous.length - next.length <= 4) ||
    (/(?:标签页?|分类|类别)(?:改成|改为|换成|换到|切到)(?:经验记忆|文件资料)$/u.test(previous) &&
      previous.length - next.length <= 2)
  )) return {prefix:previous,restored:false}
  const old = withoutRepeat(previous)
  const fresh = withoutRepeat(next)
  if (old !== previous && fresh === next && next.startsWith(old)) return { prefix: next, restored: true }
  if (fresh !== next && old === previous && fresh.startsWith(previous)) return { prefix: fresh, restored: false }
}

// The device may issue 点一下 → 点一 → 点一下一 or echo the start
// of a verb before revealing a target. Only hold an anchored request
// prefix, never shorten existing evidence or modify a final.
const lead = '^(?:请你?|麻烦你?|劳驾|帮我|给我|替我|再|先|然后|接着|接下来|现在|顺手){0,4}'
const assignStart = new RegExp(lead + '把$', 'u')
const assignEcho = new RegExp(lead + '把(?:任务)?(状态|类型)(?:切换?|改|调|设)([成到为])\\2(\\p{Script=Han}{0,3})$', 'u')
const assignLead = new RegExp(lead + '把(?:任务)?(?:状态|类型)', 'u')
// Keep every part of a partly heard value, even an ambiguous 已. A
// further overlap may only extend the constraint on this same selector.
export function overlappingFilter(previous: string, partial: string) {
  if (!previous || !partial.startsWith(previous)) return
  if (assignStart.test(previous) && partial === previous + '把') return previous
  const hit = assignEcho.exec(partial)
  if (!hit) return
  const menu = hit[1] === '状态' ? interfaceFields.status : interfaceFields.type
  const tail = hit[3]!
  if (!Object.values(menu).some(name => name.startsWith(tail))) return
  const stem = partial.slice(0, -1-tail.length) + tail
  if (stem.startsWith(previous)) return stem
}
const tap = new RegExp(lead + '(?:点击|点按|选择|选中|点|选)一下$', 'u')
const pane = new RegExp(lead + '(?:展开|显示|打开|隐藏|折叠|收起)一下$', 'u')
const echoStart = new RegExp(lead + '(?:切换到(切换?)|打开(打开)|帮我(帮)|给我(给)|替我(替))$', 'u')
// 标签 and 标签页 can both be a role before the verb or target.
// Preserve the entire role stem. Never cut a page suffix from an
// already actionable name, e.g. 已完成标签页.
const tabRole = new RegExp(lead + '(?:来|赶紧|快)?(?:把|将|在)标签$', 'u')
export function overlappingRequest(previous: string, partial: string) {
  if (!previous) return
  if (previous.endsWith('标签页') && previous.startsWith(partial) &&
      previous.length - partial.length >= 1 && previous.length - partial.length <= 2 &&
      tabRole.test(previous.slice(0,-1))) return previous.slice(0,-1)
  if (previous === partial + '下' && (tap.test(previous) || pane.test(previous))) return previous
  if (partial.endsWith('下一')) {
    const stem = partial.slice(0,-1)
    if (stem.startsWith(previous) && (tap.test(stem) || pane.test(stem))) return stem
  }
  const repeat = echoStart.exec(partial)?.slice(1).find(Boolean)
  if (!repeat) return
  const stem = partial.slice(0,-repeat.length)
  if (stem.startsWith(previous)) return stem
}
export function restoredRequest(stem: string, partial: string) {
  if (!partial.startsWith(stem)) return false
  if (tabRole.test(stem)) {
    const option = controlIntent(partial)
    if (!option || !('names' in option) || option.area !== 'center' || option.names.length !== 1) return false
    const label = publicNames.get(option.names[0]!)
    return !!label && partial.slice(stem.length).toLowerCase().includes(label)
  }
  if (assignStart.test(stem) || assignLead.test(stem)) {
    const restored = literalFilter(partial)
    return restored?.field === 'status' || restored?.field === 'type'
  }
  if (tap.test(stem)) {
    const option = partial.slice(stem.length).toLowerCase()
    return [...labels.keys()].some(name=>option.startsWith(name))
  }
  if (stem.endsWith('我')) return !!literalFilter(partial)
  if (stem.endsWith('打开')) return !!fixedNavigationPhrase(partial)
  return fixedNavigationPhrase(partial)?.kind === (pane.test(stem) ? 'pane' : 'page')
}

const activeChoice = new RegExp(lead + '(?:然后|接着)?(?:点[击按]?|选[择中]?)(?:一下|下)?(经验记忆|文件资料|已暂停)$','u')
// Keep the full place suffix. A new destination or demonstrative is
// a contradiction, even when the suffix alone was previously dropped.
export function droppedPublicSuffix(previous: string, partial: string) {
  if (previous === partial + '一页' && /[这那]$/u.test(partial))
    return fixedNavigationPhrase(previous)?.kind === 'page'
  // A device may briefly retract the second half of a four-character
  // name. The caller retains the entire previous string as a constraint
  // until an actual preview restores it, even if both finals agree.
  if (previous.slice(0,-2) === partial) {
    const place = fixedNavigationPhrase(previous)
    if (place?.kind === 'page' && place.phrase === '打开' + previous.slice(-4)) return true
  }
  if (previous.startsWith(partial) && previous.length > partial.length && activeChoice.test(previous))
    return previous.length - partial.length <= (previous.endsWith('已暂停') ? 1 : 2)
  if (previous.slice(0,-1) !== partial) return false
  if (/[这那]$/u.test(previous)) return [...labels.keys()].some(name=>partial.toLowerCase().endsWith(name))
  return /(?:侧边?栏|边栏|知识库|任务|中心|首页|面板|看板|文稿|标签页?|选项卡?|按钮|分类|页签|类型|状态|MCP)$/u.test(previous)
}

const option = '([\\p{Script=Han}a-z]{2,5}?)(?:的?(?:这个|那个)?(?:标签页?|选项卡?|按钮|分类|页签))?'
const action = '(?:点击|点|选择|选中|选)(?:一下|下)?'
const selectionPreview = new RegExp('^((?:先)?(?:不要|别)' + action + option + ')请请?选择', 'u')
const revisedPreview = new RegExp('^((?:先)?(?:不要|别)' + action + option + '了改选)选([\\p{Script=Han}a-z]{1,3})$', 'u')
const repeatedModifier = new RegExp('^(' + action + option +
  '(?:不对|说错了|口误)(?:请|改|改为|改成)?(?:点击|点按|点|选择|选中|选)一下)一(?:下(.*))?$', 'u')
const replacement = new RegExp('^(?:先)?(?:不要|别)' + action + option + '了改' + action + option + '(?:现在就切|马上切)?$', 'u')
const preferencePreview = new RegExp('^(不是' + option + '我想?要)是$', 'u')
const preference = /^不是([\p{Script=Han}a-z]{2,5})我想?要的是([\p{Script=Han}a-z]{2,5}?)(?:这个|那个)?(标签页?|选项卡?|分类|页签)$/u

// A field name binds both options. Parsing the entire utterance here
// keeps an unrelated negation, reported speech or a third action out.
// The complete words (including any courtesy tail) still have to match
// across the native hold and both independent local recognizers.
const role = '(任务状态|状态|分类|类别|标签页?|页签|选项卡)'
const noun = '(' + [...labels.keys()].join('|') + ')'
const selectVerb = '(?:' + action + '|切换?[到至成]|换[到成])'
const tabSuffix = '(?:的?(?:(?:这个|那个)?(?:标签页?|选项卡?|按钮|分类|页签)|[这那]一?栏))?'
// A speaker can retract a complete switch after naming its original tab.
// Only a second explicit action on the same selector can replace it.
const corrected = selectVerb + noun + tabSuffix +
  '(?:[哦啊诶哎])?(?:不对|口误|我?(?:(?:刚才|刚刚|刚)(?:那个|这个)?)?说[错反]了)(?:请|改|改为|改成|还是)?'
const selfCorrection = new RegExp('^先?' + corrected + selectVerb + noun + tabSuffix + '$', 'u')
// A complete self-correction can outlast a rollback in the fast path.
// Keep a bounded trace only for a public selector. Never use it to
// authorize an ordinary tap, decide a name or supply the objection.
const twoActions = new RegExp(lead + corrected + selectVerb + noun + tabSuffix + '$','u')
export type RevisionHold = {kind:'objection'|'role'; at:string; expected:string}

// An unfinished 不 can introduce a veto or the literal objection 不对.
// Hold only a complete two-action request on a single public selector.
// A role homophone can delay review, never substitute for a spoken role.
export function holdRevision(witness:string, guard?:string): RevisionHold | undefined {
  if (witness.length>64) return
  const raw=revisionWords(witness)
  const role=!guard && raw.endsWith('正义') && !/[。.!！]$/u.test(witness)
  if (!role && (!guard || !guard.endsWith('不') || !raw.startsWith(guard+'对'))) return
  const expected=role?raw.slice(0,-2)+'这一栏':raw
  const m=twoActions.exec(expected)
  if (!m?.[1] || !m[2] || !sameSelector('页签',m[1],m[2]) || !choiceRevision(expected)) return
  return role ? {kind:'role',at:raw,expected} : {kind:'objection',at:guard!,expected}
}

const publicOptions = [...labels.keys()]
const namedObjection = new RegExp('^' + noun + '(?:标签页?|页签|[这那]一?栏)?(?:先)?(?:别|不要)','u')
const initialTap = /^(?:请|麻|劳|帮|替|给|先|再|现|点|选|切|换|不|别)/u
const repeatableRole = ['这一栏','那一栏','一下','标签页','选项卡','这个','那个','我说','刚才','刚刚']

function overlappingWords(prefix: string, final: string, parts: string[]) {
  if (final.startsWith(prefix)) return prefix
  // A window can start over in the middle of a noun. The duplicate
  // must immediately repeat the complete or partial public fragment.
  // Never discard another label, a verb or any syllable of a negation.
  for (const part of parts) {
    const start = final.indexOf(part)
    if (start < 0) continue
    for (let i = 0; i < part.length; i++) {
      const offset = start + i
      for (let len = 1; len <= part.length - i; len++) {
        const at = offset + len
        if (prefix.length <= at || !prefix.startsWith(final.slice(0,at))) continue
        const duplicate = part.slice(i,i+len)
        const extra = prefix.slice(at,at+len)
        if (duplicate !== extra && !(prefix.length < at+len && duplicate.startsWith(extra))) continue
        const restored = prefix.slice(0,at) + prefix.slice(at+extra.length)
        if (final.startsWith(restored)) return restored
      }
    }
  }
}

export class RevisionTrace {
  private readings?: Record<'local'|'remote',string[]> = {local:[],remote:[]}

  observe(side:'local'|'remote',raw:string) {
    if (!this.readings) return
    const seen = this.readings[side]
    const part = raw.length<=76 ? revisionWords(raw) : ''
    if (part === seen.at(-1)) return
    const address=side==='local' && part.startsWith('秦选') && seen.some(v=>v.startsWith('请选'))
    const named=publicOptions.some(name=>name.startsWith(part)||part.startsWith(name))
    const remainder=named?part.replace(namedObjection,''):part.replace(/^先?(?:别|不要)/u,'')
    if (!part || seen.length>=56 || (!initialTap.test(part) && !address && !named) || !/^[\p{Script=Han}a-z1]{1,64}$/u.test(part) ||
        /别|不要|不用|暂停一下|停下|算了|取消|等[一等]|撤回|撤销|先停|算啦|改回|等等|稍后|刚才说|听说|不是/u.test(remainder)) {
      this.readings = undefined
      return
    }
    seen.push(part)
  }

  // A normal pause supplies no special native review witness. Do not
  // promote a late ASR change. Require the whole correction in the last
  // preview, and keep every earlier constraint, including any trailing veto.
  complete(final:string) {
    if (!this.readings) return false
    const {local,remote}=this.readings
    if (remote.length || !local.length || local.at(-1)!==final) return false
    return local.every((part,i)=>final.startsWith(part)&&(!i||part.startsWith(local[i-1]!))) ||
      this.agrees(final)
  }

  agrees(final:string, hold?:RevisionHold) {
    if (!this.readings) return false
    const {local,remote} = this.readings
    if(!hold&&namedObjection.test(final))return namedEvidence(final,local,remote)
    if(!hold&&/^先?(?:别|不要)/u.test(final))return declinedEvidence(final,local,remote)
    const m = twoActions.exec(final)
    if (!m || !m[1] || !m[2] || !sameSelector('页签',m[1],m[2]) ||
        local.at(-1)!==final || !remote.length || !/(?:标签页?|选项卡?|按钮|页签|[这那]一?栏)$/u.test(final)) return false
    const before = final.slice(0,final.indexOf(m[1])+m[1].length)
    if (!remote.at(-1)!.startsWith(before) ||
        !remote.every((r,i)=>final.startsWith(r)&&(!i||r.startsWith(remote[i-1]!)))) return false
    if (hold) {
      if (final!==hold.expected) return false
      const at=local.indexOf(hold.at)
      if (at<0) return false
      if (hold.kind==='objection') {
        if (!local.slice(at+1).every(v=>v.startsWith(hold.at+'对')) ||
            !local.slice(at+1).some(v=>v!==final && final.startsWith(v))) return false
      } else if (at!==local.length-2 || local[at-1]!==final.slice(0,-3)) return false
    }
    const parts = [m[1],m[2],...repeatableRole]
    let progress = 0, overlap = false
    for (const [i,raw] of local.entries()) {
      if (progress===final.length) return false
      let part = hold?.kind==='role' && raw===hold.at ? final.slice(0,-3) : raw
      // Temporary address or role syllables are relevant only while
      // those very words are unfinished. Require the literal selector
      // on the other channel and a literal restoration on this one.
      if (part.startsWith('秦选') && final.startsWith('请选') && progress>=2 && progress<before.length &&
          part.length<=before.length+1) part='请'+part.slice(1)
      if (part===before+'正' || part===before+'正义') {
        if (progress<before.length || progress>before.length+2 ||
            !final.startsWith(before+'这一栏') || !remote.at(-1)!.startsWith(before+'这一') ||
            !local.slice(i+1).some(v=>v.startsWith(before+'这一栏')&&v!==final)) return false
        part=before+(part.endsWith('义')?'这一':'这')
      }
      const normalized = overlappingWords(part,final,parts)
      if (!normalized) return false
      if (normalized.length<progress &&
          (progress>=before.length || progress-normalized.length!==1)) return false
      if (normalized!==raw) overlap=true
      progress = Math.max(progress, normalized.length)
    }
    return overlap || !!hold
  }
}

const correctionLead = new RegExp(lead + corrected + '(?:点击|点按|点|选择|选中|选)(?:一下?)?$', 'u')
const negativeTap = new RegExp('^(?:先)?(?:别|不要)' + action + noun + tabSuffix + '(?:请|改|改为|改成)?[点选]$', 'u')
const change = '(?:直接|现在|请)?(?:改选|改成|换成|切换?到|选择|选中|选|点击|点)'
const finish = '(?:现在就(?:切|换|做|搞定)|马上切|就行|就好|吧)?'
// A speaker can repeat the desired option after withdrawing the first.
// Both mentions must designate exactly the same replacement. Require an
// actual second instruction, never choose the last of three alternatives.
const reaffirmed = new RegExp('^先?' + selectVerb + noun + tabSuffix +
  '(?:不对|我?说[错反]了|口误)我说的是' + noun + '(?:还是|现在|就)?' +
  selectVerb + noun + tabSuffix + finish + '$','u')
// A change of the displayed task status is a filter, never a bulk
// edit of the listed tasks. Retain both names and the entire second
// verb. The controller also checks the original page and live tabs.
const statusSwap = new RegExp('^先?(?:不要|别)' + action + noun +
  '(?:标签页?|页签)?[啦了]?(?:直接|现在)?(?:改成|换成|改选)' + noun + '(?:标签页?|页签)?(?:嘛|' + finish + ')$','u')
// No verb in the first clause. Require a demonstrative, a complete
// public option and a second, explicit switch back on the same page.
const switchBack = new RegExp('^不要(?:这个|那个)' + noun +
  '了(?:麻烦你?|帮我|给我|请你?|替我)?(?:切换?回|换回)' + noun + finish + '$','u')
// The negative clause can start with the name. A pause or 了 does
// not authorize a click. Require another literal selection in full.
const tabRoleName = '(?:标签页?|页签|[这那]一?栏)?'
const namedRejection = new RegExp('^' + noun + tabRoleName + '(?:先)?(?:别|不要)(?:点|选)' +
  '(?:了(?:直接|现在|请)?|了?(?:给我|帮我|替我|麻烦你?|请你?))' + selectVerb + noun + tabRoleName + finish + '$','u')
// A rejected tap and a directed replacement must both name controls.
// A task state is eligible only as an explicit filter on the list.
const directedSwitch = new RegExp('^先?(?:别|不要)' + action + noun + tabRoleName +
  '(?:了还是(?:选[择中]?|点[击按]?)|了?(?:直接|现在|帮我|给我|请你?)?(?:马上|立刻|就)?(?:切换?[回到至]|换[到回]))' +
  noun + tabRoleName + '(?:去|吧|就行|就好)?$','u')
// The field must describe the shared selector of both labels.
const declinedField = '^先?(?:别|不要)' + action + noun + tabRoleName +
  '了?(?:现在|直接|还是)?(?:立刻|马上|就)?'
const directedFilter = new RegExp(declinedField + '(?:把|将)?' + role +
  '(?:筛选)?(?:改为|改成|切换?到|换成|调到|选中?)' + noun + finish + '$','u')
const directedField = new RegExp(declinedField + '(?:改|切换?|换)' + role +
  '(?:筛选)?(?:为|到)' + noun + finish + '$','u')
const statusPreference = new RegExp('^(?:任务)?状态筛选(?:里|中)?我?(?:不要|不选)' + noun +
  '我(?:要|想)(?:查看|看|选)' + noun + '的?' + finish + '$','u')
const rejectedOption = new RegExp('^' + noun + '(?:这个|那个)?不(?:点|选)了' +
  '(?:直接|还是|现在)?(?:把|将)?' + role + '(?:筛选)?(?:设为|改成|改为|换成|切换?到|选中?|选择)' +
  noun + finish + '$','u')
const reviseField = new RegExp('^(?:把|将)?' + role + '(?:先|帮我|给我|替我)?(?:我刚(?:才|刚)?说(?:的是)?|选了?|选择|选中|改成|换成|调到|切换?到)' +
  noun + '(?:哎|啊|嗯|诶|等等|等会儿?)?(?:我?说[错反]了|不对|口误)(?:(?:应该|还是)?' +
  change + '|我要的是)' + noun + finish + '$','u')
const replaceField = new RegExp('^' + noun + '(?:这个|那个)?不要了' + role + change + noun + finish + '$','u')
const correctedField = new RegExp('^' + noun + '(?:这个|那个)?(?:说错了|口误)' +
  '(?:现在)?(?:立刻|马上|就)?(?:把|将)?' + role + change + noun + finish + '$','u')
const preferField = new RegExp('^不要' + noun + noun + '(?:这个|那个)?' + role + '才对$','u')
// “别弄这个了” on its own is a stop. A self-contained replacement
// needs a switch verb, a second public label and an explicit selector.
const switchField = new RegExp('^(?:先)?(?:别|不要)(?:弄|' + action + ')' + noun +
  '了(?:现在|还是|直接)?(?:马上|立刻|就)?(?:切换?[回到去]|换[回到去成]|改[为成])' +
  noun + '(?:这个|那个)?' + role + finish + '$', 'u')
const selectInstead = new RegExp('^先?(?:别|不要?)弄' + noun +
  '了?(?:现在|还是|直接)?(?:马上|立刻|就)?' + action + noun + '(?:这个|那个)?' + role + finish + '$', 'u')
// A refusal may name the control last or repeat the subject instead of
// the selection verb. Keep the two public names in their original order.
// A vague "leave it" alone, a third choice and any extra task remain stops.
const namedSwitch = new RegExp('^' + noun + '(?:这个|那个)?我?不要了' +
  '(?:现在|直接|还是)?(?:马上|立刻|就)?(?:切换?[到至]|换到|改选)' + noun + finish + '$','u')
const namedPreference = new RegExp('^我?不' + selectVerb + noun +
  '(?:我)?(?:想)?要的是' + noun + finish + '$','u')
const addressedSwitch = new RegExp('^你?(?:先)?(?:别|不要)(?:管|用|整)' + noun +
  '了?(?:现在|直接|还是)?(?:立刻|马上|就)?' + selectVerb + noun + '(?:这个|那个)?' + role +
  '(?:去|就好|就行|吧)?$','u')
function sameSelector(field: string, from: string, to: string) {
  const before = labels.get(from), after = labels.get(to)
  if (!before || !after || before === after || before.page !== after.page) return
  if (field.endsWith('状态') && after.page !== 'scheduled') return
  if ((field === '分类' || field === '类别') && after.page !== 'integrations') return
  return after
}
// A spoken replacement can carry the field before the objection and
// a direction after a pause. Consume both clauses in full. No label
// similarity, omitted second verb, suffix-only match or page change.
const scopePrefix='(?:'+role+'(?:里|上|中)?)?'
const declinedStart=new RegExp('^'+scopePrefix+'(?:先)?(?:别|不要|我?不(?:想)?)'+selectVerb+noun+tabSuffix+
  '了?(?:我(?:临时)?改主意了)?','u')
const mistakenStart=new RegExp('^'+scopePrefix+'(?:先)?'+selectVerb+noun+tabSuffix+
  '(?:诶|呃|哎|哦|嗯)?我?(?:说[错反]了|口误了?)','u')
const directedEnd=new RegExp('^(?:现在|马上|立即|立刻|直接|还是)?(?:请你?|给我|替我|帮我)?'+
  '(?:'+selectVerb+'|切换?回|改选|改成)'+noun+
  '(?:(?:[这那](?:一?个|一)?)?(分类|类别|标签页?|页签|选项卡|栏)|[这那]个)?(?:才对|就好|就行|吧|呗)?$','u')
export function directedReselection(words:string){
  if(words.length>64||!/(?:别|不|说[错反]了|口误)/u.test(words))return
  const start=declinedStart.exec(words)??mistakenStart.exec(words)
  if(!start)return
  const next=directedEnd.exec(words.slice(start[0].length))
  if(!next)return
  const [,roleName,from]=start
  const [,to,kind]=next
  const after=sameSelector(roleName??'页签',from!,to!)
  if(!after||kind&&!sameSelector(kind,from!,to!))return
  // The old option can also carry a trailing field name in tabSuffix.
  if(start[0].includes('分类')&&after.page!=='integrations')return
  if(to==='全部'&&!roleName?.endsWith('状态')&&!kind)return
  return {before:from!,after}
}

// This is an ordinary two-channel reading, not a local revision hold.
// Both the name explicitly refused and the new imperative are required.
// A role must describe the selector, not the name of a page to open.
const refusal = new RegExp('^(?:我)?不' + selectVerb + noun + tabSuffix +
  '[,，]?(?:我要你|请你?|帮我|给我|替我|请帮我)?(?:立即|马上|立刻|现在|直接|改为)?' +
  selectVerb + noun + '((?:[这那](?:一|个)?)?类|分类|类别|标签页?|选项卡|页签|[这那]一栏)?(?:吧|就好|就行)?$', 'u')
// An explicit cancellation is a veto on single-name matching, including
// when the speaker never finishes the replacement. Only a second verb on
// the same public selector can go through the two-channel review below.
const cancelLabel = '^(?:请你?|帮我|麻烦你?)?先?取消(?:选择|选中)?' + noun
// Preserve a request to clear the filter itself.
const withdrawnChoice = new RegExp(cancelLabel + '(?!的?(?:筛选|过滤)(?:条件)?[!！]?$)','iu')
export function cancelsChoice(compact:string){
  return withdrawnChoice.test(compact)
}
const reselect = new RegExp(cancelLabel + tabSuffix +
  '(?:现在|直接|还是|请你?|帮我)?(?:改选|' + selectVerb + ')' + noun +
  '((?:[这那]个)?(?:分类|类别|标签页?|页签|选项卡))?' + finish + '$','u')

// A bare name may be abandoned before the first selection verb.
// Require a complete retraction and a directed request for a different
// visible option. Do not treat a second name alone as consent to switch.
const correctedName = new RegExp('^' + noun + tabSuffix +
  '(?:哎|诶|爱|啊|嗯)?(?:我)?(?:说[错反岔差]了|口误了?)' +
  '(?:我(?:是)?(?:想|要)让你|我让你|请你?|麻烦你?|帮我|请帮我|现在|还是|直接)' +
  selectVerb + noun + '((?:[这那]个)?(?:分类|类别|标签页?|页签|选项卡))?' + finish + '$','u')

// A choice can be withdrawn before the user names a replacement.
// Keep both labels, the field and the full objection for the second read.
// A vague dismissal/no longer wanting a file is not a library switch.
const changeLibrary = new RegExp('^(?:先)?(?:别|不要)管(?:[这那](?:些|个))?' + noun +
  '了?(?:现在|直接|还是)?(?:立刻|马上|就)?(?:调出|切换?到|切换?回|换到)' + noun + finish + '$','u')
const negativeField = new RegExp('^' + role + '(?:先)?(?:别|不要)' + action + noun +
  '(?:了)?(?:我)?(?:要|想)' + action + '的是' + noun + finish + '$','u')
const actionLast = new RegExp('^(?:先)?(?:别|不要)' + action + noun + '了' +
  noun + '(?:[这那]个)?' + role + '(?:请你?|帮我|给我|替我)?(?:切换?过去|选上|点开|选中)' + finish + '$','u')

function declinedPair(body:string){
  const field=directedFilter.exec(body)??directedField.exec(body)
  if(field){
    const after=sameSelector(field[2]!,field[1]!,field[3]!)
    if(after)return {before:field[1]!,next:field[3]!,after}
    return
  }
  const status=statusSwap.exec(body),library=changeLibrary.exec(body)
  const m=status??library??actionLast.exec(body)??directedSwitch.exec(body)
  if(!m)return
  const after=sameSelector(status?'状态':m[3]??'页签',m[1]!,m[2]!)
  if(!after||library&&after.page!=='knowledge')return
  return {before:m[1]!,next:m[2]!,after}
}

// A partial can lose a previously heard 给我/帮我, then repeat part
// of the next public label. Accept a single omission span only after
// the entire objection and address have been heard. The original tap,
// switch verb and both labels must survive every preview. Neither the
// final nor the independent read is normalized here.
function namedEvidence(final:string,local:string[],remote:string[]){
  const names=namedRejection.exec(final)
  const call=/(?:给我|帮我|替我|麻烦你?|请你?)/u.exec(final)
  if(!names||!call||!sameSelector('页签',names[1]!,names[2]!)||
     local.at(-1)!==final||!remote.every((v,i)=>final.startsWith(v)&&(!i||v.startsWith(remote[i-1]!))))return false
  const intro=final.slice(0,call.index), full=intro+call[0]
  let seen=false,missing=false,restored=false,progress=0
  for(const raw of local){
    let part=raw
    if(raw.startsWith(full)){
      seen=true
      if(missing)restored=true
    }else if(seen){
      if(restored||!raw.startsWith(intro)||raw.length===intro.length)return false
      missing=true
      part=full+raw.slice(intro.length)
    }
    const normalized=overlappingWords(part,final,[names[2]!])
    if(!normalized||normalized.length<progress||progress===final.length)return false
    progress=normalized.length
  }
  return restored
}

// A duplicate edge can only retain a fully spoken label. All changes
// outside these two literal names or the linked change verb are vetoes.
// Independent remote prefixes, if any, must remain exact. No text here
// is used as a command or submitted in place of a final transcript.
function declinedEvidence(final:string,local:string[],remote:string[]){
  const choice=declinedPair(final)
  if(!choice||local.at(-1)!==final||!remote.every((part,i)=>
      final.startsWith(part)&&(!i||part.startsWith(remote[i-1]!))))return false
  const names=[choice.before,choice.next]
  let progress=0,restored=false
  for(const raw of local){
    const part=overlappingWords(raw,final,[...names,'改成','改选','换成'])
    if(!part)return false
    if(part.length<progress){
      // Within a single unique four-syllable public label, allow
      // restarted windows only before leaving that exact name.
      if(!names.some(name=>name.length===4&&progress===final.indexOf(name)+4&&part.length>progress-4))return false
      restored=true
    }
    if(part!==raw)restored=true
    progress=Math.max(progress,part.length)
  }
  return restored
}

// Accept a repeated public status fragment at the native pause only
// with an intact second recognizer and a later clean local preview.
export function echoedStatus(witness:string,peer:string){
  const words=revisionWords(witness)
  if(!statusSwap.test(peer)||!words.startsWith(peer)||!choiceRevision(peer))return false
  const name=statusSwap.exec(peer)![2]!
  const edge=words.slice(peer.length)
  return peer.endsWith(name)&&!!edge&&edge.length<name.length&&name.startsWith(edge)
}

export function replacementSelection(raw:string){
  if(raw.length>64||/[\r\n?？]/u.test(raw))return
  const text=raw.toLowerCase().replace(/ /gu,'').replace(/[。!！]$/u,'')
  const words=text.replace(/[，,]/gu,'').replace(/说。(?=[错反岔差]了)/u,'说')
  const pair=directedReselection(words)
  if(pair)return {page:pair.after.page,words:revisionWords(words),
    before:'点击'+labels.get(pair.before)!.value+'标签',after:'点击'+pair.after.value+'标签'}
  const parts=refusal.exec(text)??correctedName.exec(words)??reselect.exec(words)
  if(!parts)return
  const [,from,to,role='']=parts
  const chosen=sameSelector(role.includes('类')?'分类':'页签',from!,to!)
  if(!chosen||(!role&&to==='全部')||text.includes('分类')&&chosen.page!=='integrations')return
  return {page:chosen.page,words:revisionWords(words),
    before:'点击'+labels.get(from!)!.value+'标签',after:'点击'+chosen.value+'标签'}
}

function fieldRevision(input: string) {
  const body = input.replace(/^(?:嘿)?(?:助手|搭档)/u,'')
  // A statement of preference can be withdrawn. A replacement still
  // needs a directed selection on the same public selector.
  const wish=/^我(?:想|要)看(应用|插件|技能|mcp|经验记忆|文件资料)(?:哎|啊|诶)?我?(?:说[错反]了|口误)(?:请你?|帮我|给我|替我|麻烦你?)(?:点[击按]?|选[择中]?)(应用|插件|技能|mcp|经验记忆|文件资料)(?:吧|就行|就好)?$/u.exec(body)
  if(wish)return sameSelector('页签',wish[1]!,wish[2]!)
  const switched = selfCorrection.exec(input)
  if (switched) return sameSelector(input.includes('分类') ? '分类' : '页签', switched[1]!, switched[2]!)
  const again = reaffirmed.exec(body)
  if (again && again[2] === again[3])
    return sameSelector(body.includes('分类') ? '分类' : '页签', again[1]!, again[2]!)
  const pair=declinedPair(body)
  if(pair)return pair.after
  const filter = statusPreference.exec(body)
  if (filter) return sameSelector('状态',filter[1]!,filter[2]!)
  const declined = namedRejection.exec(body) ?? namedSwitch.exec(body) ?? namedPreference.exec(body) ?? switchBack.exec(body)
  if (declined) return sameSelector('页签',declined[1]!,declined[2]!)
  const rejected = rejectedOption.exec(body)
  if (rejected) return sameSelector(rejected[2]!,rejected[1]!,rejected[3]!)
  const redo = reviseField.exec(body) ?? negativeField.exec(body)
  if (redo) return sameSelector(redo[1]!,redo[2]!,redo[3]!)
  const swap = replaceField.exec(body) ?? correctedField.exec(body)
  if (swap) return sameSelector(swap[2]!,swap[1]!,swap[3]!)
  const prefer = preferField.exec(body)
  if (prefer) return sameSelector(prefer[3]!,prefer[1]!,prefer[2]!)
  const replacement = switchField.exec(body) ?? selectInstead.exec(body) ?? addressedSwitch.exec(body)
  if (replacement) return sameSelector(replacement[3]!, replacement[1]!, replacement[2]!)
}

// A single device can expand 请选 to 请选择 and back while it hears
// the new label. This key is only for monotonic interim evidence, never
// for the native veto, remote prefix or either completed transcript.
export function revisionPrefix(text: string) {
  if (text.length > 64) return text
  // Keep the objection itself, including an incomplete 不. Only the
  // momentary tail of a public tab noun can repeat before a correction.
  text = text.replace(/([这那]一栏)一栏(?=不|口误|我?说[错反])/u,'$1')
  const determiner = text.replace(/(这个|那个)\1(?=标签页?$|页签$|选项卡?$|分类$|按钮$)/u,'$1')
  if (determiner !== text && choiceRevision(determiner)) return determiner
  // An unfinished 我要的 may temporarily read 我要是. Never rewrite
  // a named replacement or a completed sentence containing 要是.
  const short = preferencePreview.exec(text)
  if (short && labels.has(short[2]!.toLowerCase())) return short[1] + '的是'
  // Only the modifier after an explicit correction can overlap. Keep
  // the entire following fragment, including any objection or new label.
  const modifier = repeatedModifier.exec(text)
  if (modifier && labels.has(modifier[2]!.toLowerCase()))
    return modifier[1]! + (modifier[3] ?? '')
  // A transient doubled 选 must lead into a *different* public name on
  // this selector. The veto and both finals still require the literal verb.
  const echo = revisedPreview.exec(text)
  if (echo) {
    const old = labels.get(echo[2]!.toLowerCase())
    if (old && [...labels].some(([name, next]) =>
      old !== next && old.page === next.page && name.startsWith(echo[3]!)))
      return echo[1]! + echo[3]!
  }
  if (!text.includes('请选择')) return text
  const hit = selectionPreview.exec(text)
  return hit && labels.has(hit[2]!.toLowerCase()) ? hit[1] + '请选' + text.slice(hit[0].length) : text
}

const alternatives = [
  action + option + '(?:不对|说错了|口误)(?:请|改|改为|改成)?' + action,
  '(?:先)?(?:不要|别)' + action + option + '(?:请|改|改为|改成)?' + action,
  '(?:先)?(?:不要|别)' + action + option + '我要' + action + '的是',
  '不是' + option + '(?:请|麻烦你?|帮我)?' + action,
].map((prefix) => new RegExp('^' + prefix + option + '$', 'u'))

export function revisionWords(text: string) {
  return text.toLowerCase().replace(/[ ，,]/gu, '').replace(/[。.!！]$/u, '')
}

// Resolve visible controls only after the entire request was parsed.
// A visibility check may veto a revision, never supply a missing name.
export function priorRevisionTarget(words: string, request: string) {
  const targets = [...labels].filter(([name])=>words.includes(name)).map(([,v])=>'点击'+v.value+'标签')
  return targets.length===2 && targets.includes(request) ? targets.find(v=>v!==request) : undefined
}

export function choiceRevision(text: string) {
  if (text.length > 64 || !/别|不|说[错反]了|口误/u.test(text)) return
  const words = revisionWords(text)
  const body = words.replace(/^(?:现在|麻烦你?|劳驾|给我|请你?|帮我|替我|先(?=点|选)){0,3}/u, '')
  const field = fieldRevision(body)??directedReselection(body)?.after
  if (field) return { words, page: field.page, request: '点击' + field.value + '标签' }
  const revised = replacement.exec(body)
  if (revised) {
    const old = labels.get(revised[1]!)
    const next = labels.get(revised[2]!)
    if (old && next && old !== next && old.page === next.page &&
        (!body.includes('分类') || next.page === 'integrations'))
      return { words, page: next.page, request: '点击' + next.value + '标签' }
    return
  }
  const wanted = preference.exec(body)
  if (wanted) {
    const old = labels.get(wanted[1]!)
    const next = labels.get(wanted[2]!)
    if (old && next && old !== next && old.page === next.page &&
        (wanted[3] !== '分类' || next.page === 'integrations'))
      return { words, page: next.page, request: '点击' + next.value + '标签' }
    return
  }
  for (const pattern of alternatives) {
    const match = pattern.exec(body)
    if (!match) continue
    const old = labels.get(match[1]!)
    const next = labels.get(match[2]!)
    if (old && next && next.page === old.page && old !== next &&
        (!body.includes('分类') || next.page === 'integrations'))
      return { words, page: next.page, request: '点击' + next.value + '标签' }
  }
}

// A recognizer can retract the verb across a status boundary. Retain
// the longest constraint, even if the next window has only the noun.
// This is not a transcription. A subsequent literal preview must still
// restore the verb and both labels before either final can be used.
export function rollingStatus(part: string, held?: string) {
  if (part.length > 64) return
  const first = /^悬疑([开完暂]?)$/u.exec(part)
  if (first) {
    if (held && !/^选已[开完暂]?$/u.test(held)) return
    return held && !first[1] ? held : '选已' + first[1]
  }
  if (!held) return
  if (held.startsWith('选已')) {
    const bare = /^(已(?:暂停|开启|完成))\1?(不(?:对[点选]?)?)?$/u.exec(part)
    if (bare) return '选' + bare[1] + (bare[2] ?? '')
  } else if (/悬疑已[开完暂]$/u.test(part) && /选已(?:暂停|开启|完成)$/u.test(held) &&
             part.replace('悬疑已','选已') === held.slice(0,-1)) {
    return held
  }
}

// In a device preview 选已 can momentarily become 悬疑 and then be
// repeated literally. Only hold this transition between different status
// labels. Never swallow a bare 暂停, a complete objection or a final.
const mergedStatus = new RegExp('^((?:先)?(?:别|不要)' + action + option + ')悬疑(?:(选已)(.{0,6})|(.?))$', 'u')
export function mergedStatusPrefix(part: string) {
  if (part.length > 64 || !part.includes('悬疑')) return
  const match = mergedStatus.exec(part)
  if (!match) return
  const old = labels.get(match[2]!)
  if (old?.page !== 'scheduled') return
  const fragment = '已' + (match[3] ? match[4] : match[5])
  for (const next of Object.values(interfaceFields.status)) {
    if (next === old.value || !next.startsWith('已')) continue
    if (['标签页','选项卡','页签','按钮'].some(suffix => (next + suffix).startsWith(fragment)))
      return match[1] + '选' + fragment
  }
}

// The preview may repeat a first syllable just as it starts a long
// public name. This supplies a constraint only. A later preview must
// restore that entire label before the two finals can be checked.
const selecting = new RegExp(lead + '选中$', 'u')
const choiceStart = new RegExp(lead + selectVerb + '$', 'u')
const restartedSelection = new RegExp('(' + lead + ')(点[击按]点|选[择中]选)(.{1,4})$', 'u')
const clippedSwitch = new RegExp('(' + lead + corrected + '(?:切换?|换))(.{1,4})$', 'u')
const namedCorrection = new RegExp(lead + corrected + selectVerb + noun + '$', 'u')

// Only an explicit self-correction can hold the last syllable of an
// already complete replacement. Keep the whole label as a constraint.
export function heldReplacement(previous: string, next: string) {
  return previous.length <= 64 && previous.length === next.length + 1 && previous.startsWith(next) &&
    namedCorrection.test(previous) && !!choiceRevision(previous)
}

// Adjacent recognition windows can restart the tap verb, or show a
// replacement just before the switch particle catches up. Never fill a
// word in. The next preview must already contain the identical public
// name fragment, and only a complete correction may use this recovery.
export function restoredSelection(previous: string, next: string) {
  if (previous.length > 64 || next.length > 64) return false
  // A provisional 接 can resolve to 切到 before the first option.
  // Keep the exact courtesy prefix. Neither preview may name a target.
  // The caller requires a complete, explicitly corrected preview and
  // two matching finals, and disables the fast path for ordinary taps.
  if (/^(?:帮我|替我|给我|请你?|麻烦你?)接$/u.test(previous))
    return next === previous.slice(0,-1) + '切到'
  const restart = restartedSelection.exec(previous)
  const match = restart ?? clippedSwitch.exec(previous)
  if (!match) return false
  const fragment = match.at(-1)!
  const names = [...labels.keys()].filter(name => name.startsWith(fragment.toLowerCase()))
  if (names.length !== 1) return false
  const leadIn = match[1]!
  if (restart) return next.startsWith(leadIn + restart[2]!.charAt(0) + fragment)
  const particle = next[leadIn.length]
  return !!particle && /[到至成]/u.test(particle) &&
    next.startsWith(leadIn + particle + fragment) && !!choiceRevision(leadIn + particle + names[0])
}
const namedSelector = new RegExp(lead + selectVerb + noun + '的?$', 'iu')
const beforeCorrection = new RegExp(lead + selectVerb + noun + tabSuffix + '$','iu')

// Preserve a retraction when overlapping speech windows repeat the
// preceding role but temporarily hide 刚才/刚刚. Only the literal return
// of that same phrase can discharge this constraint.
export function heldRetraction(previous: string, next: string) {
  const prior = /^(.+[这那]一栏)我?刚(?:才|刚)$/u.exec(previous)
  if (!prior || !beforeCorrection.test(prior[1]!)) return
  const repeated = prior[1] + '一栏'
  const fragment = next.slice(repeated.length)
  if (next.startsWith(repeated) && /^[那这]个?$/u.test(fragment)) return previous + fragment
}

// A negated target can be clipped before a second tap or follow an
// echoed verb. Do not assign a replacement here. Keep the entire negative
// clause, the public name and the already observed replacement prefix.
// The caller disables ordinary commands and insists on a later unedited
// preview plus identical full readings of the correction.
function rejectedTapOverlap(previous: string, next: string) {
  if (previous.startsWith('不是')) {
    const short = /^不是(\p{Script=Han})(请|帮我|麻烦你?)(点[击]?|选[择中]?)$/u.exec(previous)
    if (!short) return
    const labelsEnding = [...labels.keys()].filter(name => name.length === 2 && name.endsWith(short[1]!))
    if (labelsEnding.length !== 1) return
    const full = '不是' + labelsEnding[0] + short[2] + short[3]
    if (next === full) return { prefix: next, restored: true }
    return
  }
  const echo = /^((?:先)?(?:别|不要))([选点])\2([\p{Script=Han}a-z]{2,4}?)(请?[选点])([\p{Script=Han}a-z]{0,4})$/iu.exec(next)
  if (!echo) return
  const [,neg,verb,old,second,tail] = echo
  const stem = neg! + verb! + old! + second!
  if (!previous.startsWith(stem) || !(stem + tail).startsWith(previous)) return
  if (labels.has(old!.toLowerCase()) && [...labels.keys()].some(name =>
      name.startsWith(tail!.toLowerCase()) && choiceRevision(stem + name))) {
    return { prefix: stem + tail, restored: false }
  }
}

// At the *second* selection the tap can change length as a noun arrives
// (点已 → 点击已, or 点击 → 点 → 点文件). Retain the longer verb and
// the entire noun prefix. This does not infer the target from 已, or
// change the text of either final. Require a subsequent full correction
// on this selector before considering an independent acoustic reading.
const correctedTap = new RegExp('(' + lead + corrected + ')(点[击按]?|选[择中]?)([\\p{Script=Han}a-z]{0,4})$', 'iu')
export function correctedTapOverlap(previous: string, next: string) {
  if (previous.length > 64 || next.length > 64) return
  if (/^(?:不是|先?(?:不要|别))/u.test(previous)) return rejectedTapOverlap(previous, next)
  if (!/[错反]了|口误|不对/u.test(previous)) return
  const match = correctedTap.exec(previous)
  if (!match) return
  const stem = match[1]!, verb = match.at(-2)!, tail = match.at(-1)!
  const current = correctedTap.exec(next)
  if (!current || current[1] !== stem) return
  const action = current.at(-2)!, fragment = current.at(-1)!
  if (action.length === verb.length || action[0] !== verb[0] || !fragment.startsWith(tail)) return
  const longer = verb.length > 1 ? verb : action
  const prefix = stem + longer
  if (![...labels.keys()].some(label =>
    label.startsWith(fragment.toLowerCase()) && choiceRevision(prefix + label))) return
  return { prefix: prefix + fragment, restored: action === longer }
}
// A sliding preview can echo the end of the switch or the beginning
// of the retraction. Hold the whole original selector and every word
// of the objection. Only a subsequent clean prefix may release it.
function repeatedObjection(part:string) {
  const tail = /(?:我?说说[错反]了?|我?说[错反]了?|刚(?:才|刚)?)$/u.exec(part)
  if (!tail) return
  const prefix = part.slice(0,tail.index)
  const start = /^刚/u.test(tail[0]) ? prefix.replace(/([这那]一栏)一栏$/u,'$1') :
    prefix.replace(/(切换?到|换到)到/u,'$1')
  const objection = tail[0].replace('说说','说')
  if ((prefix !== start || tail[0] !== objection) && beforeCorrection.test(start))
    return start + objection
}
// A four-character option can straddle a repeated clause boundary
// (…的是…是…). Hold it only if every heard syllable belongs to a
// single replacement on the rejected selector. Never fill in a final.
function repeatedPreference(part: string) {
  const overlap = /^((?:先)?(?:别|不要)(?:点|选|点击|选择)\p{Script=Han}{2,4}我要(?:点|选|点击|选择)的是)(?:(\p{Script=Han}{4})是|的是)(\p{Script=Han}{2,3})$/u.exec(part)
  if (!overlap) return
  const names = [...labels.keys()].filter(n => n.length === 4 && n.startsWith(overlap[3]!))
  if (names.length !== 1 || (overlap[2] && overlap[2] !== names[0])) return
  return choiceRevision(overlap[1]! + names[0]!)?.words
}
// Streaming recognition can overlap two adjacent windows in the middle
// of an objection, a tap, or the new label. Retain the whole objection
// and every label. This is only a constraint until a clean preview
// restores it. Never repair the native review, a final or a remote word.
export function correctionOverlap(part: string) {
  if (part.length > 64) return
  const objection = repeatedObjection(part)
  if (objection) return objection
  if (!/说[错反]了|口误|不对/u.test(part)) return
  const head = part.replace(/说(错了|反了)\1(?=点|选)/u, '说$1')
    .replace(/(点击|点按|点|选择|选中|选)一下\1一$/u, '$1一下')
  if (head !== part && correctionLead.test(head)) return head
  const doubled = /([\p{Script=Han}a-z]{2,4})\1的?$/iu.exec(part)
  if (!doubled || !labels.has(doubled[1]!.toLowerCase())) return
  const restored = part.slice(0, doubled.index) + doubled[1]!
  if (choiceRevision(restored)) return restored
}
// An echoed edge must belong to the exact role just heard. A title
// or an unrelated trailing word cannot supply that evidence.
function repeatedColumn(part: string) {
  const edge = /([这那]一栏)([这那一栏]{1,3})$/u.exec(part)
  if (!edge || !edge[1]!.includes(edge[2]!)) return
  const key = part.slice(0,-edge[2]!.length)
  const stem = part.slice(0,edge.index).replace(/^来吧?/u,'')
  if (namedSelector.test(stem) || choiceRevision(key)) return key
}
export function overlappingRevision(part: string, previous: string) {
  // A tap just heard after a correction can appear again with the
  // first sound of the new tab. Keep the complete, unique replacement
  // as a constraint until a later clean preview restores it verbatim.
  // In a negated choice, 选选文 can alternate with 选文. Require
  // the same earlier verb and retain any new syllables already heard.
  const echo = part.length<=64 && /([点选])\1([\p{Script=Han}a-z]{1,4})$/iu.exec(part)
  if (echo) {
    const stem = part.slice(0,echo.index+1)
    const fragment = echo[2]!.toLowerCase()
    if (fragment !== '已' && ((previous===stem && correctionLead.test(stem)) ||
        (previous.startsWith(stem) && negativeTap.test(stem.toLowerCase())))) {
      const matches = [...labels].filter(([name]) =>
        name.startsWith(fragment) && choiceRevision(stem + name))
      if (matches.length === 1) {
        const target = stem + matches[0]![1].value
        if (target.startsWith(previous)) return target
      }
    }
  }
  // Speech can briefly drop 不 from an already observed 不对切到.
  // Never discard the objection. Retain the original switch and only
  // the unique possible replacement on the same selector. A later
  // preview must restore every word before either final can be used.
  if (/不对(?:切换?到|换到)$/u.test(previous) && !part.startsWith(previous)) {
    const offset = previous.lastIndexOf('不对')
    const short = previous.slice(0,offset) + previous.slice(offset+1)
    if (part.startsWith(short)) {
      const tail = part.slice(short.length)
      const candidates = [...labels.keys()].filter(name =>
        name.startsWith(tail) && choiceRevision(previous+name))
      if (candidates.length === 1) return previous + candidates[0]
    }
  }
  // If the very first syllable rolls back to a complete selection
  // verb, keep the only possible long label as a constraint. This is
  // never a transcript. A later preview must restore the whole name.
  if (previous.length === part.length + 1 && previous.startsWith(part) && choiceStart.test(part)) {
    const names = [...labels.keys()].filter(name => name.startsWith(previous.at(-1)!))
    if (names.length === 1 && names[0]!.length === 4) return part + names[0]
  }
  // Adjacent windows can expose the first and second character
  // separately (点已 → 点开). Retain both. Only a unique complete
  // status, subsequently observed in a clean preview, can release it.
  if (previous.endsWith('已') && previous.length === part.length &&
      previous.slice(0,-1) === part.slice(0,-1) && choiceStart.test(part.slice(0,-1))) {
    const names = Object.values(interfaceFields.status).filter(name => name.startsWith('已' + part.at(-1)))
    if (names.length === 1) return part.slice(0,-1) + names[0]
  }
  // A repeated fragment can end at any edge of a public role. Do not
  // trim an actual second role or anything following the repeated edge.
  const edge = repeatedColumn(part)
  if (edge) return edge
  if (/说说[错反]$/u.test(part)) {
    const restored = part.slice(0,-2) + part.slice(-1)
    if (correctionLead.test(restored+'了点')) return restored
  }
  const verb = /一下(一下?)(\p{Script=Han}{0,4})$/u.exec(part)
  if (verb && !verb[2]?.startsWith('下')) {
    const stem = part.slice(0,verb.index + 2)
    if (correctionLead.test(stem)) {
      const fragment = verb[2]!
      if (!fragment) return stem
      const names = [...labels.keys()].filter(label => label.startsWith(fragment) && choiceRevision(stem+label))
      if (names.length === 1) return stem+names[0]
    }
  }
  // While the second action is still arriving, 一下 may roll back to 一.
  // Retain the whole verb as a constraint. Only a later preview can
  // restore it, and only the two full readings supply a new target.
  if (previous === part + '下' && previous.endsWith('一下') && /不对|说错了|口误/u.test(previous) &&
      [...labels.keys()].some(label => choiceRevision(previous + label))) return previous
  if (/^(?:先)?(?:别|不要)[点选]$/u.test(previous) && previous.slice(0,-1) === part) return previous
  if (/^(?:帮我|给我|替我|请你?)先$/u.test(previous) && /^[点选]$/u.test(part.slice(-1)) &&
      previous.slice(0,-1) === part.slice(0,-1)) return previous + part.slice(-1)
  const preference = repeatedPreference(part)
  if (preference) return preference
  // An intermediate 选中中文 can roll back even after 选中文件资料.
  // Hold a unique public name, never resolve a shared prefix such as 已.
  const echoed = /^(.{0,48}选中)中(\p{Script=Han}{1,4})$/u.exec(part)
  if (echoed) {
    const names = [...labels.keys()].filter(label => label.startsWith(echoed[2]!))
    if (names.length !== 1) return
    const restored = echoed[1]! + names[0]!
    if (selecting.test(echoed[1]!.replace(/^(?:好[的了]?|嗯)/u,'')) || choiceRevision(restored)) return restored
  }
  // A trailing 暂 after the *rejected* 已暂停 option can be a
  // restart. Hold only that unfinished syllable. An actual 暂停,
  // 停 or 暂时 must remain in the prefix and veto any later removal.
  if (/^(?:先)?(?:别|不要)(?:点[击按]?|选[择中]?)(?:一下)?已暂停暂$/u.test(part)) return part.slice(0,-1)
  if (part.length > 64 || !/(\p{Script=Han})\1.{1,3}$/u.test(part)) return
  const correction = /别|不|说[错反]了|口误/u.test(part)
  let held: string | undefined
  for (const label of labels.keys()) {
    if (label.length < 3) continue
    for (let n = label.length; n >= 2; n--) {
      if (!part.endsWith(label[0]! + label.slice(0, n))) continue
      const head = part.slice(0, -n - 1)
      const expected = head + label
      // The *first* name can also restart (文文件…). Only a four-
      // character public noun has two unambiguous leading syllables.
      // Do not infer a status from 已, or remove a spoken stop.
      if (correction ? !choiceRevision(expected) : label.length !== 4 || !choiceStart.test(head)) continue
      if (held && held !== expected) return
      held = expected
    }
  }
  return held
}

// 已 is shared by several status buttons. Preserve every possible
// continuation of an explicit, local correction. No candidate here is
// an instruction, even when the current list has only one matching tab.
export function pendingStatusRevision(text: string) {
  if (text.length > 64 || !text.endsWith('已') || /[\r\n?？]/u.test(text)) return
  const prefix = revisionWords(text)
  const allowed: string[] = []
  for (const status of Object.values(interfaceFields.status)) {
    if (!status.startsWith('已')) continue
    const next = choiceRevision(prefix + status.slice(1))
    if (next?.page === 'scheduled' && next.request === '点击'+status+'标签') allowed.push(next.words)
  }
  if (allowed.length > 1) return {prefix, allowed}
}

// A native veto can precede the last syllable, or the last word of a
// four-character name. Only hold a unique continuation in memory. It is
// never submitted as a transcript or used in place of a complete preview.
export function pendingRevision(text: string) {
  if (text.length > 64 || !/别|不|说[错反]了|口误/u.test(text) || /[。.!！?？\r\n]$/u.test(text)) return
  const prefix = revisionWords(text)
  // As with a clipped role, the native pause is provisional. Neither
  // a final alone nor a change of label can discharge this constraint.
  const held = repeatedColumn(prefix)
  if (held) return choiceRevision(held)?.words
  const repeated = repeatedPreference(prefix)
  if (repeated) return repeated
  let expected: string | undefined
  for (const label of labels.keys()) {
    for (let missing=1;missing<=(label.length>=4?2:1);missing++) {
      if (!prefix.endsWith(label.slice(0,-missing))) continue
      const next = choiceRevision(prefix + label.slice(-missing))
      if (!next || !next.words.endsWith(label)) continue
      if (expected && expected !== next.words) return
      expected = next.words
    }
  }
  // The title may be complete but a trailing control name or courtesy
  // word can still lack its final syllable. As for a clipped label, a
  // later preview must actually supply it before either final is used.
  for (const ending of ['标签','页签','分类','选项','按钮','一栏','才对','搞定']) {
    if (!prefix.endsWith(ending.slice(0,-1))) continue
    const next = choiceRevision(prefix + ending.slice(-1))
    if (!next || !next.words.endsWith(ending)) continue
    if (expected && expected !== next.words) return
    expected = next.words
  }
  return expected
}
