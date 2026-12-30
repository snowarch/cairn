const { contextBridge, ipcRenderer } = require('electron')

let next = 0
const progress = new Map()
ipcRenderer.on('progress', (_, id, value) => progress.get(id)?.(value))

contextBridge.exposeInMainWorld('cairn', {
  async call(method, params, onProgress) {
    const id = ++next
    if (onProgress) progress.set(id, onProgress)
    try { return await ipcRenderer.invoke('call', id, method, params) } finally { progress.delete(id) }
  },
  ready: () => ipcRenderer.send('ready'),
  on: listener => { ipcRenderer.on('event', (_, event, payload) => listener(event, payload)) },
})
