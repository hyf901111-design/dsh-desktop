const base = require('../../../electron-builder.notarized.cjs')
const { resolve, join } = require('node:path')
const src = resolve(__dirname, '../../..'),
  work = resolve(__dirname, '..')
const stage = join(work, 'maclab')
const get = (rel) => join(src, rel)
module.exports = {
  productName: base.productName,
  appId: base.appId,
  asar: false,
  directories: { output: stage, buildResources: get('build') },
  electronVersion: require('electron/package.json').version,
  mac: {
    ...base.mac,
    signIgnore: [
      ...base.mac.signIgnore,
      '/Electron Framework[.]framework/(?:Versions/[^/]+/)?Resources/[^/]+[.]lproj/locale[.]pak$',
    ],
    icon: get('build/icon.icns'),
    entitlements: get(base.mac.entitlements),
    notarize: false,
    target: 'dir',
  },
  files: ['main.cjs', 'page.js', 'pre.cjs', 'page.html', 'siren-reader-process.cjs', 'package.json'],
  extraResources: [
    { from: join(work, 'tools/research-voice.node'), to: 'native/research-voice.node' },
    { from: get('node_modules/node/bin/node'), to: 'runtime/node' },
    {
      from: get('node_modules/onnxruntime-common'),
      to: 'app/node_modules/onnxruntime-common',
      filter: ['dist/**/*', 'package.json'],
    },
    {
      from: get('node_modules/onnxruntime-node'),
      to: 'app/node_modules/onnxruntime-node',
      filter: ['dist/**/*', 'package.json', 'bin/napi-v6/darwin/arm64/**/*'],
    },
  ],
  npmRebuild: false,
  extraMetadata: { name: 'sherlock', productName: base.productName, dshDesktopChannel: 'notarized' },
}
