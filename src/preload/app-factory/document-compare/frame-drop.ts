import type { DocumentCompareSide } from '../../../shared/document-compare-files'

// Serialized into the isolated preview before the app starts.
export function installCompareDropFrame(nonce: string) {
  const sendLayout = () => {
    const bounds = document.getElementById('comparison-drop-area')?.getBoundingClientRect()
    const { clientWidth, clientHeight } = document.documentElement
    if (!bounds?.width || !bounds.height || !clientWidth || !clientHeight) return
    parent.postMessage({
      channel: 'odyssey:compare-drop-layout', nonce,
      bounds: [bounds.left / clientWidth, bounds.top / clientHeight, bounds.right / clientWidth, bounds.bottom / clientHeight]
    }, '*')
  }
  document.addEventListener('DOMContentLoaded', () => {
    const area = document.getElementById('comparison-drop-area')
    if (!area) return
    new ResizeObserver(sendLayout).observe(area)
    window.addEventListener('resize', sendLayout)
    sendLayout()
  }, { once: true })
  window.addEventListener('message', event => {
    const { channel, side } = event.data ?? {}
    const port = event.ports[0]
    if (event.source !== parent || !event.isTrusted || channel !== 'odyssey:compare-drop-file' ||
        event.data.nonce !== nonce || (side !== 'left' && side !== 'right') || !port) return
    event.stopImmediatePropagation()
    const file = new Promise<File>((resolve, reject) => {
      const timeout = window.setTimeout(() => {
        port.close()
        reject(Error('知识库文件读取超时，请重试。'))
      }, 25_000)
      port.onmessage = ({ data }) => {
        window.clearTimeout(timeout)
        port.close()
        if (data?.bytes instanceof ArrayBuffer && typeof data.name === 'string')
          resolve(new File([data.bytes], data.name))
        else reject(Error(typeof data?.error === 'string' ? data.error : '无法读取知识库文件。'))
      }
    })
    document.dispatchEvent(new CustomEvent<{ side: DocumentCompareSide; file: Promise<File> }>(
      'odyssey:compare-drop-file', { detail: { side, file } }
    ))
  }, true)
}
