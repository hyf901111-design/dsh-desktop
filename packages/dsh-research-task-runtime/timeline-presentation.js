export const TIMELINE_PRESENTATION_CSS=`
@layer ework-workbench{
body[data-sherlock-template="timeline"]{margin:0!important;padding:12px 16px 16px!important;box-sizing:border-box!important;min-height:336px!important;display:flex!important;flex-direction:column;gap:12px;overflow:auto!important;min-width:0;}
body[data-sherlock-template="timeline"] .activity-heading{display:flex;align-items:center;gap:12px;flex-wrap:wrap;min-width:0;}
body[data-sherlock-template="timeline"] .activity-heading strong{font-size:16px!important;font-weight:700!important;line-height:24px!important;overflow-wrap:anywhere;}
body[data-sherlock-template="timeline"] .activity-range{margin-left:auto;border-radius:4px;background:var(--sherlock-control-bg);color:var(--sherlock-control-muted,var(--sherlock-muted));font-size:11px!important;line-height:17px!important;padding:2px 8px;max-width:100%;overflow-wrap:anywhere;}
body[data-sherlock-template="timeline"] .activity-list{display:flex;flex-direction:column;gap:12px;max-height:480px;overflow:auto;min-width:0;margin:0;padding:0;}
body[data-sherlock-template="timeline"] .activity-section{display:flex;flex-direction:column;gap:9px;min-width:0;}
body[data-sherlock-template="timeline"] .activity-section h3{margin:0!important;padding:2px 0 4px!important;font-size:11px!important;line-height:16px!important;color:var(--sherlock-muted);border-bottom:1px solid var(--sherlock-border);}
body[data-sherlock-template="timeline"][data-wide-date]{--activity-date-width:77px;}
body[data-sherlock-template="timeline"] .activity-row{position:relative;display:grid;grid-template-columns:var(--activity-date-width,44px) minmax(0,1fr);column-gap:24px;align-items:start;min-width:0;padding:0;border:0;background:transparent;}
body[data-sherlock-template="timeline"] .activity-row:not(:last-child)::before{content:"";position:absolute;left:calc(var(--activity-date-width,44px) + 12.5px)!important;top:6px;bottom:-18px;width:1px!important;background:var(--sherlock-chart-grid,var(--sherlock-border))!important;}
body[data-sherlock-template="timeline"] .activity-row::after{content:"";position:absolute;left:calc(var(--activity-date-width,44px) + 10px);top:6px;width:6px;height:6px;border-radius:50%;background:color-mix(in srgb,var(--sherlock-muted) 64%,var(--sherlock-bg));pointer-events:none;}
body[data-sherlock-template="timeline"] .activity-row[data-selected="true"]::after{background:var(--sherlock-control-primary);}
body[data-sherlock-template="timeline"] .activity-dot{display:none!important;}
body[data-sherlock-template="timeline"] .activity-time{display:block;text-align:right;color:var(--sherlock-muted);font-size:11px!important;line-height:18px!important;overflow-wrap:anywhere;}
body[data-sherlock-template="timeline"] .activity-date,body[data-sherlock-template="timeline"] .activity-offset{display:block;font-size:10px!important;line-height:15px!important;}
body[data-sherlock-template="timeline"] .activity-details{min-width:0;border:0;margin:0;padding:0;}
body[data-sherlock-template="timeline"] .activity-summary{display:flex;flex-direction:column;gap:4px;cursor:pointer;padding:0!important;margin:0!important;background:transparent!important;border:0!important;list-style:none;color:var(--sherlock-text)!important;line-height:18px!important;}
body[data-sherlock-template="timeline"] .activity-summary::-webkit-details-marker{display:none;}
body[data-sherlock-template="timeline"] .activity-title{font-weight:700!important;font-size:12px!important;line-height:18px!important;overflow-wrap:anywhere;}
body[data-sherlock-template="timeline"] .activity-title-line{display:flex;align-items:baseline;flex-wrap:wrap;gap:3px 8px;min-width:0;}
body[data-sherlock-template="timeline"] .activity-event-status{--activity-tone:var(--sherlock-muted);padding:0 5px;border-radius:4px;background:color-mix(in srgb,var(--activity-tone) 14%,transparent);color:var(--sherlock-text);font-size:10px!important;line-height:16px!important;overflow-wrap:anywhere;}
body[data-sherlock-template="timeline"] .activity-event-status[data-status-tone="upcoming"]{--activity-tone:var(--sherlock-control-primary);}
body[data-sherlock-template="timeline"] .activity-event-status[data-status-tone="tentative"]{background:transparent;outline:1px dashed var(--sherlock-border);}
body[data-sherlock-template="timeline"] .activity-description{font-size:11px!important;line-height:17px!important;font-weight:400;color:var(--sherlock-muted)!important;white-space:pre-wrap;overflow-wrap:anywhere;}
body[data-sherlock-template="timeline"] .activity-fields{border-top:1px solid var(--sherlock-border);margin-top:8px;padding-top:8px;min-width:0;}
body[data-sherlock-template="timeline"] .activity-fields p,body[data-sherlock-template="timeline"] .activity-footer p{margin:0 0 4px!important;padding:0!important;font-size:11px!important;line-height:17px!important;white-space:pre-wrap;overflow-wrap:anywhere;}
body[data-sherlock-template="timeline"] .activity-fields a{overflow-wrap:anywhere;}
body[data-sherlock-template="timeline"] .activity-row[data-selected="true"] .activity-title{color:var(--sherlock-control-primary)!important;}
body[data-sherlock-template="timeline"] #activity-latest{align-self:flex-start;min-height:28px!important;height:28px!important;padding:5px 12px!important;font-size:12px!important;line-height:18px!important;border:0!important;border-radius:4px!important;background:var(--sherlock-control-bg)!important;color:var(--sherlock-control-text)!important;}
body[data-sherlock-template="timeline"] .activity-footer{font-size:11px;color:var(--sherlock-muted);min-width:0;}
body[data-sherlock-template="timeline"] .activity-footer:empty,body[data-sherlock-template="timeline"] .activity-status:empty{display:none;}
}
`;

// Loaded after the template rules, in the same nested layer as saved overrides.
export const WORKBENCH_TIMELINE_CSS=`
@layer ework-workbench {
/* Separate the dated record rail, expanded fields and provenance, including
   saved timeline documents whose own presentation predates this layout. */
html body[data-sherlock-template="timeline"]{
 min-height:0!important;padding:8px 10px 10px!important;gap:10px!important;
 --activity-date-width:59px!important;font-variant-numeric:tabular-nums!important
}
html body[data-sherlock-template="timeline"]:is([data-wide-date],:has(.activity-date),:has(.activity-offset)){--activity-date-width:76px!important}
html body[data-sherlock-template="timeline"] .activity-heading[data-default-heading]:not(:has(.activity-range)),
html body[data-sherlock-template="timeline"] .activity-heading[data-default-heading] strong,
html body[data-sherlock-template="timeline"] #activity-latest:disabled{display:none!important}
html body[data-sherlock-template="timeline"] .activity-heading{padding-bottom:7px!important;border-bottom:1px solid var(--sherlock-border)!important}
html body[data-sherlock-template="timeline"] .activity-heading strong{font-size:13px!important;line-height:20px!important;font-weight:600!important}
html body[data-sherlock-template="timeline"] .activity-list{flex:none!important;gap:0!important}
html body[data-sherlock-template="timeline"] .activity-section{gap:0!important}
html body[data-sherlock-template="timeline"] .activity-section:not(:first-child){margin-top:12px!important}
html body[data-sherlock-template="timeline"] .activity-section h3{margin-bottom:8px!important}
html body[data-sherlock-template="timeline"] .activity-row:not(:last-child){margin-bottom:18px!important}
html body[data-sherlock-template="timeline"] .activity-row:not(:last-child)::before{bottom:-23px!important}
html body[data-sherlock-template="timeline"] .activity-row:not(:last-child) .activity-details{position:relative!important}
html body[data-sherlock-template="timeline"] .activity-row:not(:last-child) .activity-details::after{content:""!important;position:absolute!important;left:0!important;right:0!important;bottom:-9px!important;height:1px!important;background:var(--sherlock-border)!important}
html body[data-sherlock-template="timeline"] .activity-time{color:var(--sherlock-text)!important;font-weight:500!important;white-space:normal!important}
html body[data-sherlock-template="timeline"] .activity-date{font-size:11px!important;color:var(--sherlock-muted)!important;white-space:nowrap!important}
html body[data-sherlock-template="timeline"] .activity-offset{display:inline!important;margin-left:3px!important;color:var(--sherlock-muted)!important}
html body[data-sherlock-template="timeline"] .activity-time:has(.activity-offset){display:flex!important;justify-content:flex-end!important;flex-wrap:wrap!important;align-items:baseline!important}
html body[data-sherlock-template="timeline"] .activity-time .activity-date{order:1!important;flex-basis:100%!important}
html body[data-sherlock-template="timeline"] details.activity-details>summary.activity-summary{padding:0 17px 0 0!important}
html body[data-sherlock-template="timeline"] details.activity-details>summary.activity-summary::before{inset-inline-start:auto!important;right:0!important;top:3px!important;color:var(--sherlock-muted)!important}
html body[data-sherlock-template="timeline"] .activity-summary:hover .activity-title{color:var(--sherlock-control-primary)!important}
html body[data-sherlock-template="timeline"] .activity-title{font-weight:600!important}
html body[data-sherlock-template="timeline"] .activity-title-line>*{min-width:0!important;max-width:100%!important}
html body[data-sherlock-template="timeline"] .activity-event-status{font-size:11px!important;line-height:17px!important;white-space:normal!important}
html body[data-sherlock-template="timeline"] .activity-event-status[data-status-tone=recorded]{flex-basis:100%!important;background:none!important;padding:0!important;color:var(--sherlock-muted)!important}
html body[data-sherlock-template="timeline"] .activity-fields{background:var(--sherlock-surface-muted)!important;padding:6px 8px!important;border:0!important;margin-top:6px!important}
html body[data-sherlock-template="timeline"] .activity-footer{border-top:1px solid var(--sherlock-border)!important;padding-top:7px!important}
html body[data-sherlock-template="timeline"] :is(.activity-footer,.activity-fields)>p{margin:0!important}
html body[data-sherlock-template="timeline"] .activity-footer:not(:has(p:not(:empty))){display:none!important}
html body[data-sherlock-template="timeline"] #activity-latest{align-self:flex-end!important;padding:3px 5px!important;height:24px!important;min-height:24px!important;font-size:11px!important;color:var(--sherlock-control-primary)!important;background:transparent!important}
html body[data-sherlock-template="timeline"] #activity-latest:hover{background:var(--sherlock-control-bg)!important}
}
`;
