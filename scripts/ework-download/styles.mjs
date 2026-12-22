export const styles = `
  :root {
    color-scheme: dark;
    font-family: system-ui, -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif;
    color: #fafafa;
    background: #080809;
    -webkit-font-smoothing: antialiased;
    -webkit-text-size-adjust: 100%;
  }
  * { box-sizing: border-box; }
  body {
    width: min(89%, 85rem);
    width: min(89%, max(56rem, 136svh), 85rem);
    margin: 0 auto;
    container-type: inline-size;
  }
  h1, h2, p { margin: 0; }
  a { color: inherit; text-decoration: none; }
  a:focus-visible, summary:focus-visible { outline: 3px solid #94b3ff; outline-offset: 4px; }
  img, svg { display: block; flex-shrink: 0; }
  svg { width: 1.2em; height: 1.2em; }
  header, nav, nav a, .platform, .packages a, .package-row {
    display: flex;
    align-items: center;
  }
  header {
    height: clamp(5rem, 11cqw, 9.5rem);
    justify-content: space-between;
  }
  .logo { width: 18.5%; height: auto; }
  nav { gap: 4cqw; font-size: clamp(.94rem, 1.55cqw, 1.3rem); }
  nav a { gap: .42em; min-height: 44px; }
  nav a:hover { color: #bfc1c8; }
  main {
    display: grid;
    grid-template-columns: 49% 43.5%;
    gap: 6%;
    align-items: start;
    padding-block: 4.5cqw 8cqw;
    padding-top: max(3cqw, 50svh - 33cqw);
  }
  .art { width: 100%; height: auto; border-radius: 4%; }
  .download { padding-top: 3.5cqw; }
  h1 {
    font-size: 5.35cqw;
    font-weight: 700;
    letter-spacing: -.01em;
    line-height: 1.14;
    text-wrap: balance;
  }
  h1 span {
    display: block;
    font-family: "Avenir Next", system-ui, sans-serif;
    font-size: 1.04em;
    letter-spacing: -.025em;
  }
  .intro {
    margin: 1.5cqw 0 3.5cqw;
    color: #b9b9bc;
    font-size: clamp(1rem, 1.88cqw, 1.6rem);
    line-height: 1.5;
    text-wrap: balance;
  }
  .platforms { display: grid; gap: 1.4cqw; }
  .platform {
    gap: .66em;
    background: #1d1d1f;
    width: 100%;
    min-height: max(3.6rem, 6.25cqw);
    padding: .55em 1.15em;
    font-size: clamp(1.15rem, 2.24cqw, 1.9rem);
    font-weight: 650;
    letter-spacing: -.01em;
    line-height: 1.3;
    cursor: pointer;
    border-radius: .9em;
    list-style: none;
  }
  .platform::-webkit-details-marker { display: none; }
  .platform small {
    font-size: max(.83rem, .73em);
    color: #c2c2c6;
    font-weight: 400;
    letter-spacing: normal;
  }
  .platform svg:first-child { width: 1.34em; height: 1.34em; }
  .platform svg:last-child { margin-left: auto; width: 1.15em; }
  .platform.primary { background: #fff; color: #09090a; }
  .primary small { color: #3c3c3e; }
  details[open] summary svg:last-child { transform: rotate(180deg); }
  .packages { padding: .6em .4em 0; font-size: clamp(.94rem, 1.3cqw, 1.12rem); }
  .package-row { min-height: 3.4em; gap: 1.5em; }
  .package-row + .package-row { border-top: 1px solid #2c2c2e; }
  .package-row strong { margin-right: auto; font-weight: 600; }
  .packages a { gap: .35em; min-height: 44px; color: #c8d6ff; }
  .packages a:hover { color: white; text-decoration: underline; text-underline-offset: .25em; }
  .packages svg { width: 1em; }
  .packages p { font-size: .92em; color: #b9b9bc; line-height: 1.6; margin-top: .35em; }
  .guide h1 { font-size: 3.8cqw; }
  .guide h2 { margin: 1.3em 0 .35em; font-size: clamp(1.1rem, 1.65cqw, 1.35rem); }
  .guide p { color: #c2c2c6; font-size: clamp(.96rem, 1.3cqw, 1.125rem); line-height: 1.65; }
  code { font-size: .94em; color: #fff; }
  @media (hover: hover) {
    .platform:hover { background: #303033; }
    .platform.primary:hover { background: #e5e5e8; }
  }
  @media (prefers-reduced-motion: no-preference) {
    a, summary { transition: background-color .16s ease, color .16s ease; }
    summary svg:last-child { transition: transform .18s ease; }
  }
  @supports not (width: 1cqw) {
    header { height: 6rem; }
    nav { gap: 1.5rem; }
    h1, .guide h1 { font-size: 4.5vw; }
    .intro { margin: 1rem 0 2rem; }
    .platforms { gap: .8rem; }
    .platform { min-height: 3.6rem; padding: .8em 1em; }
    .guide h2 { font-size: 1.2rem; }
    main { padding-block: 4rem; }
  }
  @media (max-width: 52rem) {
    body { width: min(89%, 32rem); }
    header { height: 4.6rem; }
    .logo { width: min(41%, 11rem); }
    nav { gap: 4cqw; font-size: clamp(.79rem, 3.6cqw, 1rem); }
    nav a { gap: .26em; }
    main { grid-template-columns: 1fr; gap: 2rem; padding-block: 2rem 3rem; }
    .art { order: 2; border-radius: 5%; }
    .download { padding: 0; }
    h1 { font-size: min(10.3vw, 3.75rem); line-height: 1.12; }
    .intro { font-size: clamp(.94rem, 4.65cqw, 1.25rem); margin: 1rem 0 1.65rem; }
    .platforms { gap: .75rem; }
    .platform { font-size: clamp(1.05rem, 5.1cqw, 1.35rem); padding-inline: 1em; gap: .6em; }
    .platform small { font-size: max(.8rem, .73em); }
    .package-row { gap: 1em; }
    .guide h1 { font-size: min(8vw, 2.9rem); }
  }
  @media (max-width: 23rem) {
    .logo { width: 36%; }
    nav { gap: .6rem; }
    nav a:first-child svg { display: none; }
    .platform { gap: .45em; padding-inline: .8em; }
    .package-row { gap: .6em; }
  }
`
