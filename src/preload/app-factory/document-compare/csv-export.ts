export const documentCompareCsvLimit = 4 * 1024 * 1024

export function downloadCompareCsv(doc: Document, csv: string) {
  const win = doc.defaultView!
  const href = win.URL.createObjectURL(new win.Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }))
  const link = doc.createElement('a')
  link.href = href
  link.download = '文档比对－差异清单.csv'
  link.hidden = true
  doc.body.append(link)
  link.click()
  link.remove()
  win.setTimeout(() => win.URL.revokeObjectURL(href), 1000)
}

// Serialized into the document comparison preview before the app starts.
export function installCompareExportFrame(nonce: string) {
  document.addEventListener('odyssey:compare-export-csv', event => {
    const csv: unknown = (event as CustomEvent).detail
    if (typeof csv !== 'string' || !navigator.userActivation.isActive) return
    event.preventDefault()
    parent.postMessage({ channel: 'odyssey:compare-export-csv', nonce, csv }, '*')
  })
}
