import { compareDemoName, compareDraftTitle } from '../../../../packages/dsh-research-task-runtime/document-compare-guide-copy.js'

const draftStyles = `<style id="draft-import-layout">
  #workspace { display: flex; flex-direction: column; }
  .document-review { flex: 1 1 0; }
  .file-pair { padding: 12px; gap: 10px; }
  .file-slot, .file-slot + .file-slot {
    padding: 10px 12px; min-height: 86px; gap: 5px;
    background: var(--surface); border: 1px solid var(--line); border-radius: 10px;
  }
  .file-caption { font-size: 12px; font-weight: 600; }
  .file-name {
    min-height: 34px; margin-left: 0; padding: 0 8px;
    background: var(--control); border-radius: 6px;
  }
  #inspector {
    flex: 0 1 210px; border-left: 0; border-top: 1px solid var(--line);
  }
  .review-actions .inspector-toggle { width: auto; padding-inline: 6px; }
</style>`

const workspace = '<div id="workspace" class="workspace">'
const closedWorkspace = '<div id="workspace" class="workspace inspector-hidden">'
const inspector = '<aside id="inspector" class="inspector" aria-label="审阅面板">'
const closedInspector = '<aside id="inspector" class="inspector" aria-label="差异列表" hidden>'
const reviewToggle = 'aria-controls="inspector" aria-expanded="true"><span data-icon="panel"></span>'
const closedToggle = 'aria-controls="inspector" aria-expanded="false"><span data-icon="panel"></span>差异列表'
const appName = `class="compare-app" aria-label="${compareDemoName}"`
const draftName = `class="compare-app" aria-label="${compareDraftTitle}"`
const exportCsv = 'aria-label="导出差异 CSV" title="导出差异 CSV" disabled><span data-icon="export"></span><span class="export-label">导出差异 CSV'
const exportDraft = exportCsv.replaceAll('导出差异 CSV', '导出差异')

function replaceMarkup(html: string, before: string, after: string) {
  if (!html.includes(before)) throw Error('文档比对演示的应用布局已变化。')
  return html.replace(before, () => after)
}

export function buildDocumentCompareDraft(template: string) {
  return [
    ['</head>', draftStyles + '\n</head>'],
    [appName, draftName],
    [exportCsv, exportDraft],
    [workspace, closedWorkspace],
    [inspector, closedInspector],
    ['aria-label="审阅面板" title="审阅面板"', 'aria-label="差异列表" title="差异列表"'],
    [reviewToggle, closedToggle],
  ].reduce((html, [before, after]) => replaceMarkup(html, before!, after!), template)
}

export const documentCompareRevision = [
  { edits: [[draftStyles + '\n', ''], [draftName, appName]],
    source: '- .file-pair { padding: 12px; }\n- .file-slot { min-height: 86px; }' },
  { edits: [[closedWorkspace, workspace], [closedInspector, '<aside id="inspector" class="inspector" aria-label="变更审阅">']],
    source: '+ ' + workspace + '\n+ <aside id="inspector" class="inspector" aria-label="变更审阅">' },
  { edits: [['aria-label="差异列表" title="差异列表"', 'aria-label="审阅面板" title="审阅面板"'],
      [closedToggle, reviewToggle], ['aria-selected="true">差异</button>', 'aria-selected="true">变更审阅</button>']],
    source: '+ <button id="diff-tab" role="tab" aria-selected="true">变更审阅</button>' },
  { edits: [[exportDraft, exportCsv]],
    source: '+ <button id="export" type="button">导出差异 CSV</button>' },
] as const

export function reviseDocumentCompareDraft(html: string, step: (typeof documentCompareRevision)[number]) {
  return step.edits.reduce((next, [before, after]) => replaceMarkup(next, before, after), html)
}

export function documentCompareDraftSource(html: string) {
  const markup = html.slice(html.indexOf('<main '), html.indexOf('</main>') + '</main>'.length)
  return (markup + '\n\n' + draftStyles).split('\n')
}
