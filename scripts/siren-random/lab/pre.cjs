const { ipcRenderer, contextBridge } = require('electron')
contextBridge.exposeInMainWorld('trial', {
  onRequest(cb) {
    ipcRenderer.on('local-request', (_, packet) => cb(packet))
  },
  state(snapshot) {
    ipcRenderer.send('observed', snapshot)
  },
  answer(packet) {
    ipcRenderer.send('response', packet)
  },
  done() {
    ipcRenderer.send('loaded')
  },
})
