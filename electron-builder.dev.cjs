const packageJson = require('./package.json')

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
    dshDesktopChannel: 'development'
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
