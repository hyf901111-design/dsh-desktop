import type { CommandTranscriber } from '../hosted-composer-voice'
import { clientCommands, type ClientControl, type CommandDestination } from '../../shared/command-navigation'
import { fixedNavigationPhrase, publicPageName } from '../../shared/spoken-navigation'
import { interfaceFields } from '../../shared/command-interface'
import { controlIntent, routedChoice } from './interface-activation'
import { viewForm } from './interface-form'
import { exactTaskPair } from './interface-batch'

// Reuse the normal form parser, but only after a closed-vocabulary
// match. No row names, reports, retained constraints or implicit fields.
export function fixedTaskFilters(raw: string) {
  if (raw.length > 56 || !/状态|类型/u.test(raw) || /[\r\n?？]/u.test(raw)) return false
  const parts = raw.replace(/ /gu, '').replace(/[。.!！]$/u, '')
    .split(/[，,]?(?:然后再?|再|接着|同时|并且)[，,]?|[，,]/u)
  if (parts.length > 2) return false
  const fields = new Map<string, string>()
  for (const part of parts) {
    const hit = /^(?:请你?|麻烦你?|劳驾|替我|给我|帮我|先|现在|顺手|帮忙){0,4}(?:把|将)?(?:任务)?(状态|类型)(?:切换?[成到为回]|改[成为到]|换[成到]|调整?[到为成]|设(?:置)?[为成]|选择?|选成)(全部类型|组件任务|全局任务|全部|已开启|已完成|已暂停)$/u.exec(part)
    if (!hit) return false
    const field = hit[1] === '类型' ? 'type' : 'status'
    const id = Object.entries(interfaceFields[field]).find(([,label]) => label === hit[2])?.[0]
    if (!id || fields.has(field)) return false
    fields.set(field,id)
  }
  try {
    const result = viewForm(raw, raw, 'scheduled')
    if (!result) return exactTaskPair(raw,fields)
    return !!result.exact && !result.report && !result.from && result.cells.length === fields.size &&
      result.cells.every(cell => fields.get(cell.field) === cell.id)
  } catch {
    return false
  }
}

// A second completed local reading may stand in for the hosted final
// only for these fixed, reversible page/label combinations. Matching a
// partial, a pointer, a search, an item name or a user-defined title can
// never open this path. The live UI still has to resolve the choice.
export function fixedChoice(text: string) {
  if (text.length > 64 || /[\r\n?？]/u.test(text)) return false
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
export function pageVerbReview(text: string) {
  if (text.length > 36 || /[\r\n?？]/u.test(text)) return
  const match = pageSound.exec(text.replace(/ /gu, '').replace(/[。.!！]$/u, ''))
  if (match) return match[1]! + (match[2] === '取' ? '去' : '进') + match[3]!
}

const fromPage = new RegExp('^(?:请你?|帮我|麻烦你?|给我)?从(' + publicPageName +
  ')(?:页面?)?[，,]?(?:去|前往|转到|跳到|回到|切换?到)(' + publicPageName + ')(?:页面?)?$', 'u')
function endpoints(text: string) {
  if (text.length > 40 || /[\r\n?？]/u.test(text)) return
  return fromPage.exec(text.replace(/ /gu,'').replace(/[。.!！]$/u,''))
}
export function pageReview(text: string) {
  return !!pageVerbReview(text) || !!endpoints(text)
}

export function samePageRequest(local: string, hosted: string, mode?: string) {
  const a = endpoints(local), b = endpoints(hosted)
  if (a || b) {
    if (!a || !b || a[1] !== b[1] || a[2] !== b[2]) return
    const source = fixedNavigation('打开' + a[1])?.target
    const route = fixedNavigation('打开' + a[2])
    if (typeof source !== 'string' || typeof route?.target !== 'string' || source === route.target) return
    const origin = source === 'plugin' ? 'integrations' : source === 'image-factory' ? 'image' :
      source === 'messaging' ? 'conversation' : source
    if (origin === mode) return {route, exact:hosted}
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
): Promise<ChoiceReading> {
  const done = new AbortController()
  const signal = AbortSignal.any([reading, done.signal])
  try {
    const cloud = transcribe(signal)
    const other = Promise.resolve()
      .then(async (): Promise<ChoiceReading> => {
        if (
          transcribe.confirmChoice &&
          !signal.aborted &&
          (await transcribe.confirmChoice(local, signal)) &&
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
