import type { CommandTranscriber } from '../hosted-composer-voice'
import { interfaceFields } from '../../shared/command-interface'
import { controlIntent, routedChoice } from './interface-activation'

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
