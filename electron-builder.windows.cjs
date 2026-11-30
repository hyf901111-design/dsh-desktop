const { build } = require('./package.json')
const publisher = process.env.SHERLOCK_WINDOWS_UPDATE_PUBLISHER?.trim()
const thumbprint = process.env.SHERLOCK_WINDOWS_SIGN_CERT_SHA1?.trim()
const pfx = process.env.WIN_CSC_LINK?.trim()

if (!publisher) throw new Error('Set SHERLOCK_WINDOWS_UPDATE_PUBLISHER to the official Authenticode publisher.')
if (thumbprint && !/^[a-f\d]{40}$/i.test(thumbprint)) {
  throw new Error('SHERLOCK_WINDOWS_SIGN_CERT_SHA1 must be a 40-character certificate thumbprint.')
}
if (Boolean(thumbprint) === Boolean(pfx)) {
  throw new Error('Configure exactly one Windows signing identity: SHERLOCK_WINDOWS_SIGN_CERT_SHA1 or WIN_CSC_LINK.')
}

module.exports = {
  ...build,
  extraResources: [
    ...build.extraResources,
    { from: 'build/sherlock-plugin-profile', to: 'sherlock-plugin-profile' }
  ],
  win: {
    ...build.win,
    forceCodeSigning: true,
    signtoolOptions: {
      ...build.win.signtoolOptions,
      publisherName: [publisher],
      ...(thumbprint ? { certificateSha1: thumbprint } : {})
    }
  }
}
