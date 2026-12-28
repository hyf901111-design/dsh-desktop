import type { CommandTranscriber } from '../hosted-composer-voice'
import { clientCommands, type ClientControl, type CommandDestination } from '../../shared/command-navigation'
import { fixedNavigationPhrase, publicPageName, workspaceName } from '../../shared/spoken-navigation'
import { interfaceFields } from '../../shared/command-interface'
import { controlIntent, routedChoice } from './interface-activation'
import { categorySwitch, literalFilter, literalTaskAssignments, viewForm } from './interface-form'
import { exactTaskPair } from './interface-batch'
import { publicTabPair } from './choice-sequence'
import { sameLabel } from './interface-sounds'

// A provisional spelling can change while the device is still hearing
// a public name. Save only its boundary, never supply any missing word.
// Do not extend this to an action, a search term or a free-form title.
const namedTarget = /(?:打开|点开|调出|切换?[到去]|进入|带我去|前往|去|到|把|将|展开|折叠|收起|隐藏|显示|选[择中]?|点[击按]?)(?:一下|下)?(?:左[侧边]的?)?$/u
const builtinName = new RegExp('^(?:' + publicPageName + '|[左右](?:侧边?栏|边栏)|底部面板|' +
  [interfaceFields.category,interfaceFields.library,interfaceFields.status,interfaceFields.type]
    .flatMap(fields => Object.values(fields)).join('|') + ')', 'u')
export function changedSpelling(previous: string, next: string) {
  if (previous.length < 2 || next.length < previous.length || next.length > 64) return
  for (const n of [2, 1]) {
    const stem = previous.slice(0, -n)
    const old = previous.slice(-n)
    if (!next.startsWith(stem) || !namedTarget.test(stem) ||
        /[停等暂撤别不没莫勿否取消吗呢疑错反删发改换问先]/u.test(old)) continue
    if (sameLabel(old, next.slice(stem.length,previous.length))) return stem.length
  }
}
export function restoredSpelling(observed: string, start: number, final: string) {
  if (!builtinName.test(observed.slice(start))) return false
  return !!fixedNavigation(final) || fixedChoice(final) || fixedTaskFilters(final) || !!fixedCategory(final)
}

// Reuse the normal form parser, but only after a closed-vocabulary
// match. No row names, reports, retained constraints or implicit fields.
export function fixedTaskFilters(raw: string) {
  if (raw.length > 56 || !/状态|类型/u.test(raw) || /[\r\n?？]/u.test(raw)) return false
  const single = literalFilter(raw)
  const cells = single && single.field !== 'category' ? [single] : literalTaskAssignments(raw)
  if (!cells) return false
  const fields = new Map(cells.map(c => [c.field,c.id]))
  try {
    const result = viewForm(raw, raw, 'scheduled')
    if (!result) return exactTaskPair(raw,fields)
    return !!result.exact && !result.report && !result.from && result.cells.length === fields.size &&
      result.cells.every(cell => fields.get(cell.field) === cell.id)
  } catch {
    return false
  }
}

export function fixedCategory(raw:string) {
  const cell=literalFilter(raw)
  const id=cell?.field==='category' ? cell.id : categorySwitch(raw)
  return id ? 'category.'+id : undefined
}

// A short pause after 吧 can acquire a question mark before the
// speaker repeats the instruction. Only a fixed center selector can
// use this, with a second, wholly unambiguous on-device transcript.
export function repeatedDecision(text: string) {
  // Device punctuation may have a space on either side. Only the
  // boundary before an explicit second instruction is optional.
  if (text.length > 64 || /[\r\n?？]/u.test(text) ||
      !/吧 *[，,]? *(?:(?:现在就|立刻|马上)(?:做|切换?|切过去|换过去)|就[这那]一个)[。.!！]?$/u.test(text)) return false
  if (literalFilter(text)) return true
  const click = controlIntent(text)
  return !!click && 'names' in click && click.names.length === 1 && click.area === 'center' &&
    /^(?:category|library|status)\./u.test(click.names[0]!)
}

export function matchingDecision(local: string, hosted: string) {
  if (hosted.length > 80 || !/吧 *[?？]/u.test(hosted) || !repeatedDecision(local)) return false
  const words = (s: string) => s.replace(/[ ，,]/gu,'').replace(/[。.!！]$/u,'')
  return words(hosted).replace(/吧[?？]/u,'吧') === words(local)
}

// A second completed local reading may stand in for the hosted final
// only for these fixed, reversible page/label combinations. Matching a
// partial, a pointer, a search, an item name or a user-defined title can
// never open this path. The live UI still has to resolve the choice.
export function fixedChoice(text: string) {
  if (text.length > 64 || /[\r\n?？]/u.test(text)) return false
  const pair = publicTabPair(text)
  if (pair !== undefined) return !!pair
  const words = text.replace(/ /gu, '').replace(/[。.]$/u, '')
  const click = controlIntent(words)
  if (click && 'names' in click)
    return (
      (!click.area || click.area === 'center') &&
      click.names.length === 1 &&
      /^(?:category|library|status)\./u.test(click.names[0]!)
    )
  const route =
    /^(?:请你?|帮我|麻烦你?)?(?:打开|进入|切换?到)(定时任务|计划任务|任务中心|插件中心|知识库)[，,]?(?:然后|再|接着)?[，,]?(.+)$/u.exec(
      words,
    )
  if (!route) return false
  const [, page, tail] = route
  if (controlIntent(tail!) && routedChoice(words)) return true
  // The ordinary filter planner owns these two idioms. Require a literal
  // state or category; no correction, approximation or extra clause.
  if (page === '插件中心')
    return Object.values(interfaceFields.category).some(
      (label) => tail === '切到' + label + '分类' || tail === '切换到' + label + '分类',
    )
  return (
    page !== '知识库' && Object.values(interfaceFields.status).some((label) => tail === '只看' + label + '的任务')
  )
}

const pages = [
  'home',
  'note',
  'spreadsheet',
  'presentation',
  'research',
  'plugin',
  'knowledge',
  'scheduled',
  'messaging',
  'image-factory',
] as const satisfies readonly CommandDestination[]
export type FixedNavigation = {
  target: (typeof pages)[number] | Extract<ClientControl, { kind: 'panel' }>
  message: string
}

function builtin(target: CommandDestination): target is (typeof pages)[number] {
  return pages.some((name) => name === target)
}

// Only a single explicit navigation. No project, tab number, previous item,
// game, browser, catalog entry, creation, external app or implicit action.
export function fixedNavigation(text: string): FixedNavigation | undefined {
  const request = fixedNavigationPhrase(text)
  if (!request) return
  // Match the ordinary recognizer against the original wording. A
  // prefix may narrow this optimization, never change the destination.
  const steps = clientCommands(text, true)
  if (steps?.length !== 1) return
  const { target, message } = steps[0]!
  if (typeof target === 'string') {
    if (request.kind === 'page' && builtin(target)) return { target, message }
  } else if (request.kind === 'pane' && target.kind === 'panel') return { target, message }
}

// These sounds alone never authorize navigation. Only one reading
// may use them and the other must independently parse as the complete
// request, with the same prefix, page name and no additional steps.
const pageSound = new RegExp('^((?:(?:麻烦你?|请你?|帮我|替我|给我|带我)[，,]?){0,3})(取|静)(一下' + publicPageName + '(?:[这那]一?页|页面)?)$', 'u')
const objectSound = new RegExp('^((?:你|您)?(?:马上|赶紧|快点?|立刻)?去)吧(' + publicPageName +
  '(?:这个页面|页面)?(?:给我|帮我)?(?:打开|点开|调出来)(?:吧|呗|啊)?)$', 'u')
// The homophone cannot identify a page, a search term or an action.
// The peer must also contain the literal verb after this same public name.
const lookSound = new RegExp('^((?:(?:请你?|麻烦你?|[帮给替带]我)[，,]?){0,3}(?:去|到|进入|前往)' +
  publicPageName + '(?:页面|里(?:面)?)?)乔一眼([吧呗]?)$', 'u')
export function pageVerbReview(text: string) {
  if (text.length > 36 || /[\r\n?？]/u.test(text)) return
  const words = text.replace(/ /gu, '').replace(/[。.!！]$/u, '')
  // 吧 in this position is not an object marker on its own. The other
  // complete reading must supply 把 and parse as a single built-in page.
  const marker = objectSound.exec(words)
  if (marker) return marker[1]! + '把' + marker[2]!
  const look = lookSound.exec(words)
  if (look) return look[1]! + '瞧一眼' + look[2]!
  const match = pageSound.exec(words)
  if (match) return match[1]! + (match[2] === '取' ? '去' : '进') + match[3]!
}

// “从甲去乙里头看看” names two pages but requests one navigation.
// Accept only a terminal location or generic purpose, never a second
// object. The source is checked against the live binding below.
const transferRequest = /^(?:你|您)?(?:能不能|能否|可不可以|可以|能)(?=帮我|带我|替我|给我|麻烦你?|帮忙)/u
const namedPage = '(' + publicPageName + ')(?:页面?|[这那]一?页)?'
const fromPage = new RegExp('^(?:(?:请你?|帮我|带我|替我|麻烦你?|帮忙|给我|咱们?|快点?|赶紧)[，,]?){0,2}先?(?:离开|切出|从)' +
  '(?:(?:当前|现在)(?:的|这个|这张|这一个)?|这个)?' + namedPage +
  '(?:出去|出来)?[，,]?(?:然后|接着|再)?(?:直接|马上|现在就|立刻)?' +
  '(?:带我|帮我)?(?:去|进入?|前往|转[到去]|跳到|回到?|切换?[到去]|换到|过去(?:看看|看一下|看下))' +
  namedPage + '(?:里[面头]?|那[儿里边])?(?:看看|看一下|操作)?吧?$', 'u')
function endpoints(text: string) {
  if (text.length > 40 || /[\r\n]/u.test(text)) return
  let words = text.replace(/ /gu, '').replace(/[。.!！]$/u, '')
  // A question needs a direct request addressed to the assistant, even
  // when the recognizer drops the question mark on one of the channels.
  if (transferRequest.test(words)) {
    words = words.replace(transferRequest, '').replace(/[吗么呢]?[?？]?$/u, '')
  } else if (/(?:带我|帮我|替我|给我|麻烦你|帮忙)/u.test(words)) {
    words = words.replace(/[，,]?(?:好不好|行不行|(?:可以|好|行)[吗么])[?？]?$/u, '')
  }
  return fromPage.exec(words)
}
// A polite question followed by a separate imperative is still a
// request. Require the complete wording twice. The question alone,
// another destination, or a question about the timing is insufficient.
const askThenGo = new RegExp('^(?:你|您)?(?:能否|能不能|可不可以|能|可以)?' +
  '(?:(?:麻烦你?|请你?|帮我|带我|替我|给我|帮忙)[，,]?){1,3}' +
  '(?:去|到|进|进入|打开|点开|前往|切换?到|转到|回到)(?:一下)?' + namedPage +
  '(?:看看|看一下)?[，,]?(?:好|可以|行)?[吗么][？?。]?[，,]?' +
  '(?:现在就|立刻|马上)(?:去|过去|进去|切过去)(?:看看|看一下)?[。!！]?$', 'u')
// Stating a plan is not a request. Require an immediately addressed
// call to act in the same turn, with only a named workspace as its object.
const askForTravel = new RegExp('^我(?:得|需要|要|想要?)去(?:看(?:看|一下)(' + workspaceName +
  ')|(' + workspaceName + ')(?:里(?:面)?)?看(?:看|一下))[，,]?[你您](?:现在就?|马上|立刻)' +
  '(?:(?:能|可以)?带我(?:过去|走|去)|(?:能|可以)帮我搞定)[吗么][？?。]?$', 'u')
function reiteratedPage(text: string) {
  if (text.length > 48 || /[\r\n]/u.test(text) || !/[吗么]/u.test(text)) return
  const compact = text.replace(/ /gu,'')
  const travel = askForTravel.exec(compact)
  const target = travel?.[1] ?? travel?.[2] ?? askThenGo.exec(compact)?.[1]
  if (target) return {target, wording:compact.replace(/[，,？?。!！]/gu,'')}
}
// A final location belongs to the named page. A task list must not
// consume “切换到” as a filter change. Both paths must retain the full
// imperative and page, with optional erhua or a pause. A voiced 把 is required on at least
// one path before interpreting a solitary 吧 as the object marker.
const directedPage = new RegExp('^((?:嘿[，,]?搭档[，,]?)?(?:(?:你?赶紧|快点?|马上|请你?|帮我|给我|替我|带我)[，,]?){0,3}' +
  '(?:去|切换?到|切回|转到|回到|换到|跳到|点开|打开))' + namedPage +
  '((?:那(?:儿|里|边)?去|里(?:头|面)?看看)(?:吧|呗|啊|呀)?)$', 'u')
const openNow = new RegExp('^(去[把将吧])[，,]?' + namedPage +
  '(打开|调出来|点开)[，,]?((?:现在就|马上|立刻)(?:做|办|执行))$', 'u')
// “我得用表格了” is context. Only a direct request to move there
// binds the destination. Retain the exact page, address and movement
// in both readings, even when the vocative ends a speech segment.
const statedPage = new RegExp('^((?:嘿[，,]?搭档[。，,]?)?我(?:现在|这会儿?)?(?:得|需要|要|想要?)(?:用|回到?))' +
  namedPage + '了?[，,]?(?:从这(?:儿|里))?(?:快点?|赶紧|马上|现在就?|立刻)?' +
  '(?:(?:你?(?:帮我|替我|给我)|请你?)(?:切换?|跳|转)过去|你(?:切换?|跳|转)到那(?:儿|里)?去)(?:吧|呗|啊|呀)?$', 'u')
function directedRequest(text: string) {
  if(text.length>40||/[\r\n?？]/u.test(text))return
  const words=text.replace(/ /gu,'').replace(/[。.!！]$/u,'')
  const stated=statedPage.exec(words)
  // Preserve the existing local path for a short, fixed page switch.
  if(stated && !fixedNavigationPhrase(words))return {target:stated[2]!,wording:words.replace(/[。，,]/gu,'').replace(/那儿去/u,'那去')}
  const match=directedPage.exec(words)??openNow.exec(words)
  if(match)return {target:match[2]!,wording:words.replace(/[，,]/gu,'').replace(/那儿去/u,'那去').replace(/^去吧/u,'去把')}
}

export function pageReview(text: string) {
  return !!pageVerbReview(text) || !!endpoints(text) || !!reiteratedPage(text) || !!directedRequest(text)
}

export function samePageRequest(local: string, hosted: string, mode?: string) {
  const left = reiteratedPage(local) ?? directedRequest(local)
  const right = reiteratedPage(hosted) ?? directedRequest(hosted)
  if (left || right) {
    if (!left || !right || left.target !== right.target || left.wording !== right.wording ||
        /^去吧/u.test(local.replace(/ /gu,'')) && /^去吧/u.test(hosted.replace(/ /gu,''))) return
    const route = fixedNavigation('打开' + left.target)
    if (route && typeof route.target === 'string') return {route, exact:hosted}
    return
  }
  const a = endpoints(local), b = endpoints(hosted)
  if (a || b) {
    if (!a || !b || a[1] !== b[1] || a[2] !== b[2]) return
    const source = fixedNavigation('打开' + a[1])?.target
    const route = fixedNavigation('打开' + a[2])
    if (typeof source !== 'string' || typeof route?.target !== 'string' || source === route.target) return
    const origin = source === 'plugin' ? 'integrations' : source === 'image-factory' ? 'image' :
      source === 'messaging' ? 'conversation' : source
    if (origin === mode) return {route, exact:hosted, from:origin}
    return
  }
  const device = pageVerbReview(local)
  const expected = device || pageVerbReview(hosted)
  const exact = device ? hosted : local
  if (!expected || expected !== exact.replace(/ /gu, '').replace(/[。.!！]$/u, '')) return
  const route = fixedNavigation(exact)
  if (route && typeof route.target === 'string') return { route, exact }
}

export const localPair = Symbol('localPair')

type ChoiceReading = string | undefined | typeof localPair

export async function confirmChoiceFirst(
  transcribe: CommandTranscriber,
  local: string,
  reading: AbortSignal,
  stopped: Promise<undefined>,
  visibleLabel?: (remote: string) => boolean,
): Promise<ChoiceReading> {
  const done = new AbortController()
  const signal = AbortSignal.any([reading, done.signal])
  try {
    const cloud = transcribe(signal, 'verify-choice')
    const other = Promise.resolve()
      .then(async (): Promise<ChoiceReading> => {
        if (
          transcribe.confirmChoice &&
          !signal.aborted &&
          (await transcribe.confirmChoice(local, signal, visibleLabel)) &&
          !signal.aborted
        )
          return localPair
        return cloud
      })
      .catch(() => cloud)
    return await Promise.race([cloud, other, stopped])
  } finally {
    // The first completed, usable reading wins. Drop only the other
    // attempt for this sentence, never the next capture or the queue.
    done.abort()
  }
}
