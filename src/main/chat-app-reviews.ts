import {serializeFactoryBundle, type FactoryBundleRequest} from '../shared/app-factory-bundle'
import {sameChatSource, validChatSession, type ChatAppCandidate, type ChatAppOrigin} from '../shared/chat-app-publication'
import {isFactoryAppId} from '../shared/navigation-shortcuts'

type Review = {
  owner:string
  sessionId:string
  id:string
  generation:string
  controller:AbortController
  candidate?:ChatAppCandidate
}

// Reviews run with a temporary draft origin. Nothing is added to the catalog,
// project list or conversation history before the user accepts this snapshot.
export class ChatAppReviews {
  private active?:Review
  constructor(private generation:(owner:string,sessionId:string)=>string|undefined,
    private release:(owner:string,id:string)=>void) {}

  async prepare(owner:string,sessionId:string,id:string,load:(signal:AbortSignal)=>Promise<ChatAppCandidate>) {
    const generation=validChatSession(sessionId) && this.generation(owner,sessionId)
    if (!generation || !isFactoryAppId(id)) throw Error('请在原对话中预览和发布。')
    if (this.active) this.cancel(this.active.id)
    const review:Review={owner,sessionId,id,generation,controller:new AbortController()}
    this.active=review
    try {
      const candidate=await load(review.controller.signal)
      if (review!==this.active || !this.current(owner,id)) throw Error('对话已切换，请回到原对话重新预览。')
      review.candidate=candidate
      return candidate
    } catch(error) {
      if (this.active===review) this.cancel(id)
      throw error
    }
  }
  private current(owner:string,id:string) {
    const active=this.active
    return active && active.id===id && active.owner===owner &&
      active.generation===this.generation(owner,active.sessionId) ? active : undefined
  }
  allowsBundle(request:FactoryBundleRequest) {
    return request.scope==='draft' && this.current(request.owner,request.projectId)?.candidate?.html===serializeFactoryBundle(request.ref)
  }
  canPublish(owner:string,id:string,source:ChatAppOrigin,html:string) {
    const active=this.current(owner,id)
    return !!active?.candidate && active.sessionId===source.sessionId &&
      sameChatSource(active.candidate.source,source) && active.candidate.html===html
  }
  cancel(id?:string) {
    const active=this.active
    if (!active || (id && active.id!==id)) return
    this.active=undefined
    active.controller.abort()
    this.release(active.owner,active.id)
  }
}
