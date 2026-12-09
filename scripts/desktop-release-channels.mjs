export const DESKTOP_ACTIVATION_KEY = 'channels/desktop-stable.json'

export const WINDOWS_PREVIEW_INSTALLER = 'sherlock-dev-windows-x64-setup.exe'
export const WINDOWS_PREVIEW_MANIFEST_PATH = '/preview/windows/manifest.json'
export const WINDOWS_PREVIEW_RELEASE_PREFIX = 'preview/windows/releases'
export const WINDOWS_PREVIEW_ASSET_KEY = /^preview\/windows\/releases\/v\d+\.\d+\.\d+\/sherlock-dev-windows-x64-setup\.exe(?:\.blockmap)?$/
export const WINDOWS_STABLE_FEED = 'latest/latest.yml'

export function windowsPreviewInstallerKey(version) {
  return `${WINDOWS_PREVIEW_RELEASE_PREFIX}/v${version}/${WINDOWS_PREVIEW_INSTALLER}`
}

export const DESKTOP_UPDATE_FEEDS = {
  'latest.yml': 'latest/latest.yml',
  'latest-linux.yml': 'latest/latest-linux.yml',
  'latest-linux-arm64.yml': 'latest/latest-linux-arm64.yml',
  'latest-mac.yml': 'latest/latest-mac.yml',
  'latest-mac-notarized.yml': 'notarized/latest/latest-mac.yml'
}
