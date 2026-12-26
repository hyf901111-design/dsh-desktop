import { renderThumbnail } from './figure'
import { profileSVG, seedOf, type Identity } from './identity'

type Person = Pick<Identity, 'id' | 'character' | 'appearance'>
type View = 'loop' | 'hair' | 'outfit'
type Job = { person: Person; view: View; listeners: Set<(image: string) => void> }
const queue = new Map<string, Job>()
const cache = new Map<string, string>()
let scheduled = false
export function portraitKey(person: Person, view: View) {
  const a = person.appearance
  // An outfit tile is just the garment. Changing trousers, a haircut or
  // glasses must not invalidate the six jackets already in view.
  const features = a && view === 'outfit' ? [a.gender, a.height, a.build, a.outfit, a.jacket] : a
  return JSON.stringify([view, person.id, person.character, features])
}
export const cachedThumbnail = (key: string) => cache.get(key)

// Many messages can belong to a single speaker. Sculpt once for all of them
// and let the browser paint between distinct models when the roster opens.
function schedule() {
  if (scheduled || !queue.size) return
  scheduled = true
  requestAnimationFrame(() => {
    scheduled = false
    const first = queue.entries().next().value
    if (!first) return
    const [key, job] = first
    queue.delete(key)
    let image = ''
    try {
      image = renderThumbnail(job.person, job.view)
      const oldest = cache.keys().next().value
      if (cache.size >= 64 && oldest !== undefined) cache.delete(oldest)
      cache.set(key, image)
    } catch {
      /* Keep the local vector on machines without WebGL. */
    }
    for (const listener of job.listeners) listener(image)
    schedule()
  })
}

export function requestThumbnail(person: Person, view: View, done: (image: string) => void) {
  const key = portraitKey(person, view)
  const previous = cache.get(key)
  if (previous) {
    done(previous)
    return
  }
  const job: Job = queue.get(key) ?? { person, view, listeners: new Set() }
  job.listeners.add(done)
  queue.set(key, job)
  schedule()
  return () => {
    job.listeners.delete(done)
    if (!job.listeners.size && queue.get(key) === job) queue.delete(key)
  }
}

// The office uses HTML fragments, not React. One local CSS rule per visible
// identity also covers messages and menus inserted after the first render.
// Neither the owner's name nor a network-supplied URL enters a stylesheet.
let next = 0
const rules = new Map<string, { number: number; style: HTMLStyleElement; person: Person; cancel?: () => void }>()
function figureNumber(person: Person) {
  const key = portraitKey(person, 'loop')
  let entry = rules.get(key)
  if (!entry) {
    const oldest = rules.entries().next().value
    if (oldest && rules.size >= 64) {
      oldest[1].cancel?.()
      oldest[1].style.remove()
      rules.delete(oldest[0])
    }
    const number = ++next
    const style = document.createElement('style')
    const { id, character, appearance } = person
    entry = { number, style, person: { id, character, appearance } }
    rules.set(key, entry)
    entry.cancel = requestThumbnail(person, 'loop', (image) => {
      if (!image) return
      const selector = 'svg[data-figure="' + number + '"]'
      style.textContent =
        selector +
        '{background-image:url("' +
        image +
        '");background-size:600% 100%;background-repeat:no-repeat;animation-delay:-' +
        (seedOf(person.id) % 4700) +
        'ms}' +
        selector +
        '>*{display:none}'
      document.head.append(style)
    })
  } else {
    rules.delete(key)
    rules.set(key, entry)
  }
  return entry.number
}
export function portrait(person: Person) {
  const fallback = profileSVG(person, true)
  if (typeof document === 'undefined') return fallback
  return fallback.replace('<svg ', '<svg data-figure="' + figureNumber(person) + '" ')
}

// The two sandbox documents allocate CSS sprite indices independently.
// Transfer only the looks used in the current fragment and rebind locally.
export function threadFigures(panel: HTMLElement) {
  const used = new Set(Array.from(panel.querySelectorAll<SVGElement>('[data-figure]'), el => Number(el.dataset.figure)))
  return Array.from(rules.values()).filter(r => used.has(r.number)).map(r => [r.number, r.person] as const)
}
export function bindFigures(panel: HTMLElement, figures: ReturnType<typeof threadFigures>) {
  const local = new Map(figures.map(([index, person]) => [index, figureNumber(person)]))
  for (const svg of panel.querySelectorAll<SVGElement>('svg[data-figure]')) {
    const number = local.get(Number(svg.dataset.figure))
    if (number === undefined) svg.removeAttribute('data-figure')
    else svg.dataset.figure = String(number)
  }
}
