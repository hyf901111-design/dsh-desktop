import { createWorkspaceGuideChat, registerWorkspaceGuideChat } from './home-workspace-guide-chat.js'
import { readImageFactoryContext } from './image-factory-context.js'

import { imagePosterGuideCopy, imagePosterLayerPlan, imagePosterReplayModel } from './image-poster-guide-copy.js'

const guide = {
  kind: 'image-poster', label: '基金海报', provider: imagePosterReplayModel.provider,
  path: '/sherlock/home-guide/image-poster', stages: ['poster-edit'],
  summary: '从海报模板出发，修改易方达沪深300ETF 产品海报的文案和主图。',
  armFields: ['prompt'],
  arm(turn, {prompt}) { turn.prompt = prompt },
  userText(content) {
    if (content[0]?.type !== 'text' || content[1]?.type !== 'image') return
    const preview = readImageFactoryContext(content[0].text)?.canvasPreview
    if (content.length !== (preview ? 3 : 2) || (preview && content[2]?.type !== 'image')) return
    return content[0].text
  },
  matches(turn, text, locale) {
    const context = readImageFactoryContext(text)
    const copy = imagePosterGuideCopy[locale]
    return turn.prompt === copy.prompt && context?.text === copy.prompt && context.wholeCanvas === true &&
      !!imagePosterLayerPlan(context.targetLayers, locale)
  },
  intro: locale => imagePosterGuideCopy[locale].intro,
  textChunkSize: 5, textChunkMs: 24,
  update: (_input, locale) => imagePosterGuideCopy[locale].reply
}

export const createImagePosterGuideChat = (ctx, options) => createWorkspaceGuideChat(ctx, guide, options)
export const registerImagePosterGuideChat = (ctx, options) => registerWorkspaceGuideChat(ctx, guide, options)
