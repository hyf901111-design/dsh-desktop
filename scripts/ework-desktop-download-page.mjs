import { apple, windows, tux, globe, visit, back, download, chevron } from './ework-download/icons.mjs'
import { styles } from './ework-download/styles.mjs'

export const DOWNLOAD_PAGE = 'download/ework-odyssey'
export const BRANDED_DOWNLOAD = 'download/EWork-Odyssey-mac-arm64.dmg'
export const WINDOWS_X64_DOWNLOAD = DOWNLOAD_PAGE + '-windows-x64-setup.exe'
export const LINUX_X64_APPIMAGE_DOWNLOAD = DOWNLOAD_PAGE + '-linux-x64.AppImage'
export const LINUX_X64_DEB_DOWNLOAD = DOWNLOAD_PAGE + '-linux-x64.deb'
export const LINUX_ARM64_APPIMAGE_DOWNLOAD = DOWNLOAD_PAGE + '-linux-arm64.AppImage'
export const LINUX_ARM64_DEB_DOWNLOAD = DOWNLOAD_PAGE + '-linux-arm64.deb'
export const ARTWORK = DOWNLOAD_PAGE + '/odyssey.webp'
export const WORDMARK = DOWNLOAD_PAGE + '/wordmark.webp'

function packageRow(arch, appImage, deb, en) {
  const label = (type) => `${en ? 'Download' : '下载'} Linux ${arch} ${type}`
  return `<div class="package-row">
    <strong>${arch}</strong>
    <a href="/${appImage}" download aria-label="${label('AppImage')}">AppImage ${download}</a>
    <a href="/${deb}" download aria-label="${label('.deb')}">.deb ${download}</a>
  </div>`
}

function platforms(arm64, preview, en, platform) {
  const action = en ? 'Download' : '下载'
  const button = os => os === platform ? 'platform primary' : 'platform'
  const windowsType = preview ? (en ? ' · Dev preview' : ' · 开发预览版') : ''
  return `<section class="download">
    <h1>${en ? 'Download' : '下载桌面版'} <span>EWork Odyssey</span></h1>
    <p class="intro">${en ? 'Research, write, and collaborate with AI agents.' : '与智能体一起研究、写作、协作。'}</p>
    <div class="platforms">
      <a class="${button('mac')}" href="/${BRANDED_DOWNLOAD}" download aria-label="${action} macOS Apple Silicon (.dmg)">
        ${apple} macOS <small>Apple Silicon</small> ${download}
      </a>
      <a class="${button('windows')}" href="/${WINDOWS_X64_DOWNLOAD}" download aria-label="${action} Windows x64${windowsType} (.exe)">
        ${windows} Windows <small>x64${windowsType}</small> ${download}
      </a>
      <details>
        <summary class="${button('linux')}">
          ${tux} Linux <small>x64${arm64 ? ' / ARM64' : ''}</small> ${chevron}
        </summary>
        <div class="packages">
          ${packageRow('x64', LINUX_X64_APPIMAGE_DOWNLOAD, LINUX_X64_DEB_DOWNLOAD, en)}
          ${arm64 ? packageRow('ARM64', LINUX_ARM64_APPIMAGE_DOWNLOAD, LINUX_ARM64_DEB_DOWNLOAD, en) : ''}
          <p>${en ? 'For Debian or Ubuntu, choose .deb.' : '使用 Debian 或 Ubuntu 时，建议选择 .deb。'}</p>
        </div>
      </details>
    </div>
  </section>`
}

function guide(arm64, preview, en, title) {
  const mac = en
    ? 'Requires Apple silicon and macOS 12 or later. Open the .dmg file and drag EWork Odyssey to Applications.'
    : '支持搭载 Apple 芯片、运行 macOS 12 或更高版本的 Mac。打开 .dmg，将 EWork Odyssey 拖入「应用程序」。'
  const win = en
    ? 'Run the .exe installer on a Windows x64 PC. To check for updates, go to Settings → About.'
    : '在 Windows x64 电脑上运行 .exe 安装程序。安装后，可在「设置 → 关于」中检查更新。'
  const arch = en
    ? `Run <code>uname -m</code>. Choose x64 for x86_64${arm64 ? ' or ARM64 for aarch64' : ''}.`
    : `运行 <code>uname -m</code> 查看架构。x86_64 选 x64${arm64 ? '，aarch64 选 ARM64' : ''}。`
  const format = en
    ? 'On Debian or Ubuntu, install the .deb package. On other glibc distributions, make the AppImage executable and open it.'
    : 'Debian 和 Ubuntu 建议安装 .deb 包。其他使用 glibc 的发行版可为 AppImage 文件添加执行权限后运行。'
  return `<section class="guide">
    <h1>${title}</h1>
    <h2>macOS</h2><p>${mac}</p>
    <h2>Windows${preview ? (en ? ' · Dev preview' : ' · 开发预览版') : ''}</h2><p>${win}</p>
    <h2>Linux</h2><p>${arch} ${format}</p>
  </section>`
}

export function desktopDownloadHtml(arm64, { preview = false, en = false, showGuide = false, platform = 'mac' } = {}) {
  const title = en ? 'Installation guide' : '安装指南'
  const pageUrl = (english, help) => {
    const query = [english && 'lang=en', help && 'guide=1'].filter(Boolean).join('&amp;')
    return '/' + DOWNLOAD_PAGE + (query ? '?' + query : '')
  }
  return `<!doctype html>
<html lang="${en ? 'en' : 'zh-CN'}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${showGuide ? title + ' · EWork Odyssey' : en ? 'Download EWork Odyssey' : '下载 EWork Odyssey'}</title>
  <meta name="theme-color" content="#080809">
  <link rel="icon" type="image/webp" href="/${ARTWORK}">
  <style>${styles}</style>
</head>
<body>
  <header>
    <img class="logo" src="/${WORDMARK}" alt="EWork Odyssey" width="904" height="144">
    <nav aria-label="${en ? 'Navigation' : '页面导航'}">
      <a href="${pageUrl(en, !showGuide)}">${showGuide ? back + (en ? 'Downloads' : '返回下载') : title + visit}</a>
      <a href="${pageUrl(!en, showGuide)}" lang="${en ? 'zh-CN' : 'en'}">${globe} ${en ? '中文' : 'English'}</a>
    </nav>
  </header>
  <main>
    <img class="art" src="/${ARTWORK}" width="1254" height="1254" alt="">
    ${showGuide ? guide(arm64, preview, en, title) : platforms(arm64, preview, en, platform)}
  </main>
</body>
</html>
`
}
