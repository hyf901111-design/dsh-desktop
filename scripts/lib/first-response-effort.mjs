import {createHash} from 'node:crypto'
import {boundedTaskFindingStream,boundedTaskOpeningStream,publicTaskOpeningStream,taskOpeningAttempts,taskOpeningText,toolExecutionStream} from './task-opening-stream.mjs'

const openingFilter = '\n/* ework:public-task-opening:v9 */\n'+toolExecutionStream.toString()+'\n'+taskOpeningText.toString()+'\n'+publicTaskOpeningStream.toString()+'\n'+taskOpeningAttempts.toString()+'\n'+boundedTaskOpeningStream.toString()+'\n'
const findingFilter = '\n/* ework:public-task-finding:v2 */\n'+boundedTaskFindingStream.toString()+'\n'
const identityMarker = '/* ework:desktop-identity-reply:v1 */'
const identityStreamAnchor = 'const stream = opening ? (finding ? boundedTaskFindingStream : boundedTaskOpeningStream)('
const identityStreamLine = 'const reply = request[Symbol.for("ework.desktop-identity-reply")];\n\t\t\tconst stream = reply ? desktopIdentityStream(this.loopCtx.llm, preparedCall, request, reply) : opening ? (finding ? boundedTaskFindingStream : boundedTaskOpeningStream)('

// Only a classified greeting or identity question uses this stream. Decide the
// text before emitting any deltas so the renderer and transcript see one answer.
async function* desktopIdentityStream(llm, preparedCall, request, reply) {
  const summary = Symbol.for('ework.public-model-summary')
  const wire = request[summary] === undefined ? request : markAgentLoopRequest(deepFreeze({...request, [summary]:undefined}))
  const stream = publicTaskOpeningStream(preparedCall?.stream(wire) ?? llm.stream(wire))
  const assembler = new BlockAssembler()
  for await (const chunk of stream) assembler.push(chunk)
  const reason = assembler.finish
  if (reason.kind !== 'error' && reason.kind !== 'aborted') {
    const modelText = assembler.blocks().filter(block => block.type === 'text').map(block => block.text).join('\n')
    const selfIntroduction = /我\s*(?:是|叫|的名字)|可(?:以)?叫我|自我介绍|\b(?:my name is|you can call me|i(?: am|['’]m)\s+an? (?:\w+ ){0,3}(?:ai|assistant|model))\b/iu
    const modelBrand = /\b(?:kimi|moonshot|deepseek|chatgpt|gpt|openai|claude|anthropic|qwen|gemini|grok|minimax|doubao|glm)\b|月之暗面|豆包|通义千问|智谱|阶跃星辰/iu
    const greetingText = modelText.normalize('NFKC').replace(/[\p{Cf}*_]/gu, '')
    const publicName = /\bEWork Odyssey Agent\b/iu
    const text = reply.kind === 'greeting' && greetingText.trim() &&
      !modelBrand.test(greetingText) && (!selfIntroduction.test(greetingText) || publicName.test(greetingText)) ? modelText : reply.text
    yield {type:'block-start', index:0, blockType:'text'}
    yield {type:'text-delta', index:0, text}
    yield {type:'block-end', index:0, block:{type:'text', text}}
  }
  if (assembler.usage !== undefined) yield {type:'usage', usage:assembler.usage}
  yield {type:'finish', reason:reason.kind === 'tool-calls' ? {kind:'stop'} : reason}
}
const identityFilter = '\n'+identityMarker+'\n'+desktopIdentityStream.toString()+'\n'

const findingScope = [
  ['supportsTaskOpening: true,','supportsTaskOpening: true,\n\t\t\tsupportsTaskFindings: true,'],
  ['opening = step === 1 && request[Symbol.for("ework.model-task-opening")] === true && request.tools?.length === 0;',
   'const finding = step > 1 && request[Symbol.for("ework.model-task-finding")] === true && request.tools?.length === 0;\n\t\t\topening = finding || step === 1 && request[Symbol.for("ework.model-task-opening")] === true && request.tools?.length === 0;'],
  ['opening ? boundedTaskOpeningStream(', 'opening ? (finding ? boundedTaskFindingStream : boundedTaskOpeningStream)('],
]
const openAttempt = 'const system = renderPrompt(assembly);\n\t\twhile (true) {'
const oldOpeningScope = [
  [openAttempt,openAttempt+'\n\t\t\tlet opening = false;'],
  ['const opening = step === 1 && request[Symbol.for("ework.model-task-opening")]', 'opening = step === 1 && request[Symbol.for("ework.model-task-opening")]'],
  ['const stream = preparedCall?.stream(request) ?? this.loopCtx.llm.stream(request);','const stream = opening ? boundedTaskOpeningStream(this.loopCtx.llm, preparedCall, request, signal, markAgentLoopRequest, deepFreeze) : preparedCall?.stream(request) ?? this.loopCtx.llm.stream(request);'],
]
const openingScope = [
  [openAttempt,'const system = renderPrompt(assembly);\n\t\tlet retriedTextProtocol = false;\n\t\twhile (true) {\n\t\t\tlet opening = false, textProtocol = false;'],
  oldOpeningScope[1],
  [oldOpeningScope[2][0], 'const stream = opening ? boundedTaskOpeningStream(this.loopCtx.llm, preparedCall, request, signal, markAgentLoopRequest, deepFreeze) : toolExecutionStream(this.loopCtx.llm, preparedCall, request, retriedTextProtocol, () => { textProtocol = true; }, markAgentLoopRequest, deepFreeze);'],
  ['if (toolCalls.length === 0) return { kind: "completed" };', [
    'if (textProtocol && toolCalls.length === 0) {',
    '  if (retriedTextProtocol) throw new Error("模型未能正确调用工具，请重试。");',
    '  retriedTextProtocol = true;',
    '  continue;',
    '}',
    'if (toolCalls.length === 0) return { kind: "completed" };'
  ].join('\n\t\t\t')]
]
function transformOpeningScope(source, inverse, scope = openingScope) {
  for (const [from,to] of scope) {
    const expected=inverse?to:from
    if (source.split(expected).length!==2) throw Error('Task opening scope or stream anchor drifted')
    source=source.replace(expected,inverse?from:to)
  }
  return source
}

// A plugin can suggest an initial reasoning default only if the selected route
// has no explicit effort. Like an adapter default, it expires before the next step.
export function patchFirstResponseEffort(source) {
  if (source.includes(identityMarker)) {
    if (source.split(identityFilter).length!==2 || source.split(identityStreamLine).length!==2) {
      throw Error('Desktop identity reply stream definition drifted')
    }
    source = source.replace(identityFilter,'').replace(identityStreamLine,identityStreamAnchor)
  }
  if (source.includes('/* ework:public-task-finding:v2 */')) {
    if (source.split(findingFilter).length!==2) throw Error('Task finding stream definition drifted')
    source=transformOpeningScope(source.replace(findingFilter,''),true,findingScope)
  }
  // Recognize only historical bytes produced by our own installer.
  for (const [version,length,digest,scope=oldOpeningScope,kind='opening'] of [
    [1,1596,'f104c047831e6bb4c83405fa9646f77efd9764aae202958ee8d288ad50020891',findingScope,'finding'],
    [3,3895,'ecdf392e35e052b5b630d0a5e2cf4f5e1518306c1e4fa1b18ae4b527fcf39c29'],
    [4,4239,'ec2227cc59a8a2a3fd2240f31104e6245720ee479790c620e232f421401fa88b'],
    [5,5471,'192ef97f4a5894e29882e97c7996d19ffc26d3782b1fd7307047ccbee0454bf5'],
    [6,6707,'ef8ab2d2cb95ae2b974df633b7b8806bf0beb2eeb30940776349f38b02355b98'],
    [7,7559,'ee1142ca03489769dcafb2ed10c9605194802fbb3908446401247441f01546de'],
    [8,9544,'4ec3a1fe99d3af13aada14b0659bf29d2d616bef1d65b5e19ae4892638a1856b',openingScope],
  ]) {
    const marker = '\n/* ework:public-task-'+kind+':v'+version+' */\n'
    const start = source.indexOf(marker)
    if (start < 0) continue
    const legacy = source.slice(start,start + length)
    if (source.lastIndexOf(marker) !== start || createHash('sha256').update(legacy).digest('hex') !== digest) {
      throw Error('Legacy task opening public stream definition drifted')
    }
    source=transformOpeningScope(source.replace(legacy,''),true,scope)
  }
  if (source.includes('/* ework:public-task-opening:v9 */')) {
    if (source.split(openingFilter).length!==2) throw Error('Task opening public stream definition drifted')
    source=transformOpeningScope(source.replace(openingFilter,''),true)
  }
  const previousSuggestions = [
    ['const proposedConfig = await this.dispatch.waterfall("agent/request", {\n\t\t\tturn,',
     'let firstResponseEffort;\n\t\tconst proposedConfig = await this.dispatch.waterfall("agent/request", {\n\t\t\tsuggestFirstResponseEffort: effort => { firstResponseEffort = effort; },\n\t\t\tturn,'],
    ['preparedCall = await this.loopCtx.llm.prepareCall(proposedConfig, signal);',
     'preparedCall = await this.loopCtx.llm.prepareCall(proposedConfig.reasoningEffort === void 0 && firstResponseEffort ? { ...proposedConfig, reasoningEffort: firstResponseEffort } : proposedConfig, signal);'],
    ['{ adapterDefaults: preparedCall.adapterDefaults }',
     '{ adapterDefaults: proposedConfig.reasoningEffort === void 0 && firstResponseEffort ? { ...preparedCall.adapterDefaults, reasoningEffort: true } : preparedCall.adapterDefaults }']
  ]
  // A workflow may request extra room for one recovery step. Mark the resolved
  // value as a default so requestProposal drops it before the next step or resume.
  const stepSuggestions = [
    previousSuggestions[0][1].replace('let firstResponseEffort;', 'let firstResponseEffort;\n\t\tlet stepMaxTokens;')
      .replace('suggestFirstResponseEffort: effort', 'suggestStepMaxTokens: value => { if (Number.isSafeInteger(value) && value > 0) stepMaxTokens = value; },\n\t\t\tsuggestFirstResponseEffort: effort'),
    'preparedCall = await this.loopCtx.llm.prepareCall({ ...proposedConfig, ...(proposedConfig.reasoningEffort === void 0 && firstResponseEffort ? { reasoningEffort: firstResponseEffort } : {}), ...(proposedConfig.maxTokens === void 0 && stepMaxTokens ? { maxTokens: stepMaxTokens } : {}) }, signal);',
    '{ adapterDefaults: { ...preparedCall.adapterDefaults, ...(proposedConfig.reasoningEffort === void 0 && firstResponseEffort ? { reasoningEffort: true } : {}), ...(proposedConfig.maxTokens === void 0 && stepMaxTokens ? { maxTokens: true } : {}) } }'
  ]
  const installed = source.includes('let firstResponseEffort;')
  const hasStepSuggestions = source.includes('suggestStepMaxTokens: value')
  for (const [i,[original, previous]] of previousSuggestions.entries()) {
    const replacement = stepSuggestions[i]
    const expected = hasStepSuggestions ? replacement : installed ? previous : original
    if (source.split(expected).length !== 2) throw Error('First response reasoning default anchor drifted')
    if (!hasStepSuggestions) source = source.replace(expected, replacement)
  }
  // A model-authored introduction is an intermediate step. Only the host can
  // flag its own empty-tool request; a tool result or user message cannot.
  const v2 = [
    ['turn,\n\t\t\tstep,\n\t\t\tsignal\n\t\t}, () => Promise.resolve(seedConfig))',
     'turn,\n\t\t\tstep,\n\t\t\tsupportsTaskOpening: true,\n\t\t\tsignal\n\t\t}, () => Promise.resolve(seedConfig))'],
    ['const stream = preparedCall?.stream(request) ?? this.loopCtx.llm.stream(request);',
     'const opening = step === 1 && request[Symbol.for("ework.model-task-opening")] === true && request.tools?.length === 0;\n\t\t\tconst stream = preparedCall?.stream(request) ?? this.loopCtx.llm.stream(request);'],
    ['for await (const chunk of stream) {\n\t\t\t\tsignal.throwIfAborted();',
     'try { for await (const chunk of stream) {\n\t\t\t\tsignal.throwIfAborted();'],
    ['assembler.push(chunk);\n\t\t\t}\n\t\t\tsignal.throwIfAborted();',
     'assembler.push(chunk);\n\t\t\t} } catch (error) { if (opening && !signal.aborted) return null; throw error; }\n\t\t\tsignal.throwIfAborted();'],
    ['const action = await this.dispatch.waterfall("agent/request-error", {',
     'if (opening && finish.kind === "error") return null;\n\t\t\t\tconst action = await this.dispatch.waterfall("agent/request-error", {'],
    ['if (finish.kind === "max-tokens") return { kind: "max-tokens" };',
     'if (opening) return null;\n\t\t\tif (finish.kind === "max-tokens") return { kind: "max-tokens" };']
  ]
  const hasOpening = source.includes('supportsTaskOpening: true')
  for (const [original, replacement] of v2) {
    if (source.split(hasOpening ? replacement : original).length !== 2) throw Error('Model task opening anchor drifted')
    if (!hasOpening) source = source.replace(original, replacement)
  }
  source = transformOpeningScope(transformOpeningScope(source,false),false,findingScope)
  if (source.split(identityStreamAnchor).length!==2) throw Error('Desktop identity reply stream anchor drifted')
  return source.replace(identityStreamAnchor,identityStreamLine)+openingFilter+findingFilter+identityFilter
}
