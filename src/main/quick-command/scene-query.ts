import {
  safeInterfaceQuery,
  type InterfaceProbe,
  type InterfaceSnapshot,
  type InterfaceChange,
  type InterfaceList,
} from '../../shared/command-interface'
import { assertSearchLiteral } from './interface-batch'
import {sameBinding} from './workspace-intent'
import { LiteralQuestion } from './literal-question'
import type { InterfaceCommand } from './interface-native'
import type { InterfaceStep } from './interface-intent'
import { syllables } from './interface-sounds'
import { explicitSearch as explicit, spokenListLiteral } from './interface-clauses'

const uncertain = '未能在同一列表中核实关键词，请再说一遍，未修改筛选'

// A pause can put the word and “搜这个名字” into different turns.
// Agreement about a pronoun is not evidence of its referent. Check the
// original spelling before suggesting names or applying an earlier step.
export function requireSearchWord(word: string, { text, local }: InterfaceCommand) {
  if (!/^(?:它|那啥|这个啥|(?:刚才|刚刚|上面|前面|之前|上次)(?:说过?|提到|提过)?的?(?:[这那]一?个)?(?:名[字称]|词|关键[词字]|标题|搜索词|字)?|(?:[这那上前下]一?个|[这那]组)(?:名[字称]|词|关键[词字]|标题|搜索词|字)?)$/u.test(word)) return
  const spellsOut = (raw: string) => {
    if (['“”','「」','‘’','""',"''",'《》'].some(pair => raw.includes(pair[0] + word + pair[1]))) return true
    const start = raw.lastIndexOf(word)
    if (start < 0) return false
    const count = /^这?([一二两三四五六七八九1-9])个?字(?:就行|就好|吧|啊)?[。！!]*$/u.exec(raw.slice(start + word.length))
    return !!count &&
      (Number(count[1]) || '〇一二三四五六七八九'.indexOf(count[1]!.replace('两','二'))) === word.length
  }
  if (!spellsOut(text) || (local !== undefined && !spellsOut(local)))
    throw Error('请直接说出要搜索的关键词，或同时说出原词和字数')
}

// No DOM strings are submitted to a model. Bound both cost and privacy:
// whole tokens only, in the list the user is actually searching. A matching
// pronunciation may propose a spelling but never authorizes filling it.
function alternative(word: string, names: string[]) {
  if (!/^\p{Script=Han}{2,10}$/u.test(word)) return
  const sound = syllables(word).split('.')
  if (sound.length !== word.length) return
  const choices = new Set<string>()
  for (const row of names) {
    if (!safeInterfaceQuery(row)) continue
    // Iterate by token boundaries rather than combining text from rows.
    for (const run of row.match(/\p{Script=Han}+/gu) ?? []) {
      const phones = syllables(run).split('.')
      if (phones.length !== run.length) continue
      for (let i = 0; i + word.length <= run.length; i++) {
        const contextual = !sound.every((phone,j) => phone === phones[i+j])
        if (contextual && !sound.every((phone,j) => phone === phones[i+j] || word[j] === run[i+j])) continue
        const candidate = run.slice(i, i + word.length)
        if (candidate === word) continue
        if (!contextual) {
          if (!LiteralQuestion.literals(word, candidate)) continue
        } else {
          // A new neighbour can change how the same character is read.
          // Ask only for a single same-sounding substitution spanning
          // complete words. Never apply this rule to titles or controls.
          if (sound.filter((_,j)=>word[j]!==candidate[j]).length !== 1) continue
          const parts = new Intl.Segmenter('zh',{granularity:'word'}).segment(run)
          if (parts.containing(i)?.index !== i ||
              i + word.length < run.length && parts.containing(i+word.length)?.index !== i+word.length) continue
        }
        choices.add(candidate)
        if (choices.size > 1) throw Error(uncertain)
      }
    }
  }
  return [...choices][0]
}

// In “再搜搜看…” the final 看 can complete the verb. Both readings
// must keep the repeated verb and the entire object. A matching title,
// explicit spelling or incomplete list takes priority over this reading.
function repeatedLook(word: string, readings: string[], scoped: boolean) {
  if (!word.startsWith('看') || word.length < 4) return
  if (!readings.every(raw => {
    const phrase = raw.trim().replace(/[。!！]+$/u,'').replace(/[吧呗]$/u,'')
    if (!phrase.endsWith(word)) return false
    const lead = phrase.slice(0,-word.length)
    // A preceding filter has already been verified by the batch parser.
    const verb = /再(?:帮我|给我|替我)?(?:搜搜|搜一搜)$/u.exec(lead)
    if (!verb) return false
    return scoped || /^(?:(?:请你?|麻烦你?|帮我|给我|替我|然后|接着|现在)[，,]?){0,3}$/u.test(lead.slice(0,verb.index))
  })) return
  const term = word.slice(1)
  const words = new Intl.Segmenter('zh',{granularity:'word'})
  const head = (s: string) => words.segment(s).containing(0)?.segment
  // The two 看 in “搜搜看看板” belong to different words. Never
  // consume the initial of a compound such as 看板 or 看涨期权.
  const first = head(term)
  if (!first || /^(?:[板房盘股涨跌多空图书病护法点剧球车店诊相展戏报台守好重中]|电影|电视|直播|视频|一看|一下|下去)$/u.test(first)) return
  if (head(word) === '看' || (first.startsWith('看') && first.length > 1 && first !== '看看')) return term
}

// The ordinary two-step planner can also yield a filter followed by
// this search. Ground it against the destination group before either
// change, exactly as when the speaker paused between the two.
export function repeatedFilterQuery(request: InterfaceCommand, steps: InterfaceStep[]) {
  if (steps.length !== 2 || !request.local) return
  const [filter, query] = steps
  if (!filter || !query || !('field' in filter) || !('field' in query) ||
      !['category','status','type'].includes(filter.field) || query.field !== 'search' ||
      !repeatedLook(query.value, [request.text,request.local], true)) return
  return [filter, query]
}

const literalStart = /^下(?:[一二三四五六七八九十两几半周旬季月年期个轮届单线发属次回页场午班层部载雨游降行架滑调沉划标浮落厨移达盘水雪限]|星期|礼拜)/u

// “搜个…” and a final interjection are ambiguous. Do not normalize
// arbitrary dictated text. In a complete, explicitly targeted filter,
// accept a shorter reading only at a word boundary of a real result.
function spokenKeyword(word: string, names: string[], readings: string[]) {
  if (word.length < 3 || !/^[个下]|[啊呀哦哈呗]$/u.test(word) || /[花借]呗$/u.test(word)) return
  const before = readings.map(raw => {
    const phrase = raw.trim().replace(/[。！!]+$/u, '').replace(word.endsWith('呗') ? /吧$/u : /[吧呗]$/u, '')
    if (!phrase.endsWith(word)) return ''
    return phrase.slice(0, -word.length).replace(/[，,]$/u, '')
  })
  if (!before.every(head => /(?:搜(?:索|一搜|搜)?|查找|检索|找)(?:一下|下)?$/u.test(head))) return
  const hasSuffix = /[啊呀哦哈呗]$/u.test(word)
  const stem = hasSuffix ? word.slice(0,-1) : word
  const classifier = /^个(?!人|体|税|性|别|股|头|案|数|资|位|子|唱|中|展)/u.test(stem) &&
    before.every(head => /(?:搜|找)$/u.test(head))
  // The 下 in 搜下 can also start the literal (下载、下周、下一期).
  // Require an isolated syllable after a single 搜 and positive evidence
  // for a complete shorter term. Explicit literals have already exited.
  const short = /^下(?!日)/u.test(stem) && !literalStart.test(stem) &&
    before.every(head=>/(?<!搜|搜一)搜$/u.test(head)) &&
    new Intl.Segmenter('zh',{granularity:'word'}).segment(stem).containing(0)?.segment==='下'
  const value = (classifier||short) && !names.some(name => name.includes(stem)) ? stem.slice(1) : stem
  if (value.length < 2 || value === word) return
  return supportedKeyword(value,names)
}

function supportedKeyword(value:string, names:string[]) {
  const titles = names.filter(title => title.includes(value))
  if (!titles.length) return
  const words = new Intl.Segmenter('zh', { granularity: 'word' })
  if (titles.every(title => {
    if (title === value) return true
    const segments = [...words.segment(title)]
    return (title.startsWith(value) && segments.some(item => item.index === value.length)) ||
      (title.endsWith(value) && segments.some(item => item.index === title.length - value.length))
  })) return value
}

// A single unquoted utterance can contain both a lookup verb and its
// spoken complement. Only shorten the suffix if a complete destination
// list supports the noun or a same-sounding alternative. The alternative
// must still be confirmed before any change, including the filter.
function spokenObject(word: string, raw: string, names: string[], scoped: boolean) {
  const text = raw.trim().replace(/[。！!]+$/u,'')
  if (!text.endsWith(word)) return
  const head = text.slice(0,-word.length).replace(/[，,]$/u,'')
  if (!/(?:搜(?:索)?|检索|查找)(?:一下)?$/u.test(head)) return
  // Single online finals sometimes append a conversational particle. The whole term
  // already won if present in the destination. Require the shorter
  // text in that same complete list. Do not shorten a lexical ending,
  // or turn an unverified spelling into a different homophone.
  if (/^\p{Script=Han}{2,10}[啦了呗]$/u.test(word) && !/(?:[不知明完算罢]了|啦啦|[花借还]呗)$/u.test(word)){
    const stem=supportedKeyword(word.slice(0,-1),names)
    if(stem)return {term:stem}
  }
  const noun = /^(\p{Script=Han}{2,10}?)(?:相关的(?:内容|信息|条目)|的相关内容|[吧啊呀哈哦])$/u.exec(word)?.[1]
  if (noun && !/(?:酒|网|贴|茶|唱|泡|微)吧$/u.test(word)) {
    if (names.some(name=>name.includes(noun))) return {term:noun}
    const other=alternative(noun,names)
    if (other) return {term:noun,other}
  }
  // No result is a valid answer for a new topic. In a directed
  // “帮我搜下…” after a verified selector, require two independent
  // multi-character words, never a date or a literal 下 compound.
  if (!scoped || !/(?:帮我|给我|替我|麻烦你?|请你?)搜$/u.test(head) ||
      !/^下\p{Script=Han}{4,12}$/u.test(word) || literalStart.test(word)) return
  const parts=[...new Intl.Segmenter('zh',{granularity:'word'}).segment(word)]
  if (parts[0]?.segment!=='下' || parts.length<3 ||
      !parts.slice(1).every(p=>p.isWordLike && p.segment.length>=2)) return
  const term=word.slice(1)
  return {term,other:alternative(term,names)}
}

function infer(word: string, group: InterfaceList | undefined, literalOnly: boolean, spokenList: boolean, repeatedVerb: boolean, scoped: boolean, spokenScope?: string[], final?: string) {
  const measure = /^(\p{Script=Han})(?:这个|这一个|那一个|那个)?字$/u.exec(word)
  const content = /^(\p{Script=Han}{2,10})的(?:内容|相关内容)$/u.exec(word)
  const noun = literalOnly ? undefined : measure?.[1] ?? content?.[1]
  if (!group || group.count !== group.names.length || group.count > 120 || group.names.some((n) => !n)) {
    if (noun) throw Error(uncertain)
    return { term: word }
  }
  const matches = (s: string) => group.names.some((name) => name.includes(s))
  if (matches(word)) return { term: word }
  const spoken = spokenScope && (repeatedLook(word, spokenScope, scoped) ?? spokenKeyword(word, group.names, spokenScope))
  if (spoken) return { term: spoken }
  if (final) {
    const object=spokenObject(word,final,group.names,scoped)
    if (object) return object
  }
  // Only a standalone, named result in a complete, unfiltered search
  // can justify a trailing spoken particle. Never clip a partial match,
  // an explicit keyword or a word that already appears in a title.
  if (spokenList && word.length >= 3 && /(?<![花借])呗$|[呀啊哦哈]$/u.test(word)) {
    const stem = word.slice(0, -1)
    if (group.names.filter(name => name === stem).length === 1) return { term: stem }
    // In “列表里搜搜 … 呗” the last word may be the noun at the
    // end of a longer title. Require the same boundary in both readings
    // and a unique, complete word (never an arbitrary substring).
    if (repeatedVerb && word.endsWith('呗')) {
      const candidates = group.names.filter(name => name.includes(stem))
      if (candidates.length === 1 && candidates[0]!.endsWith(stem)) {
        const last = [...new Intl.Segmenter('zh', {granularity:'word'}).segment(candidates[0]!)].at(-1)
        if (last?.isWordLike && last.segment === stem) return {term:stem}
      }
    }
  }
  if (measure && noun) {
    // Never cut a lexical word ending in 字 (such as 数字). Require a
    // standalone character AND evidence in the target list.
    if (word.length === 2 && [...new Intl.Segmenter('zh', { granularity: 'word' }).segment(word)].length === 1)
      return { term: word }
    if (!matches(noun)) throw Error(uncertain)
    return { term: noun }
  }
  const term = noun ?? word
  return { term, other: matches(term) ? undefined : alternative(term, group.names) }
}

// The search replaces the old input and runs *after* the new filters.
// Use the exact target group. Never suggest an item hidden by a filter
// that the user kept, or extrapolate from six names on a longer list.
function taskScope(steps: InterfaceChange[], view: InterfaceSnapshot) {
  const value = (field: 'status'|'type') => steps.find(s=>s.field===field)?.value ?? view.selected?.[field]
  const status=value('status'), type=value('type')
  if (!status || !type || !view.fields.status?.includes(status) || !view.fields.type?.includes(type)) return
  return [status,type].filter(s=>s!=='all').join('.') || 'results'
}

// Resolve a scoped search *before* changing categories. The ordinary
// client token still guards the write. A later spoken choice must reacquire
// the same revision and re-derive both candidates from current evidence.
export async function groundQuery(
  request: InterfaceCommand,
  steps: InterfaceChange[] | undefined,
  view: InterfaceSnapshot,
  probe: InterfaceProbe,
  signal: AbortSignal,
  check: () => void,
  mode: 'batch' | 'literal' | 'arrival' | 'routed' = 'batch',
) {
  const literalOnly = mode !== 'batch'
  const answer = request.confirmed?.field === 'list.query' ? request.confirmed : undefined
  const search = steps?.find((step) => step.field === 'search')
  if (search?.value) requireSearchWord(search.value, request)
  // A single unquoted final can contain a spoken 搜下 immediately
  // before a visible name. Do not invent a second reading or run
  // homophone/ending corrections without independent evidence.
  const fromSpeech=!!request.voiceFinal&&!request.local
  const prefixOnly = !fromSpeech && (!request.local || mode==='routed')
  const prefix = prefixOnly && !answer && !!search?.value &&
    /^下\p{Script=Han}{2,15}$/u.test(search.value) && !/[啊呀哦哈呗]$/u.test(search.value) &&
    [request.text,request.local].every(raw=>!raw || raw.trim().replace(/[。！!]+$/u,'').endsWith('搜'+search.value))
  if (
    !steps ||
    !search?.value ||
    request.readOnly ||
    (prefixOnly && !prefix) ||
    !request.binding ||
    (literalOnly && (!request.text.includes(search.value) || (request.local && !request.local.includes(search.value)))) ||
    explicit.test(request.text) ||
    (request.local && explicit.test(request.local)) ||
    view.busy ||
    !['scheduled', 'integrations'].includes(view.surface) ||
    request.binding.mode !== view.surface
  ) {
    if (answer) throw Error(uncertain)
    return view
  }
  // A generic batch parser may have treated 呗 as a courtesy ending.
  // For an online list query, restore exactly what was dictated before
  // checking the destination. Only a complete list can support a shorter
  // reading, and the unmodified word always has priority.
  const word = fromSpeech ? spokenListLiteral(request.text,search.value) : search.value
  if (!/^\p{Script=Han}{2,16}$/u.test(word)) {
    if (answer) throw Error(uncertain)
    return view
  }
  const category = steps.find((step) => step.field === 'category')
  let group = view.groups?.results
  if (category && category.value !== view.selected?.category) {
    const updated = await probe({ token: view.token, readCategory: category.value }, signal)
    check()
    if (updated.busy || updated.surface !== view.surface || updated.selected?.category !== view.selected?.category)
      throw Error(uncertain)
    view = updated
    group = view.categoryPreview?.id === category.value ? view.categoryPreview.results : undefined
  } else if (view.surface === 'scheduled' && view.taskTotals) {
    const key = taskScope(steps,view)
    const count = key && Object.hasOwn(view.taskTotals,key) ? view.taskTotals[key] : undefined
    group = key ? view.groups?.[key] : undefined
    if (count === undefined || count > 6 || count === 0) group = undefined
    else if (key && group?.count !== count) {
      const next = await probe({token:view.token,readTaskGroup:key},signal)
      check()
      if (next.surface !== view.surface || next.busy || next.selected?.status !== view.selected?.status ||
          next.selected?.type !== view.selected?.type || next.taskPreview?.key !== key ||
          next.taskPreview.results.count !== count) throw Error(uncertain)
      view = next
      group = next.taskPreview.results
    }
  }
  if (prefixOnly) {
    if (!prefix || !group || !group.count || group.count!==group.names.length ||
        group.count>120 || group.names.some(name=>!name || name.includes(word)) ||
        (view.facts.search!=='搜索框为空' && (!category || category.value===view.selected?.category))) return view
    const value=spokenKeyword(word,group.names,[request.text])
    if (value && word==='下'+value && safeInterfaceQuery(value)) {
      requireSearchWord(value,request)
      assertSearchLiteral(value)
      search.value=value
    }
    return view
  }
  const readings: [string,string]|[string] = request.local?[request.text,request.local]:[request.text]
  const spokenList = literalOnly && steps.length === 1 && view.facts.search === '搜索框为空' &&
    readings.every(raw => {
      const text = raw.trim().replace(/[。！!]+$/u,'')
      return text.endsWith(word) && /列表(?:里|中|内)(?:搜(?:索|一搜|搜)?|查找|检索)(?:一下|下)?$/u.test(text.slice(0,-word.length))
    })
  const repeatedVerb = spokenList && readings.every(raw =>
    raw.trim().replace(/[。！!]+$/u,'').slice(0,-word.length).endsWith('搜搜'))
  const scoped = steps.some(step => ['status', 'type', 'category'].includes(step.field)) &&
    (view.facts.search === '搜索框为空' || (!!category && category.value !== view.selected?.category))
  // A spoken classifier may precede an actual label. The title and
  // word-boundary checks above disallow stripping a literal 个 or 下.
  const brief=literalOnly && steps.length===1 && view.facts.search==='搜索框为空' &&
    (/^[下看]/u.test(word) || (fromSpeech && word.startsWith('个')))
  const particle=fromSpeech&&steps.length===1&&view.facts.search==='搜索框为空'&&/[啊呀哦哈]$/u.test(word)
  const { term, other } = infer(word, group, literalOnly||fromSpeech, spokenList, repeatedVerb, scoped,
    scoped || brief || particle || (spokenList && /[啊呀哦哈]$/u.test(word)) ? readings : undefined,
    fromSpeech ? request.text : undefined)
  if (answer && (!other || ![term, other].includes(answer.term) ||
      answer.heard && (answer.heard !== term || answer.term !== other))) throw Error(uncertain)
  if (other && !answer) {
    assertSearchLiteral(other)
    throw new LiteralQuestion(
      request.binding,
      { field: 'list.query', revision: view.token, ...((mode === 'arrival'||mode==='routed') && { arrived: true }) },
      readings.length===1?readings[0]:readings,
      [term, other],
    )
  }
  const value = answer?.term ?? term
  if (!safeInterfaceQuery(value)) throw Error(uncertain)
  assertSearchLiteral(value)
  search.value = value
  return view
}


// If the speaker picked a different spelling, a subsequent "keep this
// keyword" may be transcribed the same way again. Carry only the pair
// they actually disambiguated and only for checking the existing filter.
// Never rewrite a new search, a quoted verbatim value, or a title.
export function confirmedSearch({confirmed,binding}:InterfaceCommand,view:InterfaceSnapshot){
  if(!binding||!view.listRevision||view.busy||!view.searchMatches || confirmed?.field!=='list.query'||!confirmed.heard)return
  const {heard,term}=confirmed
  const revision=view.listRevision
  const expires=Date.now()+25000
  return {
    matches(request:InterfaceCommand,current:InterfaceSnapshot){
      return Date.now()<expires && !current.busy && current.listRevision===revision && current.surface===binding.mode &&
        sameBinding(binding,request.binding)
    },
    expected({text,local}:InterfaceCommand,requested:string){
      return requested===heard && local && !explicit.test(text) && !explicit.test(local)?term:requested
    }
  }
}
