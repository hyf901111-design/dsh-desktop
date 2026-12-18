export const DOWNLOAD_PAGE = 'download/ework-odyssey'
export const WINDOWS_X64_DOWNLOAD = DOWNLOAD_PAGE + '-windows-x64-setup.exe'
export const LINUX_X64_APPIMAGE_DOWNLOAD = DOWNLOAD_PAGE + '-linux-x64.AppImage'
export const LINUX_X64_DEB_DOWNLOAD = DOWNLOAD_PAGE + '-linux-x64.deb'

export const LINUX_ARM64_APPIMAGE_DOWNLOAD = DOWNLOAD_PAGE + '-linux-arm64.AppImage'
export const LINUX_ARM64_DEB_DOWNLOAD = DOWNLOAD_PAGE + '-linux-arm64.deb'

export const desktopDownloadHtml = (includeArm64) => `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>下载 EWork Odyssey</title>
  <style>
    :root { color-scheme: light; font: 16px/1.6 system-ui, -apple-system, sans-serif; color: #191815; background: #f6f4ef; }
    body { margin: 0; }
    main { max-width: 60rem; margin: 0 auto; padding: clamp(2rem, 10vw, 6rem) 1.25rem; }
    h1 { margin: 0 0 2rem; font-size: clamp(2rem, 7vw, 3.6rem); line-height: 1.14; letter-spacing: -.04em; }
    .platforms { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 16rem), 1fr)); gap: 1rem; }
    section { padding: 1.4rem; border: 1px solid #ddd8ce; border-radius: 1rem; background: #fff; }
    h2 { margin: 0 0 .25rem; line-height: 1.3; font-size: 1.35rem; }
    p { margin: 0 0 1.1rem; color: #504d46; }
    a { color: #3f3a31; text-underline-offset: .2em; }
    a:focus-visible { outline: 2px solid #7b571d; outline-offset: 4px; }
    .primary { display: inline-block; padding: .6rem .9rem; border-radius: .5rem; color: #fff; background: #251f18; text-decoration: none; font-weight: 600; }
    .primary:hover { background: #473827; }
    .extra { display: block; margin-top: .9rem; width: fit-content; }
    @media (max-width: 35rem) { .platforms { grid-template-columns: 1fr; } }
  </style>
</head>
<body>
  <main>
    <h1>下载 EWork Odyssey</h1>
    <div class="platforms">
      <section aria-labelledby="windows">
        <h2 id="windows">Windows</h2>
        <p>64 位 · 安装程序</p>
        <a class="primary" href="/${WINDOWS_X64_DOWNLOAD}">下载 Windows .exe</a>
      </section>
      <section aria-labelledby="linux">
        <h2 id="linux">Linux x64</h2>
        <p>x86_64 / amd64</p>
        <a class="primary" href="/${LINUX_X64_APPIMAGE_DOWNLOAD}">下载 Linux AppImage</a>
        <a class="extra" href="/${LINUX_X64_DEB_DOWNLOAD}">Debian / Ubuntu .deb</a>
      </section>${includeArm64 ? `
      <section aria-labelledby="linux-arm64">
        <h2 id="linux-arm64">Linux ARM64</h2>
        <p>aarch64 / arm64</p>
        <a class="primary" href="/${LINUX_ARM64_APPIMAGE_DOWNLOAD}">下载 ARM64 AppImage</a>
        <a class="extra" href="/${LINUX_ARM64_DEB_DOWNLOAD}">Debian / Ubuntu ARM64 .deb</a>
      </section>` : ''}
    </div>
  </main>
</body>
</html>
`
