export const factoryAiPromptLimit = 12_000

export type FactoryAiResult = { text: string; model: string; requestId: string }
export type FactoryAiProject = { owner: string; projectId: string; releaseId?: string }
export type FactoryAiRequest = FactoryAiProject & { jobId: string; prompt: string }

export function validFactoryAiPrompt(prompt: unknown): prompt is string {
  return typeof prompt === 'string' && prompt.length <= factoryAiPromptLimit && prompt.trim().length > 0
}
