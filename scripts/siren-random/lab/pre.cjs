const { ipcRenderer, contextBridge } = require('electron')
contextBridge.exposeInMainWorld('trial', {
  edit(revision, ref, value) {
    return ipcRenderer.invoke('trial-edit', revision, ref, value)
  },
  onRequest(cb) {
    ipcRenderer.on('local-request', (_, packet) => cb(packet))
  },
  state(snapshot) {
    ipcRenderer.send('observed', snapshot)
  },
  pulse(generation, changes) {
    ipcRenderer.send('trial-scene', generation, changes)
  },
  answer(packet) {
    ipcRenderer.send('response', packet)
  },
  done() {
    ipcRenderer.send('loaded')
  },
})
