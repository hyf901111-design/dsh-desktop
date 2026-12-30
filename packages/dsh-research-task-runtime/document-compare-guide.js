import { assertPrivateResearchSession } from './board-runtime.js'
import { compareDemoName, compareDemoReplayModel, compareDemoTurns } from './document-compare-guide-copy.js'
import { createWorkspaceGuideChat, registerWorkspaceGuideChat } from './home-workspace-guide-chat.js'

const factoryTurnMarker = /\n<odyssey-app-turn id="[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}"\/>$/iu

const spec = {
  kind: 'document-compare', label: compareDemoName, provider: compareDemoReplayModel.provider,
  path: '/sherlock/home-guide/document-compare', stages: compareDemoTurns.map(turn => turn.id),
  replayTools: [],
  summary: '调整文档比对原型，生成应用，比对两份文档并查看 AI 分析后发布。',
  sessionTitle: () => compareDemoName + '（演示案例）',
  async checkNativeSession(session) {
    await assertPrivateResearchSession(session.id)
    const title = session.events.filter(event => event.type === 'session/title').at(-1)
    if (title?.data?.title !== '新应用' || title.data.source?.kind !== 'fallback')
      throw Error('请从首页的加号创建新的应用演示。')
  },
  userText(content) {
    if (!content.every(block => block.type === 'text')) return
    const text = content.map(block => block.text).join('')
    if (factoryTurnMarker.test(text)) return text.replace(factoryTurnMarker, '')
  },
  matches(_turn, text, _locale, index) { return text === compareDemoTurns[index]?.prompt },
  initialReplyDelay(index) { return compareDemoTurns[index]?.initialReplyDelay },
  thinking(_locale, index) { return compareDemoTurns[index].thinking },
  intro(_locale, index) { return compareDemoTurns[index].intro },
  progress(_locale, index) { return compareDemoTurns[index].progress },
  update(_input, _locale, index) { return compareDemoTurns[index].reply },
  textChunkSize: 3, textChunkMs: 48,
}

export const createDocumentCompareGuideChat = (ctx, options) => createWorkspaceGuideChat(ctx, spec, options)
export const registerDocumentCompareGuideChat = (ctx, options) => registerWorkspaceGuideChat(ctx, spec, options)
