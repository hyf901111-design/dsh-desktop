const { build } = require('./package.json')
const { existsSync } = require('node:fs')
const artifact = 'sherlock-linux-' + process.arch

module.exports = {
  ...build,
  appId: 'com.evanarts.sherlock',
  directories: { ...build.directories, output: 'dist-linux' },
  extraMetadata: { dshDesktopChannel: 'linux' },
  extraResources: [
    ...build.extraResources.filter(resource => !['native', 'update-recovery.cjs'].includes(resource.to)),
    { from: 'build/linux/power-inhibit.py', to: 'linux/power-inhibit.py' },
    { from: 'build/linux/hide-x11-titlebar.py', to: 'linux/hide-x11-titlebar.py' },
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
    target: ['AppImage'],
    executableName: 'ework-odyssey',
    icon: 'build/linux/icons',
    category: 'Office',
    syncDesktopName: true,
    desktop: { entry: { Name: build.productName } },
    maintainer: 'EWork Odyssey <support@evanarts.com>'
  },
  // The portable launcher probes user namespaces. Do not disable the sandbox
  // unconditionally when starting the AppImage from a desktop entry.
  appImage: { artifactName: artifact + '.AppImage', compression: 'gzip', executableArgs: [] }
}
