import {
  compareAnalysisTab, compareDemoName, compareDraftTitle,
} from '../../../../packages/dsh-research-task-runtime/document-compare-guide-copy.js'

const demoStyles = `<style id="demo-review-layout">
  @media (min-width: 520px) and (max-width: 740px) {
    .workspace { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 1fr); }
    .workspace.inspector-hidden { grid-template-columns: minmax(0, 1fr); }
    .inspector { border-left: 1px solid var(--line); border-top: 0; }
    .filter-button { gap: 3px; padding-inline: 2px; font-size: 11px; }
  }
</style>`

const appName = `class="compare-app" aria-label="${compareDemoName}"`
const draftName = `class="compare-app" aria-label="${compareDraftTitle}"`
const differenceTab = '            <button id="diff-tab" type="button" role="tab" aria-controls="diff-panel" aria-selected="true">差异列表</button>'
const templateAnalysisTab = '            <button id="ai-tab" type="button" role="tab" aria-controls="ai-panel" aria-selected="false" tabindex="-1">AI 解读</button>'
const analysisTab = templateAnalysisTab.replace('AI 解读', compareAnalysisTab)
const analysisShortcut = '          <div class="inspector-footer"><button class="review-primary" id="analyse" type="button" disabled><span data-icon="sparkle"></span>AI 解读差异</button></div>'

function replaceMarkup(html: string, before: string, after: string) {
  if (!html.includes(before)) throw Error('文档比对演示的应用布局已变化。')
  return html.replace(before, () => after)
}

export function buildDocumentCompareDraft(template: string) {
  let html = replaceMarkup(template, '</head>', demoStyles + '\n</head>')
  html = replaceMarkup(html, appName, draftName)
  html = replaceMarkup(html, 'class="inspector" aria-label="审阅面板"', 'class="inspector" aria-label="差异列表"')
  html = replaceMarkup(html, differenceTab.replace('>差异列表<', '>差异<'), differenceTab)
  html = replaceMarkup(html, templateAnalysisTab, analysisTab)
  return replaceMarkup(html, analysisShortcut + '\n', '')
}

export function documentCompareDraftSource(html: string) {
  const markup = html.slice(html.indexOf('<main '), html.indexOf('</main>') + '</main>'.length)
  // Show the real controls as they are added, without scrolling through the
  // entire template and style sheet. The saved draft still contains all of it.
  return markup.split('\n').filter(line =>
    /<main |aria-label="选择[旧新]稿"|id="(?:sync|documents|diff-tab|ai-tab|filters|ai-content)"/u.test(line)
  )
}
