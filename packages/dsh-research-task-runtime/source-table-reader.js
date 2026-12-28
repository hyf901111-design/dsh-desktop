// Preview-only table readers leave the signed table markup in place. These
// controls share the same geometry in light, dark and compact workbenches.
export const tableReaderControls=`
 :host{
  --rule:var(--sherlock-border,#8884);--quiet:color-mix(in srgb,var(--sherlock-muted) 78%,var(--sherlock-text));
  --ink:color-mix(in srgb,var(--sherlock-control-primary) 68%,var(--sherlock-text));
  --wash:color-mix(in srgb,var(--ink) 8%,transparent);--bg:var(--sherlock-bg,#fff);
  color:var(--sherlock-text);font:13px/1.45 var(--sherlock-font-sans,system-ui);font-variant-numeric:tabular-nums;
  container:detail / inline-size;display:block
 }
 *,*::before,*::after{box-sizing:border-box;min-width:0}
 [hidden]{display:none!important}
 :is(button,select){
  font:inherit;color:inherit;background:transparent;height:28px;border-radius:5px;border:0;
  padding:3px 8px;cursor:pointer;font-variant-numeric:tabular-nums;line-height:20px;margin:0
 }
 button:not(:disabled):hover,select:hover{background:var(--wash)}
 button:disabled{opacity:.35;cursor:default}
 :is(button,select):focus-visible{outline:2px solid var(--ink);outline-offset:-2px}
 .bar{display:flex;align-items:center;gap:4px 10px;justify-content:space-between;flex-wrap:wrap;padding-bottom:5px;border-bottom:1px solid var(--rule)}
 .views,.time{display:flex;align-items:center;gap:2px;flex:none}
 .views button{position:relative;min-width:42px;color:var(--quiet);padding:3px 7px 5px}
 .views [aria-selected=true]{color:var(--sherlock-text);font-weight:620}
 .views [aria-selected=true]::after{
  content:'';position:absolute;inset:auto 10% 0;height:2px;background:var(--sherlock-control-primary);pointer-events:none
 }
 .time{margin-inline-start:auto;max-width:100%;gap:0}
 .time select{appearance:auto;padding:2px 3px;font-weight:550}
 .time button{display:grid;place-items:center;padding:0;width:28px;height:28px}
 .time button::before{content:"";width:7px;height:7px;border:solid currentColor;border-width:1.6px 1.6px 0 0;transform:translateX(1px) rotate(-135deg)}
 .time .next::before{transform:translateX(-1px) rotate(45deg)}
`

export function installTableReader(html,encoded,plan,mount,style,tableStyle=''){
 const outer=`<style data-period-reader-style>
 @layer ework-workbench.ework-workbench{
 body[data-period-view]{height:auto!important;min-height:100%!important;overflow:auto!important;reading-flow:flex-visual}
 body[data-period-view]>section[data-period-reader]{flex:none!important;max-width:100%!important;display:block!important}
 body[data-period-view=values]>:is(.terminal-table-toolbar,.market-table-wrap,.terminal-table-pagination,.terminal-table-readout,[data-row-reader],details:has(.terminal-table-readout)){display:none!important}
 body[data-period-view=values]>section[data-period-reader]:is([data-dated-reader=trading-calendar],[data-dated-reader=curve],[data-dated-reader=releases]){
  display:flex!important;flex-direction:column;flex:1 0 auto!important
 }
 /* Allocate the space left by the actual controls and note. A fixed
    percentage clipped additional rows while leaving room below the table. */
 body[data-period-view=source]{height:100%!important}
 body[data-period-view=source]>section[data-period-reader]{margin-bottom:8px!important}
 body[data-period-view=source]>.terminal-table-toolbar{order:1!important;margin:0 0 6px!important;align-items:center!important;flex-wrap:wrap!important;gap:5px!important}
 body[data-period-view=source]>.terminal-table-toolbar input[data-market-search]{
  flex:1 1 64px!important;min-width:60px!important;max-width:360px!important;width:auto!important;
  padding:3px 7px!important;background:var(--sherlock-surface-muted)!important;border-color:transparent!important
 }
 body[data-period-view=source]>.terminal-table-toolbar [data-market-count]{font-size:11px;color:var(--sherlock-muted)}
 body[data-period-view=source]>.terminal-table-toolbar .table-move{margin-left:auto!important}
 body[data-period-view=source]>.market-table-wrap{order:2!important;flex:0 1 auto!important;min-height:var(--reader-minimum,54px)!important;max-height:none!important}
 body[data-period-view=source]>.terminal-table-pagination{order:3!important;flex-wrap:wrap!important}
 body[data-period-view=source]>details:has(.terminal-table-readout){order:4!important}
 /* Keep the time axis separate from the methodology and original units. */
 body[data-period-view=values]:has(>:is([data-dated-reader=daily-quotes],[data-dated-reader=fund-nav]))>[data-component-body]{
  border-top:1px solid var(--sherlock-border);padding-top:8px;font-size:12px!important;line-height:1.55!important
 }
 /* Keep the title and period selector first, even with a long report note. */
 body[data-period-view]>[data-component-body]{order:5!important;margin:8px 0 0!important}
 body[data-period-view]>.market-footer{order:6!important}
 ${tableStyle}
 }
 </style>`
 const code=JSON.stringify(plan).replace(/</gu,'\\u003c').replace(/\u2028/gu,'\\u2028').replace(/\u2029/gu,'\\u2029')
 const run='('+mount.toString()+')('+code+','+JSON.stringify(style)+')'
 // Older hosts place the inert model after the closing body tag. Run
 // after both payloads and before the refresh bridge's first snapshot.
 const end=html.lastIndexOf('</body>')
 const after=html.indexOf(encoded+'</script>')
 if(end<0||after<0)return html
 const at=Math.max(end,after+encoded.length+'</script>'.length)
 return html.slice(0,at)+outer+'<script>'+run+'</script>'+html.slice(at)
}
