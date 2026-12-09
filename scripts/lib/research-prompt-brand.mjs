export function patchResearchPromptBrand(source) {
  const marker = '/* ework:research-prompt-brand:v1 */'
  if (source.includes(marker)) {
    return source.replace('researchPromptPrefix(text) && research.text===text', '/^␞(?:EWORK_ODYSSEY|SHERLOCK)_RESEARCH_FILES_V1 /u.test(text) && research.text===text')
  }
  const exact = (before, after) => {
    if (source.split(before).length !== 2) throw Error('Research prompt brand anchor drifted: ' + before)
    source = source.replace(before, after)
  }
  exact('const RESEARCH_PROMPT_PREFIX = "␞SHERLOCK_RESEARCH_FILES_V1 ";', `${marker}
        const RESEARCH_PROMPT_PREFIX = "␞EWORK_ODYSSEY_RESEARCH_FILES_V1 ";
        function researchPromptPrefix(text) {
            return /^␞(?:EWORK_ODYSSEY|SHERLOCK)_RESEARCH_FILES_V1 /u.exec(text)?.[0];
        }`)
  exact('if (!source.startsWith(RESEARCH_PROMPT_PREFIX)) return { text: source, files: [] };',
    'const prefix = researchPromptPrefix(source);\n            if (!prefix) return { text: source, files: [] };')
  exact('indexOf(RESEARCH_PROMPT_SUFFIX, RESEARCH_PROMPT_PREFIX.length);', 'indexOf(RESEARCH_PROMPT_SUFFIX, prefix.length);')
  exact('JSON.parse(source.slice(RESEARCH_PROMPT_PREFIX.length, suffix))', 'JSON.parse(source.slice(prefix.length, suffix))')
  return source.replace('text.startsWith(RESEARCH_PROMPT_PREFIX) && research.text===text', '/^␞(?:EWORK_ODYSSEY|SHERLOCK)_RESEARCH_FILES_V1 /u.test(text) && research.text===text')
}
