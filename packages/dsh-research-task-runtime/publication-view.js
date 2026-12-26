const css=`
@layer ework-workbench.ework-workbench{
 body[data-publications] :is(.journal-index,.journal-directory,.journal-scope) [hidden],
 body[data-publications] :is(.journal-directory:not([open]),.journal-scope[hidden]){display:none!important}
 body[data-publications] .journal-directory input[type=search]{width:100%!important;min-height:31px!important;flex:none!important}
 body[data-publications] .journal-directory :is(.journal-facets button,.journal-close),
 body[data-publications] .controls :is(.journal-index,#expand),
 body[data-publications] :is(.journal-directory .journal-time,.journal-window select){
  border:0!important;box-shadow:none!important;border-radius:4px!important;min-height:28px!important;
  padding:3px 7px!important;background:transparent!important;color:var(--sherlock-text)!important
 }
 body[data-publications] .journal-issue summary{min-height:24px!important;line-height:22px!important}
 body[data-publications] .controls #search{min-height:28px!important}
 body[data-publications] .controls #search,
 body[data-publications] .journal-directory input[type=search]{
  border:1px solid transparent!important;box-shadow:none!important;border-radius:4px!important;
  min-width:0!important;background:var(--sherlock-control-bg)!important
 }
 body[data-publications] :is(.controls #search,.journal-directory input[type=search]):focus{
  border-color:var(--journal-link)!important
 }
 body[data-publications] .journal-directory :is(.journal-facets button,.journal-close):hover,
 body[data-publications] .controls :is(.journal-index,#expand):is(:hover,[aria-pressed=true]),
 body[data-publications] :is(.journal-directory .journal-time,.journal-window select):hover{
  background:var(--journal-tint)!important;color:var(--journal-link)!important
 }
 body[data-publications] .journal-window select{
  max-width:calc(100% - 48px)!important;min-width:0!important;field-sizing:content;cursor:pointer
 }
 body[data-publications] .journal-window [hidden]{display:none!important}
 body[data-publications] .months button[data-no-match]:not([aria-pressed=true]){color:var(--journal-dim)!important}
 body[data-publications] .journal-matches:has(> #count[hidden]):has(>.journal-reset[hidden]){display:none!important}
 body[data-publications] .journal-directory .journal-index-row{
  min-width:0!important;display:flex!important;align-items:baseline!important;justify-content:space-between!important;gap:12px!important;
  height:auto!important;min-height:34px!important;padding:7px 5px!important;
  font-size:13px!important;font-weight:450!important;line-height:19px!important;white-space:normal!important;
  border:0!important;border-bottom:1px solid var(--journal-rule)!important;
  background:transparent!important;color:var(--sherlock-text)!important;box-shadow:none!important;
  text-align:left!important;border-radius:0!important
 }
 body[data-publications] .journal-directory .journal-index-row:is(:hover,:focus-visible),
 body[data-publications] .journal-index[data-filtered]{
  color:var(--journal-link)!important;background:var(--journal-tint)!important
 }
 body[data-publications] .journal-directory .journal-index-row:focus-visible{outline-offset:-2px}
 body[data-publications] .journal-scope button{
  background:none!important;box-shadow:none!important;color:var(--journal-link)!important;
  border:none!important;margin-left:auto!important;min-height:24px!important;height:auto!important;padding:2px 4px!important
 }
 @media(max-width:379px){
  body[data-publications] .controls :is(.journal-index,#expand) span{display:none!important}
  body[data-publications] .controls :is(.journal-index,#expand){min-width:42px!important;padding-inline:6px!important}
 }
}
/* Keep search and display actions as two groups. The sticky period is
   stronger than an article divider, even when every result has one date. */
@layer ework-workbench.ework-workbench{
 body[data-publications] .controls #search{max-width:clamp(310px,50%,480px)!important}
 body[data-publications] .controls #expand{margin-inline-start:auto!important}
 body[data-publications] .journal-matches.one-period,
 body[data-publications] .research-feed>.journal-period{
  background:color-mix(in srgb,var(--sherlock-text) 5%,var(--sherlock-bg))!important;
  border-block:0!important;padding-inline:6px!important;margin-inline:-6px!important;min-height:30px!important;width:auto!important
 }
 body[data-publications] .journal-window{margin:0!important;border-bottom:0!important}
 body[data-publications] .research-feed>.journal-period::after{display:none!important}
 body[data-publications] .research-feed>.journal-period+article,
 body[data-publications] .research-feed>article:first-child{border-top:0!important}
 body[data-publications] .journal-names[data-fit] :is(button:not(.more),span){white-space:nowrap!important}
 body[data-publications] .journal-names[data-fit]{width:max-content!important;white-space:nowrap!important;max-width:none!important}
 body[data-publications] .journal-names[data-fit] .more{position:absolute!important}
 @media(min-width:530px) and (max-width:799px){
  body[data-publications] .feed-copy h2{text-wrap:balance!important}
 }
 @media(min-width:800px){
  body[data-publications][data-compact-feed]{--journal-credits:37%}
  body[data-publications] .feed-copy{
   display:grid!important;grid-template-columns:minmax(0,1fr) clamp(194px,var(--journal-credits,27%),340px)!important;
   column-gap:30px!important;align-items:start!important
  }
  body[data-publications] .feed-copy h2{text-wrap:pretty!important}
  /* Keep the identifier next to its title. A long byline must not
     push it to the baseline of an unrelated column. */
  body[data-publications] .feed-copy:not([data-roster]):has(>.journal-doi:not([hidden])){
   grid-template-columns:minmax(0,1fr) clamp(245px,39%,520px)!important;
   grid-template-rows:max-content max-content 1fr!important
  }
  body[data-publications] .feed-copy:not([data-roster]):has(>.journal-doi:not([hidden])) .journal-names{
   grid-column:2!important;grid-row:1/-1!important
  }
  body[data-publications] .journal-doi{grid-column:1!important;grid-row:2!important}
  body[data-publications] .journal-names{margin:0!important;position:relative!important;align-self:stretch!important}
  body[data-publications] .journal-names:not([data-fit])::before{
   content:'';width:1px;position:absolute;inset-block:2px;inset-inline-start:-15px;
   background:var(--journal-rule)!important
  }
 }
}
/* A long byline should read across the available width. Do not reserve
   a title-height column alongside dozens of names. */
@layer ework-workbench.ework-workbench{
 @media(min-width:493px){
  body[data-publications] article.research-feed-item:not(.single-column):has(.feed-meta time:only-child){
   grid-template-columns:76px minmax(0,1fr)!important
  }
  body[data-publications] .feed-meta time:only-child{font-size:12px!important}
 }
 body[data-publications] :is(.byline-heading,.byline-people){display:contents}
 body[data-publications] .byline-heading strong{display:none}
 body[data-publications] .feed-copy[data-roster]{
  display:grid!important;grid-template-columns:minmax(0,1fr)!important;grid-template-rows:auto!important;
  column-gap:0!important;row-gap:0!important
 }
 body[data-publications] article.research-feed-item:focus-within:has(.feed-copy[data-roster]){
  background:transparent!important
 }
 body[data-publications] .feed-copy[data-roster] .journal-names{
  grid-column:1!important;grid-row:3!important;margin:6px 0 0!important;
  display:flex!important;flex-direction:column!important;min-width:0!important;gap:5px!important
 }
 body[data-publications] .feed-copy[data-roster] .journal-names::before{display:none!important}
 body[data-publications] .feed-copy[data-roster] .byline-heading{
  display:flex;align-items:center;gap:8px;order:-1;justify-content:space-between;
  border-bottom:1px solid var(--journal-rule);min-height:28px;background:var(--sherlock-bg);
  position:sticky;top:calc(var(--journal-toolbar,36px) + 32px);z-index:1;
  box-shadow:0 -6px 0 var(--sherlock-bg)
 }
 body[data-publications] .feed-copy[data-roster] .byline-heading strong{
  display:block;font-size:12px;font-weight:540;color:var(--journal-dim)
 }
 body[data-publications] .feed-copy[data-roster] .byline-people{
  display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,150px),1fr));gap:2px 14px
 }
 body[data-publications][data-issue-pages] .feed-copy[data-roster] .byline-people{
  row-gap:var(--name-gap,2px)
 }
 body[data-publications] .feed-copy[data-roster] .byline-people>span:not(.journal-person,[hidden]){display:contents}
 body[data-publications] .feed-copy[data-roster] .byline-heading .more{min-height:26px!important}
 body[data-publications] .feed-copy[data-roster] .byline-partial{grid-column:1/-1}
 body[data-publications] .feed-copy[data-roster] .journal-comma{display:none!important}
 body[data-publications] .feed-copy[data-roster] .journal-person button{
  white-space:normal!important;overflow-wrap:anywhere!important;max-width:100%!important;
  margin:0!important;scroll-margin-top:calc(var(--journal-toolbar,36px) + 68px)
 }
 body[data-publications] .feed-copy[data-roster] .journal-person button:is(:hover,[data-matched]){
  color:var(--journal-link)!important;text-decoration:underline;text-underline-offset:3px
 }
 @media(max-width:419px){
  body[data-publications] .feed-copy[data-roster] .byline-people{
   grid-template-columns:repeat(auto-fit,minmax(min(100%,128px),1fr));column-gap:10px
  }
 }
 @media(max-height:299px){
  body[data-publications] .feed-copy[data-roster] .byline-heading{position:static}
 }
}
@layer ework-workbench.ework-workbench{
 @media(max-width:492px){
  /* A short date belongs with the byline. Keep the whole width for
     the title and fall back to stacked rows for expanded details. */
  body[data-publications] article.research-feed-item:has(.feed-meta time:only-child):has(>.feed-copy:not([data-roster])>.journal-doi[hidden]){
   grid-template-columns:max-content minmax(0,1fr)!important;row-gap:3px!important;column-gap:9px!important
  }
  body[data-publications] article.research-feed-item:has(.feed-meta time:only-child):has(>.feed-copy:not([data-roster])>.journal-doi[hidden]) .feed-meta{
   grid-column:1!important;grid-row:2!important
  }
  body[data-publications] article.research-feed-item:has(.feed-meta time:only-child)>.feed-copy:not([data-roster]):has(.journal-doi[hidden]){
   display:contents!important
  }
  body[data-publications] .feed-copy:not([data-roster]):has(.journal-doi[hidden]) h2{grid-column:1/-1!important}
  body[data-publications] .feed-copy:not([data-roster]):has(.journal-doi[hidden]) .journal-names{
   margin:0!important;position:relative;line-height:20px
  }
  body[data-publications] article:has(.feed-meta time:only-child) .feed-copy:not([data-roster]):has(.journal-doi[hidden]) .journal-names{
   grid-column:2!important;grid-row:2!important;padding-inline-start:9px!important
  }
  body[data-publications] article:has(.feed-meta time:only-child) .feed-copy:not([data-roster]):has(.journal-doi[hidden]) .journal-names::before{
   content:'';position:absolute;left:0;top:4px;width:1px;height:14px;background:var(--journal-rule)
  }
 }
 @media(min-width:355px) and (max-width:492px){
  body[data-publications] .journal-issue{display:flex!important;align-items:baseline;flex-wrap:wrap!important;column-gap:8px!important}
 }
 @media(max-height:370px),(max-width:266px){
  body[data-publications] .research-feed .feed-copy h2{line-height:1.34!important}
  body[data-publications] .research-feed .feed-copy h2>a{display:block!important}
  body[data-publications] .research-feed .feed-copy h2>a::after{line-height:0!important}
 }

 body[data-publications] .journal-pages[hidden]{display:none!important}
 body[data-publications][data-issue-pages] .journal-pages{
  position:sticky;bottom:0;z-index:2;margin:0 -10px;padding:3px 10px;
  display:flex;align-items:center;justify-content:flex-end;gap:4px;
  background:var(--sherlock-bg);border-top:1px solid var(--journal-rule);
  box-shadow:0 calc(-1 * var(--overlap,0px)) 0 var(--sherlock-bg);
  font-size:12px;font-variant-numeric:tabular-nums;color:var(--journal-dim)
 }
 body[data-publications][data-issue-pages] .journal-pages span{margin-inline-end:auto}
 body[data-publications][data-issue-pages] .journal-pages button{
  background:transparent!important;color:var(--sherlock-text)!important;border-radius:4px!important;
  min-height:26px!important;border:none!important;box-shadow:none!important;padding:2px 6px!important;
  font:450 12px/18px var(--sherlock-font-sans)!important;white-space:nowrap!important;cursor:pointer!important
 }
 body[data-publications][data-issue-pages] .journal-pages button:disabled{
  opacity:.50!important;cursor:default!important
 }
 body[data-publications][data-issue-pages] .journal-pages button:hover:not(:disabled){
  background:var(--journal-tint)!important;color:var(--journal-link)!important
 }
 body[data-publications][data-issue-pages] .research-feed article.research-feed-item{
  padding-block:var(--article-space,8px)!important
 }
 body[data-publications][data-issue-pages] .research-feed :is(article,a,button){scroll-margin-bottom:38px!important}
 @media(max-height:370px),(max-width:266px){
  body[data-publications] .research-feed>.journal-period{min-height:26px!important;padding-block:2px!important}
  body[data-publications][data-issue-pages] .journal-pages button{min-height:24px!important}
  body[data-publications][data-issue-pages] .journal-pages{padding-block:1px!important}
 }
 @media(max-height:370px){
  body[data-publications] .journal-tools .controls{padding-block:0 3px!important}
  body[data-publications] .journal-tools{margin-bottom:1px!important}
  body[data-publications] .journal-window{padding-block:0 3px!important}
 }
}
body[data-publications] .journal-index{flex:none}
body[data-publications] .journal-scope{
 flex:1 1 100%;display:flex;align-items:center;gap:6px;min-height:24px;margin-top:-3px;
 font-size:12px;color:var(--journal-dim)
}
body[data-publications] .journal-directory{
 background:var(--sherlock-bg);color:var(--sherlock-text);font:13px/1.5 var(--sherlock-font-sans);
 padding:12px;margin:auto;width:min(590px,calc(100% - 16px));height:fit-content;
 max-width:100%;max-height:min(590px,calc(100% - 16px));box-sizing:border-box;border-radius:9px;border:1px solid var(--journal-rule);
 box-shadow:0 6px 20px #0001;overscroll-behavior:contain
}
body[data-publications] .journal-directory::backdrop{background:#09162d55}
body[data-publications] .journal-directory[open]{display:flex;flex-direction:column;gap:6px}
/* Expanding a longer list should not move the tab or month under the pointer. */
body[data-publications] .journal-directory:has(:is(.journal-perspectives,.journal-time):not([hidden])){
 margin-block-start:max(8px,calc((100dvh - 590px)/2))
}
body[data-publications] .journal-directory-head{display:flex;align-items:center;justify-content:space-between;gap:8px}
body[data-publications] .journal-directory-head b{min-width:0;overflow-wrap:anywhere;font-size:14px;font-weight:600}
body[data-publications] .journal-close{flex:none}
body[data-publications] .journal-directory-controls{
 display:flex;flex-wrap:wrap;align-items:center;gap:3px 12px;justify-content:space-between;
 padding-bottom:5px;border-bottom:1px solid var(--journal-rule)
}
body[data-publications] .journal-extent{font-size:12px;color:var(--journal-dim);font-variant-numeric:tabular-nums}
body[data-publications] .journal-perspectives{display:flex;justify-content:flex-start;gap:14px;align-items:center}
body[data-publications] .journal-perspectives button{font-variant-numeric:tabular-nums}
@layer ework-workbench.ework-workbench{
 body[data-publications] .journal-directory select.journal-time{
  margin-inline-start:auto!important;flex:0 0 auto!important;min-height:28px!important;min-width:0!important;
  max-width:100%!important;width:auto!important;font-size:12px!important
 }
}
@media(max-width:372px){
 body[data-publications] .journal-directory{padding:8px 9px}
 body[data-publications] .journal-directory-controls{column-gap:7px}
 body[data-publications] .journal-perspectives{gap:9px}
}
body[data-publications] .journal-directory [hidden]{display:none!important}
body[data-publications] .journal-directory-list{border-top:1px solid var(--journal-rule)}
body[data-publications] .controls:has(+ .one-period){border-bottom:1px solid var(--journal-rule);padding-bottom:8px}
@layer ework-workbench.ework-workbench{
 body[data-publications] .journal-perspectives button{
  flex:none!important;background:none!important;color:var(--journal-dim)!important;min-height:32px!important;
  border:none!important;border-bottom:2px solid transparent!important;box-shadow:none!important;border-radius:0!important;
  padding:3px 1px!important;font-size:13px!important;white-space:nowrap!important;min-width:0!important
 }
 body[data-publications] .journal-perspectives button[aria-selected=true]{color:var(--journal-link)!important;border-color:currentColor!important;font-weight:560!important}
 body[data-publications] .journal-perspectives button:hover{color:var(--journal-link)!important}
}
body[data-publications] .journal-facets{display:flex;gap:7px;flex-wrap:wrap}
body[data-publications] .journal-facets:empty{display:none}
body[data-publications] .journal-directory-list{
 display:grid;align-content:start;grid-template-columns:repeat(auto-fit,minmax(min(100%,225px),1fr));column-gap:14px;
 overflow:auto;overscroll-behavior:contain;min-height:60px
}
body[data-publications] .journal-directory-list span{min-width:0;overflow-wrap:anywhere}
body[data-publications] .journal-index-note,body[data-publications] .journal-index-row b{
 color:var(--journal-dim);font-weight:400;font-size:12px;line-height:18px;flex:none;font-variant-numeric:tabular-nums
}
body[data-publications] .journal-directory-list p{padding-block:14px;color:var(--journal-dim);grid-column:1/-1}
body[data-publications]:has(dialog.journal-directory[open]){overflow:hidden}
@media(max-height:300px){
 body[data-publications] .journal-directory{padding:7px 10px;gap:4px}
}
@layer ework-workbench.ework-workbench{
 body[data-publications] :is(.journal-names,.journal-matches) button,
 body[data-publications] .months > button{
  background:transparent!important;color:var(--sherlock-text)!important;appearance:none!important;
  border:0!important;box-shadow:none!important;font-size:12px!important;font-weight:400!important;
  height:auto!important;line-height:19px!important;white-space:normal!important;min-width:0!important;
  text-align:left!important;max-width:100%!important;border-radius:4px!important
 }
 body[data-publications] :is(.journal-names,.journal-matches) button{
  min-height:0!important;padding:0!important;display:inline!important;color:var(--journal-dim)!important
 }
 body[data-publications] .months > button{min-height:28px!important;padding:3px 7px!important;display:flex!important;white-space:nowrap!important}
 body[data-publications] .journal-matches .journal-reset{min-height:26px!important}
 body[data-publications] #empty .journal-other{
  display:block!important;min-height:29px!important;margin:7px 0 0!important;padding:4px 9px!important;
  appearance:none!important;background:var(--journal-tint)!important;color:var(--journal-link)!important;
  border:0!important;border-radius:4px!important;font:550 12px/1.5 var(--sherlock-font-sans)!important;cursor:pointer!important
 }
 body[data-publications] #empty .journal-other:hover{text-decoration:underline!important}
 body[data-publications] #empty:not([hidden]):has(.journal-other){color:var(--journal-dim);text-wrap:pretty}
 @media(max-width:540px){
  body[data-publications] .months > button{padding-inline:4px!important;gap:4px}
 }
 body[data-publications] .months > button:is([aria-pressed=true],:hover),
 body[data-publications] .journal-names button[aria-pressed=true]{background:var(--journal-tint)!important;color:var(--journal-link)!important}
 body[data-publications] :is(.journal-names,.journal-matches) button:is(:hover,.more,.journal-reset){color:var(--journal-link)!important}
 body[data-publications] .feed-copy h2 a[href]{color:var(--sherlock-text)!important;text-decoration:none!important}
 body[data-publications] .feed-copy h2 a[href]:hover{color:var(--journal-link)!important;text-decoration:underline!important}
 body[data-publications] :is(.journal-names,.journal-matches,.controls) [hidden]{display:none!important}
 body[data-publications] .feed-copy h2{font-size:clamp(13px,2.3vw,14px)!important;line-height:1.4!important}
 body[data-publications] article.single-column{grid-template-columns:minmax(0,1fr)!important}
 body[data-publications] article .feed-meta[hidden]{display:none!important}
 body[data-publications] :is(.research-feed-item,.journal-period)[hidden]{display:none!important}
 body[data-publications] article.research-feed-item:focus-within{background:var(--journal-tint)!important}
 body[data-publications] .journal-names button{min-height:22px!important}
 body[data-publications] .journal-person{display:inline-block;max-width:100%;white-space:nowrap}
 body[data-publications] .journal-person:has(.journal-comma) button{max-width:calc(100% - 1em)!important}
 body[data-publications] .journal-person:has(+span[hidden]) .journal-comma{display:none!important}
 body[data-publications] .journal-person:has(+span[hidden]) button{max-width:100%!important}
 body[data-publications] .feed-copy h2 a:focus-visible{outline:0!important}
 body[data-publications] .journal-names .more{padding-inline:4px!important}
}
body[data-publications]{
 --journal-dim:color-mix(in srgb,var(--sherlock-muted) 83%,var(--sherlock-text));--journal-rule:var(--sherlock-border);
 --journal-link:color-mix(in srgb,var(--sherlock-control-primary) 65%,var(--sherlock-text));--journal-tint:color-mix(in srgb,var(--journal-link) 9%,transparent);
 color:var(--sherlock-text);padding:8px 11px 12px
}
body[data-publications] .feed-context{margin:0;border:0;white-space:normal;padding:0 0 6px}
body[data-publications] .journal-issue{display:flex;flex-wrap:wrap;gap:3px 13px;align-items:baseline;justify-content:space-between}
.journal-issue strong{font-size:14px;font-weight:570;line-height:20px;color:var(--sherlock-text)}
body[data-publications] .feed-context summary{cursor:pointer;font-size:12px;line-height:19px;text-wrap:balance}
body[data-publications] .feed-context p{margin-top:4px}
body[data-publications] .controls{
 display:flex;gap:6px;align-items:center;margin:0;padding:3px 0 5px;flex-wrap:wrap;
 background:var(--sherlock-bg);position:sticky;top:0;z-index:2
}
body[data-publications] .controls #search{flex:1 1 0;width:0}
body[data-publications] .controls select{min-width:0;max-width:100%;flex:1 1 auto}
body[data-publications] .controls #expand{flex:none}
body[data-publications] .controls [hidden],body[data-publications] .research-feed-item[hidden]{display:none!important}
body[data-publications] .journal-tools{margin-bottom:4px}
body[data-publications] .journal-window{
 display:flex;align-items:center;justify-content:space-between;gap:6px 14px;padding:3px 0 6px
}
@media(min-height:300px){
 body[data-publications] .journal-tools{
  position:sticky;top:0;z-index:2;background:var(--sherlock-bg)
 }
 body[data-publications] .journal-tools .controls{position:static}
}
@media(max-height:299px) and (max-width:799px){
 body[data-publications] .journal-tools{display:contents}
}
@media(min-width:800px){
 /* Cap the time group independently of the selected count, leaving a
    usable query field when long period labels switch to the picker. */
 body[data-publications] .journal-tools{
  display:grid;grid-template-columns:minmax(0,1fr) auto;gap:16px;align-items:start
 }
 body[data-publications] .journal-tools .controls{min-width:0;padding-bottom:6px}
 body[data-publications] .journal-window{
  max-width:min(52vw,calc(100vw - 390px));min-width:0;position:relative;padding-inline-start:16px
 }
 body[data-publications] .journal-window::before{
  content:'';position:absolute;left:0;top:9px;height:16px;width:1px;background:var(--journal-rule)
 }
 body[data-publications] .journal-tools .journal-window .journal-matches{max-width:none;flex-wrap:nowrap}
 @layer ework-workbench.ework-workbench{
  body[data-publications] .journal-tools .controls #search{max-width:480px!important}
 }
}
body[data-publications] .journal-window :is(.months,select){margin-inline-start:auto;min-width:0;max-width:100%}
body[data-publications] .months{display:flex;justify-content:flex-end;align-items:center;gap:4px;flex-wrap:wrap}
body[data-publications] .journal-window .journal-matches{
 flex:none;margin:0;max-width:34%;gap:2px 9px;flex-wrap:wrap;justify-content:flex-start
}
body[data-publications] .journal-window #count{font-variant-numeric:tabular-nums}
body[data-publications] .journal-window .journal-reset{white-space:nowrap}
@media(max-width:540px){
 body[data-publications] .journal-window{column-gap:6px}
 body[data-publications] .months{gap:2px}
 body[data-publications] .journal-window:has(.months) .journal-matches{width:32px}
 body[data-publications] .journal-window:has(.months) .journal-reset span{display:none}
 body[data-publications] .journal-window:has(.months) #count:has(+.journal-reset:not([hidden])){
  position:absolute;clip-path:inset(50%);height:1px;width:1px;overflow:hidden
 }
}
.months > button,.journal-names button,.journal-reset{
 padding:0;border:none;background:none;text-align:left;cursor:pointer;color:inherit;font:inherit;
 line-height:inherit;border-radius:3px;max-width:100%;letter-spacing:inherit;white-space:normal;overflow-wrap:anywhere
}
body[data-publications] .months > button{
 display:flex;align-items:center;gap:6px;flex:none;min-height:28px;
 font-size:12px;line-height:18px;padding:4px 7px;color:var(--journal-dim)
}
body[data-publications] .months b{font-size:11px;color:var(--journal-dim);font-weight:500;text-align:end;font-variant-numeric:tabular-nums}
body[data-publications] .months > button[aria-pressed=true] b{color:inherit;font-weight:660}
/* Keep the width stable as the left item changes from count to reset. */
body[data-publications] .months > button:first-child b{display:none}
body[data-publications] .months > button[aria-pressed=true]{background:var(--journal-tint);color:var(--journal-link)}
body[data-publications] .months > button:hover,body[data-publications] .journal-names button:hover{background:var(--journal-tint)}
body[data-publications] .journal-matches{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-left:auto}
body[data-publications] #count{font-size:12px;line-height:19px;margin:0;color:var(--journal-dim)}
body[data-publications] .journal-reset{font-size:12px;color:var(--journal-link)}
body[data-publications] .journal-reset[hidden]{display:none!important}
body[data-publications] .research-feed{display:block}
body[data-publications] article.research-feed-item,body[data-publications] article.research-feed-item:first-child{
 display:grid;grid-template-columns:82px minmax(0,1fr);gap:0 9px;align-items:baseline;
 padding:10px 0;margin:0;border:none;border-top:1px solid var(--journal-rule);background:none;min-height:0
}
body[data-publications] .feed-meta{font-size:12px;line-height:18px;color:var(--journal-dim);font-variant-numeric:tabular-nums}
body[data-publications] .feed-meta time{font-size:inherit;color:inherit;overflow-wrap:anywhere}
body[data-publications] .feed-copy h2{
 font:560 14px/1.43 var(--sherlock-font-sans);color:var(--sherlock-text);margin:0;overflow-wrap:anywhere;text-wrap:pretty
}
body[data-publications] .feed-copy h2 a{color:inherit;text-decoration:none}
body[data-publications] .feed-copy h2 a:hover{color:var(--journal-link);text-decoration:underline;text-underline-offset:3px}
body[data-publications] .feed-copy h2 a::after{content:' ↗';font-size:12px;color:var(--journal-link)}
body[data-publications] .journal-names{color:var(--journal-dim);font-size:12px;line-height:19px;margin-top:4px;overflow-wrap:anywhere}
body[data-publications] .journal-names button{display:inline;padding:0;color:inherit;border:none;background:none}
body[data-publications] .journal-names .journal-first{font-weight:540}
body[data-publications] .journal-names button.more{min-height:20px;white-space:nowrap}
body[data-publications] .journal-names button:focus-visible{outline-offset:2px}
body[data-publications] .journal-names button:hover{color:var(--journal-link);text-decoration:underline}
body[data-publications] .journal-names button[aria-pressed=true]{font-weight:560;color:var(--journal-link)}
body[data-publications] .journal-names .more{color:var(--journal-link);margin-left:6px}
body[data-publications] .journal-doi{color:var(--journal-dim);font-size:12px;overflow-wrap:anywhere;line-height:19px;margin-top:3px;font-variant-numeric:tabular-nums}
body[data-publications] button:focus-visible,body[data-publications] a:focus-visible{outline:2px solid var(--journal-link);outline-offset:1px}
body[data-publications] .journal-period{
 display:flex;align-items:baseline;gap:9px;font:560 13px/1.5 var(--sherlock-font-sans);
 margin:8px 0 0;padding:5px 0 1px;color:var(--sherlock-text);font-variant-numeric:tabular-nums
}
body[data-publications] .journal-period::after{content:'';align-self:center;height:1px;flex:1;background:var(--journal-rule)}
body[data-publications] .journal-period span{font-size:12px;font-weight:450;color:var(--journal-dim)}
body[data-publications] .journal-period[hidden],body[data-publications] article .feed-meta[hidden]{display:none!important}
body[data-publications] .journal-matches.one-period{justify-content:flex-start;flex-wrap:wrap;gap:3px 9px;padding:3px 0;border-bottom:1px solid var(--journal-rule)}
body[data-publications] .one-period .journal-period{padding:0;margin:0}
body[data-publications] .one-period .journal-period::after{display:none}
body[data-publications] .one-period .journal-reset{margin-left:auto}
body[data-publications] :is(article.research-feed-item,.journal-names button,.feed-copy h2 a){
 scroll-margin-top:calc(var(--journal-toolbar,36px) + 36px);scroll-margin-bottom:5px
}
body[data-publications] .research-feed > .journal-period,
body[data-publications] .journal-matches.one-period{
 position:sticky;top:var(--journal-toolbar,36px);background:var(--sherlock-bg);z-index:1;
 margin-top:0;padding-block:5px;min-height:30px
}
body[data-publications] .feed-copy h2:has(a:focus-visible){
 outline:2px solid var(--journal-link);outline-offset:2px;border-radius:2px
}
@media(max-width:492px){
 body[data-publications] article.research-feed-item,body[data-publications] article.research-feed-item:first-child{
  grid-template-columns:minmax(0,1fr);row-gap:3px;padding:9px 0
 }
 body[data-publications] .feed-copy h2{font-size:13px}
 body[data-publications] .journal-issue{display:block}
 body[data-publications] .journal-issue strong{display:block}
 body[data-publications] .months > button{min-width:52px;padding-inline:5px;gap:4px}
}
`

// The index is a lens on the current publication period. Count a spelling
// once per article. A folded query helps discovery, never author identity.
function publicationIndex({body,group,articles,select,el,button,fold,choose,current}){
 const trigger=button(group,'journal-index','作者',open)
 el(trigger,'span','','索引')
 trigger.setAttribute('aria-label','打开作者索引')
 trigger.setAttribute('aria-haspopup','dialog')
 const directory=el(body,'dialog','journal-directory')
 directory.setAttribute('data-workbench-state-owned','')
 directory.setAttribute('aria-labelledby','journal-index-title')
 directory.setAttribute('closedby','any')
 const header=el(directory,'div','journal-directory-head')
 const title=el(header,'b')
 title.id='journal-index-title'
 const close=button(header,'journal-close','返回',()=>directory.close())
 close.setAttribute('aria-label','返回文章列表')
 const facets=el(directory,'div','journal-facets')
 const find=el(directory,'input')
 find.type='search'
 find.placeholder='查找署名'
 find.setAttribute('aria-label','查找署名')
 find.autocomplete='off'
 const note=el(directory,'div','journal-index-note')
 note.setAttribute('role','status')
 const list=el(directory,'div','journal-directory-list')
 let entries=[],partial
 const pick=(kind,name)=>{
  // Browsing a period is local to this dialog. Apply it only together
  // with a chosen byline. Cancel or Escape leaves the original feed alone.
  const moved=select.value!==period.value
  directory.close()
  if(moved){
   select.value=period.value
   select.dispatchEvent(new Event('change',{bubbles:true}))
   if(kind==='author'&&name===current())return
  }
  choose(kind,name)
 }
 const filter=()=>{
  const words=fold(find.value).split(' ').filter(Boolean)
  const result=words.length?entries.filter(x=>words.every(w=>x.text.includes(w))):entries
  note.textContent=(words.length?'匹配 '+result.length+' 项':partial?'部分长名单仅含已展示署名':'同名按署名合计')+
    (period.value!==select.value?' · 选定后同步时段':result.length?' · 按篇数排序':'')
  const fragment=document.createDocumentFragment()
  for(const entry of result){
   const row=button(fragment,'journal-index-row','',()=>pick('author',entry.name))
   el(row,'span','',entry.name)
   el(row,'b','',entry.count+' 篇')
  }
  list.replaceChildren(fragment)
  if(!result.length)el(list,'p','',entries===partners&&!entries.length?'本批所选时段未列其他共同署名':'未找到相关署名，试试部分姓名')
  list.scrollTop=0
 }
 const move=(event,index)=>{
  if(event.isComposing||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return
  const rows=list.querySelectorAll('button')
  if(!rows.length)return
  if(index<0&&event.key==='Enter'&&rows.length===1){
   event.preventDefault()
   rows[0].click()
   return
  }
  const columns=getComputedStyle(list).gridTemplateColumns.split(' ').length
  const jumps={ArrowUp:index-columns,ArrowDown:index<0?0:index+columns,ArrowRight:index+1,ArrowLeft:index-1,Home:0,End:rows.length-1}
  if((index<0&&event.key!=='ArrowDown')||!Object.hasOwn(jumps,event.key))return
  event.preventDefault()
  const to=jumps[event.key]
  const next=to<0?find:rows[Math.min(to,rows.length-1)]
  next.focus()
 }
 find.addEventListener('input',filter)
 find.addEventListener('keydown',e=>move(e,-1))
 list.addEventListener('keydown',e=>{
  const index=[...list.children].indexOf(e.target)
  if(index>=0)move(e,index)
 })
 directory.addEventListener('close',()=>{
  if(directory.open)return
  trigger.setAttribute('aria-expanded','false')
  list.replaceChildren()
 })
 // Count exact spellings once per paper, including when the same
 // byline occurs twice. Keep this lens on the selected month.
 const controls=el(directory,'div','journal-directory-controls')
 header.after(controls)
 const perspectives=el(controls,'div','journal-perspectives')
 const extent=el(controls,'span','journal-extent')
 const period=el(controls,'select','journal-time')
 period.setAttribute('aria-label','作者索引 · '+select.getAttribute('aria-label'))
 const hasPeriods=select.options.length>2
 period.hidden=!hasPeriods
 for(const option of select.options){
  const name=option.value?option.textContent.split(' · ')[0]:'全部时段'
  el(period,'option','',name).value=option.value
 }
 period.addEventListener('change',()=>populate(entries===partners))
 const related=button(perspectives,'','共同署名',()=>switchList(true))
 const everyone=button(perspectives,'','全部署名',()=>switchList(false))
 perspectives.setAttribute('role','tablist')
 perspectives.setAttribute('aria-label','署名范围')
 list.id='journal-roster'
 for(const [i,tab] of [related,everyone].entries()){
  tab.setAttribute('role','tab')
  tab.id='journal-authors-'+i
  tab.setAttribute('aria-controls',list.id)
  tab.addEventListener('keydown',e=>{
   if(e.isComposing||e.altKey||e.metaKey||e.ctrlKey||e.shiftKey||
     !['ArrowRight','ArrowLeft','Home','End'].includes(e.key))return
   e.preventDefault()
   const next=e.key==='Home'?related:e.key==='End'?everyone:i?related:everyone
   next.click()
   next.focus()
  })
 }
 let totalEntries,partners,subject
 function switchList(joint){
  entries=joint?partners:totalEntries
  find.placeholder=joint?'查找共同署名':'查找全部署名'
  title.textContent=subject||'作者索引 · '+entries.length+' 项'
  title.setAttribute('aria-label',subject?subject+' · 署名索引':title.textContent)
  facets.hidden=joint
  period.title=period.selectedOptions[0]?.textContent+' · 选定署名后同步文章列表'
  for(const t of [related,everyone]){
   const selected=t===(joint?related:everyone)
   t.tabIndex=selected?0:-1
   t.setAttribute('aria-selected',String(selected))
   if(selected&&!perspectives.hidden)list.setAttribute('aria-labelledby',t.id)
  }
  filter()
 }
 function populate(joint){
  const scope=articles.filter(a=>!period.value||a.key===period.value)
  const index=new Map(),shared=new Map()
  subject=current()
  let signed=0
  partial=false
  for(const a of scope){
   if(a.authorsList.length)signed++
   partial||=a.partial
   const names=new Set(a.authorsList.map(b=>b.textContent))
   for(const name of names){
    index.set(name,(index.get(name)||0)+1)
    if(subject&&name!==subject&&names.has(subject))shared.set(name,(shared.get(name)||0)+1)
   }
  }
  const byName=new Intl.Collator('zh-CN')
  const ranked=counts=>[...counts].map(([name,count])=>({name,count,text:fold(name)}))
    .sort((a,b)=>b.count-a.count||byName.compare(a.name,b.name))
  totalEntries=ranked(index)
  partners=ranked(shared)
  controls.hidden=!subject&&!hasPeriods
  extent.hidden=!!subject
  perspectives.hidden=!subject
  extent.textContent=scope.length+' 篇论文'
  related.textContent='共同署名 '+shared.size
  everyone.textContent='全部 '+index.size
  list.removeAttribute('aria-labelledby')
  if(subject)list.setAttribute('role','tabpanel')
  else list.removeAttribute('role')
  facets.replaceChildren()
  if(signed<scope.length){
   if(signed)button(facets,'','有署名 '+signed+' 篇',()=>pick('signed'))
   button(facets,'','未列署名 '+(scope.length-signed)+' 篇',()=>pick('unsigned'))
  }
  find.hidden=list.hidden=note.hidden=!signed
  switchList(joint&&!!subject)
 }
 function open(){
  period.value=select.value
  find.value=''
  populate(!!current())
  directory.style.minHeight=''
  directory.showModal()
  // Retain the opening height during search to avoid moving the input.
  directory.style.minHeight='min('+directory.offsetHeight+'px, calc(100% - 16px))'
  trigger.setAttribute('aria-expanded','true')
  if(!find.hidden)find.focus()
 }
 return trigger
}

function publicationPages({body,articles,sections,toolbar,group,context,single,matches,button,el}){
 // Use the document's existing scroll surface. Keep every article
 // searchable, selectable and reachable with the keyboard.
 const feed=body.querySelector('.research-feed')
 if(feed&&articles.length>=4&&typeof ResizeObserver==='function'){
  const rail=el(body,'nav','journal-pages')
  rail.setAttribute('aria-label','浏览论文列表')
  rail.hidden=true
  const position=el(rail,'span')
  const back=button(rail,'','上一屏',()=>turn(-1))
  const next=button(rail,'','下一屏',()=>turn(1))
  const edge=()=>{
   const pinned=toolbar&&toolbar.offsetHeight?toolbar:group
   const y=Math.max(0,pinned.getBoundingClientRect().bottom)
   const h=sections.find(s=>!s.head.hidden)?.head
   const period=single?matches:h
   const top=y+(period?.offsetHeight||0)
   const sticky=pinned.offsetHeight+(period?.offsetHeight||0)
   const bottom=rail.hidden?innerHeight:Math.min(innerHeight,rail.getBoundingClientRect().top)
   const cards=articles.filter(a=>!a.row.hidden).map(a=>a.row.getBoundingClientRect())
   // Break a tall roster between lines, including when the last
   // name wraps. Only inspect the list crossing the footer.
   for(const a of articles){
    if(a.row.hidden||!a.roster||!a.copy.hasAttribute('data-roster'))continue
    const grid=a.copy.querySelector('.byline-people')
    const bounds=grid.getBoundingClientRect()
    if(bounds.top>=bottom||bounds.bottom<=bottom)continue
    const line=a.authorsList.find(b=>b.parentElement.getBoundingClientRect().bottom>bottom)
    if(!line)continue
    const start=line.parentElement.getBoundingClientRect().top
    const label=a.copy.querySelector('.byline-heading')
    const lead=Math.max(sticky,parseFloat(getComputedStyle(label).top))+label.offsetHeight
    const active=grid.contains(document.activeElement)&&document.activeElement.getBoundingClientRect().bottom>start
    return {top,bottom,cards,sticky,line:start-lead,trim:active?0:Math.max(0,Math.ceil(bottom-start))}
   }
   return {top,bottom,cards,sticky}
  }
  const trail=[]
  // On the last screen the browser clamps a page turn to the document
  // end. Leave just enough trailing space to clear a clipped name under
  // the pinned heading, without reserving a blank page for short feeds.
  const alignEnd=()=>{
   if(innerHeight+scrollY<document.documentElement.scrollHeight-1||rail.style.marginTop)return
   for(const a of articles){
    if(a.row.hidden||!a.roster||!a.copy.hasAttribute('data-roster'))continue
    const head=a.copy.querySelector('.byline-heading').getBoundingClientRect().bottom
    const grid=a.copy.querySelector('.byline-people').getBoundingClientRect()
    if(head<=grid.top||head>=grid.bottom)continue
    const item=a.authorsList.find(b=>b.parentElement.getBoundingClientRect().bottom>head)
    const box=item?.parentElement.getBoundingClientRect()
    if(!box||box.top>=head-1||box.bottom>head+36)return
    // If the last person in a roster would disappear, take up the
    // final article's excess bottom padding instead, when available.
    const last=articles.findLast(a=>!a.row.hidden).copy.getBoundingClientRect()
    const slack=rail.getBoundingClientRect().top-last.bottom-4
    const back=Math.ceil(head-box.top+1)
    const gap=grid.bottom<=box.bottom+1&&back<=slack?-back:Math.ceil(box.bottom-head)
    const dest=scrollY+gap
    rail.style.marginTop=gap+'px'
    window.scrollTo({top:dest,behavior:'instant'})
    return
   }
  }
  const turn=direction=>{
   const before=scrollY
   const lastTurn=trail.at(-1)
   if(lastTurn&&Math.abs(before-lastTurn.to)>2)trail.length=0
   if(direction<0&&trail.length){
    window.scrollTo({top:trail.pop().from,behavior:'instant'})
    return
   }
   const {top,bottom,cards,sticky,line=0}=edge()
   const room=Math.max(36,bottom-sticky-26)
   // Let an oversized author list advance like a document. At an
   // ordinary page break, keep the next complete paper in view.
   let step=direction*room
   if(direction===1){
    const first=cards.find(r=>r.bottom>bottom+1)
    if(line>room*.28)step=line
    else if(first&&first.top-top>room*.28)step=first.top-sticky
   }else{
    const last=cards.findLast(r=>r.top<top-1)
    const first=last&&cards.find(r=>r.top>=last.bottom-room)
    if(first&&top-first.top>room*.28)step=first===cards[0]?-before:first.top-sticky
   }
   window.scrollBy({top:step,behavior:'instant'})
   if(direction>0&&scrollY>before){
    alignEnd()
    trail.push({from:before,to:scrollY})
   }
  }
  let frame=0
  const paint=()=>{
   frame=0
   if(rail.hidden)return
   const {top,bottom,cards,trim}=edge()
   const first=cards.findIndex(r=>r.bottom>top+14)
   // Keep a stray line or border of the next article out of the
   // controls. Do not cover a focused record or a full title.
   const final=cards.findLast(r=>r.top<bottom)
   const overlap=final&&final.bottom>bottom+1?Math.ceil(bottom-final.top):0
   const cover=trim!==undefined?Math.min(trim,40):
    overlap<=36&&!feed.contains(document.activeElement)?overlap:0
   rail.style.setProperty('--overlap',cover+'px')
   const last=cards.findLastIndex(r=>r.top<bottom-cover-18)
   const range=first<0||last<first?'':(first===last?(first+1):first+1+'–'+(last+1))+' / '
   const text=range+cards.length+' 篇'
   if(position.textContent!==text)position.textContent=text
   back.disabled=scrollY<1
   next.disabled=scrollY+innerHeight>=document.documentElement.scrollHeight-1||
    !cards.length||cards.at(-1).bottom<=bottom+1
  }
  const update=()=>{if(!frame)frame=requestAnimationFrame(paint)}
  let geometry=''
  const fit=()=>{
   const list=articles.filter(a=>!a.row.hidden)
   const viewport=innerHeight
   if(list.length<4||viewport<318){
    geometry=''
    trail.length=0
    body.removeAttribute('data-issue-pages')
    rail.hidden=true
    return
   }
   // Recover the natural row heights, keeping month headers in the
   // measured gaps. Never make a layout decision from prior padding.
   let extra=0,previous=0
   const rows=list.map(({row,roster})=>{
    // Computed style serializes a rounded decimal, while layout uses
    // 1/64 px. Prevent alternating row heights on successive frames.
    const box=row.getBoundingClientRect(),pad=Math.round(parseFloat(getComputedStyle(row).paddingTop)*64)/64
    const gap=box.top-previous
    previous=box.bottom
    const grid=roster&&row.querySelector('[data-roster] .byline-people')
    const style=grid&&getComputedStyle(grid)
    const spaces=style?style.gridTemplateRows.split(' ').length-1:0
    const packed=spaces?(2-parseFloat(style.rowGap))*spaces:0
    extra+=2*(pad-8)-packed
    return {row,gap,content:box.height-2*pad+packed,spaces,pad:8}
   })
   const key=[innerWidth,viewport,articles.map(a=>Number(a.row.hidden)).join(''),
    ...rows.map((r,i)=>[r.gap+(i?0:scrollY),r.content,r.spaces])].join('/')
   if(geometry===key)return
   geometry=key
   rail.style.marginTop=''
   const needed=previous+scrollY-extra>viewport+16
   trail.length=0
   rail.hidden=!needed
   body.toggleAttribute('data-issue-pages',needed)
   if(!needed)return
   const room=viewport-rail.offsetHeight
   const header=toolbar&&toolbar.offsetHeight?toolbar:group
   const stamp=single?matches:sections.find(s=>!s.head.hidden)?.head
   const pinned=header.offsetHeight+(stamp?.offsetHeight||0)
   // Fit complete rows starting at each page boundary. Allow a small
   // change in breathing room, never truncate text to make a page fit.
   for(let i=0;i<rows.length;){
    const space=room-(i?pinned:rows[0].gap+scrollY)
    // Reclaim only the space between name rows if this keeps the
    // complete roster on screen. Never reduce a button's hit area.
    const row=rows[i]
    if(row.spaces&&row.content+8>space&&row.content+8-2*row.spaces<=space){
     row.nameGap=Math.min(1,Math.floor((space-row.content-8)/row.spaces)+2)
     row.content-=row.spaces*(2-row.nameGap)
    }
    let content=0,fit=0,chosen=0,pad=8,best=Infinity
    for(let j=i;j<rows.length;j++){
     content+=rows[j].content+(i===j?0:rows[j].gap)
     const count=j-i+1
     const target=(space-content)/(count*2)
     if(target<4)break
     if(target>=8)fit=count
     if(target<=14&&Math.abs(target-8)<best){
      chosen=count
      pad=target
      best=Math.abs(target-8)
     }
    }
    const count=chosen||fit||1
    // A very tall record may not fit at all. Avoid spreading the
    // preceding rows beyond a comfortable maximum just to fill space.
    if(chosen||fit)for(let j=i;j<i+count;j++)rows[j].pad=chosen?pad:14
    i+=count
   }
   for(const {row,pad,nameGap} of rows){
    const spacing=nameGap===undefined?'':nameGap+'px'
    if(row.style.getPropertyValue('--name-gap')!==spacing)row.style.setProperty('--name-gap',spacing)
    const value=(Math.floor(pad*64)/64)+'px'
    if(row.style.getPropertyValue('--article-space')!==value)row.style.setProperty('--article-space',value)
   }
   update()
  }
  let resizeFrame
  const resize=()=>{
   if(!resizeFrame)resizeFrame=requestAnimationFrame(()=>{resizeFrame=0;fit()})
  }
  const observer=new ResizeObserver(resize)
  observer.observe(feed)
  observer.observe(context)
  observer.observe(toolbar||group)
  observer.observe(matches)
  feed.addEventListener('focusin',update)
  feed.addEventListener('focusout',update)
  window.addEventListener('resize',resize)
  window.addEventListener('scroll',update,{passive:true})
 }
}

// Progressive enhancement of an existing, source-backed bibliography.
// Reuse the approved title links. Page scripts cannot supply a URL, an
// author or a date. Other report feeds keep their ordinary controls.
export function mountPublications(css,indexView=publicationIndex,pages=publicationPages){
 const body=document.body
 if(!body||body.hasAttribute('data-publications')||body.dataset.researchKind!=='reports')return
 const query=s=>body.querySelector(s)
 const source=document.getElementById('sherlock-template-data')
 const group=query('.controls'),context=query('.feed-context'),search=query('#search'),select=query('#category')
 const expand=query('#expand'),count=query('#count'),empty=query('#empty')
 if(!source||!group||!context||!search||!select||!expand||!count||!empty)return
 let data
 try{data=JSON.parse(source.textContent).data}catch{return}
 const publisher=/^ScienceDirect RSS · \d{4}-\d{3}[\dX]$/u.test(data?.sources?.[0]?.label)
 if(data?.type!=='reports'||!publisher&&!/^Crossref · \d{4}-\d{3}[\dX]$/u.test(data.sources?.[0]?.label)||
    !Array.isArray(data.items)||!data.items.length||data.items.length>40)return
 const rows=[...body.querySelectorAll('article.research-feed-item')]
 if(rows.length!==data.items.length)return
 const fold=str=>str.normalize('NFKD').replace(/\p{M}+/gu,'').toLowerCase().trim().replace(/\s+/gu,' ')
 const periods=new Map(),articles=[]
 for(const [index,item] of data.items.entries()){
  const row=rows[index],meta=row.querySelector('.feed-meta'),date=meta?.querySelector('time')
  const copy=row.querySelector('.feed-copy'),link=copy?.querySelector('h2 a'),details=copy?.querySelector('details')
  if(!link||!details||!date||!item||typeof item.summary!=='string'||!item.publisher||
     item.title!==link.textContent||item.date!==date.getAttribute('datetime')||
     !/^\d{4}(?:-\d{2}(?:-\d{2})?)?$/u.test(item.date)||item.url!==link.href||
     !item.url.startsWith(publisher?'https://www.sciencedirect.com/science/article/pii/':'https://doi.org/'))return
  const code=publisher?'PII ':'DOI '
  const pos=item.summary.lastIndexOf(' · '+code)
  if(pos<1)return
  const authors=item.summary.slice(0,pos),doi=item.summary.slice(pos+3)
  try{
   const path=new URL(link.href).pathname
   if(code+decodeURIComponent(publisher?path.split('/').at(-1):path.slice(1))!==doi)return
  }catch{return}
  const key=item.date.slice(0,7)
  periods.set(key,1+(periods.get(key)||0))
  articles.push({row,meta,copy,link,details,date,item,authors,doi,key,
   text:fold([item.title,authors,doi,item.date].join(' '))})
 }
 const el=(p,tag,cls,text)=>{
  const a=document.createElement(tag)
  if(cls)a.className=cls
  if(text!==undefined)a.textContent=text
  p.append(a)
  return a
 }
 const button=(p,cls,name,action)=>{
  const b=el(p,'button',cls,name)
  b.type='button'
  b.addEventListener('click',action)
  return b
 }
 const heading=el(context,'div','journal-issue')
 const common=articles.every(a=>a.item.publisher===articles[0].item.publisher)
 el(heading,'strong','',common?articles[0].item.publisher:data.sources[0].label)
 const sourceInfo=el(heading,'details')
 const asOf=data.asOf||data.sources[0].label
 const shortage=/^线上发表 · 本批可核实 (\d+) 篇，不足 (\d+) 篇$/u.exec(asOf)
 const summary=el(sourceInfo,'summary','',shortage?'线上发表 · 已核实 '+shortage[1]+' / '+shortage[2]+' 篇':asOf)
 if(shortage){
  summary.title=asOf
  summary.setAttribute('aria-label',asOf)
 }
 el(sourceInfo,'p','',(shortage?asOf+'。':'')+data.sources[0].label+' · '+data.note)
 context.replaceChildren(heading)
 search.placeholder=publisher?'搜索标题、作者或文章编号':'搜索标题、作者或 DOI'
 search.setAttribute('aria-label',search.placeholder)
 search.title=search.placeholder
 search.type='search'
 const dateKind=data.asOf?.startsWith('线上发表 · ')?'上线时间':'出版时间'
 select.setAttribute('aria-label','筛选'+dateKind)
 const periodsByDate=[...periods.keys()].sort().reverse()
 const sameYear=periodsByDate.every(t=>t.slice(0,4)===periodsByDate[0].slice(0,4))
 const format=t=>t.length===4?t+' 年（仅年）':(sameYear?'':t.slice(0,4)+' 年 ')+Number(t.slice(5))+' 月'
 const monthBar=document.createElement('div')
 monthBar.className='months'
 monthBar.setAttribute('role','group')
 monthBar.setAttribute('aria-label','按'+dateKind+'浏览，数量限本次结果')
 const compact=periods.size<=6
 select.hidden=compact
 select.replaceChildren()
 const tabs=new Map()
 const total=articles.length
 const input=(node,event)=>node.dispatchEvent(new Event(event,{bubbles:true}))
 for(const t of ['',...periodsByDate]){
  const n=t?periods.get(t):total
  const title=t?format(t):'全部'
  const option=el(select,'option','',title+' · '+n+' 篇')
  option.value=t
  if(!compact||periods.size<2)continue
  const tab=button(monthBar,'',title,()=>{
   select.value=t
   input(select,'change')
  })
  el(tab,'b').style.minWidth=String(n).length+'ch'
  tabs.set(t,tab)
 }
 const matches=document.createElement('div')
 matches.className='journal-matches'
 matches.append(count)
 const reset=button(matches,'journal-reset','清除',()=>{
  release()
  select.value=''
  search.value=''
  input(select,'change')
  input(search,'input')
  search.focus()
 })
 el(reset,'span','','筛选')
 reset.setAttribute('aria-label','清除筛选')
 let fitMonths
 if(tabs.size||!compact){
  const filters=document.createElement('div')
  filters.className='journal-window'
  const tools=document.createElement('div')
  tools.className='journal-tools'
  group.before(tools)
  tools.append(group,filters)
  filters.append(matches,tabs.size?monthBar:select)
  if(tabs.size){
   const buttons=[...tabs.values()]
   filters.append(select)
   // Keep a single time control at the trailing edge. When the months
   // no longer fit, use the same select, with the same active period.
   fitMonths=()=>{
    const focus=document.activeElement
    const onMonth=monthBar.contains(focus)
    monthBar.hidden=false
    select.hidden=true
    const narrow=buttons[0].offsetTop!==buttons.at(-1).offsetTop||monthBar.scrollWidth>monthBar.clientWidth+1
    monthBar.hidden=narrow
    select.hidden=!narrow
    if(narrow&&onMonth)select.focus({preventScroll:true})
    if(focus===select)(narrow?select:tabs.get(select.value))?.focus({preventScroll:true})
   }
   document.fonts?.addEventListener('loadingdone',fitMonths)
   monthBar.addEventListener('keydown',e=>{
    if(e.isComposing||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return
    const i=buttons.indexOf(e.target)
    if(i<0)return
    const j=({Home:0,End:buttons.length-1,ArrowLeft:i-1,ArrowRight:i+1})[e.key]
    if(!Number.isInteger(j))return
    e.preventDefault()
    buttons[(j+buttons.length)%buttons.length].focus()
   })
  }
 }else group.after(matches)
 // Keep the source order. A month is a group, not a series of
 // identical dates. Never turn a month-only record into the first day.
 const sections=[]
 for(const a of articles){
  let section=sections.at(-1)
  if(!section||section.key!==a.key){
   section={key:a.key,items:[]}
   sections.push(section)
  }
  section.items.push(a)
 }
 const longDate=day=>{
  const [y,m,d]=day.split('-')
  return y+' 年'+(m?' '+Number(m)+' 月':'（仅年）')+(d?' '+Number(d)+' 日':'')
 }
 const single=sections.length===1
 for(const [i,s] of sections.entries()){
  const first=s.items[0]
  const date=s.items.every(a=>a.item.date===first.item.date)?first.item.date:s.key
  const head=el(body,'h3','journal-period')
  const stamp=el(head,'time','',longDate(date))
  stamp.dateTime=date
  head.id='issue-period-'+i
  if(single){
   matches.prepend(head)
   matches.classList.add('one-period')
  }else{
   first.row.before(head)
   s.total=el(head,'span')
  }
  s.head=head
  for(const a of s.items){
   a.row.setAttribute('aria-describedby',head.id)
   a.keepDate=date!==a.item.date
   a.meta.hidden=!a.keepDate&&common
   if(a.meta.hidden)a.row.classList.add('single-column')
   a.link.setAttribute('aria-keyshortcuts','ArrowUp ArrowDown')
   a.link.addEventListener('keydown',event=>{
    if(event.ctrlKey||event.altKey||event.metaKey||event.shiftKey)return
    const step=event.key==='ArrowDown'?1:event.key==='ArrowUp'?-1:0
    if(!step)return
    const shown=articles.filter(p=>!p.row.hidden)
    const next=shown[shown.indexOf(a)+step]
    if(!next)return
    event.preventDefault()
    next.link.focus({preventScroll:true})
    next.row.scrollIntoView({block:'nearest',inline:'nearest'})
   })
  }
 }
 count.setAttribute('role','status')
 const toolbar=body.querySelector('.journal-tools')
 const reserve=()=>{
  const pinned=toolbar&&getComputedStyle(toolbar).position==='sticky'?toolbar:group
  body.style.setProperty('--journal-toolbar',pinned.offsetHeight+'px')
  search.placeholder=search.clientWidth<142?'标题或作者':
   search.clientWidth<175?(publisher?'标题、作者、编号':'标题、作者、DOI'):search.getAttribute('aria-label')
  fitMonths?.()
 }
 if(typeof ResizeObserver==='function'){
  const observer=new ResizeObserver(reserve)
  observer.observe(group)
  if(toolbar)observer.observe(toolbar)
 }
 // The normal form snapshot retains search and month. Author lists use
 // their publication's DOI, since a new arrival can move every row. Avoid
 // a positional fallback if an identifier would exceed the view key limit.
 const disclosure=(node,key,set)=>{
  if(key.length>120)return ()=>{}
  node.setAttribute('data-workbench-view-key',key)
  node.addEventListener('sherlock-chart-restore',event=>{
   if(event.target===node&&typeof event.detail==='boolean')set(event.detail)
  })
  return visible=>node.setAttribute('data-workbench-chart-view',String(visible))
 }
 let expanded=false
 const saveDetails=disclosure(expand,'publication-details-v1',v=>{
  if(expanded!==v){expanded=v;apply()}
 })
 const showAuthors=(a,terms)=>{
  // An author search opens hidden co-authors. An explicit collapse
  // remains possible without first clearing the search.
  const reveal=terms.length>0&&terms.some(q=>fold(a.extra.textContent).includes(q))
  const unfold=a.fits&&!a.more&&a.folded!==search.value
  if(!expanded||a.closedForDetails!==search.value)delete a.closedForDetails
  a.extra.hidden=expanded?a.closedForDetails!==undefined:!unfold&&!a.more&&(!reveal||a.folded===search.value)
  if(a.toggle){
   a.copy.toggleAttribute('data-roster',!!a.roster&&!a.extra.hidden)
   a.saveMore(!!a.more)
   a.toggle.hidden=expanded&&!a.roster||!!unfold
   a.toggle.textContent=a.extra.hidden?a.hint:'收起'
   a.toggle.title=(a.extra.hidden?'展开':'收起')+'署名 · '+a.item.title
   a.toggle.setAttribute('aria-expanded',String(!a.extra.hidden))
  }
 }
 const findWord=()=>{
  const value=search.value.trim()
  if(publisher&&/^https:\/\/www\.sciencedirect\.com\/science\/article\/pii\/S[A-Z0-9]{16}(?:[?#].*)?$/iu.test(value))
   return fold(new URL(value).pathname.split('/').at(-1))
  if(/^https?:\/\/(?:dx\.)?doi\.org\//iu.test(value)&&!/\s/u.test(value)){
   try{return fold(decodeURIComponent(new URL(value).pathname.slice(1)))}catch{}
  }
  return fold(value)
 }
 // Preserve the underlying keyword and month while following a byline.
 // The ordinary form snapshot already owns the visible search value.
 let mode='',previous=''
 const release=()=>{
  if(mode==='author')search.value=previous
  mode=previous=''
 }
 let fromDirectory=false
 const updateSearch=()=>{
  fromDirectory=true
  input(search,'input')
  fromDirectory=false
  context.scrollIntoView({block:'start'})
  search.focus({preventScroll:true})
 }
 const choose=(kind,name)=>{
  const clear=mode===kind&&(kind!=='author'||search.value===name)
  release()
  if(!clear){
   mode=kind
   if(kind==='author'){
    previous=search.value
    search.value=name
   }
  }
  updateSearch()
 }
 const directory=indexView({body,group,articles,select,el,button,fold,choose,current:()=>mode==='author'?search.value:''})
 const scope=el(group,'div','journal-scope')
 const selected=el(scope,'span')
 const undo=button(scope,'','',()=>{release();updateSearch()})
 search.addEventListener('keydown',event=>{
  if(mode&&!event.isComposing&&event.key==='Escape'){
   event.preventDefault()
   release()
   updateSearch()
  }
 })
 directory.setAttribute('data-workbench-view-key','publication-filter-v1')
 directory.addEventListener('sherlock-chart-restore',e=>{
  const state=e.detail
  if(e.target!==directory||!state||!['','author','signed','unsigned'].includes(state.mode))return
  mode=state.mode==='author'&&!search.value?'':state.mode
  previous=mode==='author'&&typeof state.previous==='string'?state.previous:''
  apply()
 })
 const match=a=>{
  if(mode==='signed')return a.authorsList.length>0
  if(mode==='unsigned')return a.authorsList.length===0
  if(mode==='author')return a.authorsList.some(b=>b.textContent===search.value)
  return true
 }
 const reflect=(n)=>{
  scope.hidden=!mode
  directory.toggleAttribute('data-filtered',!!mode)
  const label=mode==='signed'?'有署名':mode==='unsigned'?'未列署名':'完整署名'
  selected.textContent=mode?label+(single&&n?'':' · '+n+' / '+total+' 篇'):''
  const joint=mode==='author'
  directory.replaceChildren(joint?'合著':'作者')
  el(directory,'span','',joint?'者':'索引')
  directory.setAttribute('aria-label',joint?'查看共同署名与全部作者':'打开作者索引')
  undo.textContent=mode==='author'&&previous?'返回检索':'取消限定'
  directory.setAttribute('data-workbench-chart-view',JSON.stringify({mode,previous:previous.length<=220?previous:''}))
 }
 const emptyHint=empty.textContent
 empty.setAttribute('role','status')
 const apply=()=>{
  if(select.selectedIndex<0)select.value=''
  const word=findWord()
  const terms=word.split(' ').filter(Boolean)
  const matchByPeriod=new Map()
  let n=0,totalMatched=0
  for(const a of articles){
   const pass=match(a)&&(mode==='author'||terms.every(q=>a.text.includes(q)))
   if(pass){
    matchByPeriod.set(a.key,(matchByPeriod.get(a.key)||0)+1)
    totalMatched++
   }
   a.row.hidden=!pass||!!(select.value&&a.key!==select.value)
   if(!a.row.hidden)n++
   for(const btn of a.authorsList){
    const byline=fold(btn.textContent)
    btn.setAttribute('aria-pressed',String(mode==='author'?btn.textContent===search.value:byline===word))
    btn.toggleAttribute('data-matched',mode!=='author'&&terms.some(part=>part.length>=2&&byline.includes(part)))
   }
   showAuthors(a,terms)
   a.id.hidden=!expanded&&!terms.some(q=>fold(a.doi).includes(q))
  }
  for(const section of sections){
   const shown=section.items.filter(a=>!a.row.hidden)
   section.head.hidden=!shown.length
   if(section.total)section.total.textContent=(shown.length<section.items.length?shown.length+' / ':'')+section.items.length+' 篇'

  }
  const active=!!(mode||terms.length)
  let index=0
  for(const [t,tab] of tabs){
   const hits=t?matchByPeriod.get(t)||0:totalMatched
   tab.setAttribute('aria-pressed',String(select.value===t))
   tab.title=(t?format(t):'全部')+' · '+hits+' 篇'
  tab.setAttribute('aria-label',tab.title)
   tab.querySelector('b').textContent=String(hits)
   select.options[index++].label=t?format(t)+' · '+hits+' 篇':'全部时段'
   tab.toggleAttribute('data-no-match',active&&!hits)
  }
  reset.hidden=!select.value&&(!active||!!mode&&(!terms.length||mode==='author'))
  reflect(n)
  count.hidden=!!mode&&tabs.size>0
  count.textContent=(!active&&!select.value?total:n+' / '+total)+' 篇'
  reset.title=count.textContent+' · 清除筛选'
  fitMonths?.()
  empty.hidden=!!n
  if(!n){
   empty.textContent=totalMatched&&select.value?format(select.value)+' 无匹配，其他时段有 '+totalMatched+' 篇。':emptyHint
   if(totalMatched&&select.value)button(empty,'journal-other','查看全部时段',()=>{
    select.value=''
    input(select,'change')
    const target=select.hidden?tabs.get(''):select
    target?.focus()
   })
  }
  const verb=expanded?'收起':'展开'
  expand.setAttribute('aria-label',verb+'详情')
  expand.replaceChildren()
  el(expand,'span','',verb)
  expand.append('详情')
  expand.setAttribute('aria-pressed',String(expanded))
  saveDetails(expanded)
 }
 for(const a of articles){
  a.meta.replaceChildren(...(a.keepDate?[a.date]:[]))
  if(!common)el(a.meta,'span','',a.item.publisher)
  a.details.remove()
  a.link.title=a.doi
  const names=el(a.copy,'div','journal-names')
  const note=a.authors.match(/ 等（来源共 \d+ 人）$/u)?.[0]||''
  const authors=(note?a.authors.slice(0,-note.length):a.authors).split('、')
  const line=document.createElement('span')
  a.authorsList=[]
  a.partial=!!note
  a.extra=line
  authors.forEach((name,i)=>{
   if(name==='来源未列作者'){names.append(name);return}
   const parent=i===0?names:line
   const person=el(parent,'span','journal-person')
   const filter=()=>choose('author',name)
   const author=button(person,i===0?'journal-first':'',name,filter)
   // An inline button is a line-break opportunity. Keep its delimiter
   // in the same run so a new line never begins with punctuation.
   if(i<authors.length-1)el(person,'span','journal-comma','、')
   author.title=(i===0?'首位署名 · ':'')+'筛选作者 '+name
   a.authorsList.push(author)
  })
  names.append(line)
  if(note)el(line,'span','byline-partial',note)
  if(authors.length>1||note){
   a.hint=note?'查看署名（部分）':'另 '+(authors.length-1)+' 人'
   a.toggle=button(names,'more',a.hint,()=>{
    const returnToTitle=a.roster&&!a.extra.hidden&&a.copy.getBoundingClientRect().top<group.getBoundingClientRect().bottom
    if(expanded&&a.roster){
     // Collapse just this long list without hiding the DOI or changing
     // what the reader had opened before showing all details.
     a.closedForDetails=a.extra.hidden?undefined:search.value
    }else{
     a.more=a.extra.hidden
     a.folded=a.more?undefined:search.value
    }
    apply()
    if(returnToTitle)a.row.scrollIntoView({block:'start',inline:'nearest'})
   })
   a.toggle.setAttribute('aria-expanded','false')
   if(authors.length>=6||a.authors.length>98){
    // Reuse the author's original buttons, in publication order. A
    // partial list only counts the names we can actually expose.
    a.roster=true
    const people=document.createElement('div')
    people.className='byline-people'
    people.append(names.firstElementChild,line)
    names.prepend(people)
    const head=el(names,'div','byline-heading')
    el(head,'strong','',(note?'已列署名':'作者')+' '+a.authorsList.length+' 人')
    head.append(a.toggle)
   }
   a.saveMore=disclosure(names,'publication-byline:'+a.doi.slice(4).toLowerCase(),v=>{
    a.more=v
    showAuthors(a,fold(search.value).split(' ').filter(Boolean))
   })
  }
  a.id=el(a.copy,'div','journal-doi',a.doi)
 }
 // A few papers can expose their complete, clickable bylines at no
 // extra height. Measure each byline once per font, not on every resize.
 // Auto-fitting is local to the viewport, never a persisted user action.
 if(total<=6&&typeof ResizeObserver==='function'){
  body.toggleAttribute('data-compact-feed',true)
  const lines=new Map(articles.filter(a=>a.toggle&&!a.partial&&!a.roster).map(a=>[a.toggle.parentElement,a]))
  const fit=entries=>{
   const pending=entries.filter(([,a])=>a.naturalWidth===undefined)
   const focus=document.activeElement
   for(const [names,a] of pending){
    names.setAttribute('data-fit','')
    a.extra.hidden=false
   }
   for(const [names,a] of pending)a.naturalWidth=names.offsetWidth
   for(const [names] of pending)names.removeAttribute('data-fit')
   const terms=fold(search.value).split(' ').filter(Boolean)
   for(const [,a,width] of entries){
    a.fits=a.naturalWidth<=width
    showAuthors(a,terms)
    if(focus===a.toggle&&a.toggle.hidden)a.authorsList[0].focus({preventScroll:true})
    if(a.extra.hidden&&a.extra.contains(focus))a.toggle.focus({preventScroll:true})
   }
  }
  const observer=new ResizeObserver(entries=>{
   const changed=[]
   for(const {target,contentRect:{width}} of entries){
    const a=lines.get(target)
    if(width>0&&(a.lineWidth!==width||a.naturalWidth===undefined)){
     a.lineWidth=width
     changed.push([target,a,width])
    }
   }
   if(changed.length)fit(changed)
  })
  for(const names of lines.keys())observer.observe(names)
  if(lines.size)document.fonts?.addEventListener('loadingdone',()=>{
   for(const a of lines.values())delete a.naturalWidth
   fit([...lines].filter(([names])=>names.clientWidth).map(([names,a])=>[names,a,names.clientWidth]))
  })
 }
 select.onchange=apply
 search.oninput=()=>{
  if(!fromDirectory&&mode==='author')mode=previous=''
  apply()
 }
 expand.onclick=()=>{expanded=!expanded;apply()}
 el(document.head,'style','',css)
 body.setAttribute('data-publications','')
 pages({body,articles,sections,toolbar,group,context,single,matches,button,el})
 reserve()
 apply()
}

export const PUBLICATION_RUNTIME=[
 '<script data-publication-runtime>(',mountPublications.toString(),')(',JSON.stringify(css),',',publicationIndex.toString(),',',publicationPages.toString(),')</script>'
].join('')

export function enhancePublications(html){
 if(typeof html!=='string'||!html.includes('data-research-kind="reports"')||
    (!html.includes('Crossref · ')&&!html.includes('ScienceDirect RSS · '))||html.includes('data-publication-runtime'))return html
 return html.replace(/<script id="sherlock-template-data" type="application\/json">[^<]*<\/script>/u,
   tag=>tag+PUBLICATION_RUNTIME)
}
