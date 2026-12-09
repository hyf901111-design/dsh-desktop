import { authoredPresentationPage, blankDeck } from './store'

export function assistantPresentation(input: unknown) {
  const { title, slides } = (input ?? {}) as { title?: unknown; slides?: unknown }
  if (typeof title !== 'string' || !title.trim() || title.length > 120 ||
      !Array.isArray(slides) || !slides.length || slides.length > 30) throw Error('请提供演示标题和 1 至 30 页正文。')
  const deck = blankDeck(title.trim())
  deck.slides = slides.map(value => {
    const { heading, text, sources = [] } = (value ?? {}) as Record<string, unknown>
    if (typeof heading !== 'string' || !heading.trim() || heading.length > 100 ||
        typeof text !== 'string' || text.length > 520 ||
        !Array.isArray(sources) || sources.length > 6 ||
        sources.some(source => typeof source !== 'string' || !/^https?:\/\//iu.test(source) || source.length > 500))
      throw Error('请填写每页标题、简洁正文和可核对的公开来源网址。')
    return authoredPresentationPage(heading.trim(), text, sources)
  })
  if (!slides.some(slide => typeof slide?.text === 'string' && slide.text.trim())) throw Error('演示文稿需要正文。')
  return deck
}
