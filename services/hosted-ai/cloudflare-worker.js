import { WorkerEntrypoint } from 'cloudflare:workers'
import { answerGroupKnowledge } from './worker.js'

export { default, HostedChatStream } from './worker.js'

// Only the messaging Worker binds this entrypoint. The public fetch handler
// neither accepts an asserted user ID nor exposes group-knowledge inference.
export class GroupKnowledgeInference extends WorkerEntrypoint {
  answer(input) {
    return answerGroupKnowledge(input, this.env)
  }
}
