// Match reports from the account service, tolerating a legacy v prefix.
// Build metadata has no precedence. Numeric identifiers can exceed MAX_SAFE_INTEGER.
function versionKey(version) {
  const match = /^v?(\d+)\.(\d+)\.(\d+)(?:-([\da-z-]+(?:\.[\da-z-]+)*))?(?:\+[\da-z-]+(?:\.[\da-z-]+)*)?$/i.exec(version)
  if (!match) return null
  const [,major,minor,patch,prerelease] = match
  const identifiers = prerelease?.split('.').map(id => /^\d+$/.test(id) ? BigInt(id) : id) ?? []
  // A final release follows all prereleases of the same numeric version.
  return [BigInt(major), BigInt(minor), BigInt(patch), prerelease ? 0n : 1n, ...identifiers]
}

function compareKeys(left, right) {
  for (let i = 0; i < Math.min(left.length, right.length); i++) {
    const a = left[i], b = right[i]
    if (a === b) continue
    if (typeof a !== typeof b) return typeof a === 'bigint' ? -1 : 1
    return a < b ? -1 : 1
  }
  return left.length - right.length
}

export function sortUsersByClientVersion(users, direction) {
  const keys = new Map()
  for (const {clientVersion} of users) {
    if (!keys.has(clientVersion)) keys.set(clientVersion, versionKey(clientVersion))
  }
  // Stable sort retains the database's creation time and ID order for ties.
  users.sort((left, right) => {
    const a = keys.get(left.clientVersion), b = keys.get(right.clientVersion)
    if (a === null) return b === null ? 0 : 1
    if (b === null) return -1
    return direction === 'asc' ? compareKeys(a, b) : compareKeys(b, a)
  })
}
