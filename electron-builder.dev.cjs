const packageJson = require('./package.json')
const testVersion = process.env.EWORK_WINDOWS_PREVIEW_TEST_VERSION
if (testVersion && (!process.env.EWORK_WINDOWS_PREVIEW_TEST_ORIGIN || !/^\d+\.\d+\.\d+$/.test(testVersion))) {
  throw Error('A temporary Windows preview version requires an isolated test update origin.')
}

module.exports = {
  ...packageJson.build,
  appId: 'io.dsh.desktop.dev',
  productName: 'EWork Odyssey Dev',
  directories: {
    ...packageJson.build.directories,
    output: 'dist-dev'
  },
  extraMetadata: {
    name: 'sherlock-dev',
    productName: 'EWork Odyssey Dev',
    dshDesktopChannel: 'development',
    ...(testVersion && { version: testVersion })
  },
  win: {
    ...packageJson.build.win,
    extraResources: [
      ...packageJson.build.win.extraResources,
      { from: 'build/sherlock-plugin-profile', to: 'sherlock-plugin-profile' }
    ]
  },
  nsis: {
    ...packageJson.build.nsis,
    artifactName: 'sherlock-dev-windows-${arch}-setup.${ext}'
  },
  publish: null
}
