import { deepSeekFlash } from '../../packages/dsh-research-task-runtime/deepseek-flash.js'
// Agent Plan enterprise aliases; IDs are an allowlist, never arbitrary endpoints.
const M = 1024000
// Context, output ceilings and input modalities come from the enterprise Agent Plan Pi catalog.
// https://docs.volcengine.com/docs/ark/agent-plan-enterprise-pi?lang=zh
export const ARK_TEXT_MODELS = [
  ['doubao-seed-2.1-pro', 'Doubao Seed 2.1 Pro', M, 256000, 250, true],
  ['doubao-seed-evolving', 'Doubao Seed Evolving', M, 256000, 250, true],
  ['doubao-seed-2.1-lite', 'Doubao Seed 2.1 Lite', M, 256000, 50, true],
  ['doubao-seed-2.0-mini', 'Doubao Seed 2.0 Mini', 256000, 128000, 25, true],
  ['kimi-k3.1-pro', 'Kimi K3.1 Pro', M, M, 700, true],
  ['minimax-m4', 'MiniMax M4', 1049000, 256000, 200, true],
  [deepSeekFlash.id, deepSeekFlash.name, M, 384000, 250, true],
  ['deepseek-v4.1-flash-economy', 'DeepSeek V4.1 Flash Economy', M, 384000, 200, true],
  ['deepseek-v4-flash', 'DeepSeek V4 Flash', M, 384000, 50],
  ['glm-5.3', 'GLM 5.3', M, 128000, 450],
  ['glm-5.4', 'GLM 5.4', 1048576, 128000, 450, true],
  ['glm-5.3-flash', 'GLM 5.3 Flash', M, 128000, 50, true],
  ['deepseek-v4-pro', 'DeepSeek V4 Pro', M, 384000, 550]
].map(([id, name, contextWindow, maxOutputTokens, unitsPerToken, supportsImageInput = false]) => ({ id, name, contextWindow, maxOutputTokens, unitsPerToken, supportsImageInput }))
export const ARK_PLAN_BASE = 'https://ark.cn-beijing.volces.com/api/plan/v3'
