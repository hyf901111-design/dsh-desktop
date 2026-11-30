const { build } = require('./package.json')
const { existsSync } = require('node:fs')
const isDeb = process.env.EWORK_LINUX_PACKAGE_FORMAT === 'deb'
const artifact = 'sherlock-linux-' + process.arch

module.exports = {
  ...build,
  appId: 'com.evanarts.sherlock',
  directories: { ...build.directories, output: isDeb ? 'dist-linux/deb' : 'dist-linux' },
  // FPM uses productName for /opt. Chromium's setuid helper path must not
  // contain spaces. Keep the public product name in the app and launcher.
  ...(isDeb ? { productName: 'ework-odyssey', publish: null } : {}),
  extraMetadata: {
    dshDesktopChannel: 'linux',
    ...(isDeb ? { productName: build.productName } : {})
  },
  extraResources: [
    ...build.extraResources.filter(resource => !['native', 'update-recovery.cjs'].includes(resource.to)),
    { from: 'build/linux/power-inhibit.py', to: 'linux/power-inhibit.py' },
    { from: 'build/linux/hide-x11-titlebar.py', to: 'linux/hide-x11-titlebar.py' },
    ...(isDeb ? [
      { from: 'build/linux/package-type-deb', to: 'package-type' },
      { from: 'build/linux/app-update-deb.yml', to: 'app-update.yml' }
    ] : []),
    {
      from: 'build/native/linux-research-voice',
      to: 'linux-research-voice',
      filter: ['sherlock-research-voice', 'ggml-base-q5_1.bin', '*LICENSE.txt']
    },
    ...(existsSync('build/native/linux-bubblewrap/bwrap')
      ? [{ from: 'build/native/linux-bubblewrap', to: 'linux-bubblewrap' }]
      : []),
    {
      from: 'build/native',
      to: 'native',
      filter: ['cua-driver-linux', 'cua-driver-linux-MIT.txt', 'computer-candidates.json']
    },
    { from: 'build/sherlock-plugin-profile', to: 'sherlock-plugin-profile' }
  ],
  linux: {
    executableName: 'ework-odyssey',
    icon: 'build/linux/icons',
    category: 'Office',
    syncDesktopName: true,
    desktop: { entry: { Name: build.productName } },
    maintainer: 'EWork Odyssey <support@evanarts.com>'
  },
  // The portable launcher probes user namespaces. Do not disable the sandbox
  // unconditionally when starting the AppImage from a desktop entry.
  appImage: { artifactName: artifact + '.AppImage', compression: 'gzip', executableArgs: [] },
  deb: {
    packageName: 'ework-odyssey',
    artifactName: artifact + '.deb',
    compression: 'gz',
    afterInstall: 'build/linux/deb-after-install.tpl',
    depends: [
      'libgtk-3-0', 'libnotify4', 'libnss3', 'libxss1', 'libxtst6', 'xdg-utils',
      'libatspi2.0-0', 'libuuid1', 'libsecret-1-0', 'libgbm1', 'libx11-6', 'libxi6',
      'libxkbcommon0', 'libasound2 | libasound2t64', 'libpulse0'
    ],
    recommends: ['at-spi2-core', 'libappindicator3-1']
  }
}
